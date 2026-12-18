import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import GatheringPage, { googleReturn } from './GatheringPage';
import { getGathering, listSeriesDates, reservePlaces } from '../../services/sanctuaryService';
import { formatWhen, whenParts } from '../../utils/sanctuary';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from 'react-router-dom';
import { getPaymentState, payForPlaces, goToPayment } from '../../services/sanctuaryPayService';
import { BookingError } from '../../services/wellnessService';

const StateProbe = () => <pre id="probe">{JSON.stringify(useLocation().state)}</pre>;

jest.mock('../../services/sanctuaryService', () => ({
  getGathering: jest.fn(),
  listSeriesDates: jest.fn(),
  reservePlaces: jest.fn(),
  imageUrl: (p) => (p ? `https://img.test/${p}` : ''),
  videoFileUrl: () => '',
}));

// paying online is off unless a test switches it on
jest.mock('../../services/sanctuaryPayService', () => ({
  getPaymentState: jest.fn(),
  payForPlaces: jest.fn(),
  goToPayment: jest.fn(),
}));
const PAY_OFF = { enabled: false, tax_rate: 5, hold_minutes: 10 };
const PAY_ON = { enabled: true, tax_rate: 5, hold_minutes: 10 };

// signed out unless a test says otherwise
jest.mock('../../context/AuthContext', () => ({ useAuth: jest.fn(() => ({ user: null, loading: false })) }));

global.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = jest.fn();

const DAY = 86400e3;
const iso = (ms) => new Date(ms).toISOString();
const soon = Date.now() + 3 * DAY;
const ID = '816b9ae8-ac28-49ed-bd69-75e5154e227e';
const HOST = '82939aa2-4724-488c-b22f-c8103b76c1b2';

const base = {
  id: ID, kind: 'class', title: 'Morning Hatha', description: 'A slow morning practice.\n\nMats are here to borrow.',
  starts_at: iso(soon), ends_at: iso(soon + 75 * 60e3), status: 'published', at_sanctuary: true,
  location: 'Conscious Sanctuary, Auroville Road', price_inr: 500, capacity: 15, seats_left: 13,
  host_id: HOST, host_name: 'Linda', host_avatar_path: 'linda/avatar.jpg', image_path: null, series_id: null,
};
const later = (n, extra = {}) => ({ ...base, id: `${ID.slice(0, -1)}${n}`, starts_at: iso(soon + n * 2 * DAY), ends_at: iso(soon + n * 2 * DAY + 75 * 60e3), seats_left: 14, ...extra });

