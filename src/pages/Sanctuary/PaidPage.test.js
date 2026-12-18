import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import PaidPage from './PaidPage';
import { paymentStatus } from '../../services/sanctuaryPayService';
import { BookingError } from '../../services/wellnessService';

jest.mock('../../services/sanctuaryPayService', () => ({ paymentStatus: jest.fn() }));

global.IS_REACT_ACT_ENVIRONMENT = true;
const OID = `CSE${'B'.repeat(32)}`;
const OFFERING = '816b9ae8-ac28-49ed-bd69-75e5154e227e';
const paid = {
  state: 'confirmed', reason: null, offeringId: OFFERING, title: 'Morning Hatha', startsAt: '2026-12-20T01:30:00Z',
  seats: 2, amountPaise: 105000, basePaise: 100000, taxPaise: 5000, taxRate: 5, name: 'Asha Rao',
};

let root; let el;
beforeEach(() => { jest.useFakeTimers(); el = document.createElement('div'); document.body.appendChild(el); paymentStatus.mockReset(); });
afterEach(() => { act(() => root.unmount()); el.remove(); jest.useRealTimers(); });

async function open(query) {
  root = createRoot(el);
  await act(async () => {
    root.render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[`/sanctuary/paid${query}`]}>
          <Routes><Route path="/sanctuary/paid" element={<PaidPage />} /></Routes>
        </MemoryRouter>
      </HelmetProvider>,
    );
  });
}
const text = (s) => el.querySelector(s)?.textContent.trim();
const facts = () => [...el.querySelectorAll('.sn-facts div')].map((d) => d.textContent);
const links = () => [...el.querySelectorAll('a')].map((a) => `${a.textContent}→${a.getAttribute('href')}`);

test('paid: booked, with what was paid and the tax in it', async () => {
  paymentStatus.mockResolvedValue(paid);
  await open(`?order=${OID}&razorpay_payment_id=pay_1`);
  expect(paymentStatus).toHaveBeenCalledWith(OID);
  expect(text('h1')).toBe('You’re booked, Asha');
  expect(facts()).toEqual(expect.arrayContaining(['EventMorning Hatha', 'Places2 places', 'Paid₹1,050 (includes ₹50 tax)', `Order${OID}`]));
  expect(links()).toEqual(expect.arrayContaining([`See the event→/sanctuary/${OFFERING}`]));
  // can't make it: the café cancels the place and refunds it in full
  expect(text('.wl-cancel-line')).toBe('If you can’t make it, message us on WhatsApp and we’ll cancel your place and refund you in full.');
});

test('pending is asked again until it settles', async () => {
  paymentStatus.mockResolvedValueOnce({ ...paid, state: 'pending' }).mockResolvedValueOnce(paid);
  await open(`?order=${OID}`);
  expect(text('h1')).toBe('Confirming your payment');
  await act(async () => { jest.advanceTimersByTime(3000); });
  expect(paymentStatus).toHaveBeenCalledTimes(2);
  expect(text('h1')).toBe('You’re booked, Asha');
});

test('a late payment is refunded, and the page says why', async () => {
  paymentStatus.mockResolvedValue({ ...paid, state: 'refund', reason: 'Paid after the place was gone' });
  await open(`?order=${OID}`);
  expect(text('h1')).toBe('Your payment is being refunded');
  expect(text('.lede')).toMatch(/after the last place had been taken/);
  expect(facts()).toEqual(expect.arrayContaining(['Refund₹1,050 (includes ₹50 tax)']));
});

test('a failed payment offers the event again', async () => {
  paymentStatus.mockResolvedValue({ ...paid, state: 'failed' });
  await open(`?order=${OID}`);
  expect(text('h1')).toBe('The payment didn’t go through');
  expect(links()).toEqual(expect.arrayContaining([`Try again→/sanctuary/${OFFERING}`]));
});

test('no order, or one we don’t know: we can’t find it, and nothing is asked', async () => {
  await open('');
  expect(text('h1')).toBe('We can’t find this booking');
  expect(paymentStatus).not.toHaveBeenCalled();
  act(() => root.unmount());
  paymentStatus.mockRejectedValue(new BookingError('not_found', 404));
  await open(`?order=${OID}`);
  expect(text('h1')).toBe('We can’t find this booking');
});

test('paid for price options: the places say what was taken (POS 20261218000000)', async () => {
  paymentStatus.mockResolvedValue({ ...paid, seats: 3, tickets: [{ label: 'Adult', qty: 1, places: 1, priceInr: 500 }, { label: 'Couple', qty: 1, places: 2, priceInr: 900 }] });
  await open(`?order=${OID}`);
  expect(facts()).toEqual(expect.arrayContaining(['Places3 places (1 × Adult, 1 × Couple)']));
});
