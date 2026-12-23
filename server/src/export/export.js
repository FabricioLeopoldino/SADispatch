import { createHash } from 'node:crypto';
import { ZipArchive } from 'archiver';
import { renderPalletsPdf } from '../pdf/pallets.js';
import { renderGeneralPdf } from '../pdf/general.js';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif' };

// Builds the full export of one packing list: data.json, both PDFs, original photos and a manifest.
export async function buildExport(pl, storage) {
  const files = [];
  const photoIndex = [];
  for (const pallet of pl.pallets) {
    let k = 0;
    for (const photo of pallet.photos) {
      k += 1;
      const buf = await storage.get(photo.storageKey);
      if (sha256(buf) !== photo.sha256) throw new Error(`Photo ${photo.id} does not match its checksum`);
      const path = `photos/pallet-${pallet.position}-${k}.${EXT[photo.contentType] ?? 'jpg'}`;
      files.push({ path, buf });
      photoIndex.push({ path, palletPosition: pallet.position, photoId: photo.id, sha256: photo.sha256 });
    }
  }
  let k = 0;
  for (const photo of pl.dispatchPhotos ?? []) {
    k += 1;
    const buf = await storage.get(photo.storageKey);
    if (sha256(buf) !== photo.sha256) throw new Error(`Photo ${photo.id} does not match its checksum`);
    const path = `photos/final-${k}.${EXT[photo.contentType] ?? 'jpg'}`;
    files.push({ path, buf });
    photoIndex.push({ path, finalReview: true, photoId: photo.id, sha256: photo.sha256 });
  }
  files.push({ path: 'pallets.pdf', buf: await renderPalletsPdf(pl) });
  files.push({ path: 'general.pdf', buf: await renderGeneralPdf(pl) });
  const data = { exportFormat: 1, ...pl, photoFiles: photoIndex };
  files.unshift({ path: 'data.json', buf: Buffer.from(JSON.stringify(data, null, 2)) });
  const manifest = files.map((f) => ({ path: f.path, bytes: f.buf.length, sha256: sha256(f.buf) }));
  const zip = await zipBuffer([...files, { path: 'manifest.json', buf: Buffer.from(JSON.stringify(manifest, null, 2)) }]);
  return { zip, sha256: sha256(zip), manifest };
}

function zipBuffer(files) {
  return new Promise((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 6 } });
    const chunks = [];
    archive.on('data', (c) => chunks.push(c));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
    for (const f of files) archive.append(f.buf, { name: f.path, date: new Date('2026-01-01T00:00:00Z') });
    archive.finalize();
  });
}
