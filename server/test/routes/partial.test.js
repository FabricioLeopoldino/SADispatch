import { makeTestApp } from '../helpers/app.js';
import { createFakeShopify } from '../../src/integrations/shopify.js';
import { createLocalStorage } from '../../src/integrations/storage.js';
import { jpeg } from '../helpers/flow.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Order #50000: 5000 Gift Boxes, sent in two shipments of 2500.
function shopifyWith(fulfilled = 0) {
  return createFakeShopify([{ orderNumber: '50000', company: '', lines: [{ productName: 'Gift Box', quantity: 5000, fulfilledQuantity: fulfilled }] }]);
}
const items = (units) => [{ productName: 'Gift Box', displayName: 'Gift Box', fullCartons: units / 10, unitsPerCarton: 10, partials: [] }];

async function shipAndComplete(t, units, body = {}) {
  const create = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon', ...body });
  const id = create.body.id;
  const get = async () => (await t.manager.get(`/api/packing-lists/${id}`)).body;
  let pl = await get();
  const pallet = await t.assistant.post(`/api/packing-lists/${id}/pallets`).send({ version: pl.version });
  pl = await get();
  const palletId = pallet.body.pallets[0].id;
  await t.assistant.put(`/api/pallets/${palletId}/items`).send({ version: pl.version, items: items(units) });
  await t.assistant.post(`/api/pallets/${palletId}/photos`).attach('photo', jpeg(id), { filename: 'p.jpg', contentType: 'image/jpeg' });
  pl = await get();
  await t.assistant.post(`/api/packing-lists/${id}/submit`).send({ version: pl.version });
  pl = await get();
  await t.checker.put(`/api/packing-lists/${id}/checks`).send({ version: pl.version, checks: pl.pallets[0].items.map((i) => ({ palletItemId: i.id, status: 'ok' })) });
  pl = await get();
  await t.checker.post(`/api/packing-lists/${id}/approve-check`).send({ version: pl.version });
  pl = await get();
  const signed = await t.manager.post(`/api/packing-lists/${id}/sign-final`).send({ version: pl.version });
  return signed;
}

async function setup(fulfilled) {
  const shop = { current: shopifyWith(fulfilled) };
  const storage = createLocalStorage(mkdtempSync(path.join(tmpdir(), 'pl-')));
  const t = await makeTestApp({ shopify: { getOrder: (n) => shop.current.getOrder(n) }, storage });
  t.setFulfilled = (n) => { shop.current = shopifyWith(n); };
  t.manager = await t.as('manager');
  t.assistant = await t.as('assistant');
  t.checker = await t.as('checker');
  return t;
}

test('primeiro envio parcial: falta aparece como "partial" e o PL fica marcado', async () => {
  const t = await setup(0);
  const res = await shipAndComplete(t, 2500, { partial: true });
  expect(res.status).toBe(200);
  expect(res.body.partial).toBe(true);
  expect(res.body.comparison[0]).toMatchObject({ ordered: 5000, shippedBefore: 0, toSend: 5000, packed: 2500, remaining: 2500, status: 'partial' });
});

test('segundo envio desconta o que o SA Dispatch já enviou', async () => {
  const t = await setup(0);
  await shipAndComplete(t, 2500, { partial: true });
  const second = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' });
  expect(second.body.orders[0].lines[0]).toMatchObject({ quantity: 5000, shippedBefore: 2500 });
  expect(second.body.comparison[0]).toMatchObject({ toSend: 2500, packed: 0, status: 'short' });
});

test('se o Shopify também marcou o envio, não conta em dobro (usa o maior)', async () => {
  const t = await setup(0);
  await shipAndComplete(t, 2500, { partial: true });
  t.setFulfilled(2500);
  const second = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' });
  expect(second.body.orders[0].lines[0]).toMatchObject({ shippedBefore: 2500, shopifyFulfilled: 2500, dispatchShipped: 2500 });
  expect(second.body.comparison[0].toSend).toBe(2500);
});

test('envio feito por fora do sistema e marcado no Shopify também é descontado', async () => {
  const t = await setup(2500);
  const res = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' });
  expect(res.body.orders[0].lines[0]).toMatchObject({ shippedBefore: 2500, shopifyFulfilled: 2500, dispatchShipped: 0 });
});

test('packing list reaberto deixa de contar como enviado', async () => {
  const t = await setup(0);
  const first = await shipAndComplete(t, 2500, { partial: true });
  await t.manager.post(`/api/packing-lists/${first.body.id}/reopen`).send({ reason: 'wrong pallet' });
  const second = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' });
  expect(second.body.orders[0].lines[0].shippedBefore).toBe(0);
});

test('manager pode marcar ou desmarcar envio parcial depois de criar', async () => {
  const t = await setup(0);
  const pl = (await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' })).body;
  const res = await t.manager.patch(`/api/packing-lists/${pl.id}`).send({ version: pl.version, partial: true });
  expect(res.body.partial).toBe(true);
});
