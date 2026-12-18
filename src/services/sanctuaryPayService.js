/**
 * Paying online for places at a paid Sanctuary event. The switch is read from
 * the database (sanctuary_payment_state); the payment itself goes through Mise
 * OS's Netlify functions (sanctuary-pay, sanctuary-pay-status), because the
 * Razorpay keys live only there. Migration 20261214000000 in Manager Conscious Cafe.
 */
import { supabase } from './supabase/supabaseClient';
import { FUNCTIONS_URL } from '../constants/wellness';
import { BookingError } from './wellnessService';

const OFF = { enabled: false, tax_rate: 0, hold_minutes: 10 };
let statePromise = null;

/**
 * { enabled, tax_rate, hold_minutes }, read once per page load. Anything
 * unreadable (the migration not applied yet, a blip) reads as switched off,
 * which is how events behaved before: pay at the venue.
 */
export function getPaymentState({ fresh = false } = {}) {
  if (!statePromise || fresh) {
    statePromise = Promise.resolve(supabase.rpc('sanctuary_payment_state'))
      .then(({ data, error }) => (error || !data ? OFF : { ...OFF, ...data }))
      .catch(() => OFF);
  }
  return statePromise;
}

async function call(path, init) {
  const res = await fetch(`${FUNCTIONS_URL}/${path}`, { ...init, headers: { Accept: 'application/json', ...(init && init.headers) } });
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  if (!res.ok) throw new BookingError(body && typeof body.error === 'string' ? body.error : null, res.status);
  if (!body || typeof body !== 'object') throw new BookingError(null, res.status, 'empty response');
  return body;
}

/**
 * Hold the places and start a Razorpay payment. Signed in, the session goes
 * along so the place shows under Your account.
 * → { redirectUrl, merchantOrderId, amountPaise, basePaise, taxPaise, holdExpiresAt }
 * Throws BookingError (word: see PAY_ERROR_COPY in utils/sanctuaryPay.js).
 */
export async function payForPlaces({ offeringId, seats, name, phone, email, tickets }) {
  let token = null;
  try {
    const { data } = await supabase.auth.getSession();
    token = data?.session?.access_token || null;
  } catch (_) { token = null; }
  return call('sanctuary-pay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    // price options: the ids and counts only; Mise OS's database prices them
    body: JSON.stringify({ offeringId, seats, name, phone, email, ...(tickets ? { tickets } : {}) }),
  });
}

/** Off to Razorpay's page (its own function so tests can stand in for it). */
export function goToPayment(url) {
  window.location.assign(url);
}

/** Where a payment stands: { state, reason, offeringId, title, startsAt, seats, amountPaise, basePaise, taxPaise, taxRate, name, tickets }. */
export function paymentStatus(order) {
  return call(`sanctuary-pay-status?order=${encodeURIComponent(order)}`, { method: 'GET' });
}
