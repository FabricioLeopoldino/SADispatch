import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';

const querySchema = z.object({
  q: z.string().trim().max(80).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export function historyRoutes({ db }) {
  const r = Router();

  r.get('/', requireRole('manager', 'checker', 'assistant'), async (req, res) => {
    const { q, from, to } = querySchema.parse(req.query);
    const term = q ? q.replace(/^#/, '') : null;
    const { rows } = await db.query(
      `select p.id, p.customer_name, p.po_numbers, p.completed_at, p.purged_at, p.exported_at, p.unit_type,
              coalesce((select array_agg(order_number order by order_number) from order_snapshots s where s.packing_list_id = p.id), p.archived_orders) as order_numbers,
              coalesce(p.archived_pallet_count, (select count(*)::int from pallets x where x.packing_list_id = p.id)) as pallet_count
         from packing_lists p
        where p.status = 'completed' and p.dispatched_at is not null
          and ($1::text is null
               or p.customer_name ilike '%' || $1 || '%'
               or $1 = any(p.po_numbers)
               or $1 = any(p.archived_orders)
               or exists (select 1 from order_snapshots s where s.packing_list_id = p.id and s.order_number = $1))
          and ($2::date is null or (p.completed_at at time zone 'Australia/Melbourne')::date >= $2::date)
          and ($3::date is null or (p.completed_at at time zone 'Australia/Melbourne')::date <= $3::date)
        order by p.completed_at desc limit 300`, [term, from ?? null, to ?? null]);
    res.json(rows.map((p) => ({
      id: p.id, customerName: p.customer_name, orderNumbers: p.order_numbers ?? [], poNumbers: p.po_numbers,
      completedAt: p.completed_at, palletCount: p.pallet_count, unitType: p.unit_type, purged: Boolean(p.purged_at), exported: Boolean(p.exported_at),
    })));
  });

  return r;
}
