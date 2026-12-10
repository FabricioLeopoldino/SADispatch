import { makeFlow } from '../helpers/flow.js';

test('manager vê o pedido antes de criar', async () => {
  const t = await makeFlow();
  const res = await t.manager.get('/api/orders/%2338024');
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ orderNumber: '38024', company: 'STYLERUNNER DC' });
  expect(res.body.lines).toHaveLength(4);
  expect(res.body.raw).toBeUndefined();
});

test('pedido inexistente → 404 order_not_found', async () => {
  const t = await makeFlow();
  const res = await t.manager.get('/api/orders/99999');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'order_not_found', orderNumber: '99999' });
});

test('número inválido → 422', async () => {
  const t = await makeFlow();
  expect((await t.manager.get('/api/orders/abc')).status).toBe(422);
});

test('assistant não consulta → 403', async () => {
  const t = await makeFlow();
  expect((await t.assistant.get('/api/orders/38024')).status).toBe(403);
});
