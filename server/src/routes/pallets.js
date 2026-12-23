import { Router } from 'express';
import { createHash } from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';
import { HttpError } from '../http.js';
import { itemSchema, versionSchema, acknowledgementSchema } from '../domain/validation.js';
import { validateItem, orderMismatches } from '../domain/calc.js';
import { canTransition, EDITABLE } from '../domain/workflow.js';
import { bumpVersion, requireStatus, addEvent, loadPackingList } from '../db/packing-lists.js';
import { folderName } from '../integrations/storage.js';

export const MAX_PHOTOS = 5;
export const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif' };
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
const assemblers = requireRole('assistant', 'manager');

const melbourneDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(d);

// Moves a rejected packing list back to assembling on the first edit.
async function startEditing(t, id, user, clock) {
  const status = await requireStatus(t, id, EDITABLE);
  if (status === 'rejected') {
    await t.query("update packing_lists set status = 'assembling' where id = $1", [id]);
    await addEvent(t, id, 'reassembly_started', user.id, { at: clock.now() });
  }
}

async function palletOwner(q, palletId) {
  const { rows } = await q.query('select packing_list_id, position from pallets where id = $1', [palletId]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  return rows[0];
}

export function palletRoutes({ db, clock, storage }) {
  const r = Router();

  r.post('/packing-lists/:id/pallets', assemblers, async (req, res) => {
    const { version } = versionSchema.parse(req.body);
    await db.tx(async (t) => {
      await startEditing(t, req.params.id, req.user, clock);
      await bumpVersion(t, req.params.id, version);
      await t.query(
        `insert into pallets (packing_list_id, position)
         values ($1, coalesce((select max(position) from pallets where packing_list_id = $1), 0) + 1)`, [req.params.id]);
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  // Pallets or loose cartons: whoever packs decides, while the packing list is still being built.
  r.put('/packing-lists/:id/unit-type', assemblers, async (req, res) => {
    const { version, unitType } = versionSchema.extend({ unitType: z.enum(['pallet', 'carton']) }).parse(req.body);
    await db.tx(async (t) => {
      await startEditing(t, req.params.id, req.user, clock);
      await bumpVersion(t, req.params.id, version);
      await t.query('update packing_lists set unit_type = $2 where id = $1', [req.params.id, unitType]);
      await addEvent(t, req.params.id, 'unit_type_changed', req.user.id, { at: clock.now(), unitType });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  r.delete('/pallets/:palletId', assemblers, async (req, res) => {
    const version = Number(req.query.version);
    if (!Number.isInteger(version)) throw new HttpError(400, 'invalid_input');
    const { packing_list_id: id, position } = await palletOwner(db, req.params.palletId);
    const keys = (await db.query('select storage_key from photos where pallet_id = $1', [req.params.palletId])).rows;
    await db.tx(async (t) => {
      await startEditing(t, id, req.user, clock);
      await bumpVersion(t, id, version);
      await t.query('delete from pallets where id = $1', [req.params.palletId]);
      await t.query('update pallets set position = position - 1 where packing_list_id = $1 and position > $2', [id, position]);
      await addEvent(t, id, 'pallet_deleted', req.user.id, { at: clock.now(), position });
    });
    for (const k of keys) await storage?.remove(k.storage_key).catch(() => {});
    res.json(await loadPackingList(db, id));
  });

  r.put('/pallets/:palletId/items', assemblers, async (req, res) => {
    const body = z.object({ version: z.number().int(), items: z.array(itemSchema).max(30) }).parse(req.body);
    const invalid = body.items.map((it, index) => ({ index, errors: validateItem(it) })).filter((x) => x.errors.length);
    if (invalid.length) throw new HttpError(422, 'invalid_items', { items: invalid });
    const seen = new Set();
    for (const it of body.items) {
      if (seen.has(it.productName)) throw new HttpError(422, 'duplicate_product', { productName: it.productName });
      seen.add(it.productName);
    }
    const { packing_list_id: id } = await palletOwner(db, req.params.palletId);
    await db.tx(async (t) => {
      await startEditing(t, id, req.user, clock);
      await bumpVersion(t, id, body.version);
      await t.query('delete from pallet_items where pallet_id = $1', [req.params.palletId]);
      for (const [i, it] of body.items.entries()) {
        const { rows } = await t.query(
          `insert into pallet_items (pallet_id, product_name, display_name, full_cartons, units_per_carton, position)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [req.params.palletId, it.productName, it.displayName, it.fullCartons, it.unitsPerCarton, i]);
        for (const [k, units] of it.partials.entries()) {
          await t.query('insert into partial_cartons (pallet_item_id, units, position) values ($1, $2, $3)', [rows[0].id, units, k]);
        }
      }
    });
    res.json(await loadPackingList(db, id));
  });

  r.post('/pallets/:palletId/photos', assemblers, upload.single('photo'), async (req, res) => {
    if (!req.file) throw new HttpError(422, 'photo_required');
    const ext = PHOTO_TYPES[req.file.mimetype];
    if (!ext) throw new HttpError(422, 'invalid_photo_type');
    if (!storage) throw new HttpError(503, 'storage_not_configured');
    const { packing_list_id: id, position } = await palletOwner(db, req.params.palletId);
    await requireStatus(db, id, EDITABLE);
    const sha256 = createHash('sha256').update(req.file.buffer).digest('hex');
    const existing = (await db.query('select id, web_url from photos where pallet_id = $1 and sha256 = $2', [req.params.palletId, sha256])).rows[0];
    if (existing) return res.status(200).json({ id: existing.id, webUrl: existing.web_url });
    const count = (await db.query('select count(*)::int as n from photos where pallet_id = $1', [req.params.palletId])).rows[0].n;
    if (count >= MAX_PHOTOS) throw new HttpError(422, 'photo_limit', { max: MAX_PHOTOS });

    const folder = await ensureFolder(db, id);
    const key = `${folder}/photos/pallet-${position}-${sha256.slice(0, 8)}.${ext}`;
    const stored = await storage.put(key, req.file.buffer, req.file.mimetype);
    const photo = await db.tx(async (t) => {
      await startEditing(t, id, req.user, clock);
      await t.query('update packing_lists set version = version + 1 where id = $1', [id]);
      const { rows } = await t.query(
        `insert into photos (pallet_id, storage_key, web_url, sha256, bytes, content_type, uploaded_by)
         values ($1, $2, $3, $4, $5, $6, $7) on conflict (pallet_id, sha256) do nothing returning id, web_url`,
        [req.params.palletId, key, stored.webUrl, sha256, req.file.size, req.file.mimetype, req.user.id]);
      return rows[0];
    });
    if (!photo) {
      const again = (await db.query('select id, web_url from photos where pallet_id = $1 and sha256 = $2', [req.params.palletId, sha256])).rows[0];
      return res.status(200).json({ id: again.id, webUrl: again.web_url });
    }
    res.status(201).json({ id: photo.id, webUrl: photo.web_url });
  });

  r.delete('/photos/:photoId', assemblers, async (req, res) => {
    const { rows } = await db.query(
      'select f.storage_key, p.packing_list_id from photos f join pallets p on p.id = f.pallet_id where f.id = $1', [req.params.photoId]);
    if (!rows[0]) throw new HttpError(404, 'not_found');
    await db.tx(async (t) => {
      await startEditing(t, rows[0].packing_list_id, req.user, clock);
      await t.query('delete from photos where id = $1', [req.params.photoId]);
      await t.query('update packing_lists set version = version + 1 where id = $1', [rows[0].packing_list_id]);
    });
    await storage?.remove(rows[0].storage_key).catch(() => {});
    res.json({ ok: true });
  });

  r.get('/photos/:photoId/file', requireRole('assistant', 'checker', 'manager'), async (req, res) => {
    const { rows } = await db.query('select storage_key, content_type from photos where id = $1', [req.params.photoId]);
    if (!rows[0]) throw new HttpError(404, 'not_found');
    res.type(rows[0].content_type ?? 'image/jpeg').set('Cache-Control', 'private, max-age=86400');
    res.send(await storage.get(rows[0].storage_key));
  });

  r.post('/packing-lists/:id/submit', assemblers, async (req, res) => {
    const { version, acknowledgement } = versionSchema.extend({ acknowledgement: acknowledgementSchema }).parse(req.body);
    const pl = await loadPackingList(db, req.params.id);
    const can = canTransition({ from: pl.status, action: 'submit_for_check', role: req.user.role });
    if (!can.ok) throw new HttpError(can.reason === 'role' ? 403 : 409, can.reason);
    if (pl.pallets.length === 0) throw new HttpError(422, 'no_pallets');
    const empty = pl.pallets.filter((p) => p.items.length === 0).map((p) => p.position);
    if (empty.length) throw new HttpError(422, 'empty_pallets', { pallets: empty });
    const noPhotos = pl.pallets.filter((p) => p.photos.length === 0).map((p) => p.position);
    if (noPhotos.length) throw new HttpError(422, 'missing_photos', { pallets: noPhotos });
    const mismatches = orderMismatches(pl.comparison);
    if (mismatches.length && !acknowledgement) throw new HttpError(422, 'needs_acknowledgement', { products: mismatches });
    const now = clock.now();
    await db.tx(async (t) => {
      await bumpVersion(t, req.params.id, version);
      await t.query("update packing_lists set status = 'checking' where id = $1", [req.params.id]);
      await addEvent(t, req.params.id, 'signed_assembly', req.user.id, { at: now, mismatches, reason: mismatches.length ? acknowledgement.reason : null });
      await addEvent(t, req.params.id, 'submitted_for_check', req.user.id, { at: now });
    });
    res.json(await loadPackingList(db, req.params.id));
  });

  return r;
}

export async function ensureFolder(db, id) {
  const { rows } = await db.query('select storage_folder, customer_name, created_at from packing_lists where id = $1', [id]);
  if (rows[0].storage_folder) return rows[0].storage_folder;
  const orders = (await db.query('select order_number from order_snapshots where packing_list_id = $1 order by order_number', [id])).rows;
  const folder = `PackingLists/${folderName({
    date: melbourneDate(new Date(rows[0].created_at)), customer: rows[0].customer_name, orders: orders.map((o) => o.order_number),
  })}`;
  await db.query('update packing_lists set storage_folder = $2 where id = $1 and storage_folder is null', [id, folder]);
  return (await db.query('select storage_folder from packing_lists where id = $1', [id])).rows[0].storage_folder;
}
