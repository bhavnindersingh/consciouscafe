import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Checkout from './Checkout';
import { useAuth } from '../../context/AuthContext';
import { saveWebsiteOrder } from '../../services/accountService';
import { ORDER_REF_PATTERN } from '../../utils/account';
import { useOrderingState } from '../../hooks/useOrderingState';
import { placeOrder } from '../../services/foodOrderService';

jest.mock('../../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../services/accountService', () => ({ saveWebsiteOrder: jest.fn() }));
jest.mock('../../hooks/usePackagingRates', () => ({ usePackagingRates: () => ({ rates: { Mains: 20 }, loading: false }) }));
jest.mock('../../hooks/useOrderingState', () => ({ useOrderingState: jest.fn() }));
jest.mock('../../services/foodOrderService', () => ({ placeOrder: jest.fn() }));

global.IS_REACT_ACT_ENVIRONMENT = true;

const CART = [{ id: 7, name: 'Millet bowl', price: 320, quantity: 2, posCategory: 'Mains' }];

let root; let el; let calls; let onOrderComplete;
beforeEach(() => {
  el = document.createElement('div'); document.body.appendChild(el);
  calls = [];
  saveWebsiteOrder.mockReset();
  saveWebsiteOrder.mockImplementation(() => { calls.push('save'); return Promise.resolve(); });
  window.open = jest.fn(() => { calls.push('open'); });
  window.alert = jest.fn();
  onOrderComplete = jest.fn();
  // online ordering switched off (or not deployed): the WhatsApp checkout
  useOrderingState.mockReturnValue({ state: null, loading: false });
  placeOrder.mockReset();
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

function mount(auth = { user: null, session: null }) {
  useAuth.mockReturnValue({ signOut: jest.fn(), ...auth });
  root = createRoot(el);
  act(() => { root.render(<Checkout isOpen cartItems={CART} onClose={() => {}} onOrderComplete={onOrderComplete} />); });
}
function type(id, value) {
  const input = el.querySelector(`#${id}`);
  const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const fill = ({ email = true } = {}) => {
  type('name', 'Asha');
  type('phone', '98400 00000');
  if (email) type('email', 'asha@example.com');
  type('address', '1 Test Road, Auroville');
  type('distance', '2.5');
};
const submit = () => act(() => { el.querySelector('.co-submit').click(); });
const sentText = () => decodeURIComponent(window.open.mock.calls[0][0].split('?text=')[1]);

test('the order is saved first, then WhatsApp opens in the same tap, carrying the same ref', () => {
  mount();
  fill();
  submit();
  expect(calls).toEqual(['save', 'open']);
  const [payload, token] = saveWebsiteOrder.mock.calls[0];
  expect(payload.p_ref).toMatch(ORDER_REF_PATTERN);
  expect(payload).toMatchObject({
    p_name: 'Asha', p_phone: '98400 00000', p_email: 'asha@example.com', p_address: '1 Test Road, Auroville', p_distance_km: 2.5,
    p_items: [{ id: '7', name: 'Millet bowl', qty: 2, price: 320 }], p_subtotal: 640, p_packaging: 40, p_packaging_known: true,
  });
  expect(token).toBeUndefined();
  expect(sentText()).toContain(`Ref: ${payload.p_ref}`);
  expect(onOrderComplete).toHaveBeenCalled();
});

test('a save that fails never stops the order', async () => {
  saveWebsiteOrder.mockImplementation(() => { calls.push('save'); return Promise.reject(new Error('offline')); });
  mount();
  fill();
  submit();
  await act(async () => {});
  expect(window.open).toHaveBeenCalledTimes(1);
  expect(onOrderComplete).toHaveBeenCalled();
});

test('signed in: the account’s email, fixed; its name; the session goes with the save', () => {
  mount({
    user: { id: 'u1', email: 'asha@example.com', user_metadata: { full_name: 'Asha Raman' } },
    session: { access_token: 'tok' },
  });
  expect(el.querySelector('#email')).toBeNull();
  expect(el.querySelector('.acct-email-value').textContent).toBe('asha@example.com');
  expect(el.querySelector('#name').value).toBe('Asha Raman');
  type('phone', '98400 00000');
  type('address', '1 Test Road, Auroville');
  type('distance', '2.5');
  submit();
  const [payload, token] = saveWebsiteOrder.mock.calls[0];
  expect(payload.p_email).toBe('asha@example.com');
  expect(payload.p_name).toBe('Asha Raman');
  expect(token).toBe('tok');
  expect(sentText()).toContain('Email: asha@example.com');
});

test('an incomplete form saves nothing and opens nothing', () => {
  mount();
  type('name', 'Asha');
  submit();
  expect(saveWebsiteOrder).not.toHaveBeenCalled();
  expect(window.open).not.toHaveBeenCalled();
});

test('a phone the café can’t call back on is caught before anything is sent', () => {
  mount();
  fill();
  type('phone', '98400 0000');
  submit();
  expect(el.querySelector('.co-error').textContent).toBe('A mobile number, 10 digits (or with the country code)');
  expect(saveWebsiteOrder).not.toHaveBeenCalled();
  expect(window.open).not.toHaveBeenCalled();
});

// ── Paying online (Mise OS Settings → Online orders on) ─────────────────────
const OPEN = { enabled: true, open_now: true, open: '09:30', close: '21:00', closed_days: [2], reason: null };
const refusal = (word, body) => Object.assign(new Error(word), { word, body: { error: word, ...body } });

describe('paying online', () => {
  const realLocation = window.location;
  beforeEach(() => {
    useOrderingState.mockReturnValue({ state: OPEN, loading: false });
    delete window.location;
    window.location = { assign: jest.fn() };
  });
  afterEach(() => { window.location = realLocation; });

  test('sends what and how many, with the total shown, then goes to Razorpay — the bag stays until it is paid', async () => {
    placeOrder.mockResolvedValue({ redirectUrl: 'https://rzp.io/i/x' });
    mount();
    // 2 × 320 + 2 × 20 packing = 680; GST 34 → 714
    expect(el.querySelector('.co-submit').textContent).toBe('Pay ₹714.00 online');
    fill();
    await act(async () => { el.querySelector('.co-submit').click(); });
    expect(placeOrder).toHaveBeenCalledWith({
      lines: [{ recipe_id: 7, variation_id: null, qty: 2 }],
      name: 'Asha', phone: '98400 00000', email: 'asha@example.com', address: '1 Test Road, Auroville',
      distanceKm: 2.5, notes: '', expectedTotal: 714,
    });
    expect(window.location.assign).toHaveBeenCalledWith('https://rzp.io/i/x');
    expect(window.open).not.toHaveBeenCalled();
    expect(saveWebsiteOrder).not.toHaveBeenCalled();
    expect(onOrderComplete).not.toHaveBeenCalled();
  });

  test('a price that changed is shown, and the next tap agrees to it', async () => {
    placeOrder.mockRejectedValueOnce(refusal('price_changed', { bill: { subtotal: 700, packaging: 40, gst: 37, total: 777 } }));
    placeOrder.mockResolvedValueOnce({ redirectUrl: 'https://rzp.io/i/y' });
    mount();
    fill();
    await act(async () => { el.querySelector('.co-submit').click(); });
    expect(el.querySelector('.co-pay-error').textContent).toMatch(/now ₹777\.00/);
    expect(el.querySelector('.ftot .v').textContent).toBe('₹777.00');
    expect(window.location.assign).not.toHaveBeenCalled();
    await act(async () => { el.querySelector('.co-submit').click(); });
    expect(placeOrder.mock.calls[1][0].expectedTotal).toBe(777);
    expect(window.location.assign).toHaveBeenCalledWith('https://rzp.io/i/y');
  });

  test('a dish that can no longer be delivered is named', async () => {
    placeOrder.mockRejectedValue(refusal('unavailable', { dishes: ['Millet bowl'] }));
    mount();
    fill();
    await act(async () => { el.querySelector('.co-submit').click(); });
    expect(el.querySelector('.co-pay-error').textContent).toMatch(/^Millet bowl can’t be delivered right now/);
  });

  test('when the payment page can’t be reached, nothing was charged — and WhatsApp is not offered', async () => {
    placeOrder.mockRejectedValue(refusal('payment_unavailable'));
    mount();
    fill();
    await act(async () => { el.querySelector('.co-submit').click(); });
    expect(el.querySelector('.co-pay-error').textContent).toMatch(/Nothing was charged/);
    expect(el.textContent).not.toMatch(/WhatsApp/);
  });

  test('outside the hours: the hours, and no way to order', () => {
    useOrderingState.mockReturnValue({ state: { ...OPEN, open_now: false, reason: 'closed_day' }, loading: false });
    mount();
    expect(el.querySelector('.co-submit')).toBeNull();
    expect(el.querySelector('.co-closed').textContent)
      .toBe('We’re closed for orders today. We take them 9:30 am to 9 pm, every day except Tuesday.');
    fill();
    act(() => { el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(placeOrder).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
  });

  test('the server saying "closed" turns checkout to the hours', async () => {
    placeOrder.mockRejectedValue(refusal('closed', { ordering: { ...OPEN, open_now: false, reason: 'after' } }));
    mount();
    fill();
    await act(async () => { el.querySelector('.co-submit').click(); });
    expect(el.querySelector('.co-closed').textContent).toMatch(/^We’ve stopped taking orders for today/);
  });
});
