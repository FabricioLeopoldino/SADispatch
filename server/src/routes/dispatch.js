import { Router } from 'express';
import { createHash } from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';
import { HttpError } from '../http.js';
import { bumpVersion, addEvent, loadPackingList } from '../db/packing-lists.js';
import { ensureFolder, PHOTO_TYPES } from './pallets.js';

// Final review: once the Review is signed and the documents are printed, the warehouse wraps the
// shipment, sticks the labels and sheets on, and takes two photos as proof of how it left.
export const DISPATCH_PHOTOS = 2;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
const dispatchers = requireRole('checker', 'manager');

async function pendingList(q, id) {
  const { rows } = await q.query('select status, dispatched_at from packing_lists where id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  if (rows[0].status !== 'completed') throw new HttpError(409, 'not_reviewed', { status: rows[0].status });
  if (rows[0].dispatched_at) throw new HttpError(409, 'already_dispatched');
}

export function dispatchRoutes({ db, clock, storage }) {
  const r = Router();

  r.post('/packing-lists/:id/dispatch-photos', dispatchers, upload.single('photo'), async (req, res) => {
    if (!req.file) throw new HttpError(422, 'photo_required');
    const ext = PHOTO_TYPES[req.file.mimetype];
    if (!ext) throw new HttpError(422, 'invalid_photo_type');
    if (!storage) throw new HttpError(503, 'storage_not_configured');
    const id = req.params.id;
    await pendingList(db, id);
    const sha256 = createHash('sha256').update(req.file.buffer).digest('hex');
    const existing = (await db.query('select id, web_url from dispatch_photos where packing_list_id = $1 and sha256 = $2', [id, sha256])).rows[0];
    if (existing) return res.status(200).json({ id: existing.id, webUrl: existing.web_url });
    const count = (await db.query('select count(*)::int as n from dispatch_photos where packing_list_id = $1', [id])).rows[0].n;
    if (count >= DISPATCH_PHOTOS) throw new HttpError(422, 'dispatch_photo_limit', { max: DISPATCH_PHOTOS });

    const key = `${await ensureFolder(db, id)}/photos/final-${sha256.slice(0, 8)}.${ext}`;
    const stored = await storage.put(key, req.file.buffer, req.file.mimetype);
    const photo = await db.tx(async (t) => {
      await t.query('update packing_lists set version = version + 1 where id = $1', [id]);
      const { rows } = await t.query(
        `insert into dispatch_photos (packing_list_id, storage_key, web_url, sha256, bytes, content_type, uploaded_by)
         values ($1, $2, $3, $4, $5, $6, $7) on conflict (packing_list_id, sha256) do nothing returning id, web_url`,
        [id, key, stored.webUrl, sha256, req.file.size, req.file.mimetype, req.user.id]);
      return rows[0];
    });
    if (!photo) {
      const again = (await db.query('select id, web_url from dispatch_photos where packing_list_id = $1 and sha256 = $2', [id, sha256])).rows[0];
      return res.status(200).json({ id: again.id, webUrl: again.web_url });
    }
    res.status(201).json({ id: photo.id, webUrl: photo.web_url });
  });

  r.delete('/dispatch-photos/:photoId', dispatchers, async (req, res) => {
    const { rows } = await db.query('select storage_key, packing_list_id from dispatch_photos where id = $1', [req.params.photoId]);
    if (!rows[0]) throw new HttpError(404, 'not_found');
    await pendingList(db, rows[0].packing_list_id);
    await db.tx(async (t) => {
      await t.query('delete from dispatch_photos where id = $1', [req.params.photoId]);
      await t.query('update packing_lists set version = version + 1 where id = $1', [rows[0].packing_list_id]);
    });
    await storage?.remove(rows[0].storage_key).catch(() => {});
    res.json({ ok: true });
  });

  r.get('/dispatch-photos/:photoId/file', requireRole('assistant', 'checker', 'manager'), async (req, res) => {
    const { rows } = await db.query('select storage_key, content_type from dispatch_photos where id = $1', [req.params.photoId]);
    if (!rows[0]) throw new HttpError(404, 'not_found');
    res.type(rows[0].content_type ?? 'image/jpeg').set('Cache-Control', 'private, max-age=86400');
    res.send(await storage.get(rows[0].storage_key));
  });

  r.post('/packing-lists/:id/sign-dispatch', dispatchers, async (req, res) => {
    const body = z.object({ version: z.number().int(), notes: z.string().trim().max(2000).optional() }).parse(req.body);
    const id = req.params.id;
    await pendingList(db, id);
    const have = (await db.query('select count(*)::int as n from dispatch_photos where packing_list_id = $1', [id])).rows[0].n;
    if (have < DISPATCH_PHOTOS) throw new HttpError(422, 'missing_dispatch_photos', { needed: DISPATCH_PHOTOS, have });
    const now = clock.now();
    await db.tx(async (t) => {
      await bumpVersion(t, id, body.version);
      await t.query('update packing_lists set dispatched_at = $2, dispatch_notes = $3 where id = $1', [id, now, body.notes ?? '']);
      await addEvent(t, id, 'signed_dispatch', req.user.id, { at: now, photos: have });
    });
    res.json(await loadPackingList(db, id));
  });

  return r;
}
