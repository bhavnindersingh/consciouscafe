/**
 * Food orders paid online — the pure rules behind checkout and the return page.
 *
 * The switch and the hours are set in Mise OS (Settings → Online orders) and
 * read here through website_ordering_state() (Manager Conscious Cafe,
 * migration 20261212000000_website_online_orders.sql):
 *   { enabled, open_now, open: 'HH:MM', close: 'HH:MM', closed_days: [1–7], reason }
 *   reason: null (open) | 'off' | 'closed_day' | 'before' | 'after'
 * ISO weekdays (1 = Monday … 7 = Sunday), IST. Twin: Mise OS
 * frontend/src/utils/websiteOrdering.js.
 *
 * Money moves through Mise OS's Netlify functions (website-order-book,
 * website-order-status); the bill is priced there from the menu, never from
 * the browser — the total sent from here is only a check that what the guest
 * saw is still the price.
 */

const ORDER_ID_RE = /^CWO[A-F0-9]{32}$/; // website_order_hold's merchant_order_id shape
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Which checkout to show.
 *   'online'   pay online through Razorpay
 *   'closed'   online ordering is on, but not at this hour / on this day
 *   'whatsapp' ordering online is switched off, or its state can't be read
 *              (not deployed yet): the WhatsApp checkout, as before
 */
export function checkoutMode(state) {
  if (!state || state.enabled !== true) return 'whatsapp';
  return state.open_now === true ? 'online' : 'closed';
}

/** '09:30' → '9:30 am'; '21:00' → '9 pm'. */
export function clock(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(hhmm || '');
  const ap = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${ap}` : `${h12} ${ap}`;
}

/** "9:30 am to 9 pm, every day except Tuesday." */
export function hoursLine(state) {
  if (!state) return '';
  const closed = (state.closed_days || []).filter((d) => d >= 1 && d <= 7).map((d) => WEEKDAYS[d - 1]);
  const days = closed.length ? `every day except ${closed.join(' and ')}` : 'every day';
  return `${clock(state.open)} to ${clock(state.close)}, ${days}.`;
}

/** Why checkout can't take an order right now, in the guest's words. */
export function closedMessage(state) {
  const hours = hoursLine(state);
  switch (state?.reason) {
    case 'closed_day': return `We’re closed for orders today. We take them ${hours}`;
    case 'before': return `Orders open at ${clock(state.open)} today. We take them ${hours}`;
    case 'after': return `We’ve stopped taking orders for today. We take them ${hours}`;
    default: return `We’re not taking orders right now. We take them ${hours}`;
  }
}

/**
 * The bag, as the order function wants it: what and how many — never a price.
 * A plain dish's cart id is its recipe id; a variation line carries baseId and
 * variationId (utils/cartItem.js), or, in an older saved bag, "recipe::variation".
 */
export function orderLines(cartItems) {
  return (cartItems || []).map((item) => {
    const [head, tail] = String(item.id).split('::');
    const recipeId = Number(item.baseId ?? head);
    const variationId = item.variationId ?? (tail && UUID_RE.test(tail) ? tail : null);
    return { recipe_id: recipeId, variation_id: variationId || null, qty: Number(item.quantity) || 1 };
  });
}

/**
 * Our order id from Razorpay's return. The callback URL carries ?order=CWO…;
 * Razorpay adds its own razorpay_* parameters, and if it joins them with a
 * second "?" they land inside `order` — so only the leading id is taken, with
 * Razorpay's own copy of it as the fallback.
 */
export function foodOrderFromReturn(params) {
  const lead = String(params?.get('order') || '').trim().toUpperCase().match(/^CWO[A-F0-9]{32}(?=\?|$)/);
  if (lead) return lead[0];
  const ref = String(params?.get('razorpay_payment_link_reference_id') || '').trim().toUpperCase();
  return ORDER_ID_RE.test(ref) ? ref : null;
}

/** The order function's refusal words → what the guest reads. */
export function orderErrorMessage(word, { dishes, total } = {}) {
  switch (word) {
    case 'price_changed':
      return `A price has changed since these went into your bag — the total is now ₹${Number(total).toFixed(2)}. Tap pay again to go ahead.`;
    case 'unavailable':
      return `${(dishes || []).join(', ') || 'Something in your bag'} can’t be delivered right now. Take it out of your bag to go ahead.`;
    case 'too_many':
      return 'Too many orders from this phone or email in the last hour. Please call us and we’ll sort it out.';
    case 'invalid':
      return 'Something in the order didn’t look right. Check your details and try again.';
    case 'closed':
      return null; // checkout shows the hours instead
    default:
      return 'We couldn’t reach the payment page. Nothing was charged — try again in a minute, or call us.';
  }
}

export const isFoodOrderState = (s) => ['confirmed', 'pending', 'failed', 'cancelled'].includes(s);

/** The return page's words for each state (and for a wait that ran out, and an unknown order). */
export function foodStateCopy(state, { name, refundState } = {}) {
  const hi = name ? `${name}, ` : '';
  switch (state) {
    case 'confirmed':
      return {
        heading: `${hi}your order is with the kitchen.`,
        body: 'It’s paid. If anything comes up, we’ll call you on the number you gave.',
      };
    case 'pending':
      return { heading: 'Checking your payment…', body: 'This usually takes a few seconds. Please keep this page open.' };
    case 'waiting':
      return {
        heading: 'Your payment hasn’t been confirmed yet.',
        body: 'Razorpay hasn’t confirmed it to us. If it goes through, your order goes to the kitchen straight away. If it doesn’t, no order is placed and any money taken from your account is returned to it. Call us if you’d like to check.',
      };
    case 'failed':
      return {
        heading: 'No payment came through.',
        body: 'No order was placed and nothing was charged. Your bag is still here whenever you’re ready.',
      };
    case 'cancelled':
      return {
        heading: 'We’ve had to cancel this order.',
        // When the refund shows is the guest's bank's doing, not ours: no number of days.
        body: refundState === 'completed'
          ? 'We’re sorry. Razorpay has refunded the full amount to the way you paid. How soon it shows in your account depends on your bank.'
          : 'We’re sorry. We’re refunding the full amount to the way you paid. How soon it shows in your account depends on your bank.',
      };
    default:
      return { heading: 'We can’t find that order.', body: 'If you paid for an order, call us and we’ll look it up.' };
  }
}

/**
 * Your account's tag for a food order (my_account() → orders): how it was
 * placed and, for one paid online, where it stands. An unpaid online attempt
 * is never listed (my_account leaves it out).
 */
export function accountOrderTag(o) {
  if (o?.channel !== 'online') return 'Sent by WhatsApp';
  if (o.status === 'cancelled') return o.refund_state === 'completed' ? 'Cancelled · refunded' : 'Cancelled · refund on its way';
  return 'Paid online';
}
