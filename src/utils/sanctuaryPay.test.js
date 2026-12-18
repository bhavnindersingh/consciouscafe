import {
  payOrderFromReturn, paysOnline, paidTotals, totalBreakdown, perPersonNote, payErrorMessage, payStateCopy, PAY_ERROR_COPY,
} from './sanctuaryPay';

const OID = `CSE${'A1'.repeat(16)}`;
const ON = { enabled: true, tax_rate: 5, hold_minutes: 10 };

test('reads our order id back from Razorpay’s return, and nothing else', () => {
  expect(payOrderFromReturn(new URLSearchParams(`order=${OID.toLowerCase()}`))).toBe(OID);
  expect(payOrderFromReturn(new URLSearchParams(`order=${OID}?razorpay_payment_id=pay_1`))).toBe(OID);
  expect(payOrderFromReturn(new URLSearchParams(`razorpay_payment_link_reference_id=${OID}`))).toBe(OID);
  expect(payOrderFromReturn(new URLSearchParams(`order=CSW${'A'.repeat(32)}`))).toBeNull();
  expect(payOrderFromReturn(new URLSearchParams(''))).toBeNull();
});

test('only a priced event, with the switch on, is paid online', () => {
  expect(paysOnline({ price_inr: 500 }, ON)).toBe(true);
  expect(paysOnline({ price_inr: 0 }, ON)).toBe(false);
  expect(paysOnline({ price_inr: null }, ON)).toBe(false);
  expect(paysOnline({ price_inr: 500 }, { ...ON, enabled: false })).toBe(false);
  expect(paysOnline({ price_inr: 500 }, null)).toBe(false);
});

test('the sums match the database’s: tax on the whole, rounded to the paisa', () => {
  expect(paidTotals(500, 2, 5)).toEqual({ basePaise: 100000, taxPaise: 5000, totalPaise: 105000 });
  expect(paidTotals(1000, 1, 5)).toEqual({ basePaise: 100000, taxPaise: 5000, totalPaise: 105000 });
  expect(paidTotals(333, 1, 5).taxPaise).toBe(1665);
  expect(paidTotals(10.99, 3, 5)).toEqual({ basePaise: 3297, taxPaise: 165, totalPaise: 3462 });
  expect(totalBreakdown(500, 2, 5)).toBe('₹1,000 + ₹50 tax (5%)');
  expect(totalBreakdown(500, 2, 0)).toBe('₹1,000');
});

test('the price line says how it is paid', () => {
  expect(perPersonNote({ price_inr: 500 }, ON)).toBe('per person, plus 5% tax, paid online when you reserve');
  expect(perPersonNote({ price_inr: 500 }, { ...ON, tax_rate: 0 })).toBe('per person, paid online when you reserve');
  expect(perPersonNote({ price_inr: 500 }, null)).toBe('per person, paid at the venue');
});

test('every refusal has words, and none of the copy has a long dash', () => {
  expect(payErrorMessage({ word: 'too_many' })).toMatch(/several payments today/);
  expect(payErrorMessage({ word: 'nope' })).toMatch(/Nothing was charged/);
  expect(payErrorMessage(null)).toMatch(/Nothing was charged/);
  const all = [
    ...Object.values(PAY_ERROR_COPY),
    ...['confirmed', 'pending', 'waiting', 'failed', 'refund', 'cancelled', 'missing'].flatMap((v) => Object.values(payStateCopy(v, { name: 'Asha Rao' }))),
  ].join(' ');
  expect(all).not.toMatch(/[—–]/);
});

test('the return page’s words, by state', () => {
  expect(payStateCopy('confirmed', { name: 'Asha Rao' }).heading).toBe('You’re booked, Asha');
  expect(payStateCopy('refund', { reason: 'Paid after the place was gone' }).body).toMatch(/^Your payment reached us after the last place had been taken\. We’re refunding the full amount/);
  expect(payStateCopy('refund', { reason: 'Event cancelled' }).body).toMatch(/^This one has been cancelled\./);
  expect(payStateCopy('failed').body).toMatch(/Nothing was charged/);
});


describe('price options (POS 20261218000000)', () => {
  const lines = [
    { id: 'adult', label: 'Adult', price_inr: 500, places: 1, qty: 2 },
    { id: 'couple', label: 'Couple', price_inr: 900, places: 2, qty: 1 },
  ];
  test('the totals are sanctuary_event_hold()’s: each line in paise, then the tax once', () => {
    // the numbers the migration's rehearsal gave on the live database, 2026-12-18
    expect(paidTotals(300, 4, 5, lines)).toEqual({ basePaise: 190000, taxPaise: 9500, totalPaise: 199500 });
    expect(paidTotals(1, 3, 5, [{ price_inr: 1, qty: 1 }, { price_inr: 2, qty: 1 }])).toEqual({ basePaise: 300, taxPaise: 15, totalPaise: 315 });
    expect(totalBreakdown(300, 4, 5, lines)).toBe('₹1,900 + ₹95 tax (5%)');
  });
  test('with options the note under the price doesn’t say per person', () => {
    const g = { price_inr: 300, price_options: [{ id: 'a', price_inr: 300 }, { id: 'b', price_inr: 500 }] };
    expect(perPersonNote(g, { enabled: true, tax_rate: 5 })).toBe('plus 5% tax, paid online when you reserve');
    expect(perPersonNote(g, null)).toBe('paid at the venue');
    expect(perPersonNote({ price_inr: 300 }, null)).toBe('per person, paid at the venue');
  });
  test('prices that changed under the guest have their own words', () => {
    expect(payErrorMessage({ word: 'prices_changed' })).toBe(PAY_ERROR_COPY.prices_changed);
  });
});
