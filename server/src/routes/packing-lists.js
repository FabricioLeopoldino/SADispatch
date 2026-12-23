import { Router } from 'express';
import { requireRole, requireUser } from '../auth/session.js';
import { HttpError } from '../http.js';
import { createPackingListSchema, patchPackingListSchema, versionSchema } from '../domain/validation.js';
import { normalizeOrderNumber, InvalidOrderNumber, ShopifyAuthError } from '../integrations/shopify.js';
import { bumpVersion, requireStatus, addEvent, saveSnapshot, loadPackingList, mergePos, getStatus } from '../db/packing-lists.js';
import { STATUSES } from '../domain/workflow.js';

function safeMergePos(orderPos, poNumbers) {
  try {
    return mergePos(orderPos, poNumbers, normalizeOrderNumber);
  } catch (err) {
    if (err instanceof InvalidOrderNumber) throw new HttpError(422, 'invalid_order_number', { message: err.message });
    throw err;
  }
}

export function packingListRoutes({ db, shopify, clock, storage }) {
  const r = Router();

  async function fetchOrders(numbers) {
    if (!shopify) throw new HttpError(503, 'shopify_not_configured');
    let unique;
    try {
      unique = [...new Set(numbers.map(normalizeOrderNumber))];
    } catch (err) {
      if (err instanceof InvalidOrderNumber) throw new HttpError(422, 'invalid_order_number', { message: err.message });
      throw err;
    }
    const out = [];
    for (const n of unique) {
      let order;
      try {
        order = await shopify.getOrder(n);
      } catch (err) {
        if (err instanceof ShopifyAuthError) throw new HttpError(502, 'shopify_auth');
        throw new HttpError(502, 'shopify_unavailable', { message: err.message });
      }
      if (!order) throw new HttpError(422, 'order_not_found', { orderNumber: n });
      out.push(order);
    }
    return out;
  }

  // One unfinished packing list per order: a second one would count the same units twice.
  async function refuseIfInProgress(q, orderNumbers, exceptId = null) {
    const { rows } = await q.query(
      `select s.order_number, p.id, p.status from order_snapshots s join packing_lists p on p.id = s.packing_list_id
        where p.status <> 'completed' and s.order_number = any($1::text[]) and ($2::uuid is null or p.id <> $2)
        order by p.created_at limit 1`, [orderNumbers, exceptId]);
    if (rows[0]) throw new HttpError(409, 'order_in_progress', { orderNumber: rows[0].order_number, packingListId: rows[0].id, status: rows[0].status });
  }

  r.post('/', requireRole('manager'), async (req, res) => {
    const body = createPackingListSchema.parse(req.body);
    const orders = await fetchOrders(body.orderNumbers);
    await refuseIfInProgress(db, orders.map((o) => o.orderNumber));
    const pos = safeMergePos(body.orderPos, body.poNumbers);
    const now = clock.now();
    const id = await db.tx(async (t) => {
      const { rows } = await t.query(
        `insert into packing_lists (status, customer_name, ship_to, po_numbers, order_pos, freight_carrier, ship_date, notes, created_by, partial, unit_type)
         values ('assembling', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [body.customerName || orders[0].company || '', body.shipTo ?? orders[0].shipTo ?? {}, pos.poNumbers, pos.orderPos, body.freightCarrier ?? '',
          body.shipDate ?? null, body.notes ?? '', req.user.id, body.partial ?? false, body.unitType ?? 'pallet']);
      for (const o of orders) await saveSnapshot(t, rows[0].id, o);
      await addEvent(t, rows[0].id, 'created', req.user.id, { at: now });
      return rows[0].id;
    });
    res.status(201).json(await loadPackingList(db, id));
  });

  r.get('/', requireUser, async (req, res) => {
    const status = req.query.status;
    if (status && status !== 'dispatch' && !STATUSES.includes(status)) throw new HttpError(400, 'invalid_status');
    // 'dispatch' = reviewed and printed, waiting for the Final review photos.
    const { rows } = await db.query(
      `select p.id, p.status, p.customer_name, p.po_numbers, p.created_at, p.version, p.unit_type, p.dispatched_at,
              coalesce((select array_agg(order_number order by created_at, order_number) from order_snapshots s where s.packing_list_id = p.id), '{}') as order_numbers,
              (select count(*)::int from pallets x where x.packing_list_id = p.id) as pallet_count
         from packing_lists p
        where ($1::text is null or p.status = $1 or ($1 = 'dispatch' and p.status = 'completed'))
          and ($1::text is distinct from 'dispatch' or p.dispatched_at is null)
          and ($1::text is distinct from 'completed' or p.dispatched_at is not null)
        order by p.created_at desc limit 200`, [status ?? null]);
    res.json(rows.map((p) => ({
      id: p.id, status: p.status, stage: p.status === 'completed' && !p.dispatched_at ? 'dispatch' : p.status, customerName: p.customer_name, poNumbers: p.po_numbers,
      orderNumbers: p.order_numbers, palletCount: p.pallet_count, unitType: p.unit_type, version: p.version, createdAt: p.created_at,
    })));
  });

  r.get('/:id', requireUser, async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new HttpError(404, 'not_found');
    res.json(await loadPackingList(db, req.params.id));
  });

  r.patch('/:id', requireRole('manager'), async (req, res) => {
    const body = patchPackingListSchema.parse(req.body);
    if (body.orderPos !== undefined) Object.assign(body, safeMergePos(body.orderPos, body.poNumbers ?? []));
    await db.tx(async (t) => {
      await requireStatus(t, req.params.id, ['assembling', 'rejected', 'checking', 'final_review']);
      await bumpVersion(t, req.params.id, body.version);
      const cols = { customerName: 'customer_name', shipTo: 'ship_to', poNumbers: 'po_numbers', orderPos: 'order_pos',
        freightCarrier: 'freight_carrier', shipDate: 'ship_date', notes: 'notes', partial: 'partial' };
      for (const [k, col] of Object.entries(cols)) {
        if (body[k] !== undefined) await t.query(`update packing_lists set ${col} = $2 where id = $1`, [req.params.id, body[k]]);
      }
      await addEvent(t, req.params.id, 'header_updated', req.user.id, { at: clock.now(), fields: Object.keys(body).filter((k) => k !== 'version') });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  r.post('/:id/orders', requireRole('manager'), async (req, res) => {
    const { version } = versionSchema.parse(req.body);
    const [order] = await fetchOrders([String(req.body.orderNumber ?? '')]);
    await db.tx(async (t) => {
      await requireStatus(t, req.params.id, ['assembling']);
      await refuseIfInProgress(t, [order.orderNumber], req.params.id);
      await bumpVersion(t, req.params.id, version);
      await saveSnapshot(t, req.params.id, order);
      await addEvent(t, req.params.id, 'order_added', req.user.id, { at: clock.now(), orderNumber: order.orderNumber });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  r.delete('/:id/orders/:orderNumber', requireRole('manager'), async (req, res) => {
    const version = Number(req.query.version);
    if (!Number.isInteger(version)) throw new HttpError(400, 'invalid_input');
    await db.tx(async (t) => {
      await requireStatus(t, req.params.id, ['assembling']);
      await bumpVersion(t, req.params.id, version);
      const del = await t.query('delete from order_snapshots where packing_list_id = $1 and order_number = $2 returning id',
        [req.params.id, req.params.orderNumber]);
      if (!del.rows[0]) throw new HttpError(404, 'order_not_in_packing_list');
      const left = await t.query('select count(*)::int as n from order_snapshots where packing_list_id = $1', [req.params.id]);
      if (left.rows[0].n === 0) throw new HttpError(422, 'last_order');
      await addEvent(t, req.params.id, 'order_removed', req.user.id, { at: clock.now(), orderNumber: req.params.orderNumber });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  // Throws away a packing list. Unfinished ones (created by mistake): the manager can. Completed ones (tests, mistakes)
  // leave the history only through the admin, and only after a verified export, so a copy always exists.
  r.delete('/:id', requireRole('manager'), async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new HttpError(404, 'not_found');
    const found = (await db.query('select status, exported_at, documents from packing_lists where id = $1', [req.params.id])).rows[0];
    if (!found) throw new HttpError(404, 'not_found');
    if (found.status === 'completed') {
      if (req.user.role !== 'admin') throw new HttpError(403, 'admin_only');
      if (!found.exported_at) throw new HttpError(409, 'not_exported');
    }
    const keys = [
      ...(await db.query(
        'select f.storage_key from photos f join pallets p on p.id = f.pallet_id where p.packing_list_id = $1', [req.params.id])).rows.map((k) => k.storage_key),
      ...(await db.query('select storage_key from dispatch_photos where packing_list_id = $1', [req.params.id])).rows.map((k) => k.storage_key),
      ...Object.values(found.documents ?? {}).map((d) => d?.key).filter(Boolean),
    ];
    await db.tx(async (t) => {
      await getStatus(t, req.params.id);
      await t.query('delete from packing_lists where id = $1', [req.params.id]);
    });
    console.warn(`packing list ${req.params.id} (${found.status}) deleted by ${req.user.name}`);
    // Files kept in SharePoint stay there; copies kept in the app's own storage are removed with the list.
    if (storage && (found.status !== 'completed' || storage.kind)) for (const k of keys) await storage.remove(k).catch(() => {});
    res.status(204).end();
  });

  return r;
}
