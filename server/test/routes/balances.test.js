import { setupShipments, shipAndComplete } from '../helpers/shipments.js';

test('pedido com envio parcial concluído aparece em "balance to follow" com o que falta', async () => {
  const t = await setupShipments();
  const first = await shipAndComplete(t, 2500, { partial: true, shipTo: { company: 'Sherridon DC', city: 'Truganina' } });
  const res = await t.manager.get('/api/balances');
  expect(res.status).toBe(200);
  expect(res.body).toHaveLength(1);
  expect(res.body[0]).toMatchObject({
    orderNumber: '50000', customerName: 'Sherridon', ordered: 5000, toFollow: 2500, shipments: 1,
    lastPackingListId: first.body.id, orderDate: '2026-12-01T00:00:00Z', inProgress: null,
    shipTo: { company: 'Sherridon DC', city: 'Truganina' },
    lines: [{ productName: 'Gift Box', ordered: 5000, sent: 2500, toFollow: 2500 }],
  });
  expect(res.body[0].lastShipmentAt).toBeTruthy();
});

test('sai da lista quando o último envio completa o pedido', async () => {
  const t = await setupShipments();
  await shipAndComplete(t, 2500, { partial: true });
  await shipAndComplete(t, 2500);
  expect((await t.manager.get('/api/balances')).body).toEqual([]);
});

test('packing list concluído sem envio parcial não entra na lista, mesmo com falta', async () => {
  const t = await setupShipments();
  await shipAndComplete(t, 2500);
  expect((await t.manager.get('/api/balances')).body).toEqual([]);
});

test('mostra quando o próximo envio já está em andamento', async () => {
  const t = await setupShipments();
  await shipAndComplete(t, 2500, { partial: true });
  const next = await t.manager.post('/api/packing-lists').send({ orderNumbers: ['50000'], customerName: 'Sherridon', partial: true });
  const [b] = (await t.manager.get('/api/balances')).body;
  expect(b.inProgress).toEqual({ id: next.body.id, status: 'assembling' });
});

test('com refresh=1 usa o Shopify ao vivo (pedido editado ou envio marcado lá)', async () => {
  const t = await setupShipments();
  await shipAndComplete(t, 2500, { partial: true });
  t.setShopify(0, 3000);
  const [edited] = (await t.manager.get('/api/balances?refresh=1')).body;
  expect(edited).toMatchObject({ ordered: 3000, toFollow: 500, checkedWithShopify: true });
  t.setShopify(3000, 3000);
  expect((await t.manager.get('/api/balances?refresh=1')).body).toEqual([]);
});

test('se o Shopify não acha o pedido (ex.: mais de 60 dias), mantém o último número conhecido e avisa', async () => {
  const t = await setupShipments();
  await shipAndComplete(t, 2500, { partial: true });
  t.orderGoneFromShopify();
  const res = await t.manager.get('/api/balances?refresh=1');
  expect(res.body[0]).toMatchObject({ toFollow: 2500, checkedWithShopify: false });
});

test('manager fecha o saldo com motivo; some da lista e fica no histórico do packing list', async () => {
  const t = await setupShipments();
  const first = await shipAndComplete(t, 2500, { partial: true });
  expect((await t.manager.post('/api/balances/50000/close').send({ reason: '' })).status).toBe(400);
  const res = await t.manager.post('/api/balances/50000/close').send({ reason: 'Customer cancelled the rest' });
  expect(res.status).toBe(204);
  expect((await t.manager.get('/api/balances')).body).toEqual([]);
  const pl = (await t.manager.get(`/api/packing-lists/${first.body.id}`)).body;
  expect(pl.events.at(-1)).toMatchObject({ type: 'balance_closed', data: { orderNumber: '50000', reason: 'Customer cancelled the rest' } });
});

test('só manager e admin veem e fecham saldos', async () => {
  const t = await setupShipments();
  expect((await t.assistant.get('/api/balances')).status).toBe(403);
  expect((await t.checker.post('/api/balances/50000/close').send({ reason: 'x' })).status).toBe(403);
});

test('packing list mostra os outros envios do mesmo pedido (Shipment 1 of 2)', async () => {
  const t = await setupShipments();
  const first = await shipAndComplete(t, 2500, { partial: true });
  const second = await shipAndComplete(t, 2500);
  const pl = (await t.manager.get(`/api/packing-lists/${second.body.id}`)).body;
  expect(pl.shipmentsOfOrder.map((s) => s.id)).toEqual([first.body.id, second.body.id]);
  expect(pl.shipmentsOfOrder[1]).toMatchObject({ number: 2, current: true });
});
