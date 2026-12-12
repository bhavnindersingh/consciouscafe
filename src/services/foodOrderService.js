/**
 * Food orders paid online — data access.
 *
 *   getOrderingState() → website_ordering_state() (anon, no PII): is online
 *     ordering on, and open right now? null when the function isn't deployed
 *     yet or can't be read — checkout then keeps the WhatsApp path.
 *   placeOrder()       → Mise OS website-order-book: hold the order, start a
 *     Razorpay payment (a payment link; redirectUrl is its page).
 *   getOrderStatus()   → Mise OS website-order-status: what became of it.
 *
 * Pages never call fetch or supabase themselves — everything is here.
 */
import { supabase } from './supabase/supabaseClient';
import { FUNCTIONS_URL } from '../constants/wellness';

/** A refusal or failure from an order function; `word` is its `error`, `body` the rest of its answer. */
export class OrderError extends Error {
  constructor(word, status, body) {
    super(word || `HTTP ${status}`);
    this.name = 'OrderError';
    this.word = word || null;
    this.status = status || 0;
    this.body = body || null;
  }
}

async function call(path, init) {
  let res;
  try {
    res = await fetch(`${FUNCTIONS_URL}/${path}`, { ...init, headers: { Accept: 'application/json', ...(init && init.headers) } });
  } catch (_) {
    throw new OrderError(null, 0);
  }
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  if (!res.ok) throw new OrderError(body && typeof body.error === 'string' ? body.error : null, res.status, body);
  if (!body || typeof body !== 'object') throw new OrderError(null, res.status);
  return body;
}

export async function getOrderingState() {
  try {
    const { data, error } = await supabase.rpc('website_ordering_state');
    if (error || !data || typeof data !== 'object') return null;
    return data;
  } catch (_) {
    return null;
  }
}

/**
 * → { redirectUrl, ref, merchantOrderId, total, holdExpiresAt }
 * Throws OrderError: price_changed (body.bill) · unavailable (body.dishes) ·
 * closed (body.ordering) · too_many · invalid · payment_unavailable · server.
 */
export async function placeOrder({ lines, name, phone, email, address, distanceKm, notes, expectedTotal }) {
  return call('website-order-book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lines, name, phone, email, address, distance_km: distanceKm, notes: notes || null, expected_total: expectedTotal,
    }),
  });
}

/** → { state, ref, name, items, subtotal, packaging, gst, total, refundState } */
export async function getOrderStatus(merchantOrderId) {
  return call(`website-order-status?order=${encodeURIComponent(merchantOrderId)}`, { method: 'GET' });
}
