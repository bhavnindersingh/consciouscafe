import {
  checkoutMode, clock, hoursLine, closedMessage, orderLines, foodOrderFromReturn,
  orderErrorMessage, foodStateCopy, isFoodOrderState, accountOrderTag,
} from './websiteOrdering';
import { variationCartItem } from './cartItem';

const OAT = '0b6c1a52-4f1e-4c9b-9d55-1f2e3a4b5c6d';
const OID = `CWO${'A1'.repeat(16)}`;
const STATE = { enabled: true, open_now: true, open: '09:30', close: '21:00', closed_days: [2], reason: null };

describe('checkoutMode', () => {
  test('online only when switched on and open', () => {
    expect(checkoutMode(STATE)).toBe('online');
    expect(checkoutMode({ ...STATE, open_now: false, reason: 'after' })).toBe('closed');
  });
  test('switched off, or unreadable, keeps the WhatsApp checkout', () => {
    expect(checkoutMode({ ...STATE, enabled: false, reason: 'off' })).toBe('whatsapp');
    expect(checkoutMode(null)).toBe('whatsapp');
  });
});

describe('hours', () => {
  test('clock', () => {
    expect(clock('09:30')).toBe('9:30 am');
    expect(clock('21:00')).toBe('9 pm');
    expect(clock('12:00')).toBe('12 pm');
  });
  test('hoursLine names the closed days', () => {
    expect(hoursLine(STATE)).toBe('9:30 am to 9 pm, every day except Tuesday.');
    expect(hoursLine({ ...STATE, closed_days: [] })).toBe('9:30 am to 9 pm, every day.');
    expect(hoursLine({ ...STATE, closed_days: [2, 7] })).toBe('9:30 am to 9 pm, every day except Tuesday and Sunday.');
  });
  test('closedMessage says why first', () => {
    expect(closedMessage({ ...STATE, reason: 'closed_day' })).toMatch(/^We’re closed for orders today\./);
    expect(closedMessage({ ...STATE, reason: 'before' })).toMatch(/^Orders open at 9:30 am today\./);
    expect(closedMessage({ ...STATE, reason: 'after' })).toMatch(/^We’ve stopped taking orders for today\./);
  });
});

describe('orderLines', () => {
  test('what and how many — never a price', () => {
    const plain = { id: 7, name: 'Millet bowl', price: 1, quantity: 2 };
    const oat = variationCartItem({ id: 12, name: 'Cappuccino', price: 180 }, { id: OAT, name: 'Oat milk', price: 220 }, 3);
    expect(orderLines([plain, oat])).toEqual([
      { recipe_id: 7, variation_id: null, qty: 2 },
      { recipe_id: 12, variation_id: OAT, qty: 3 },
    ]);
  });
  test('an older saved bag line ("recipe::variation") still reads', () => {
    expect(orderLines([{ id: `12::${OAT}`, quantity: 1 }])).toEqual([{ recipe_id: 12, variation_id: OAT, qty: 1 }]);
    expect(orderLines([{ id: '12::oat-milk', quantity: 1 }])).toEqual([{ recipe_id: 12, variation_id: null, qty: 1 }]);
  });
});

describe('foodOrderFromReturn', () => {
  const p = (q) => new URLSearchParams(q);
  test('our id, upper-cased, past Razorpay’s own parameters', () => {
    expect(foodOrderFromReturn(p(`order=${OID.toLowerCase()}`))).toBe(OID);
    expect(foodOrderFromReturn(p(`order=${OID}?razorpay_payment_id=pay_1`))).toBe(OID);
    expect(foodOrderFromReturn(p(`razorpay_payment_link_reference_id=${OID}`))).toBe(OID);
  });
  test('nothing else', () => {
    expect(foodOrderFromReturn(p(`order=CSW${'A'.repeat(32)}`))).toBeNull();
    expect(foodOrderFromReturn(p(''))).toBeNull();
  });
});

describe('words', () => {
  test('refusals', () => {
    expect(orderErrorMessage('price_changed', { total: 777 })).toMatch(/now ₹777\.00/);
    expect(orderErrorMessage('unavailable', { dishes: ['Tiramisu', 'Shakshuka'] })).toMatch(/^Tiramisu, Shakshuka can’t be delivered/);
    expect(orderErrorMessage('closed')).toBeNull();
    expect(orderErrorMessage('payment_unavailable')).toMatch(/Nothing was charged/);
    expect(orderErrorMessage(null)).toMatch(/Nothing was charged/);
  });
  test('return page states', () => {
    expect(isFoodOrderState('confirmed')).toBe(true);
    expect(isFoodOrderState('refund')).toBe(false);
    expect(foodStateCopy('confirmed', { name: 'Asha' }).heading).toBe('Asha, your order is with the kitchen.');
    expect(foodStateCopy('failed').body).toMatch(/bag is still here/);
    expect(foodStateCopy('confirmed').body).not.toMatch(/on its way|being made/);
    expect(foodStateCopy('cancelled', { refundState: 'pending' }).body).toMatch(/We’re refunding the full amount/);
    expect(foodStateCopy('cancelled', { refundState: 'completed' }).body).toMatch(/Razorpay has refunded the full amount/);
    ['pending', 'completed'].forEach((r) => expect(foodStateCopy('cancelled', { refundState: r }).body).not.toMatch(/\d+\s*[–-]\s*\d+|days/));
    expect(foodStateCopy('missing').heading).toMatch(/can’t find/);
  });
  test('Your account', () => {
    expect(accountOrderTag({ channel: 'whatsapp' })).toBe('Sent by WhatsApp');
    expect(accountOrderTag({})).toBe('Sent by WhatsApp');
    expect(accountOrderTag({ channel: 'online', status: 'paid' })).toBe('Paid online');
    expect(accountOrderTag({ channel: 'online', status: 'cancelled', refund_state: 'pending' })).toBe('Cancelled · refund on its way');
    expect(accountOrderTag({ channel: 'online', status: 'cancelled', refund_state: 'completed' })).toBe('Cancelled · refunded');
  });
});
