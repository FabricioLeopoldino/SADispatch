// Thin fetch wrapper. Errors carry the server's { error, ... } body.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? `HTTP ${status}`);
    this.status = status;
    this.body = body ?? {};
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function request(method, path, body, { raw = false } = {}) {
  const init = { method, credentials: 'include', headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path, init);
  if (raw && res.ok) return res;
  const data = (res.headers.get('content-type') ?? '').includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/auth/login') onUnauthorized();
    throw new ApiError(res.status, data);
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b ?? {}),
  put: (p, b) => request('PUT', p, b),
  patch: (p, b) => request('PATCH', p, b),
  del: (p) => request('DELETE', p),
};

// Human sentence for a server error, in the app's voice.
const STATUS = { assembling: 'Packing', checking: 'Waiting for check', rejected: 'Sent back for fixes', final_review: 'Waiting for review' };

export function describeError(err) {
  const b = err?.body ?? {};
  switch (b.error) {
    case 'stale': return 'Someone else updated this. Reloaded the latest version.';
    case 'order_not_found': return `Order #${b.orderNumber} not found in Shopify`;
    case 'invalid_order_number': return 'Order numbers are digits only, for example 38024';
    case 'shopify_auth':
    case 'shopify_unavailable': return 'Shopify is not answering. Try again in a minute.';
    case 'missing_photos': return `Add at least one photo to pallet ${b.pallets.join(', ')}`;
    case 'empty_pallets': return `Pallet ${b.pallets.join(', ')} has no products`;
    case 'no_pallets': return 'Add at least one pallet';
    case 'photo_limit': return 'This pallet already has 5 photos';
    case 'dispatch_photo_limit': return 'The final review already has 2 photos. Remove one to take it again.';
    case 'missing_dispatch_photos': return `Take ${b.needed - b.have} more photo${b.needed - b.have === 1 ? '' : 's'} before signing`;
    case 'not_dispatched': return 'Finish the final review (2 photos) first';
    case 'already_dispatched': return 'The final review is already signed';
    case 'not_reviewed': return 'Sign the review first';
    case 'invalid_photo_type': return 'Photos must be JPEG, PNG or HEIC';
    case 'separation_rule': return 'You built these pallets, so someone else has to check them';
    case 'incomplete': return `${b.remaining} line(s) still need a check`;
    case 'has_errors': return 'Some lines are marked wrong. Send it back instead.';
    case 'no_errors': return 'Mark at least one line as wrong to send it back';
    case 'comment_required': return 'Say what is wrong on each line marked wrong';
    case 'teams_failed': return 'Teams did not accept the message. Try again.';
    case 'teams_not_configured': return 'Teams is not set up yet';
    case 'checksum_mismatch': return 'The downloaded file does not match. Download it again.';
    case 'not_exported': return 'Download and verify the export first';
    case 'needs_acknowledgement': return 'This does not match the order. Tick the box and say why before signing.';
    case 'duplicate': return 'Someone already has that name';
    case 'duplicate_product': return `${b.productName} is already on this pallet. Change its cartons instead of adding it again.`;
    case 'order_in_progress': return `Order #${b.orderNumber} already has a packing list in progress (${STATUS[b.status] ?? b.status}). Finish it or delete it first.`;
    case 'completed': return 'A completed packing list cannot be deleted';
    case 'balance_open': return `Order ${b.orders.join(', ')} still has units to follow. Finish or close the balance first.`;
    case 'wrong_status': return 'This packing list moved to another step. Reloaded.';
    case 'forbidden': return 'Your role cannot do this';
    case 'invalid_items': return b.items.map((i) => i.errors.join('. ')).join(' · ');
    default: return err?.status ? `Something went wrong (${b.error ?? err.status})` : 'No connection. Check the Wi-Fi and try again.';
  }
}
