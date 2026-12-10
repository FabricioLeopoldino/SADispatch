import { makeFlow } from '../helpers/flow.js';
import * as sr from '../fixtures/stylerunner.js';

test('pallet novo recebe a próxima posição', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  await t.addPallet(pl.id);
  const res = await t.addPallet(pl.id);
  expect(res.status).toBe(200);
  expect(res.body.pallets.map((p) => p.position)).toEqual([1, 2]);
});

test('itens do pallet 3 retornam 28 caixas / 640 unidades', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  const palletId = (await t.addPallet(pl.id)).body.pallets[0].id;
  const res = await t.setItems(pl.id, palletId, sr.pallets[2].items);
  expect(res.status).toBe(200);
  expect(res.body.pallets[0].totals).toEqual({ cartons: 28, units: 640 });
  expect(res.body.pallets[0].items[0].lines).toHaveLength(2);
});

test('fracionada inválida → 422 com a mensagem', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  const palletId = (await t.addPallet(pl.id)).body.pallets[0].id;
  const res = await t.setItems(pl.id, palletId, [{ productName: 'A', displayName: 'A', fullCartons: 1, unitsPerCarton: 12, partials: [12] }]);
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: 'invalid_items', items: [{ index: 0, errors: ['Partial carton must hold fewer units than a full carton'] }] });
});

test('apagar pallet renumera os seguintes', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  await t.addPallet(pl.id); await t.addPallet(pl.id);
  const res3 = await t.addPallet(pl.id);
  const first = res3.body.pallets[0].id;
  const del = await t.assistant.delete(`/api/pallets/${first}?version=${res3.body.version}`);
  expect(del.status).toBe(200);
  expect(del.body.pallets.map((p) => p.position)).toEqual([1, 2]);
});

test('submit sem foto em um pallet → 422 com o número do pallet', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  const a = (await t.addPallet(pl.id)).body.pallets[0].id;
  await t.setItems(pl.id, a, sr.pallets[0].items);
  await t.photo(a);
  const b = (await t.addPallet(pl.id)).body.pallets[1].id;
  await t.setItems(pl.id, b, sr.pallets[1].items);
  const res = await t.submit(pl.id);
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: 'missing_photos', pallets: [2] });
});

test('submit com pallet vazio → 422 empty_pallets', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  const a = (await t.addPallet(pl.id)).body.pallets[0].id;
  await t.photo(a);
  const res = await t.submit(pl.id);
  expect(res.body).toEqual({ error: 'empty_pallets', pallets: [1] });
});

test('submit sem pallets → 422 no_pallets', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  expect((await t.submit(pl.id)).body).toEqual({ error: 'no_pallets' });
});

test('submit ok grava signed_assembly com nome e horário e vai para checking', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  await t.buildStylerunner(pl.id);
  const res = await t.submit(pl.id);
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('checking');
  expect(res.body.totals).toEqual({ cartons: 152, units: 3230, palletCount: 6 });
  expect(res.body.signatures.assembly).toMatchObject({ name: 'Jack', at: '2026-12-09T23:00:00.000Z' });
});

test('editar fora de assembling → 409 wrong_status', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  const built = await t.buildStylerunner(pl.id);
  await t.submit(pl.id);
  const res = await t.setItems(pl.id, built.pallets[0].id, sr.pallets[0].items);
  expect(res.status).toBe(409);
  expect(res.body.error).toBe('wrong_status');
});

test('checker não monta pallet → 403', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  expect((await t.addPallet(pl.id, t.checker)).status).toBe(403);
});