let root; let el;
beforeEach(() => {
  el = document.createElement('div'); document.body.appendChild(el);
  sessionStorage.clear();
  getGathering.mockReset(); listSeriesDates.mockReset(); reservePlaces.mockReset();
  listSeriesDates.mockResolvedValue([]);
  getPaymentState.mockReset(); payForPlaces.mockReset(); goToPayment.mockReset();
  getPaymentState.mockResolvedValue(PAY_OFF);
  useAuth.mockImplementation(() => ({ user: null, loading: false }));
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

const page = () => (
  <HelmetProvider>
    <MemoryRouter initialEntries={[`/sanctuary/${ID}`]}>
      <Routes>
        <Route path="/sanctuary/:id" element={<GatheringPage />} />
        <Route path="/sanctuary/hosts/:hostId" element={<StateProbe />} />
      </Routes>
    </MemoryRouter>
  </HelmetProvider>
);
async function open(row, series) {
  getGathering.mockResolvedValue(row);
  if (series) listSeriesDates.mockResolvedValue(series);
  root = createRoot(el);
  await act(async () => { root.render(page()); });
  await act(async () => {}); // the series dates load after the event itself
}
// a fresh tree, so the page reads useAuth() again
const rerender = () => act(async () => { root.render(page()); });
const NBSP = String.fromCharCode(160);
const $ = (s) => el.querySelector(s);
const $$ = (s) => [...el.querySelectorAll(s)];
const text = (s) => $(s)?.textContent.trim();

function type(input, value) {
  const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
  input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}
const submit = () => act(async () => { $('form.sn-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
const startBtn = () => $$('.sn-panel button').find((b) => b.textContent === 'Reserve a place');
const start = () => act(async () => { startBtn().click(); });

test('a weekly class: what, when, where and who at a glance; the panel names the date; other dates are just dates', async () => {
  const row = { ...base, series_id: 's1' };
  await open(row, [row, later(1, { series_id: 's1' }), later(2, { series_id: 's1', seats_left: 0 })]);

  expect(text('h1')).toBe('Morning Hatha');
  expect(text('.sn-row-tags')).toBe('Class');
  // at a glance: a label for each fact, the fact, then its detail
  expect($$('.sn-glance dt').map((d) => d.textContent)).toEqual(['When', 'Repeats', 'Where', 'Organiser', 'Price', 'Places']);
  const w = whenParts(row.starts_at, row.ends_at);
  expect(text('.sn-detail-when .sn-glance-main')).toBe(w.day);
  expect(text('.sn-detail-when .sn-glance-sub')).toBe(w.time);
  expect(w.time).toContain('1 h 15 min'); // how long it runs
  expect(text('.sn-detail-repeat .sn-glance-main')).toMatch(/^Every [A-Z][a-z]+day/);
  const others = $('.sn-detail-repeat a');
  expect(others.textContent).toBe('2 other dates');
  expect(others.getAttribute('href')).toBe('#sn-more');
  expect(text('.sn-detail-where .sn-glance-main')).toBe('Conscious Sanctuary');
  expect(text('.sn-detail-where .sn-glance-sub')).toBe('Auroville Road');
  expect($('.sn-detail-where a')).toBeNull(); // the Sanctuary needs no map link
  // price and places (shown on one column, where the panel is far down)
  expect(text('.sn-detail-price')).toBe('₹500per person, paid at the venue');
  expect(text('.sn-glance-state')).toBe('13 places left');
  // the organiser's words, under their own heading
  expect(text('#sn-about-h')).toBe('About this class');
  expect($$('.sn-detail-about .sn-prose p').map((p) => p.textContent)).toEqual(['A slow morning practice.', 'Mats are here to borrow.']);

  // the panel: the date being booked, the price once, a dot per place
  expect(text('.sn-panel-when')).toBe(formatWhen(row.starts_at, row.ends_at));
  expect(text('.sn-panel-price')).toBe('₹500per person, paid at the venue');
  expect($$('.sn-pulli i')).toHaveLength(15);
  expect($$('.sn-pulli i.is-open')).toHaveLength(13);
  expect(text('.sn-panel-places .sn-seats')).toBe('13 places left');
  expect(text('.sn-panel-note')).toContain('Each date is reserved on its own.');
  $('.sn-panel-jump').click();
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();

  // other dates: no title repeated, each its own link, a full one says so
  const dates = $$('a.sn-date');
  expect(dates).toHaveLength(2);
  expect(dates[0].getAttribute('href')).toBe(`/sanctuary/${later(1).id}`);
  expect(dates[0].textContent).not.toContain('Morning Hatha');
  expect(dates[0].textContent).toContain('Reserve');
  expect(dates[1].textContent).toContain('Full');
  expect(dates[1].textContent).toContain('See details');

  // the organiser: one link to their page, in the facts
  const by = $('.sn-glance a.sn-byline');
  expect(by.getAttribute('href')).toBe(`/sanctuary/hosts/${HOST}`);
  expect(by.textContent).toContain('Linda');
  expect(by.textContent).toContain('Visit organiser profile');
  expect($$(`a[href="/sanctuary/hosts/${HOST}"]`)).toHaveLength(1);
});

test('a weekly class has its Repeats row from the first paint, before its dates arrive — nothing below it moves', async () => {
  listSeriesDates.mockReturnValue(new Promise(() => {})); // still on its way
  await open({ ...base, series_id: 's1' });
  expect($$('.sn-glance dt').map((d) => d.textContent)).toContain('Repeats');
  expect(text('.sn-detail-repeat .sn-glance-main')).toMatch(/^Every [A-Z][a-z]+day$/);
  expect($('.sn-detail-repeat .sn-glance-sub').textContent).toBe(NBSP); // its line held open
});

test('the last date of a weekly class says so', async () => {
  const row = { ...base, series_id: 's1' };
  await open(row, [row]);
  expect(text('.sn-detail-repeat .sn-glance-sub')).toBe('The last date');
  expect($('#sn-more')).toBeNull();
});

test('nothing is asked until they choose to reserve; then the form, starting at its heading', async () => {
  await open(base);
  expect($('form.sn-form')).toBeNull();
  expect(startBtn().className).toContain('forest');
  expect(text('.sn-panel-start .sn-fine')).toBe('We’ll ask for your name, phone number and email. No account needed.');
  expect($('.sn-panel.is-open')).toBeNull();

  Element.prototype.scrollIntoView.mockClear();
  await start();
  expect(startBtn()).toBeUndefined();
  expect($('form.sn-form')).not.toBeNull();
  expect($('.sn-panel.is-open')).not.toBeNull();
  expect(document.activeElement).toBe($('#sn-rsvp-h')); // the heading, so a phone's keyboard doesn't cover Google
  expect(text('#sn-rsvp-h')).toBe('Your details');
});

test('the phone’s Reserve bar opens the form and takes them to it', async () => {
  await open(base);
  Element.prototype.scrollIntoView.mockClear();
  // on one column the panel is a long way down the page
  const rect = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 2400, bottom: 2900, left: 0, right: 390, width: 390, height: 500 });
  await act(async () => { $('.sn-reserve-bar button').click(); });
  rect.mockRestore();
  expect($('form.sn-form')).not.toBeNull();
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  expect(document.activeElement).toBe($('#sn-rsvp-h'));
});

test('reserving: errors on submit say what is missing, then the booking goes through', async () => {
  await open(base);
  expect($('.sn-panel-note')).toBeNull(); // a one-off has no other dates to point at
  await start();

  await submit();
  expect(reservePlaces).not.toHaveBeenCalled();
  expect($$('.sn-err').map((e) => e.textContent)).toEqual([
    'Your name, please.', 'A phone number we can reach you on.', 'Your email, so we can send your confirmation and any changes.',
  ]);

  act(() => { type($('#sn-r-name'), 'Asha Rao'); });
  expect($$('.sn-err')).toHaveLength(2); // typing clears that field's error

  act(() => { type($('#sn-r-phone'), '98765 43210'); type($('#sn-r-email'), 'asha@example.com'); type($('#sn-r-seats'), '2'); });
  reservePlaces.mockResolvedValue({ seats_left: 11 });
  await submit();

  expect(reservePlaces).toHaveBeenCalledWith({ offeringId: ID, name: 'Asha Rao', phone: '+919876543210', email: 'asha@example.com', seats: 2 });
  expect(text('.sn-done-h')).toBe('You’re in, Asha.');
  expect(text('.sn-done')).toContain('2 places are held for you');
  expect($('.sn-done a.btn').getAttribute('href')).toContain('calendar.google.com');
  expect($('form.sn-form')).toBeNull();
  expect($$('.sn-pulli i.is-open')).toHaveLength(11); // what the RPC said is left
  // a free place: no refund to speak of, just let the place go
  expect($$('.sn-done .sn-fine').pop().textContent).toBe('Can’t make it after all? Message us on WhatsApp so someone else can have your place.');
});

test('a free event needs an email too: it is never optional, and nothing is sent without one', async () => {
  await open({ ...base, price_inr: null });
  await start();
  expect(text('label[for="sn-r-email"] .sn-label')).toBe('Email');
  expect(el.textContent).not.toContain('(optional)');
  act(() => { type($('#sn-r-name'), 'Asha Rao'); type($('#sn-r-phone'), '9876543210'); });
  await submit();
  expect(reservePlaces).not.toHaveBeenCalled();
  expect($$('.sn-err').map((e) => e.textContent)).toEqual(['Your email, so we can send your confirmation and any changes.']);
  expect(document.activeElement).toBe($('#sn-r-email'));
  // and if the database refuses one without it all the same, it says so plainly
  act(() => { type($('#sn-r-email'), 'asha@example.com'); });
  reservePlaces.mockRejectedValue(new Error('email_required'));
  await submit();
  expect(text('.sn-failure')).toBe('Please add your email, so we can send your confirmation.');
});

test('an email, signed out: it says what goes there, and afterwards how to find the booking again', async () => {
  await open(base);
  await start();
  expect(text('label[for="sn-r-email"] .sn-hint')).toBe('Your confirmation, any changes and a reminder go here. Sign in with this email any time to see the booking under Your account.');
  act(() => { type($('#sn-r-name'), 'Asha Rao'); type($('#sn-r-phone'), '9876543210'); type($('#sn-r-email'), 'asha@example.com'); });
  reservePlaces.mockResolvedValue({ seats_left: 12 });
  await submit();
  expect(reservePlaces).toHaveBeenCalledWith(expect.objectContaining({ email: 'asha@example.com' }));
  expect(text('.sn-done-mail')).toBe('We’ll email the details to asha@example.com. To see it under Your account, sign in with that email.');
});

test('a refused booking shows the reason and keeps the form', async () => {
  await open(base);
  await start();
  act(() => { type($('#sn-r-name'), 'Asha'); type($('#sn-r-phone'), '9876543210'); type($('#sn-r-email'), 'asha@example.com'); });
  reservePlaces.mockRejectedValue(new Error('already_booked'));
  await submit();
  expect(text('.sn-failure')).toBe('This phone number already has a place reserved for this one.');
  expect($('form.sn-form')).not.toBeNull();
});

test.each([
  ['full', { seats_left: 0 }, 'Every place is taken.', 'Full', 'WhatsApp us'],
  ['cancelled', { status: 'cancelled' }, 'This event has been cancelled.', 'Cancelled', 'See what’s on'],
  ['past', { starts_at: iso(Date.now() - 2 * DAY), ends_at: iso(Date.now() - 2 * DAY + 3600e3) }, 'This one has passed.', 'This has passed', 'See what’s on'],
])('%s: no form and no Reserve, says so in the panel and in the facts', async (_, change, heading, word, button) => {
  await open({ ...base, ...change });
  expect($('form.sn-form')).toBeNull();
  expect(startBtn()).toBeUndefined();
  expect($('.sn-reserve-bar')).toBeNull();
  expect(text('.sn-closed .sn-done-h')).toBe(heading);
  // a cancelled event doesn't say who called it off: the organiser, or the café
  if (_ === 'cancelled') expect(text('.sn-closed p:nth-child(2)')).toBe('It has been called off. Have a look at what else is on.');
  expect(text('.sn-glance-state')).toBe(word);
  expect(text('.sn-closed .btn')).toBe(button);
  if (_ === 'full') expect($$('.sn-pulli i.is-open')).toHaveLength(0); // every dot taken
  else expect($('.sn-pulli')).toBeNull();
});

test('an outside event: the place links to a map, it says Linda’s curation, and a big room gets words, not dots', async () => {
  await open({ ...base, at_sanctuary: false, location: 'The Courtyard Cinema, Auroville', capacity: 60, seats_left: 60, price_inr: null });
  expect(text('.sn-detail-where .sn-glance-main')).toBe('The Courtyard Cinema, Auroville');
  const map = $('.sn-detail-where a');
  expect(map.textContent).toContain('Open in Google Maps');
  expect(map.getAttribute('href')).toContain('google.com/maps');
  expect(map.getAttribute('target')).toBe('_blank');
  expect(map.textContent).toContain('(opens a map)');
  expect(text('.sn-away-tag')).toBe('Linda’s curation');
  expect($('.sn-pulli')).toBeNull();
  expect(text('.sn-panel-places .sn-seats')).toBe('60 places left');
  expect(text('.sn-panel-price')).toBe('Free');
  expect(text('.sn-detail-price')).toBe('Free');
});

test('an organiser without a page is named, not linked; no limit means open to all', async () => {
  await open({ ...base, host_id: null, capacity: null, seats_left: null });
  expect($('a.sn-byline')).toBeNull();
  expect(text('.sn-byline')).toContain('Linda');
  expect(text('.sn-byline')).not.toContain('Visit organiser profile');
  expect(text('.sn-panel-places .sn-seats')).toBe('Open to all');
});

test('a visitor: the organiser’s name links to their profile', async () => {
  await open(base);
  expect($('.sn-owner-note')).toBeNull();
  expect(text('a.sn-byline')).toContain('Visit organiser profile');
  expect($('a.sn-byline').getAttribute('href')).toBe(`/sanctuary/hosts/${HOST}`);
  // the profile is told where it was opened from, so its back link returns here
  await act(async () => { $('a.sn-byline').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); });
  expect(JSON.parse(text('#probe'))).toEqual({ from: { path: `/sanctuary/${ID}`, label: 'Morning Hatha' } });
});

test('the organiser on their own event: their own words for it, and where to manage it', async () => {
  useAuth.mockImplementation(() => ({ user: { id: HOST, email: 'linda@example.com', user_metadata: {} }, loading: false }));
  await open(base);
  expect(text('.sn-owner-note')).toContain('You organise this. This is the page your guests see.');
  expect($$('.sn-owner-note a').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['Edit this event', `/sanctuary/host/edit/${ID}`],
    ['See your guests', `/sanctuary/host/rsvps/${ID}`],
  ]);
  expect(text('a.sn-byline')).toContain('Visit your profile');
  expect(text('a.sn-byline')).not.toContain('Visit organiser profile');
});

test.each(['cancelled', 'past'])('the organiser on their own %s event: guests, but no Edit — as on the dashboard', async (kind) => {
  useAuth.mockImplementation(() => ({ user: { id: HOST, email: 'linda@example.com', user_metadata: {} }, loading: false }));
  const gone = Date.now() - 3 * DAY;
  await open(kind === 'cancelled' ? { ...base, status: 'cancelled' } : { ...base, starts_at: iso(gone), ends_at: iso(gone + 75 * 60e3) });
  expect($$('.sn-owner-note a').map((a) => a.textContent)).toEqual(['See your guests']);
});

test('a link to something that isn’t on the calendar says so', async () => {
  await open(null);
  expect(text('.sn-empty-h')).toBe('This gathering isn’t on the calendar.');
  expect($('a.btn').getAttribute('href')).toBe('/sanctuary');
});

test('signed in: the account’s name, and its email fixed — so the place shows under Your account', async () => {
  useAuth.mockImplementation(() => ({
    user: { id: 'u1', email: 'asha@example.com', user_metadata: { full_name: 'Asha Rao' } }, loading: false, signOut: jest.fn(),
  }));
  await open(base);
  await start();
  expect($('.sn-google')).toBeNull(); // already signed in: no Google shortcut
  expect($('#sn-r-email')).toBeNull();
  expect(text('.acct-email-value')).toBe('asha@example.com');
  expect($('#sn-r-name').value).toBe('Asha Rao');
  expect(text('.acct-email-note')).toContain('You’re signed in, so this shows under Your account.');
  act(() => { type($('#sn-r-phone'), '98765 43210'); });
  reservePlaces.mockResolvedValue({ seats_left: 12 });
  await submit();
  expect(reservePlaces).toHaveBeenCalledWith({ offeringId: ID, name: 'Asha Rao', phone: '+919876543210', email: 'asha@example.com', seats: 1 });
  expect($('.sn-done a[href="/account"]')).not.toBeNull(); // and where to find it again
  expect(text('.sn-done-mail')).toBe('We’ll email the details to asha@example.com, and it’s under Your account.');
});

// ── Google, to fill the form ─────────────────────────────────────────────────

test('signed out: an optional Google shortcut over the fields; it comes back to this event', async () => {
  const signInWithGoogle = jest.fn(() => new Promise(() => {})); // the browser leaves for Google
  useAuth.mockImplementation(() => ({ user: null, loading: false, signInWithGoogle }));
  await open(base);
  await start();
  const google = $('.sn-rsvp .sn-google');
  expect(google.textContent).toBe('Sign in with Google');
  expect(google.className).not.toContain('forest'); // the form's one primary button is Reserve my place
  expect(google.getAttribute('type')).toBe('button');
  expect(text('.sn-rsvp-google .sn-hint')).toBe('Fills in your name and email, and keeps this booking under Your account.');
  expect($('#sn-r-email')).not.toBeNull(); // the typed way is all still there

  await act(async () => { google.click(); });
  expect(signInWithGoogle).toHaveBeenCalledWith(`/sanctuary/${ID}`);
  expect(googleReturn.is(ID)).toBe(true);
  expect(google.textContent).toBe('Opening Google…');
  expect(reservePlaces).not.toHaveBeenCalled();
});

test('Google out of reach: it says so, and nothing is left to reopen the form later', async () => {
  const signInWithGoogle = jest.fn(async () => ({ error: { message: 'network' } }));
  useAuth.mockImplementation(() => ({ user: null, loading: false, signInWithGoogle }));
  await open(base);
  await start();
  await act(async () => { $('.sn-google').click(); });
  expect(text('.sn-rsvp-google .sn-failure')).toBe('We couldn’t reach Google just now. Please try again.');
  expect(googleReturn.is(ID)).toBe(false);
});

test('back from Google: the form is open again, filled from the account, and the phone is next', async () => {
  googleReturn.mark(ID);
  // the session is still being made when the page loads: nothing about signing in is drawn yet
  useAuth.mockImplementation(() => ({ user: null, loading: true }));
  await open(base);
  expect($('form.sn-form')).not.toBeNull();
  expect($('.sn-google')).toBeNull();
  expect($('#sn-r-email')).toBeNull();
  expect(document.activeElement).not.toBe($('#sn-r-name'));
  expect(googleReturn.is(ID)).toBe(false); // used once

  useAuth.mockImplementation(() => ({
    user: { id: 'u1', email: 'asha@example.com', user_metadata: { full_name: 'Asha Rao' } }, loading: false, signOut: jest.fn(),
  }));
  await rerender();
  expect($('#sn-r-name').value).toBe('Asha Rao');
  expect(text('.acct-email-value')).toBe('asha@example.com');
  expect(document.activeElement).toBe($('#sn-r-phone'));
});

test.each([
  ['another event', () => googleReturn.mark('another-id')],
  ['an old one', () => sessionStorage.setItem('sn-reserve-google', JSON.stringify({ id: ID, at: Date.now() - 60 * 60e3 }))],
])('a sign-in note for %s doesn’t open the form', async (_, leave) => {
  leave();
  await open(base);
  expect($('form.sn-form')).toBeNull();
  expect(startBtn()).not.toBeUndefined();
});

// ── photos ──────────────────────────────────────────────────────────────────

test('one photo is shown as itself; several become a carousel, the cover first', async () => {
  await open({ ...base, image_path: `${HOST}/1.jpg` });
  expect($$('.sn-detail-img img').map((i) => i.getAttribute('src'))).toEqual([`https://img.test/${HOST}/1.jpg`]);
  expect($('.evc-photos')).toBeNull();
  act(() => root.unmount());

  await open({ ...base, image_path: `${HOST}/1.jpg`, gallery_paths: [`${HOST}/2.jpg`, `${HOST}/3.jpg`] });
  expect($('.sn-detail-img .evc-photos.is-page')).not.toBeNull();
  expect($$('.evc-slide')).toHaveLength(3);
  expect($('.evc-slide img').getAttribute('src')).toBe(`https://img.test/${HOST}/1.jpg`);
  expect($('.evc-slide img').getAttribute('loading')).toBe('eager');
  expect($$('.evc-arrow')).toHaveLength(2);
});

test('no photo: no picture and no empty frame — the title leads', async () => {
  await open(base);
  expect($('.sn-detail-img')).toBeNull();
  expect($('.sn-detail').classList.contains('has-poster')).toBe(false);
  expect($('.sn-detail-back').nextElementSibling).toBe($('.sn-detail-head'));
});

// The poster leads the page: in the source (so for Tab and a screen reader too,
// not moved with CSS), it stands before the title, the facts and the words.
test('the poster comes before the title and the details, one photo or several', async () => {
  const before = (a, b) => Boolean($(a).compareDocumentPosition($(b)) & Node.DOCUMENT_POSITION_FOLLOWING);
  const leads = () => {
    expect($('.sn-detail').classList.contains('has-poster')).toBe(true);
    // straight after the back link, straight before the header
    expect($('.sn-detail-back').nextElementSibling).toBe($('.sn-detail-img'));
    expect($('.sn-detail-img').nextElementSibling).toBe($('.sn-detail-head'));
    for (const after of ['h1.sn-detail-title', '.sn-glance', '.sn-detail-about', '.sn-detail-video', '.sn-panel', '.sn-more']) {
      expect(before('.sn-detail-img', after)).toBe(true);
    }
    // and the rest keeps its order: what it is, the facts, the words, the video, the form, the other dates
    expect(before('h1.sn-detail-title', '.sn-glance')).toBe(true);
    expect(before('.sn-glance', '.sn-detail-about')).toBe(true);
    expect(before('.sn-detail-about', '.sn-detail-video')).toBe(true);
    expect(before('.sn-detail-video', '.sn-panel')).toBe(true);
    expect(before('.sn-panel', '.sn-more')).toBe(true);
  };
  const row = { ...base, series_id: 's1', image_path: `${HOST}/1.jpg`, video_url: 'https://youtu.be/dQw4w9WgXcQ' };
  await open(row, [row, later(1, { series_id: 's1' })]);
  expect($('.sn-detail-img > img')).not.toBeNull();
  leads();
  act(() => root.unmount());

  const many = { ...row, gallery_paths: [`${HOST}/2.jpg`] };
  await open(many, [many, later(1, { series_id: 's1' })]);
  expect($('.sn-detail-img .evc-photos.is-page')).not.toBeNull();
  leads();
});

describe('paying online for a paid event', () => {
  const fill = () => act(() => {
    type($('#sn-r-name'), 'Asha Rao'); type($('#sn-r-phone'), '9876543210'); type($('#sn-r-seats'), '2');
  });

  test('switched off, a paid event is paid at the venue, as before', async () => {
    await open(base);
    expect(text('.sn-panel-per')).toBe('per person, paid at the venue');
    await start();
    expect($('.sn-pay-total')).toBeNull();
    expect(text('.sn-submit')).toBe('Reserve my place');
  });

  test('switched on: the total with tax, the email asked for, and off to Razorpay', async () => {
    getPaymentState.mockResolvedValue(PAY_ON);
    await open(base);
    expect(text('.sn-panel-per')).toBe('per person, plus 5% tax, paid online when you reserve');
    expect($$('.sn-glance-sub').map((e) => e.textContent)).toContain('per person, plus 5% tax, paid online when you reserve');
    await start();
    fill();
    expect(text('.sn-pay-total strong')).toBe('₹1,050');
    expect(text('.sn-pay-breakdown')).toBe('₹1,000 + ₹50 tax (5%)');
    expect(text('.sn-submit')).toBe('Pay ₹1,050 and reserve');

    await submit();   // no email yet
    expect(payForPlaces).not.toHaveBeenCalled();
    expect($$('.sn-err').map((e) => e.textContent)).toEqual(['Your email, so we can send your confirmation and receipt.']);

    act(() => { type($('#sn-r-email'), 'asha@example.com'); });
    payForPlaces.mockResolvedValue({ redirectUrl: 'https://rzp.io/i/evt' });
    await submit();
    expect(payForPlaces).toHaveBeenCalledWith({ offeringId: ID, name: 'Asha Rao', phone: '+919876543210', email: 'asha@example.com', seats: 2 });
    expect(reservePlaces).not.toHaveBeenCalled();
    expect(goToPayment).toHaveBeenCalledWith('https://rzp.io/i/evt');
    expect(text('.sn-submit')).toBe('Opening payment…');
  });

  test('a refusal says why, nothing is charged, and the form stays', async () => {
    getPaymentState.mockResolvedValue(PAY_ON);
    await open(base);
    await start();
    fill();
    act(() => { type($('#sn-r-email'), 'asha@example.com'); });
    payForPlaces.mockRejectedValue(new BookingError('full', 409));
    await submit();
    expect(text('.sn-failure')).toBe('Not enough places left. Try fewer, or message us to join the waitlist.');
    expect(goToPayment).not.toHaveBeenCalled();
    expect(text('.sn-submit')).toBe('Pay ₹1,050 and reserve');
  });

  test('a free event is reserved as before, even when paying online is on', async () => {
    getPaymentState.mockResolvedValue(PAY_ON);
    await open({ ...base, price_inr: 0 });
    await start();
    expect($('.sn-pay-total')).toBeNull();
    expect(text('.sn-submit')).toBe('Reserve my place');
  });
});

describe('price options (POS 20261218000000)', () => {
  const OPTS = [
    { id: 'adult', label: 'Adult', price_inr: 500, places: 1 },
    { id: 'couple', label: 'Couple', price_inr: 900, places: 2 },
  ];
  const opts = { ...base, price_inr: 500, price_options: OPTS };
  const plus = (label) => $$('.sn-step').find((b) => b.getAttribute('aria-label') === `One more: ${label}`);
  const minus = (label) => $$('.sn-step').find((b) => b.getAttribute('aria-label') === `One fewer: ${label}`);
  const details = () => act(() => {
    type($('#sn-r-name'), 'Asha Rao'); type($('#sn-r-phone'), '9876543210'); type($('#sn-r-email'), 'asha@example.com');
  });

  test('the panel lists every price, and the glance says from the lowest', async () => {
    await open(opts);
    expect($$('.sn-panel-opts li').map((li) => li.textContent)).toEqual(['Adult₹500', 'Couplecounts as 2 places₹900']);
    expect(text('.sn-panel-per')).toBe('paid at the venue');
    expect($$('.sn-glance-main').map((e) => e.textContent)).toContain('From ₹500');
  });

  test('a count of each, the places they make, and only ids and counts sent', async () => {
    await open(opts);
    await start();
    expect($('#sn-r-seats').tagName).toBe('FIELDSET');
    // starts at one of the first, as the plain form starts at one place
    expect($$('.sn-step-n').map((e) => e.firstChild.textContent)).toEqual(['1', '0']);
    act(() => { plus('Couple').click(); plus('Couple').click(); });
    expect(text('#sn-r-seats .sn-hint')).toBe('5 places, up to 6 in one booking.');
    // one more Couple would make 7
    expect(plus('Couple').disabled).toBe(true);
    expect(plus('Adult').disabled).toBe(false);
    expect(text('.sn-pay-total strong')).toBe('₹2,300');   // at the venue: 500 + 2 × 900
    details();
    reservePlaces.mockResolvedValue({ seats_left: 8 });
    await submit();
    expect(reservePlaces).toHaveBeenCalledWith({
      offeringId: ID, name: 'Asha Rao', phone: '+919876543210', email: 'asha@example.com', seats: 5,
      tickets: [{ id: 'adult', qty: 1 }, { id: 'couple', qty: 2 }],
    });
    expect(text('.sn-done')).toContain('5 places are held for you (1 × Adult, 2 × Couple)');
  });

  test('nothing chosen is said in words, and nothing is sent', async () => {
    await open(opts);
    await start();
    act(() => { minus('Adult').click(); });
    details();
    await submit();
    expect(reservePlaces).not.toHaveBeenCalled();
    expect(text('#sn-r-seats .sn-err')).toBe('Choose at least one place.');
  });

  test('few places left: + stops there, and a Couple that won’t fit can’t be added', async () => {
    await open({ ...opts, capacity: 15, seats_left: 1 });
    await start();
    expect(plus('Couple').disabled).toBe(true);
    expect(plus('Adult').disabled).toBe(true);   // the one Adult already takes the last place
    expect(text('#sn-r-seats .sn-hint')).toBe('1 place, 1 left.');
  });

  test('paid online: the total is the lines’, and Razorpay gets the ids and counts', async () => {
    getPaymentState.mockResolvedValue(PAY_ON);
    await open(opts);
    await start();
    act(() => { plus('Adult').click(); plus('Couple').click(); });
    expect(text('.sn-pay-total strong')).toBe('₹1,995');
    expect(text('.sn-pay-breakdown')).toBe('₹1,900 + ₹95 tax (5%)');
    details();
    payForPlaces.mockResolvedValue({ redirectUrl: 'https://rzp.io/i/evt' });
    await submit();
    expect(payForPlaces).toHaveBeenCalledWith({
      offeringId: ID, name: 'Asha Rao', phone: '+919876543210', email: 'asha@example.com', seats: 4,
      tickets: [{ id: 'adult', qty: 2 }, { id: 'couple', qty: 1 }],
    });
  });
});
