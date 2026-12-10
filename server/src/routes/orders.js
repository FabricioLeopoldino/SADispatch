import { Router } from 'express';
import { requireRole } from '../auth/session.js';
import { HttpError } from '../http.js';
import { normalizeOrderNumber, InvalidOrderNumber, ShopifyAuthError } from '../integrations/shopify.js';

// Lets the manager preview a Shopify order (customer, address, lines) before creating a packing list.
export function orderRoutes({ shopify }) {
  const r = Router();
  r.get('/:number', requireRole('manager'), async (req, res) => {
    if (!shopify) throw new HttpError(503, 'shopify_not_configured');
    let number;
    try {
      number = normalizeOrderNumber(req.params.number);
    } catch (err) {
      if (err instanceof InvalidOrderNumber) throw new HttpError(422, 'invalid_order_number');
      throw err;
    }
    let order;
    try {
      order = await shopify.getOrder(number);
    } catch (err) {
      if (err instanceof ShopifyAuthError) throw new HttpError(502, 'shopify_auth');
      throw new HttpError(502, 'shopify_unavailable', { message: err.message });
    }
    if (!order) throw new HttpError(404, 'order_not_found', { orderNumber: number });
    const { raw, ...rest } = order;
    res.json(rest);
  });
  return r;
}
