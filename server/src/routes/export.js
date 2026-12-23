import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';
import { HttpError } from '../http.js';
import { addEvent, loadPackingList } from '../db/packing-lists.js';
import { buildExport } from '../export/export.js';
import { openBalances } from './balances.js';

export function exportRoutes({ db, clock, storage }) {
  const r = Router();
  const managers = requireRole('manager');

  async function completedPl(id) {
    const pl = await loadPackingList(db, id);
    if (pl.status !== 'completed') throw new HttpError(409, 'not_completed');
    if (pl.dispatchPending) throw new HttpError(409, 'not_dispatched');
    if (pl.purgedAt) throw new HttpError(409, 'already_purged');
    return pl;
  }

  r.get('/:id/export', managers, async (req, res) => {
    const pl = await completedPl(req.params.id);
    if (!storage) throw new HttpError(503, 'storage_not_configured');
    const out = await buildExport(pl, storage);
    await db.query('update packing_lists set export_sha256 = $2, exported_at = null where id = $1', [pl.id, out.sha256]);
    await addEvent(db, pl.id, 'export_downloaded', req.user.id, { at: clock.now(), sha256: out.sha256 });
    res.type('application/zip')
      .set('Content-Disposition', `attachment; filename="packing-list-${pl.orderNumbers.join('-')}.zip"`)
      .set('X-Export-Sha256', out.sha256)
      .set('Access-Control-Expose-Headers', 'X-Export-Sha256')
      .send(out.zip);
  });

  // The app hashes the file it actually downloaded and sends the hash back here.
  r.post('/:id/export/verify', managers, async (req, res) => {
    const { sha256 } = z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/i) }).parse(req.body);
    await completedPl(req.params.id);
    const { rows } = await db.query('select export_sha256 from packing_lists where id = $1', [req.params.id]);
    if (!rows[0].export_sha256) throw new HttpError(409, 'not_downloaded');
    if (rows[0].export_sha256 !== sha256.toLowerCase()) throw new HttpError(422, 'checksum_mismatch');
    const now = clock.now();
    await db.query('update packing_lists set exported_at = $2 where id = $1', [req.params.id, now]);
    await addEvent(db, req.params.id, 'export_verified', req.user.id, { at: now, sha256 });
    res.json({ ok: true, exportedAt: now.toISOString() });
  });

  // Removes photos and details from the app after a verified export. Files in SharePoint stay;
  // photos kept in the database are deleted too, since freeing that space is the point.
  r.delete('/:id/data', managers, async (req, res) => {
    const pl = await completedPl(req.params.id);
    if (!pl.exportedAt) throw new HttpError(409, 'not_exported');
    // The details of an order with units still to follow are needed for the balance and the next shipment.
    const open = (await openBalances(db)).filter((b) => pl.orderNumbers.includes(b.orderNumber)).map((b) => b.orderNumber);
    if (open.length) throw new HttpError(409, 'balance_open', { orders: open });
    await db.tx(async (t) => {
      await t.query('update packing_lists set archived_orders = $2, archived_pallet_count = $3, purged_at = $4, purged_by = $5 where id = $1',
        [pl.id, pl.orderNumbers, pl.pallets.length, clock.now(), req.user.id]);
      await t.query('delete from pallets where packing_list_id = $1', [pl.id]);
      await t.query('delete from line_checks where packing_list_id = $1', [pl.id]);
      await t.query('delete from order_snapshots where packing_list_id = $1', [pl.id]);
      await t.query('delete from dispatch_photos where packing_list_id = $1', [pl.id]);
      await addEvent(t, pl.id, 'purged', req.user.id, { at: clock.now(), totals: pl.totals });
    });
    if (storage?.kind === 'db') {
      for (const photo of [...pl.pallets.flatMap((p) => p.photos), ...pl.dispatchPhotos]) await storage.remove(photo.storageKey).catch(() => {});
    }
    res.json(await loadPackingList(db, req.params.id));
  });

  return r;
}
