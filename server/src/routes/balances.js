import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';
import { addEvent } from '../db/packing-lists.js';

// Orders with a balance still to follow: a completed packing list was marked as a partial shipment
// and units remain. Already sent = larger of Shopify fulfilled and SA Dispatch shipments (never the sum).
export function balanceRoutes({ db, shopify }) {
  const r = Router();

  r.get('/', requireRole('manager'), async (req, res) => {
    res.json(await openBalances(db, { shopify: req.query.refresh === '1' ? shopify : null }));
  });

  r.post('/:orderNumber/close', requireRole('manager'), async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(1).max(300) }).parse(req.body);
    const orderNumber = req.params.orderNumber.replace(/^#/, '');
    const last = await latestCompleted(db, orderNumber);
    if (!last) return res.status(404).json({ error: 'not_found' });
    await db.query(
      `insert into balance_closures (order_number, closed_by, reason) values ($1, $2, $3)
       on conflict (order_number) do update set closed_by = excluded.closed_by, reason = excluded.reason, closed_at = now()`,
      [orderNumber, req.user.id, reason]);
    await addEvent(db, last.packing_list_id, 'balance_closed', req.user.id, { orderNumber, reason });
    res.status(204).end();
  });

  return r;
}

// Every order with units still to follow, oldest order first. With shopify, re-checks each order live.
export async function openBalances(db, { shopify = null } = {}) {
  const { rows: candidates } = await db.query(
    `select s.order_number, max(p.completed_at) as last_completed
       from order_snapshots s join packing_lists p on p.id = s.packing_list_id
      where p.status = 'completed'
      group by s.order_number
     having bool_or(p.partial)`);
  const out = [];
  for (const c of candidates) {
    const closure = (await db.query('select closed_at from balance_closures where order_number = $1', [c.order_number])).rows[0];
    if (closure && closure.closed_at > c.last_completed) continue;
    const b = await balanceFor(db, c.order_number, shopify);
    if (b && b.toFollow > 0) out.push(b);
  }
  out.sort((a, b) => String(a.orderDate ?? '').localeCompare(String(b.orderDate ?? '')));
  return out;
}

async function latestCompleted(db, orderNumber) {
  return (await db.query(
    `select s.id as snapshot_id, s.packing_list_id, s.raw->>'createdAt' as order_date,
            p.customer_name, p.ship_to, p.completed_at
       from order_snapshots s join packing_lists p on p.id = s.packing_list_id
      where p.status = 'completed' and s.order_number = $1
      order by p.completed_at desc, p.created_at desc limit 1`, [orderNumber])).rows[0];
}

async function balanceFor(db, orderNumber, shopify) {
  const last = await latestCompleted(db, orderNumber);
  if (!last) return null;
  let lines = (await db.query('select product_name, quantity, shopify_fulfilled from order_lines where snapshot_id = $1', [last.snapshot_id]))
    .rows.map((l) => ({ productName: l.product_name, quantity: l.quantity, shopifyFulfilled: l.shopify_fulfilled }));
  let checkedWithShopify = false;
  if (shopify) {
    try {
      const live = await shopify.getOrder(orderNumber);
      if (live) {
        lines = live.lines.map((l) => ({ productName: l.productName, quantity: l.quantity, shopifyFulfilled: l.fulfilledQuantity ?? 0 }));
        checkedWithShopify = true;
      }
    } catch { /* keep the last known numbers */ }
  }
  const sentRows = (await db.query(
    `select s.product_name, sum(s.quantity)::int as n, count(distinct s.packing_list_id)::int as pls
       from shipments s join packing_lists p on p.id = s.packing_list_id
      where p.status = 'completed' and s.order_number = $1 group by s.product_name`, [orderNumber])).rows;
  const sent = new Map(sentRows.map((x) => [x.product_name, x.n]));
  const shipments = (await db.query(
    `select count(distinct s.packing_list_id)::int as n from shipments s join packing_lists p on p.id = s.packing_list_id
      where p.status = 'completed' and s.order_number = $1`, [orderNumber])).rows[0].n;
  const inProgress = (await db.query(
    `select p.id, p.status from order_snapshots s join packing_lists p on p.id = s.packing_list_id
      where s.order_number = $1 and p.status <> 'completed' order by p.created_at desc limit 1`, [orderNumber])).rows[0] ?? null;

  const detail = lines.map((l) => {
    const already = Math.min(l.quantity, Math.max(l.shopifyFulfilled ?? 0, sent.get(l.productName) ?? 0));
    return { productName: l.productName, ordered: l.quantity, sent: already, toFollow: l.quantity - already };
  });
  return {
    orderNumber,
    customerName: last.customer_name,
    shipTo: last.ship_to ?? {},
    orderDate: last.order_date,
    ordered: detail.reduce((s, l) => s + l.ordered, 0),
    toFollow: detail.reduce((s, l) => s + l.toFollow, 0),
    shipments,
    lastShipmentAt: last.completed_at,
    lastPackingListId: last.packing_list_id,
    inProgress: inProgress && { id: inProgress.id, status: inProgress.status },
    checkedWithShopify,
    lines: detail,
  };
}
