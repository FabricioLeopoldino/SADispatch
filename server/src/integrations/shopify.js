// Read-only Shopify access. Only `read_orders` is ever granted; this module must never write.
// It reads products and quantities only — no names, addresses, emails or phones (protected
// customer data). The delivery address is typed by the manager in the app.
export const API_VERSION = '2025-10';

export class InvalidOrderNumber extends Error {}
export class ShopifyAuthError extends Error {}
export class ShopifyError extends Error {}

export function normalizeOrderNumber(input) {
  const cleaned = String(input ?? '').replace(/[#\s]/g, '');
  if (!/^\d+$/.test(cleaned)) throw new InvalidOrderNumber(`Invalid order number: ${input}`);
  return cleaned;
}

const ORDER_QUERY = `query FindOrder($q: String!) {
  orders(first: 5, query: $q) {
    nodes {
      name
      createdAt
      lineItems(first: 100) { nodes { name quantity currentQuantity unfulfilledQuantity } }
    }
  }
}`;

// Apps created in the Dev Dashboard (since 1 Jan 2026) exchange a client ID/secret for a ~24 h token.
// A legacy admin-created app gives a fixed `token` instead. Either works.
function tokenProvider({ shop, token, clientId, clientSecret, fetch, now }) {
  if (token) return async () => token;
  let cached = null;
  return async () => {
    if (cached && now() < cached.refreshAt) return cached.token;
    const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }).toString(),
    });
    if (!res.ok) throw new ShopifyAuthError(`Shopify token request failed (HTTP ${res.status})`);
    const body = await res.json();
    // Refresh 10 minutes before it expires.
    cached = { token: body.access_token, refreshAt: now() + (body.expires_in - 600) * 1000 };
    return cached.token;
  };
}

export function createShopify({ shop, token, clientId, clientSecret, fetch = globalThis.fetch, now = Date.now }) {
  const url = `https://${shop}/admin/api/${API_VERSION}/graphql.json`;
  const getToken = tokenProvider({ shop, token, clientId, clientSecret, fetch, now });

  async function getOrder(input) {
    const number = normalizeOrderNumber(input);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await getToken() },
      body: JSON.stringify({ query: ORDER_QUERY, variables: { q: `name:#${number}` } }),
    });
    if (res.status === 401 || res.status === 403) throw new ShopifyAuthError('Shopify rejected the access token');
    if (!res.ok) throw new ShopifyError(`Shopify returned HTTP ${res.status}`);
    const body = await res.json();
    if (body.errors) throw new ShopifyError(`Shopify error: ${JSON.stringify(body.errors).slice(0, 200)}`);
    const node = body.data?.orders?.nodes?.find((n) => n.name === `#${number}`);
    return node ? toSnapshot(number, node) : null;
  }

  return { getOrder };
}

function toSnapshot(orderNumber, node) {
  return {
    orderNumber,
    company: '',
    shipTo: {},
    // currentQuantity reflects order edits (items removed or reduced after the order was placed).
    lines: node.lineItems.nodes
      .map((l) => {
        const quantity = l.currentQuantity ?? l.quantity;
        const line = { productName: l.name, quantity };
        // Units Shopify already marks as fulfilled (shipped), e.g. the first half of a split order.
        if (typeof l.unfulfilledQuantity === 'number') line.fulfilledQuantity = Math.max(0, quantity - l.unfulfilledQuantity);
        return line;
      })
      .filter((l) => l.quantity > 0),
    raw: node,
  };
}

// In-memory stand-in for dev and tests.
export function createFakeShopify(orders = []) {
  const byNumber = new Map(orders.map((o) => [o.orderNumber, o]));
  return {
    async getOrder(input) {
      const number = normalizeOrderNumber(input);
      const o = byNumber.get(number);
      return o ? structuredClone({ shipTo: {}, raw: {}, ...o }) : null;
    },
  };
}
