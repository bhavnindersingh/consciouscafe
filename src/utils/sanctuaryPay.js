/**
 * Paying online for a place at a paid Sanctuary event: the pure rules behind
 * the event page's form and the return page (/sanctuary/paid).
 *
 * The switch, the tax and the hold come from Mise OS (Sanctuary → Payments),
 * read through sanctuary_payment_state() (Manager Conscious Cafe, migration
 * 20261214000000_sanctuary_event_payments.sql): { enabled, tax_rate, hold_minutes }.
 * The amount charged is always the database's; what's worked out here is only
 * what the guest is shown before paying, with the same rounding.
 */
import { rupees } from './wellness';
import { priceOptionsOf } from './sanctuary';

export { rupees };

const ORDER_RE = /^CSE[A-F0-9]{32}$/;

/** Our order id from Razorpay's return (?order=CSE…, maybe with Razorpay's own parameters run into it). */
export function payOrderFromReturn(params) {
  const lead = String(params?.get('order') || '').trim().toUpperCase().match(/^CSE[A-F0-9]{32}(?=\?|$)/);
  if (lead) return lead[0];
  const ref = String(params?.get('razorpay_payment_link_reference_id') || '').trim().toUpperCase();
  return ORDER_RE.test(ref) ? ref : null;
}

/** Is this event paid for online when reserved? Only when it has a price and payment is switched on. */
export function paysOnline(gathering, payState) {
  return !!(payState && payState.enabled === true && Number(gathering?.price_inr) > 0);
}

/**
 * What the guest will pay: the same sums as sanctuary_event_hold(). With price
 * options, `lines` ([{ price_inr, qty }], from ticketLines) set the base: each
 * line rounded to paise, then the tax once on the whole.
 */
export function paidTotals(priceInr, seats, taxRate, lines = null) {
  const basePaise = Array.isArray(lines)
    ? lines.reduce((sum, l) => sum + Math.round(Number(l.price_inr) * 100) * (Math.floor(Number(l.qty)) || 0), 0)
    : Math.round(Number(priceInr) * 100) * Math.max(1, Number(seats) || 1);
  const taxPaise = Math.round((basePaise * Number(taxRate || 0)) / 100);
  return { basePaise, taxPaise, totalPaise: basePaise + taxPaise };
}

/** "₹2,000 + ₹100 tax (5%)" */
export function totalBreakdown(priceInr, seats, taxRate, lines = null) {
  const t = paidTotals(priceInr, seats, taxRate, lines);
  const rate = Number(taxRate || 0);
  return t.taxPaise > 0 ? `${rupees(t.basePaise)} + ${rupees(t.taxPaise)} tax (${rate}%)` : rupees(t.basePaise);
}

/** The price line under a paid event's price ('per person' only when there is one price). */
export function perPersonNote(gathering, payState) {
  const per = priceOptionsOf(gathering).length ? '' : 'per person, ';
  if (!paysOnline(gathering, payState)) return `${per}paid at the venue`;
  const rate = Number(payState.tax_rate || 0);
  return rate > 0 ? `${per}plus ${rate}% tax, paid online when you reserve` : `${per}paid online when you reserve`;
}

/** sanctuary-pay's refusal words, in the guest's words. */
export const PAY_ERROR_COPY = {
  invalid: 'Please check your name, phone number, email and number of places.',
  not_found: 'This gathering is no longer on the calendar.',
  closed: 'Reservations for this one have closed.',
  full: 'Not enough places left. Try fewer, or message us to join the waitlist.',
  already_booked: 'This phone number already has a place reserved for this one.',
  too_many: 'This number has started several payments today. Message us if you need more places.',
  payments_off: 'Paying online has just been switched off. Reload the page to reserve.',
  free: 'This one is free. Reload the page to reserve.',
  prices_changed: 'The prices for this one have just changed. Nothing was charged. Reload the page to see them.',
  payment_unavailable: 'We couldn’t open the payment page just now. Nothing was charged. Please try again in a minute, or message us on WhatsApp.',
};

export function payErrorMessage(err) {
  return PAY_ERROR_COPY[err?.word] || 'Something went wrong. Nothing was charged. Please try again, or message us on WhatsApp.';
}

export const PAY_STATES = ['confirmed', 'pending', 'failed', 'refund', 'cancelled'];

/** Why money is going back, from sanctuary_payments.cancel_reason. */
function refundWhy(reason) {
  switch (reason) {
    case 'Paid after the place was gone': return 'Your payment reached us after the last place had been taken.';
    case 'Already had a place': return 'You already had a place at this one.';
    case 'Event cancelled':
    case 'Event removed': return 'This one has been cancelled.';
    default: return 'Your place has been cancelled.';
  }
}

/** Heading and body for the return page, by state ('waiting' / 'missing' are the page's own). */
export function payStateCopy(view, info = {}) {
  const name = info.name ? `, ${String(info.name).split(' ')[0]}` : '';
  switch (view) {
    case 'confirmed':
      return { heading: `You’re booked${name}`, body: 'Your payment went through and your place is reserved. A confirmation is on its way to your email.' };
    case 'pending':
      return { heading: 'Confirming your payment', body: 'Razorpay is telling us about your payment. This usually takes a few seconds.' };
    case 'waiting':
      return { heading: 'Still waiting for Razorpay', body: 'We haven’t heard about your payment yet. If money left your account, your place will be confirmed by email within a few minutes, or refunded in full.' };
    case 'failed':
      return { heading: 'The payment didn’t go through', body: 'Nothing was charged, and the places held for you have been let go. You can try again.' };
    case 'refund':
      return { heading: 'Your payment is being refunded', body: `${refundWhy(info.reason)} We’re refunding the full amount to the account or card you paid from. Banks usually take a few working days.` };
    case 'cancelled':
      return { heading: 'This booking was cancelled', body: 'Nothing was charged for it.' };
    default:
      return { heading: 'We can’t find this booking', body: 'The link may be incomplete. If you paid, your confirmation email has the details, or call us.' };
  }
}
