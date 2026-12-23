import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeTestApp } from './app.js';
import { jpeg, finishDispatch } from './flow.js';
import { createFakeShopify } from '../../src/integrations/shopify.js';
import { createLocalStorage } from '../../src/integrations/storage.js';

// Order #50000: 5000 Gift Boxes, usually sent in two shipments of 2500.
export function shopifyWith(fulfilled = 0, quantity = 5000) {
  return createFakeShopify([{
    orderNumber: '50000', company: '', raw: { createdAt: '2026-12-01T00:00:00Z' },
    lines: [{ productName: 'Gift Box', quantity, fulfilledQuantity: fulfilled }],
  }]);
}

export const giftBoxes = (units) => [{ productName: 'Gift Box', displayName: 'Gift Box', fullCartons: units / 10, unitsPerCarton: 10, partials: [] }];

export async function setupShipments(fulfilled = 0) {
  const shop = { current: shopifyWith(fulfilled) };
  const storage = createLocalStorage(mkdtempSync(path.join(tmpdir(), 'pl-')));
  const t = await makeTestApp({ shopify: { getOrder: (n) => shop.current.getOrder(n) }, storage });
  t.setShopify = (fulfilledNow, quantity) => { shop.current = shopifyWith(fulfilledNow, quantity); };
  t.setFulfilled = (n) => t.setShopify(n);
  t.orderGoneFromShopify = () => { shop.current = createFakeShopify([]); };
  t.manager = await t.as('manager');
  t.assistant = await t.as('assistant');
  t.checker = await t.as('checker');
  return t;
}

// Creates a packing list for #50000, packs `units` Gift Boxes on one pallet and takes it through check and final sign-off.
export async function shipAndComplete(t, units, { reason, ...body } = {}) {
  const acknowledgement = reason ? { reason } : undefined;
  const create = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon', ...body });
  const id = create.body.id;
  const get = async () => (await t.manager.get(`/api/packing-lists/${id}`)).body;
  let pl = await get();
  const pallet = await t.assistant.post(`/api/packing-lists/${id}/pallets`).send({ version: pl.version });
  pl = await get();
  const palletId = pallet.body.pallets[0].id;
  await t.assistant.put(`/api/pallets/${palletId}/items`).send({ version: pl.version, items: giftBoxes(units) });
  await t.assistant.post(`/api/pallets/${palletId}/photos`).attach('photo', jpeg(id), { filename: 'p.jpg', contentType: 'image/jpeg' });
  pl = await get();
  await t.assistant.post(`/api/packing-lists/${id}/submit`).send({ version: pl.version, acknowledgement });
  pl = await get();
  await t.checker.put(`/api/packing-lists/${id}/checks`).send({ version: pl.version, checks: pl.pallets[0].items.map((i) => ({ palletItemId: i.id, status: 'ok' })) });
  pl = await get();
  await t.checker.post(`/api/packing-lists/${id}/approve-check`).send({ version: pl.version });
  pl = await get();
  const signed = await t.manager.post(`/api/packing-lists/${id}/sign-final`).send({ version: pl.version, acknowledgement });
  if (signed.status === 200) await finishDispatch(t, id);
  return signed;
}
