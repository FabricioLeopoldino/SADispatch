import { HttpError } from '../http.js';
import { itemLines, palletTotals, grandTotals, compareWithOrders } from '../domain/calc.js';

// Bumps the optimistic-lock version; throws 409 stale / 404.
export async function bumpVersion(q, id, version) {
  const { rows } = await q.query(
    'update packing_lists set version = version + 1 where id = $1 and version = $2 returning version', [id, version]);
  if (rows[0]) return rows[0].version;
  const cur = await q.query('select version from packing_lists where id = $1', [id]);
  if (!cur.rows[0]) throw new HttpError(404, 'not_found');
  throw new HttpError(409, 'stale', { currentVersion: cur.rows[0].version });
}

export async function getStatus(q, id) {
  const { rows } = await q.query('select status, purged_at from packing_lists where id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  return rows[0].status;
}

export async function requireStatus(q, id, allowed) {
  const status = await getStatus(q, id);
  if (!allowed.includes(status)) throw new HttpError(409, 'wrong_status', { status });
  return status;
}

export const addEvent = (q, packingListId, type, userId, data = {}) =>
  q.query('insert into events (packing_list_id, type, user_id, data, created_at) values ($1, $2, $3, $4, $5)',
    [packingListId, type, userId, data, data.at ?? new Date()]);

export async function saveSnapshot(q, packingListId, order) {
  const { rows } = await q.query(
    'insert into order_snapshots (packing_list_id, order_number, raw) values ($1, $2, $3) returning id',
    [packingListId, order.orderNumber, { ...order.raw, company: order.company, shipTo: order.shipTo }]);
  for (const l of order.lines) {
    const dispatchShipped = await shippedBySaDispatch(q, packingListId, order.orderNumber, l.productName);
    await q.query(
      'insert into order_lines (snapshot_id, product_name, quantity, shopify_fulfilled, dispatch_shipped) values ($1, $2, $3, $4, $5)',
      [rows[0].id, l.productName, l.quantity, l.fulfilledQuantity ?? 0, dispatchShipped]);
  }
}

// Units of this order line already sent by other completed packing lists.
async function shippedBySaDispatch(q, packingListId, orderNumber, productName) {
  const { rows } = await q.query(
    `select coalesce(sum(s.quantity), 0)::int as n from shipments s join packing_lists p on p.id = s.packing_list_id
      where p.status = 'completed' and s.packing_list_id <> $1 and s.order_number = $2 and s.product_name = $3`,
    [packingListId, orderNumber, productName]);
  return rows[0].n;
}

// On final sign-off, records what this packing list sends of each order line. Packed units of a product
// go to the oldest order first, up to what that order still has to send; any extra goes to the last order.
export async function recordShipments(q, pl) {
  // Freeze what other lists had sent at the moment of signing, so this list's history never changes.
  for (const o of pl.orders) {
    for (const l of o.lines) {
      await q.query(
        `update order_lines l set dispatch_shipped = $4 from order_snapshots s
          where s.id = l.snapshot_id and s.packing_list_id = $1 and s.order_number = $2 and l.product_name = $3`,
        [pl.id, o.orderNumber, l.productName, l.dispatchShipped]);
    }
  }
  await q.query('delete from shipments where packing_list_id = $1', [pl.id]);
  const packed = new Map(pl.comparison.map((c) => [c.productName, c.packed]));
  const byProduct = new Map();
  for (const o of [...pl.orders].sort((a, b) => a.orderNumber.localeCompare(b.orderNumber, 'en', { numeric: true }))) {
    for (const l of o.lines) {
      if (!byProduct.has(l.productName)) byProduct.set(l.productName, []);
      byProduct.get(l.productName).push({ orderNumber: o.orderNumber, toSend: Math.max(0, l.quantity - l.shippedBefore) });
    }
  }
  for (const [productName, lines] of byProduct) {
    let left = packed.get(productName) ?? 0;
    lines.forEach((line, i) => {
      const take = i === lines.length - 1 ? left : Math.min(left, line.toSend);
      line.take = take;
      left -= take;
    });
    for (const line of lines) {
      if (line.take > 0) {
        await q.query('insert into shipments (packing_list_id, order_number, product_name, quantity) values ($1, $2, $3, $4)',
          [pl.id, line.orderNumber, productName, line.take]);
      }
    }
  }
}

const iso = (d) => (d ? new Date(d).toISOString() : null);
const dateOnly = (d) => {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function loadPackingList(q, id) {
  const { rows } = await q.query('select * from packing_lists where id = $1', [id]);
  const pl = rows[0];
  if (!pl) throw new HttpError(404, 'not_found');

  const snaps = (await q.query('select * from order_snapshots where packing_list_id = $1 order by created_at, order_number', [id])).rows;
  const lines = (await q.query(
    `select l.* from order_lines l join order_snapshots s on s.id = l.snapshot_id
      where s.packing_list_id = $1 order by l.created_at, l.id`, [id])).rows;
  // Until it is signed, a packing list sees what other lists of the same order sent since it was created.
  // Once completed, it keeps the numbers it was signed with.
  if (pl.status !== 'completed') {
    for (const l of lines) {
      const s = snaps.find((x) => x.id === l.snapshot_id);
      l.dispatch_shipped = await shippedBySaDispatch(q, id, s.order_number, l.product_name);
    }
  }
  const orders = snaps.map((s) => ({
    orderNumber: s.order_number,
    company: s.raw?.company ?? '',
    fetchedAt: iso(s.fetched_at),
    lines: lines.filter((l) => l.snapshot_id === s.id).map((l) => ({
      productName: l.product_name,
      quantity: l.quantity,
      shopifyFulfilled: l.shopify_fulfilled ?? 0,
      dispatchShipped: l.dispatch_shipped ?? 0,
      // Larger of the two, never the sum: the same shipment may be recorded in both places.
      shippedBefore: Math.min(l.quantity, Math.max(l.shopify_fulfilled ?? 0, l.dispatch_shipped ?? 0)),
    })),
  }));

  const palletRows = (await q.query('select * from pallets where packing_list_id = $1 order by position', [id])).rows;
  const itemRows = (await q.query(
    `select i.* from pallet_items i join pallets p on p.id = i.pallet_id where p.packing_list_id = $1 order by i.position`, [id])).rows;
  const partialRows = (await q.query(
    `select c.* from partial_cartons c join pallet_items i on i.id = c.pallet_item_id
       join pallets p on p.id = i.pallet_id where p.packing_list_id = $1 order by c.position`, [id])).rows;
  const photoRows = (await q.query(
    `select f.* from photos f join pallets p on p.id = f.pallet_id where p.packing_list_id = $1 order by f.created_at`, [id])).rows;

  const pallets = palletRows.map((p) => {
    const items = itemRows.filter((i) => i.pallet_id === p.id).map((i) => {
      const item = {
        id: i.id, productName: i.product_name, displayName: i.display_name, fullCartons: i.full_cartons,
        unitsPerCarton: i.units_per_carton, partials: partialRows.filter((c) => c.pallet_item_id === i.id).map((c) => c.units),
      };
      return { ...item, lines: itemLines(item) };
    });
    const pallet = { id: p.id, position: p.position, items };
    return {
      ...pallet,
      photos: photoRows.filter((f) => f.pallet_id === p.id).map((f) => ({
        id: f.id, webUrl: f.web_url, storageKey: f.storage_key, sha256: f.sha256, bytes: f.bytes, contentType: f.content_type,
      })),
      totals: palletTotals(pallet),
    };
  });

  const events = (await q.query(
    `select e.*, u.name as user_name from events e left join users u on u.id = e.user_id
      where e.packing_list_id = $1 order by e.seq`, [id])).rows.map((e) => ({
    type: e.type, userId: e.user_id, userName: e.user_name, data: e.data, at: iso(e.created_at),
  }));
  // A signature only counts if it came after the latest reopen (by event order, not clock time).
  const reopenIndex = events.findLastIndex((e) => e.type === 'reopened');
  const lastOf = (type) => {
    const i = events.findLastIndex((x) => x.type === type);
    const e = events[i];
    return e ? {
      userId: e.userId, name: e.userName, at: e.at, index: i,
      mismatches: e.data?.mismatches ?? [], reason: e.data?.reason ?? null,
    } : null;
  };
  const valid = (s) => {
    if (!s || s.index <= reopenIndex) return null;
    const { index, ...signature } = s;
    return signature;
  };

  const checkRows = (await q.query('select * from line_checks where packing_list_id = $1', [id])).rows;
  const dispatchPhotoRows = (await q.query('select * from dispatch_photos where packing_list_id = $1 order by created_at', [id])).rows;
  const round = events.filter((e) => e.type === 'submitted_for_check').length;

  return {
    id: pl.id,
    status: pl.status,
    customerName: pl.customer_name,
    shipTo: pl.ship_to ?? {},
    poNumbers: pl.po_numbers ?? [],
    orderPos: pl.order_pos ?? {},
    orderNumbers: orders.map((o) => o.orderNumber),
    freightCarrier: pl.freight_carrier ?? '',
    shipDate: dateOnly(pl.ship_date),
    notes: pl.notes ?? '',
    version: pl.version,
    storageFolder: pl.storage_folder,
    documents: pl.documents ?? {},
    completedAt: iso(pl.completed_at),
    createdAt: iso(pl.created_at),
    exportedAt: iso(pl.exported_at),
    purgedAt: iso(pl.purged_at),
    dispatchedAt: iso(pl.dispatched_at),
    dispatchPending: pl.status === 'completed' && !pl.dispatched_at,
    dispatchNotes: pl.dispatch_notes ?? '',
    dispatchPhotos: dispatchPhotoRows.map((f) => ({
      id: f.id, webUrl: f.web_url, storageKey: f.storage_key, sha256: f.sha256, bytes: f.bytes, contentType: f.content_type,
    })),
    orders,
    pallets,
    totals: grandTotals(pallets),
    partial: Boolean(pl.partial),
    unitType: pl.unit_type ?? 'pallet',
    shipmentsOfOrder: await shipmentsOfOrder(q, pl, orders.map((o) => o.orderNumber)),
    comparison: compareWithOrders(pallets, orders.flatMap((o) => o.lines), { partial: Boolean(pl.partial) }),
    checkRound: round,
    checks: checkRows.filter((c) => c.round === round).map((c) => ({
      palletItemId: c.pallet_item_id, status: c.status, comment: c.comment, checkedBy: c.checked_by,
    })),
    events,
    signatures: {
      assembly: valid(lastOf('signed_assembly')),
      check: valid(lastOf('signed_check')),
      final: valid(lastOf('signed_final')),
      dispatch: valid(lastOf('signed_dispatch')),
    },
  };
}

// Normalises {'#38020': 'PO'} to {'38020': 'PO'} and merges the POs into poNumbers.
export function mergePos(orderPos = {}, poNumbers = [], normalize) {
  const map = {};
  for (const [k, v] of Object.entries(orderPos)) if (v) map[normalize(k)] = v;
  return { orderPos: map, poNumbers: [...new Set([...poNumbers, ...Object.values(map)])] };
}

export async function getSetting(q, key, fallback) {
  const { rows } = await q.query('select value from settings where key = $1', [key]);
  return rows[0] ? rows[0].value : fallback;
}

// Other completed packing lists that shipped any of the same orders, oldest first, plus this one.
// Empty when this packing list is the only shipment.
async function shipmentsOfOrder(q, pl, orderNumbers) {
  if (orderNumbers.length === 0) return [];
  const { rows } = await q.query(
    `select distinct p.id, p.completed_at, p.created_at, p.partial from packing_lists p join order_snapshots s on s.packing_list_id = p.id
      where p.status = 'completed' and s.order_number = any($1::text[]) order by p.completed_at, p.created_at`, [orderNumbers]);
  const list = rows.map((r) => ({ id: r.id, completedAt: iso(r.completed_at), partial: r.partial }));
  if (!list.some((s) => s.id === pl.id)) list.push({ id: pl.id, completedAt: null, partial: Boolean(pl.partial) });
  if (list.length <= 1) return [];
  return list.map((s, i) => ({ ...s, number: i + 1, current: s.id === pl.id }));
}
