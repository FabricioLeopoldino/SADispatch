import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';
import { HttpError } from '../http.js';
import { canTransition } from '../domain/workflow.js';
import { bumpVersion, addEvent, loadPackingList, getSetting } from '../db/packing-lists.js';

const checksSchema = z.object({
  version: z.number().int(),
  checks: z.array(z.object({
    palletItemId: z.uuid(),
    status: z.enum(['ok', 'error']),
    comment: z.string().trim().max(500).optional(),
  })).max(500),
});
const checkers = requireRole('checker', 'manager');

export function checkRoutes({ db, clock }) {
  const r = Router();

  async function guard(req, action) {
    const pl = await loadPackingList(db, req.params.id);
    const can = canTransition({
      from: pl.status, action, role: req.user.role, userId: req.user.id,
      assemblerId: pl.signatures.assembly?.userId, separationRule: await getSetting(db, 'separation_rule', true),
    });
    if (!can.ok) throw new HttpError(can.reason === 'wrong_status' ? 409 : 403, can.reason, { status: pl.status });
    return { pl, can };
  }

  r.put('/:id/checks', checkers, async (req, res) => {
    const body = checksSchema.parse(req.body);
    const { pl } = await guard(req, 'approve_check');
    const known = new Set(pl.pallets.flatMap((p) => p.items.map((i) => i.id)));
    if (body.checks.some((c) => !known.has(c.palletItemId))) throw new HttpError(422, 'unknown_item');
    if (body.checks.some((c) => c.status === 'error' && !c.comment)) throw new HttpError(422, 'comment_required');
    await db.tx(async (t) => {
      await bumpVersion(t, req.params.id, body.version);
      for (const c of body.checks) {
        await t.query(
          `insert into line_checks (packing_list_id, pallet_item_id, round, status, comment, checked_by)
           values ($1, $2, $3, $4, $5, $6)
           on conflict (pallet_item_id, round) do update set status = excluded.status, comment = excluded.comment,
             checked_by = excluded.checked_by, created_at = now()`,
          [req.params.id, c.palletItemId, pl.checkRound, c.status, c.status === 'error' ? c.comment : null, req.user.id]);
      }
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  r.post('/:id/reject', checkers, async (req, res) => {
    const { version } = z.object({ version: z.number().int() }).parse(req.body);
    const { pl } = await guard(req, 'reject');
    const errors = pl.checks.filter((c) => c.status === 'error');
    if (!errors.length) throw new HttpError(422, 'no_errors');
    await db.tx(async (t) => {
      await bumpVersion(t, req.params.id, version);
      await t.query("update packing_lists set status = 'rejected' where id = $1", [req.params.id]);
      await addEvent(t, req.params.id, 'check_rejected', req.user.id, {
        at: clock.now(), errors: errors.map((e) => ({ palletItemId: e.palletItemId, comment: e.comment })),
      });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  r.post('/:id/approve-check', checkers, async (req, res) => {
    const { version } = z.object({ version: z.number().int() }).parse(req.body);
    const { pl, can } = await guard(req, 'approve_check');
    const ids = pl.pallets.flatMap((p) => p.items.map((i) => i.id));
    const byItem = new Map(pl.checks.map((c) => [c.palletItemId, c.status]));
    const remaining = ids.filter((id) => !byItem.has(id)).length;
    if (remaining) throw new HttpError(422, 'incomplete', { remaining });
    if (ids.some((id) => byItem.get(id) === 'error')) throw new HttpError(422, 'has_errors');
    await db.tx(async (t) => {
      await bumpVersion(t, req.params.id, version);
      await t.query("update packing_lists set status = 'final_review' where id = $1", [req.params.id]);
      await addEvent(t, req.params.id, 'signed_check', req.user.id, { at: clock.now(), selfCheck: Boolean(can.selfCheck) });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  return r;
}
