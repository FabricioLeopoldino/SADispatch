import { makeTestApp } from '../helpers/app.js';
import { createFakeShopify } from '../../src/integrations/shopify.js';
import * as sr from '../fixtures/stylerunner.js';

const shopify = () => createFakeShopify(sr.orders.map((o) => ({ ...o, shipTo: sr.shipTo })));

async function setup() {
  const t = await makeTestApp({ shopify: shopify() });
  t.manager = await t.as('manager');
  return t;
}

const create = (agent, body = {}) => agent.post('/api/packing-lists').send({
  orderNumbers: ['#38020', '38021'], poNumbers: ['2275708', '2276085'], freightCarrier: 'TFM EXPRESS',
  shipDate: '2026-11-19', notes: '', ...body,
});

test('cria com #38020 e #38021 e salva 2 snapshots', async () => {
  const { manager, db } = await setup();
  const res = await create(manager);
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({
    status: 'assembling', customerName: 'Stylerunner DC', orderNumbers: ['38020', '38021'],
    poNumbers: ['2275708', '2276085'], freightCarrier: 'TFM EXPRESS', shipDate: '2026-11-19', version: 1,
  });
  expect(res.body.shipTo).toMatchObject({ address1: '35 Yarrunga Street' });
  expect(res.body.orders).toHaveLength(2);
  expect(res.body.orders[0].lines).toHaveLength(3);
  const { rows } = await db.query('select count(*)::int as n from order_snapshots');
  expect(rows[0].n).toBe(2);
});

test('número repetido conta uma vez só', async () => {
  const { manager } = await setup();
  const res = await create(manager, { orderNumbers: ['38020', '#38020'] });
  expect(res.body.orderNumbers).toEqual(['38020']);
});

test('nome do cliente informado substitui o do Shopify', async () => {
  const { manager } = await setup();
  const res = await create(manager, { customerName: 'Stylerunner' });
  expect(res.body.customerName).toBe('Stylerunner');
});

test('pedido faltando → 422 e nada criado', async () => {
  const { manager, db } = await setup();
  const res = await create(manager, { orderNumbers: ['38020', '99999'] });
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: 'order_not_found', orderNumber: '99999' });
  const { rows } = await db.query('select count(*)::int as n from packing_lists');
  expect(rows[0].n).toBe(0);
});

test('número inválido → 422 invalid_order_number', async () => {
  const { manager } = await setup();
  const res = await create(manager, { orderNumbers: ['abc'] });
  expect(res.status).toBe(422);
  expect(res.body.error).toBe('invalid_order_number');
});

test('assistant não cria → 403', async () => {
  const t = await setup();
  const a = await t.as('assistant');
  expect((await create(a)).status).toBe(403);
});

test('PATCH com versão velha → 409 e não altera', async () => {
  const { manager } = await setup();
  const pl = (await create(manager)).body;
  const ok = await manager.patch(`/api/packing-lists/${pl.id}`).send({ version: 1, freightCarrier: 'StarTrack' });
  expect(ok.status).toBe(200);
  expect(ok.body).toMatchObject({ freightCarrier: 'StarTrack', version: 2 });
  const stale = await manager.patch(`/api/packing-lists/${pl.id}`).send({ version: 1, freightCarrier: 'X' });
  expect(stale.status).toBe(409);
  expect(stale.body).toEqual({ error: 'stale', currentVersion: 2 });
});

test('adiciona e remove pedido em assembling', async () => {
  const { manager } = await setup();
  const pl = (await create(manager, { orderNumbers: ['38020'] })).body;
  const added = await manager.post(`/api/packing-lists/${pl.id}/orders`).send({ version: 1, orderNumber: '38024' });
  expect(added.status).toBe(200);
  expect(added.body.orderNumbers).toEqual(['38020', '38024']);
  const removed = await manager.delete(`/api/packing-lists/${pl.id}/orders/38024?version=2`);
  expect(removed.body.orderNumbers).toEqual(['38020']);
});

test('lista por status e GET por id', async () => {
  const { manager } = await setup();
  const pl = (await create(manager)).body;
  const list = await manager.get('/api/packing-lists?status=assembling');
  expect(list.body).toHaveLength(1);
  expect(list.body[0]).toMatchObject({ id: pl.id, customerName: 'Stylerunner DC', orderNumbers: ['38020', '38021'], palletCount: 0 });
  expect((await manager.get(`/api/packing-lists/${pl.id}`)).body.id).toBe(pl.id);
  expect((await manager.get('/api/packing-lists/00000000-0000-0000-0000-000000000000')).status).toBe(404);
});

test('evento created registrado com o nome da manager', async () => {
  const { manager } = await setup();
  const pl = (await create(manager)).body;
  expect(pl.events[0]).toMatchObject({ type: 'created', userName: 'Pamela' });
});

test('PO por pedido: orderPos salvo e poNumbers inclui os valores', async () => {
  const { manager } = await setup();
  const res = await create(manager, { poNumbers: [], orderPos: { '#38020': '2275708', 38021: '2276085' } });
  expect(res.status).toBe(201);
  expect(res.body.orderPos).toEqual({ 38020: '2275708', 38021: '2276085' });
  expect(res.body.poNumbers).toEqual(['2275708', '2276085']);
});

test('endereço digitado pelo manager é salvo no packing list', async () => {
  const t = await makeTestApp({ shopify: createFakeShopify(sr.orders) });
  const manager = await t.as('manager');
  const shipTo = { company: 'STYLERUNNER DC', address1: '35 Yarrunga Street', city: 'Prestons', province: 'NSW', zip: '2170' };
  const res = await create(manager, { customerName: 'Stylerunner', shipTo });
  expect(res.status).toBe(201);
  expect(res.body.shipTo).toMatchObject(shipTo);
});
