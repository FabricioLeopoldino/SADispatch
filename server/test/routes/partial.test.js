import { setupShipments as setup, shipAndComplete } from '../helpers/shipments.js';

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

test('packing list reaberto volta a estar em andamento: deixa de contar como enviado e segura o pedido', async () => {
  const t = await setup(0);
  const first = await shipAndComplete(t, 2500, { partial: true });
  await t.manager.post(`/api/packing-lists/${first.body.id}/reopen`).send({ reason: 'wrong pallet' });
  expect((await t.manager.get('/api/balances')).body).toEqual([]);
  const second = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' });
  expect(second.status).toBe(409);
  expect(second.body).toMatchObject({ error: 'order_in_progress', packingListId: first.body.id });
});

test('manager pode marcar ou desmarcar envio parcial depois de criar', async () => {
  const t = await setup(0);
  const pl = (await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon' })).body;
  const res = await t.manager.patch(`/api/packing-lists/${pl.id}`).send({ version: pl.version, partial: true });
  expect(res.body.partial).toBe(true);
});
