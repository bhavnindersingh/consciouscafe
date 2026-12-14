import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import FacilitatorAgreement from './FacilitatorAgreement';
import { FACILITATOR_AGREEMENT } from '../../data/facilitatorAgreement';

global.IS_REACT_ACT_ENVIRONMENT = true;

let root; let el;
beforeEach(() => {
  // LegalDoc's contents track the section in view; jsdom has no IntersectionObserver
  global.IntersectionObserver = class { observe() {} disconnect() {} };
  el = document.createElement('div'); document.body.appendChild(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); delete global.IntersectionObserver; });

test('the legal page shows the very words organisers agree to, in order, with no blanks left to fill', async () => {
  root = createRoot(el);
  await act(async () => {
    root.render(<HelmetProvider><MemoryRouter><FacilitatorAgreement /></MemoryRouter></HelmetProvider>);
  });
  expect(el.querySelector('h1').textContent).toBe('Facilitator Agreement and Liability Release');
  expect(el.textContent).toContain(`Last updated ${FACILITATOR_AGREEMENT.updated}`);
  const sections = [...el.querySelectorAll('.legal-section')];
  expect(sections.map((s) => s.id)).toEqual(FACILITATOR_AGREEMENT.sections.map((s) => s.id));
  sections.forEach((s, i) => {
    expect([...s.querySelectorAll('p')].map((p) => p.textContent)).toEqual(FACILITATOR_AGREEMENT.sections[i].paragraphs);
  });
  expect(el.textContent).not.toMatch(/\[(State|City)|Page \d of \d/);
  expect(el.textContent).toContain('the courts of Tamil Nadu have jurisdiction');
  expect(el.textContent).not.toContain('Pondicherry');
  expect(el.querySelector('.legal-note a[href="/sanctuary/host"]')).not.toBeNull();
});

test('every version is a date, with a matching human date — a new text needs both changed', () => {
  expect(FACILITATOR_AGREEMENT.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const [y, m, d] = FACILITATOR_AGREEMENT.version.split('-').map(Number);
  const human = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  expect(FACILITATOR_AGREEMENT.updated).toBe(human);
});

test('the 14 December version: the Space takes payment, and section 6 says how organisers are paid', () => {
  expect(FACILITATOR_AGREEMENT.version).toBe('2026-12-14');
  const ids = FACILITATOR_AGREEMENT.sections.map((s) => s.id);
  expect(ids.indexOf('payments')).toBe(5);
  expect(ids[ids.length - 1]).toBe('governing-law');
  const words = FACILITATOR_AGREEMENT.sections.flatMap((s) => [s.title, ...s.paragraphs]).join(' ');
  expect(words).toContain('the Space keeps 10% of the price (before tax) as its fee, and Razorpay’s charge for that payment is also deducted');
  expect(words).toContain('within 7 days after the Activity');
  expect(words).not.toContain('provides the venue only');
  expect(words).not.toMatch(/[—–]/);
});

test('needsAgreement: an older version, or none, is asked again', () => {
  // eslint-disable-next-line global-require
  const { needsAgreement } = require('../../data/facilitatorAgreement');
  expect(needsAgreement({ agreement_version: null })).toBe(true);
  expect(needsAgreement({})).toBe(true);
  expect(needsAgreement({ agreement_version: '2026-12-12' })).toBe(true);
  expect(needsAgreement({ agreement_version: '2026-12-14' })).toBe(false);
  expect(needsAgreement({ agreement_version: '2027-01-01' })).toBe(false);
});
