import { readFileSync } from 'node:fs';
import { createShopify, normalizeOrderNumber, InvalidOrderNumber, ShopifyAuthError } from '../../src/integrations/shopify.js';

const recorded = JSON.parse(readFileSync(new URL('../fixtures/shopify-38024.json', import.meta.url)));
const fetchReturning = (status, body) => vi.fn().mockResolvedValue({
  ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body),
});

test.each(['#38024', '38024', ' 38024 ', '# 38024'])('%s normaliza para 38024', (input) => {
  expect(normalizeOrderNumber(input)).toBe('38024');
});

test.each(['abc', '', '38-024'])('%s lança InvalidOrderNumber', (input) => {
  expect(() => normalizeOrderNumber(input)).toThrow(InvalidOrderNumber);
});

test('getOrder mapeia a resposta do #38024', async () => {
  const fetch = fetchReturning(200, recorded);
  const shopify = createShopify({ shop: 'scentaustralia.myshopify.com', token: 't', fetch });
  const o = await shopify.getOrder('#38024');
  expect(o.orderNumber).toBe('38024');
  expect(o.lines).toHaveLength(4);
  expect(o.lines[0]).toEqual({ productName: 'Stylerunner Bespoke Reed Diffuser (200ml)', quantity: 1000 });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://scentaustralia.myshopify.com/admin/api/2025-10/graphql.json');
  expect(init.headers['X-Shopify-Access-Token']).toBe('t');
  expect(JSON.parse(init.body).variables.q).toBe('name:#38024');
});

test('pedido inexistente retorna null', async () => {
  const shopify = createShopify({ shop: 's', token: 't', fetch: fetchReturning(200, { data: { orders: { nodes: [] } } }) });
  expect(await shopify.getOrder('99999')).toBeNull();
});

test('ignora pedido com número parecido mas diferente', async () => {
  const other = structuredClone(recorded);
  other.data.orders.nodes[0].name = '#380240';
  const shopify = createShopify({ shop: 's', token: 't', fetch: fetchReturning(200, other) });
  expect(await shopify.getOrder('38024')).toBeNull();
});

test('HTTP 401 vira ShopifyAuthError', async () => {
  const shopify = createShopify({ shop: 's', token: 'bad', fetch: fetchReturning(401, { errors: 'Invalid API key' }) });
  await expect(shopify.getOrder('38024')).rejects.toBeInstanceOf(ShopifyAuthError);
});

test('módulo não contém mutation', () => {
  const src = readFileSync(new URL('../../src/integrations/shopify.js', import.meta.url), 'utf8');
  expect(src.toLowerCase()).not.toContain('mutation');
});

test('client credentials: troca ID/secret por token, reaproveita e renova perto de expirar', async () => {
  let now = 0;
  const calls = [];
  const fetch = vi.fn(async (url, init) => {
    calls.push([url, init]);
    if (url.endsWith('/admin/oauth/access_token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: `tok${calls.length}`, scope: 'read_orders', expires_in: 86399 }) };
    }
    return { ok: true, status: 200, json: async () => recorded };
  });
  const shopify = createShopify({ shop: 'scent.myshopify.com', clientId: 'cid', clientSecret: 'sec', fetch, now: () => now });
  await shopify.getOrder('38024');
  await shopify.getOrder('38024');
  const tokenCalls = calls.filter(([u]) => u.endsWith('/admin/oauth/access_token'));
  expect(tokenCalls).toHaveLength(1);
  const [url, init] = tokenCalls[0];
  expect(url).toBe('https://scent.myshopify.com/admin/oauth/access_token');
  expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
  expect(String(init.body)).toBe('grant_type=client_credentials&client_id=cid&client_secret=sec');
  expect(calls[1][1].headers['X-Shopify-Access-Token']).toBe('tok1');
  now = 86000 * 1000; // within 10 minutes of expiry
  await shopify.getOrder('38024');
  expect(calls.filter(([u]) => u.endsWith('/admin/oauth/access_token'))).toHaveLength(2);
});

test('client credentials com erro vira ShopifyAuthError', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'shop_not_permitted' }), text: async () => 'shop_not_permitted' });
  const shopify = createShopify({ shop: 's.myshopify.com', clientId: 'c', clientSecret: 'x', fetch });
  await expect(shopify.getOrder('38024')).rejects.toBeInstanceOf(ShopifyAuthError);
});

test('consulta pede só produtos — nenhum dado protegido do cliente', async () => {
  const fetch = fetchReturning(200, recorded);
  const shopify = createShopify({ shop: 's', token: 't', fetch });
  const o = await shopify.getOrder('38024');
  const query = JSON.parse(fetch.mock.calls[0][1].body).query;
  for (const field of ['shippingAddress', 'billingAddress', 'customer', 'email', 'phone']) {
    expect(query).not.toContain(field);
  }
  expect(o.company).toBe('');
  expect(o.shipTo).toEqual({});
  expect(o.lines).toHaveLength(4);
});

test('pedido editado usa a quantidade atual (currentQuantity) e ignora itens removidos', async () => {
  const edited = { data: { orders: { nodes: [{ name: '#40032', createdAt: '2026-12-10T03:44:18Z', lineItems: { nodes: [
    { name: 'Sherridon Homes Settlement Gift Box', quantity: 100, currentQuantity: 40 },
    { name: 'Removed Candle', quantity: 12, currentQuantity: 0 },
  ] } }] } } };
  const fetch = fetchReturning(200, edited);
  const shopify = createShopify({ shop: 's', token: 't', fetch });
  const o = await shopify.getOrder('40032');
  expect(o.lines).toEqual([{ productName: 'Sherridon Homes Settlement Gift Box', quantity: 40 }]);
  expect(JSON.parse(fetch.mock.calls[0][1].body).query).toContain('currentQuantity');
});

test('lê quanto o Shopify já marcou como enviado (fulfilled) em cada item', async () => {
  const body = { data: { orders: { nodes: [{ name: '#40033', createdAt: '2026-12-10T03:44:18Z', lineItems: { nodes: [
    { name: 'Gift Box', quantity: 5000, currentQuantity: 5000, unfulfilledQuantity: 2500 },
  ] } }] } } };
  const fetch = fetchReturning(200, body);
  const o = await createShopify({ shop: 's', token: 't', fetch }).getOrder('40033');
  expect(o.lines).toEqual([{ productName: 'Gift Box', quantity: 5000, fulfilledQuantity: 2500 }]);
  expect(JSON.parse(fetch.mock.calls[0][1].body).query).toContain('unfulfilledQuantity');
});
