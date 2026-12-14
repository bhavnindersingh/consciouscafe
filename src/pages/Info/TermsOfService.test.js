import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import TermsOfService from './TermsOfService';

global.IS_REACT_ACT_ENVIRONMENT = true;

let root; let el;
beforeEach(() => {
  global.IntersectionObserver = class { observe() {} disconnect() {} };
  el = document.createElement('div'); document.body.appendChild(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); delete global.IntersectionObserver; });

test('Sanctuary classes and events: paid online, 5% tax added, full refunds; no long dashes anywhere', async () => {
  root = createRoot(el);
  await act(async () => {
    root.render(<HelmetProvider><MemoryRouter><TermsOfService /></MemoryRouter></HelmetProvider>);
  });
  const ids = [...el.querySelectorAll('.legal-section')].map((s) => s.id);
  expect(ids.indexOf('sanctuary-events')).toBe(ids.indexOf('sanctuary-payments') + 1);
  const events = el.querySelector('#sanctuary-events').textContent.replace(/\s+/g, ' ');
  expect(events).toContain('Sanctuary classes and events: payment, cancellation and refunds');
  expect(events).toContain('5% tax is added at checkout, and you see the total before you pay.');
  expect(events).toContain('We refund the full amount you paid, tax included.');
  expect(el.textContent).toContain('Last updated 14 December 2026');
  expect(el.textContent).not.toMatch(/[—–]/);
});
