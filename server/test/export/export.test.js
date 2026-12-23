import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { makeFinalReview, finishDispatch } from '../helpers/flow.js';
import { grandTotals } from '../../src/domain/calc.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');

async function completed() {
  const t = await makeFinalReview();
  const cur = await t.get(t.pl.id);
  await t.manager.post(`/api/packing-lists/${t.pl.id}/sign-final`).send({ version: cur.version });
  await finishDispatch(t, t.pl.id);
  t.download = async () => {
    const res = await t.manager.get(`/api/packing-lists/${t.pl.id}/export`).buffer(true).parse((r, cb) => {
      const chunks = []; r.on('data', (c) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    return res;
  };
  return t;
}

test('ZIP tem manifest com cada arquivo e os sha256 batem', async () => {
  const t = await completed();
  const res = await t.download();
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toBe('application/zip');
  expect(res.headers['x-export-sha256']).toBe(sha(res.body));
  const zip = new AdmZip(res.body);
  const manifest = JSON.parse(zip.readAsText('manifest.json'));
  const paths = manifest.map((m) => m.path);
  expect(paths).toEqual(expect.arrayContaining(['data.json', 'pallets.pdf', 'general.pdf']));
  expect(paths.filter((p) => p.startsWith('photos/pallet-'))).toHaveLength(6);
  expect(paths.filter((p) => p.startsWith('photos/final-'))).toEqual(['photos/final-1.jpg', 'photos/final-2.jpg']);
  for (const m of manifest) {
    const buf = zip.readFile(m.path);
    expect(buf.length).toBe(m.bytes);
    expect(sha(buf)).toBe(m.sha256);
  }
});

test('data.json reconstrói os totais 152/3230', async () => {
  const t = await completed();
  const zip = new AdmZip((await t.download()).body);
  const data = JSON.parse(zip.readAsText('data.json'));
  expect(grandTotals(data.pallets)).toEqual({ cartons: 152, units: 3230, palletCount: 6 });
  expect(data.orders).toHaveLength(3);
  expect(data.events.map((e) => e.type)).toEqual(expect.arrayContaining(['signed_assembly', 'signed_check', 'signed_final']));
});

test('verify com sha256 errado → 422 e delete continua bloqueado', async () => {
  const t = await completed();
  await t.download();
  const bad = await t.manager.post(`/api/packing-lists/${t.pl.id}/export/verify`).send({ sha256: 'a'.repeat(64) });
  expect(bad.status).toBe(422);
  expect(bad.body.error).toBe('checksum_mismatch');
  expect((await t.manager.delete(`/api/packing-lists/${t.pl.id}/data`)).status).toBe(409);
});

test('delete antes de exportar → 409 not_exported', async () => {
  const t = await completed();
  const res = await t.manager.delete(`/api/packing-lists/${t.pl.id}/data`);
  expect(res.status).toBe(409);
  expect(res.body.error).toBe('not_exported');
});

test('verify ok libera o delete; depois o history mostra purged=true com os pedidos', async () => {
  const t = await completed();
  const res = await t.download();
  const ok = await t.manager.post(`/api/packing-lists/${t.pl.id}/export/verify`).send({ sha256: sha(res.body) });
  expect(ok.status).toBe(200);
  expect(ok.body.exportedAt).toEqual(expect.any(String));
  const del = await t.manager.delete(`/api/packing-lists/${t.pl.id}/data`);
  expect(del.status).toBe(200);
  const after = await t.get(t.pl.id);
  expect(after.purgedAt).toEqual(expect.any(String));
  expect(after.pallets).toEqual([]);
  expect(after.events.at(-1).type).toBe('purged');
  const hist = (await t.manager.get('/api/history?q=38024')).body;
  expect(hist[0]).toMatchObject({ purged: true, orderNumbers: ['38020', '38021', '38024'], palletCount: 6 });
});

test('export de packing list não finalizado → 409', async () => {
  const t = await makeFinalReview();
  expect((await t.manager.get(`/api/packing-lists/${t.pl.id}/export`)).status).toBe(409);
});

test('checker não exporta → 403', async () => {
  const t = await completed();
  expect((await t.checker.get(`/api/packing-lists/${t.pl.id}/export`)).status).toBe(403);
});
