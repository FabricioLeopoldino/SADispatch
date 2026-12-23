import { Router } from 'express';
import { z } from 'zod';
import { requireRole, requireUser } from '../auth/session.js';
import { HttpError } from '../http.js';
import { canTransition } from '../domain/workflow.js';
import { shipToSchema, acknowledgementSchema } from '../domain/validation.js';
import { orderMismatches } from '../domain/calc.js';
import { bumpVersion, addEvent, loadPackingList, getStatus, recordShipments } from '../db/packing-lists.js';
import { renderPalletsPdf } from '../pdf/pallets.js';
import { renderGeneralPdf } from '../pdf/general.js';
import { buildTeamsCard } from '../integrations/teams.js';

const RENDER = { pallets: renderPalletsPdf, general: renderGeneralPdf };

export function finalRoutes({ db, clock, storage, teams, appUrl }) {
  const r = Router();

  function guard(pl, action, user) {
    const can = canTransition({ from: pl.status, action, role: user.role });
    if (!can.ok) throw new HttpError(can.reason === 'role' ? 403 : 409, can.reason, { status: pl.status });
  }

  r.post('/:id/sign-final', requireRole('manager'), async (req, res) => {
    const body = z.object({
      version: z.number().int(), freightCarrier: z.string().trim().max(80).optional(), shipTo: shipToSchema.optional(),
      acknowledgement: acknowledgementSchema,
    }).parse(req.body);
    const before = await loadPackingList(db, req.params.id);
    guard(before, 'sign_final', req.user);
    const mismatches = orderMismatches(before.comparison);
    if (mismatches.length && !body.acknowledgement) throw new HttpError(422, 'needs_acknowledgement', { products: mismatches });
    const now = clock.now();
    await db.tx(async (t) => {
      await bumpVersion(t, req.params.id, body.version);
      if (body.freightCarrier !== undefined) {
        await t.query('update packing_lists set freight_carrier = $2 where id = $1', [req.params.id, body.freightCarrier]);
      }
      if (body.shipTo !== undefined) {
        await t.query('update packing_lists set ship_to = $2 where id = $1', [req.params.id, body.shipTo]);
      }
      // Loaded before it turns completed, so it carries the latest numbers from other shipments of the same orders.
      const signed = await loadPackingList(t, req.params.id);
      await t.query("update packing_lists set status = 'completed', completed_at = $2 where id = $1", [req.params.id, now]);
      await addEvent(t, req.params.id, 'signed_final', req.user.id, { at: now, mismatches, reason: mismatches.length ? body.acknowledgement.reason : null });
      await recordShipments(t, signed);
    });
    const pl = await loadPackingList(db, req.params.id);
    if (storage) {
      const documents = {};
      for (const [name, render] of Object.entries(RENDER)) {
        const key = `${pl.storageFolder ?? `PackingLists/${pl.id}`}/${name}.pdf`;
        documents[name] = await storage.put(key, await render(pl), 'application/pdf');
      }
      if (storage.folderUrl && pl.storageFolder) documents.folderUrl = await storage.folderUrl(pl.storageFolder).catch(() => null);
      await db.query('update packing_lists set documents = $2 where id = $1', [pl.id, documents]);
    }
    res.json(await loadPackingList(db, req.params.id));
  });

  r.get('/:id/pdf/:kind', requireUser, async (req, res) => {
    const render = RENDER[req.params.kind];
    if (!render) throw new HttpError(404, 'not_found');
    if ((await getStatus(db, req.params.id)) !== 'completed') throw new HttpError(409, 'not_completed');
    const pl = await loadPackingList(db, req.params.id);
    res.type('application/pdf')
      .set('Content-Disposition', `inline; filename="${req.params.kind === 'pallets' ? 'pallet-labels' : 'packing-list'}-${pl.orderNumbers.join('-')}.pdf"`)
      .send(await render(pl));
  });

  r.post('/:id/teams', requireRole('manager'), async (req, res) => {
    const pl = await loadPackingList(db, req.params.id);
    if (pl.status !== 'completed') throw new HttpError(409, 'not_completed');
    if (!teams) throw new HttpError(503, 'teams_not_configured');
    const app = appUrl ? `${appUrl.replace(/\/$/, '')}` : null;
    const links = {
      pallets: pl.documents.pallets?.webUrl ?? (app && `${app}/api/packing-lists/${pl.id}/pdf/pallets`),
      general: pl.documents.general?.webUrl ?? (app && `${app}/api/packing-lists/${pl.id}/pdf/general`),
      photos: pl.documents.folderUrl ?? null,
      app: app && `${app}/history/${pl.id}`,
    };
    try {
      await teams.post(buildTeamsCard(pl, links));
    } catch (err) {
      throw new HttpError(502, 'teams_failed', { message: err.message });
    }
    await addEvent(db, pl.id, 'teams_sent', req.user.id, { at: clock.now() });
    res.json(await loadPackingList(db, req.params.id));
  });

  r.post('/:id/reopen', requireRole('manager'), async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
    guard(await loadPackingList(db, req.params.id), 'reopen', req.user);
    // The final photos showed the shipment before it was reopened, so they no longer apply.
    let removed = [];
    await db.tx(async (t) => {
      await t.query("update packing_lists set status = 'assembling', completed_at = null, dispatched_at = null, dispatch_notes = null, version = version + 1 where id = $1", [req.params.id]);
      removed = (await t.query('delete from dispatch_photos where packing_list_id = $1 returning storage_key', [req.params.id])).rows;
      await addEvent(t, req.params.id, 'reopened', req.user.id, { at: clock.now(), reason });
    });
    for (const f of removed) await storage?.remove(f.storage_key).catch(() => {});
    res.json(await loadPackingList(db, req.params.id));
  });

  return r;
}
