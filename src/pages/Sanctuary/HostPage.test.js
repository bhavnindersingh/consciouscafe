import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import HostPage, { validateIntro } from './HostPage';
import {
  getMyHost, requestToHost, updateMyHost, listMyGatherings, listRsvps, getMyGathering, saveGathering, listRoomBusy,
  listSeries, createSeries, updateSeries, setGatheringStatus, deleteDraft, uploadImage, acceptAgreement,
  setRsvpStatus, setSeriesStatus,
} from '../../services/sanctuaryService';
import { AGREE_FIRST } from './agreementGate';
import { useAuth } from '../../context/AuthContext';
import { formatWhen, formatDay, formatClock, istToIso, istToday, addDays, isoToIstParts, seriesMaxUntil, againForm, offeringToForm } from '../../utils/sanctuary';
import { FACILITATOR_AGREEMENT } from '../../data/facilitatorAgreement';

jest.mock('../../services/sanctuaryService', () => ({
  getMyHost: jest.fn(),
  requestToHost: jest.fn(),
  updateMyHost: jest.fn(),
  listMyGatherings: jest.fn(),
  getMyGathering: jest.fn(),
  saveGathering: jest.fn(),
  setGatheringStatus: jest.fn(),
  deleteDraft: jest.fn(),
  listRsvps: jest.fn(),
  setRsvpStatus: jest.fn(),
  uploadImage: jest.fn(),
  removeImage: jest.fn(),
  imageUrl: (p) => (p ? `https://img.test/${p}` : null),
  videoFileUrl: () => '',
  createSeries: jest.fn(),
  updateSeries: jest.fn(),
  setSeriesStatus: jest.fn(),
  deleteSeriesDrafts: jest.fn(),
  uploadVideo: jest.fn(),
  removeVideo: jest.fn(),
  listRoomBusy: jest.fn(),
  listSeries: jest.fn(),
  acceptAgreement: jest.fn(),
}));
jest.mock('../../context/AuthContext', () => ({ useAuth: jest.fn() }));
// paying online off, as before (and no database call from a test)
jest.mock('../../services/sanctuaryPayService', () => ({ getPaymentState: () => Promise.resolve({ enabled: false, tax_rate: 5, hold_minutes: 10 }) }));
// the framing tool's browser half (decode, canvas): jsdom has neither
// (their behaviour is set in beforeEach: this project's jest resets mocks before every test)
jest.mock('./framePhoto', () => ({ loadPhoto: jest.fn(), exportFrame: jest.fn() }));

global.IS_REACT_ACT_ENVIRONMENT = true;

const UID = '82939aa2-4724-488c-b22f-c8103b76c1b2';
const ASHA = { id: UID, email: 'asha@example.com', user_metadata: { full_name: 'Asha Rao' } };
const row = (over = {}) => ({
  user_id: UID, display_name: 'Asha Rao', email: 'asha@example.com', phone: null, link: null, bio: null, intro: null,
  tagline: null, avatar_path: null, cover_path: null, gallery_paths: [], place_name: null, place_address: null,
  status: 'approved', ...over,
});

let root; let el; let auth;
beforeEach(() => {
  el = document.createElement('div'); document.body.appendChild(el);
  [getMyHost, requestToHost, listMyGatherings, listRsvps, getMyGathering, saveGathering, listRoomBusy,
    listSeries, createSeries, updateSeries, setGatheringStatus, deleteDraft].forEach((f) => f.mockReset());
  listRoomBusy.mockResolvedValue([]);
  listMyGatherings.mockResolvedValue([]);
  listRsvps.mockResolvedValue([]);
  auth = { user: ASHA, loading: false, signOut: jest.fn(async () => ({ error: null })), refreshHost: jest.fn() };
  useAuth.mockImplementation(() => auth);
});
afterEach(() => { if (root) act(() => root.unmount()); root = null; el.remove(); });

async function open(path = '/sanctuary/host', state = undefined) {
  root = createRoot(el);
  await act(async () => {
    root.render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}>
          <Routes><Route path="/sanctuary/host/*" element={<HostPage />} /></Routes>
        </MemoryRouter>
      </HelmetProvider>,
    );
  });
}
const $ = (sel) => el.querySelector(sel);
const text = (sel) => $(sel)?.textContent.replace(/\s+/g, ' ').trim();
const byText = (sel, t) => [...el.querySelectorAll(sel)].find((n) => n.textContent.trim() === t);
const type = (input, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

test('the introduction is a note to the Conscious team: it asks for one, and never calls it a profile', () => {
  expect(validateIntro({ displayName: 'Asha', intro: '', link: '', phone: '' }).errors.intro).toMatch(/few lines/);
  expect(validateIntro({ displayName: 'Asha', intro: 'Hi there', link: '', phone: '' }).errors.intro).toMatch(/A little more/);
  const ok = validateIntro({ displayName: ' Asha ', intro: '  I hold sound baths, monthly, in Auroville.  ', link: '', phone: ' 98765 43210 ' });
  expect(ok.errors).toEqual({});
  expect(ok.value).toEqual({ displayName: 'Asha', intro: 'I hold sound baths, monthly, in Auroville.', link: '', phone: '98765 43210' });
  // the phone is required: the Conscious team must be able to reach every organiser
  expect(validateIntro({ displayName: 'Asha', intro: 'I hold sound baths, monthly.', link: '', phone: '' }).errors.phone).toMatch(/Add your phone number/);
  expect(validateIntro({ displayName: 'Asha', intro: 'I hold sound baths, monthly.', link: '', phone: '12345' }).errors.phone).toMatch(/10 to 15 digits/);
});

test('signed in for the first time: introduce yourself — step two of three, name filled from Google', async () => {
  getMyHost.mockResolvedValue(null);
  await open();
  expect(text('h1')).toBe('Introduce yourself');
  expect(text('.sn-join [aria-current="step"]')).toBe('2Introduce yourself');
  expect(text('.sn-join .is-done')).toContain('Sign in');
  expect($('#sn-h-name').value).toBe('Asha Rao');
  expect(text('label[for="sn-h-intro"] .sn-label')).toBe('Your introduction');
  expect(el.textContent).not.toMatch(/becomes your profile/);
  expect(text('.sn-gate-who')).toContain('asha@example.com');
});

test('signed in as a guest, not an organiser: asking to organise is optional and apart from their account', async () => {
  getMyHost.mockResolvedValue(null);
  await open();
  // said before the form: who it's for, that their bookings account stays as it is, and the way back to it
  const note = $('.sn-gate-note');
  expect(note.compareDocumentPosition($('.sn-intro-form')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(text('.sn-gate-note')).toMatch(/only for people who’d like to hold classes, workshops or events/);
  expect(text('.sn-gate-note')).toMatch(/Your account \(your bookings and orders\) stays just as it is/);
  expect(text('.sn-gate-note')).toMatch(/nothing is sent until you agree/);
  const back = byText('a', 'Go to your account');
  expect(back.getAttribute('href')).toBe('/account');
  // only one way back to the account on the page
  expect([...el.querySelectorAll('a')].filter((a) => a.getAttribute('href') === '/account')).toHaveLength(1);
  // opening the page asks nothing and sends nothing
  expect($('[role="dialog"]')).toBeNull();
  expect(requestToHost).not.toHaveBeenCalled();
});

test('sending it: the text goes to intro, not the public bio; then they see what they sent', async () => {
  getMyHost.mockResolvedValue(null);
  await open();
  // nothing written yet: say what's missing, and go there
  await act(async () => { byText('button', 'Send my introduction').click(); });
  expect(requestToHost).not.toHaveBeenCalled();
  expect(document.activeElement.id).toBe('sn-h-intro');
  expect(text('label[for="sn-h-intro"] .sn-err')).toMatch(/few lines/);

  const intro = 'I hold sound baths and would love a monthly evening at the Sanctuary.';
  type($('#sn-h-intro'), intro);
  type($('#sn-h-phone'), '+91 98765 43210');
  requestToHost.mockResolvedValue(row({ status: 'requested', intro, phone: '+91 98765 43210' }));
  await act(async () => { byText('button', 'Send my introduction').click(); });
  // the facilitator agreement comes first: nothing is sent until they agree
  expect(requestToHost).not.toHaveBeenCalled();
  expect($('[role="dialog"]').getAttribute('aria-modal')).toBe('true');
  await act(async () => { byText('button', 'Agree and continue').click(); });
  expect(requestToHost).toHaveBeenCalledWith(UID, { displayName: 'Asha Rao', intro, link: '', phone: '+91 98765 43210', agreementVersion: FACILITATOR_AGREEMENT.version });
  expect(requestToHost.mock.calls[0][1]).not.toHaveProperty('bio');
  expect(auth.refreshHost).toHaveBeenCalled();
  expect(text('h1')).toBe('Thank you, Asha. Your introduction is with us.');
  expect(text('.sn-join [aria-current="step"]')).toBe('3Hear from us');
  expect(text('.sn-yours-intro')).toBe(intro);
});

const INTRO = 'I hold sound baths and would love a monthly evening at the Sanctuary.';

test('no phone, no request: the form asks for it before anything else happens', async () => {
  getMyHost.mockResolvedValue(null);
  await open();
  expect(text('label[for="sn-h-phone"] .sn-label')).toBe('Phone');
  expect($('#sn-h-phone').required).toBe(true);
  // asked before the one optional field
  expect($('#sn-h-phone').compareDocumentPosition($('#sn-h-link')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  type($('#sn-h-intro'), 'I hold sound baths and would love a monthly evening at the Sanctuary.');
  await act(async () => { byText('button', 'Send my introduction').click(); });
  expect($('[role="dialog"]')).toBeNull();
  expect(requestToHost).not.toHaveBeenCalled();
  expect(document.activeElement.id).toBe('sn-h-phone');
  expect(text('label[for="sn-h-phone"] .sn-err')).toMatch(/Add your phone number/);
});

test('a page open from before the rule: the database’s refusal is said the way the form says it', async () => {
  await readyToSend();
  requestToHost.mockRejectedValueOnce(Object.assign(new Error('new row for relation "sanctuary_hosts" violates check constraint "sanctuary_hosts_phone_required"'), { code: '23514' }));
  await act(async () => { byText('button', 'Agree and continue').click(); });
  expect(text('.sn-failure')).toBe('Add your phone number, so the Conscious team can reach you.');
});

test('the profile can’t be saved without a phone either', async () => {
  const scroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {};
  try {
    getMyHost.mockResolvedValue(row({ phone: null }));
    await open('/sanctuary/host/profile');
    expect(text('label[for="sn-p-phone"] .sn-label')).toBe('Phone');
    expect($('#sn-p-phone').required).toBe(true);
    await act(async () => { byText('button', 'Save your profile').click(); });
    expect(updateMyHost).not.toHaveBeenCalled();
    expect(document.activeElement.id).toBe('sn-p-phone');
    expect(text('label[for="sn-p-phone"] .sn-err')).toMatch(/Add your phone number/);
  } finally {
    Element.prototype.scrollIntoView = scroll;
  }
});
async function readyToSend() {
  getMyHost.mockResolvedValue(null);
  await open();
  type($('#sn-h-intro'), INTRO);
  type($('#sn-h-phone'), '98765 43210');
  await act(async () => { byText('button', 'Send my introduction').click(); });
}

test('the facilitator agreement: its whole text, who signs, and focus on the text — never on Agree', async () => {
  // told before they press Send, with a link that doesn't lose what they typed
  getMyHost.mockResolvedValue(null);
  await open();
  const note = $('.sn-agree-note a');
  expect(note.getAttribute('href')).toBe('/facilitator-agreement');
  expect(note.getAttribute('target')).toBe('_blank');
  expect($('[role="dialog"]')).toBeNull();

  type($('#sn-h-intro'), INTRO);
  type($('#sn-h-phone'), '98765 43210');
  await act(async () => { byText('button', 'Send my introduction').click(); });
  const dialog = $('[role="dialog"]');
  expect(text('#sn-agree-h')).toBe('Facilitator agreement');
  expect(dialog.querySelectorAll('.sn-agree-text h4')).toHaveLength(FACILITATOR_AGREEMENT.sections.length);
  FACILITATOR_AGREEMENT.sections.flatMap((s) => s.paragraphs).forEach((p) => expect(dialog.textContent).toContain(p));
  expect(dialog.textContent).not.toMatch(/\[(State|City)/);
  expect(text('.sn-agree-sign')).toBe('Agreeing is your signature, as Asha Rao, and sends your introduction.');
  expect(text('.sn-agree-record')).toContain('asha@example.com');
  // only the heading, that line and the buttons sit outside the scrolling text
  expect([...dialog.children].map((c) => c.className)).toEqual(['sn-dialog-h', 'sn-agree-text', 'sn-agree-sign', 'sn-dialog-acts']);
  expect(document.activeElement).toBe($('.sn-agree-text'));
});

test('going back from the agreement sends nothing and keeps what they typed — by the button or Escape', async () => {
  await readyToSend();
  await act(async () => { byText('button', 'Go back').click(); });
  expect($('[role="dialog"]')).toBeNull();
  expect(requestToHost).not.toHaveBeenCalled();
  expect($('#sn-h-intro').value).toBe(INTRO);
  expect(document.activeElement).toBe(byText('button', 'Send my introduction'));

  await act(async () => { byText('button', 'Send my introduction').click(); });
  await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect($('[role="dialog"]')).toBeNull();
  expect(requestToHost).not.toHaveBeenCalled();
  expect($('#sn-h-intro').value).toBe(INTRO);
  expect(document.activeElement).toBe(byText('button', 'Send my introduction'));
});

test('agreed, but the request didn’t land: the agreement closes, the form says so, and they can try again', async () => {
  await readyToSend();
  requestToHost.mockRejectedValueOnce(new Error('Network trouble'));
  await act(async () => { byText('button', 'Agree and continue').click(); });
  expect($('[role="dialog"]')).toBeNull();
  expect(text('.sn-failure')).toBe('Network trouble');
  expect($('#sn-h-intro').value).toBe(INTRO);
  expect(byText('button', 'Send my introduction').disabled).toBe(false);
  // focus is back on Send, not lost to the page
  expect(document.activeElement).toBe(byText('button', 'Send my introduction'));
});

test('waiting on an older request: its text was in bio, and still shows as what they sent', async () => {
  getMyHost.mockResolvedValue(row({ status: 'requested', bio: 'Potter, ten years.' }));
  await open();
  expect(text('.sn-yours-intro')).toBe('Potter, ten years.');
  expect(byText('a', 'Message us on WhatsApp ↗').getAttribute('target')).toBe('_blank');
});

test('“Not you?” signs out and stays here, on the sign-in', async () => {
  getMyHost.mockResolvedValue(null);
  await open();
  await act(async () => { byText('button', 'Not you? Sign out').click(); });
  expect(auth.signOut).toHaveBeenCalled();
});

test('just approved: a short list to get ready — profile first, then the first event; no Sign out here', async () => {
  getMyHost.mockResolvedValue(row());
  await open();
  expect(text('.sn-setup-h')).toBe('Get ready for your first event');
  const steps = [...el.querySelectorAll('.sn-setup-list li')];
  expect(steps).toHaveLength(3);
  expect(steps[0].className).toBe('is-done');
  expect(steps[1].textContent).toContain('Add a profile photo, a few lines about your work and a cover photo.');
  // the next step is the one primary button
  expect(steps[1].querySelector('.btn').textContent).toBe('Build your profile');
  expect(steps[1].querySelector('.btn').classList.contains('forest')).toBe(true);
  expect(steps[2].querySelector('.btn').classList.contains('forest')).toBe(false);
  expect(byText('button', 'Sign out')).toBeUndefined();
  // one primary button on the page: the next step, not the header's Create an event
  expect(el.querySelectorAll('.btn.forest')).toHaveLength(1);
  expect(el.querySelectorAll('.sn-empty .btn')).toHaveLength(0);
});

test('profile built, no event yet: the event is the next step', async () => {
  getMyHost.mockResolvedValue(row({ avatar_path: `${UID}/a.jpg`, bio: 'Potter.', cover_path: `${UID}/c.jpg` }));
  await open();
  const steps = [...el.querySelectorAll('.sn-setup-list li')];
  expect(steps[1].className).toBe('is-done');
  expect(steps[2].querySelector('.btn').textContent).toBe('Create an event');
  expect(steps[2].querySelector('.btn').classList.contains('forest')).toBe(true);
});

test('events made but the profile isn’t finished: the list stays, but Create an event is primary again', async () => {
  getMyHost.mockResolvedValue(row({ avatar_path: `${UID}/a.jpg`, bio: 'Potter.' }));
  listMyGatherings.mockResolvedValue([{
    id: 'e1', kind: 'event', title: 'Clay evening', status: 'draft', starts_at: new Date(Date.now() + 864e5).toISOString(),
    ends_at: new Date(Date.now() + 8.64e7 + 7.2e6).toISOString(), location: 'Conscious Sanctuary, Auroville Road', series_id: null,
  }]);
  await open();
  expect(text('.sn-setup-h')).toBe('Finish your profile');
  expect(text('.sn-setup-list li:nth-child(2)')).toContain('Add a cover photo.');
  expect(byText('.sn-dash-tools button', 'Create an event').classList.contains('forest')).toBe(true);
});

test('profile built and an event made: the list is gone', async () => {
  getMyHost.mockResolvedValue(row({ avatar_path: `${UID}/a.jpg`, bio: 'Potter.', cover_path: `${UID}/c.jpg` }));
  listMyGatherings.mockResolvedValue([{
    id: 'e1', kind: 'event', title: 'Clay evening', status: 'draft', starts_at: new Date(Date.now() + 864e5).toISOString(),
    ends_at: new Date(Date.now() + 8.64e7 + 7.2e6).toISOString(), location: 'Conscious Sanctuary, Auroville Road', series_id: null,
  }]);
  await open();
  expect($('.sn-setup')).toBeNull();
});

test('signed out: the invitation names the same three steps', async () => {
  auth = { ...auth, user: null };
  await open();
  expect(text('h1')).toBe('Organise with the Sanctuary');
  expect([...el.querySelectorAll('.sn-signin-steps strong')].map((s) => s.textContent)).toEqual(['Sign in', 'Introduce yourself', 'Hear from us.']);
  // someone who already books with us: the same sign-in, and signing in isn't joining
  expect(text('.sn-fine')).toBe('Already book or order with us? It’s the same sign-in, and your bookings stay under Your account. Signing in alone doesn’t make you an organiser.');
});

// ── the dashboard after Send for review, and what a title opens ─────────────

const DAY = 864e5;
const at = (days, hours = 0) => new Date(Date.now() + days * DAY + hours * 36e5).toISOString();
const event = (over = {}) => ({
  id: 'b7a6c1d2-0000-4000-8000-000000000001', kind: 'class', title: 'Morning Hatha', description: '', status: 'published',
  starts_at: at(5), ends_at: at(5, 1), location: 'Conscious Sanctuary, Auroville Road', at_sanctuary: true,
  // every event sent for review or live has a cover photo (hasCover); a test that needs none says so
  price_inr: null, capacity: null, image_path: `${UID}/cover.jpg`, video_url: null, video_path: null, series_id: null, ...over,
});
const built = (over = {}) => row({ avatar_path: `${UID}/a.jpg`, bio: 'Potter.', cover_path: `${UID}/c.jpg`, ...over });
const selectedTab = () => text('[role="tab"][aria-selected="true"]');

test('two tabs: everything not over is in Upcoming, so nothing hides behind a tab', async () => {
  getMyHost.mockResolvedValue(built());
  listMyGatherings.mockResolvedValue([event(), event({ id: 'b7a6c1d2-0000-4000-8000-000000000009', title: 'Sound bath', status: 'in_review' })]);
  await open();
  expect([...el.querySelectorAll('[role="tab"]')].map((t) => t.firstChild.textContent)).toEqual(['Upcoming', 'Past']);
  expect(selectedTab()).toBe('Upcoming2');
  // each event is its postcard, with where it stands across its top — the waiting one first
  expect($('.sn-hcard-band .sn-status').textContent).toBe('In review');
  expect(text('.sn-hcard-say')).toBe('Waiting for the Conscious team');
  expect(counts()).toEqual(['All 2', '1 in review', '1 approved']);
});

test('saving an event that’s waiting for review: it shows under Waiting for the Conscious team, and never claims it’s live', async () => {
  getMyHost.mockResolvedValue(built());
  const waiting = event({ status: 'in_review' });
  getMyGathering.mockResolvedValue(waiting);
  saveGathering.mockResolvedValue(waiting);
  listMyGatherings.mockResolvedValue([waiting, event({ id: 'b7a6c1d2-0000-4000-8000-000000000002', title: 'Kirtan' })]);
  await open(`/sanctuary/host/edit/${waiting.id}`);
  expect(text('h1')).toBe('Edit event');
  await act(async () => { byText('button', 'Save changes').click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(saveGathering).toHaveBeenCalled();
  expect(text('.sn-notice')).toContain('Changes saved. It goes live once the Conscious team approves it.');
  expect(el.textContent).not.toContain('They’re live now');
  // a live event exists, and this one is on the same page, its band saying it's waiting
  expect(rowOf('Morning Hatha').querySelector('.sn-hcard-say').textContent).toBe('Waiting for the Conscious team');
});

test('a card opens the event: a live one’s page, a draft’s editor; a cancelled one stays plain', async () => {
  getMyHost.mockResolvedValue(built());
  const live = event();
  const draft = event({ id: 'b7a6c1d2-0000-4000-8000-000000000003', title: 'Clay evening', status: 'draft' });
  const off = event({ id: 'b7a6c1d2-0000-4000-8000-000000000004', title: 'Sound bath', status: 'cancelled' });
  listMyGatherings.mockResolvedValue([live, draft, off]);
  await open();
  // the postcard guests see, its title the link, the way in in the organiser's words
  const card = (t) => [...el.querySelectorAll('.sn-hcard .evc')].find((c) => c.querySelector('.evc-title').textContent === t);
  expect(card('Morning Hatha').querySelector('.evc-link').getAttribute('href')).toBe(`/sanctuary/${live.id}`);
  expect(card('Morning Hatha').querySelector('.evc-go').textContent).toBe('See it live');
  expect(card('Clay evening').querySelector('.evc-link').getAttribute('href')).toBe(`/sanctuary/host/edit/${draft.id}`);
  expect(card('Clay evening').querySelector('.evc-go').textContent).toBe('Edit');
  expect(card('Sound bath').querySelector('.evc-link')).toBeNull();
  expect(card('Sound bath').querySelector('.evc-go')).toBeNull();
  // its photo, as guests see it
  expect(card('Morning Hatha').querySelector('.evc-slide img').getAttribute('src')).toBe(`https://img.test/${UID}/cover.jpg`);
  // nobody's organiser name on their own card
  expect(card('Morning Hatha').querySelector('.evc-meta').textContent).not.toContain('with Asha');
});

// ── where each event stands: approved, sent back, waiting, happening now ────

const ymd = (n) => addDays(istToday(), n); // a date in Auroville, n days from today
const isoDay = (o) => isoToIstParts(o.starts_at).date;
const id = (n) => `b7a6c1d2-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
// Upcoming's cards in order, by where each stands; and the counts over them
const states = () => [...el.querySelectorAll('.sn-hcards > .sn-hcard')].map((c) => c.className.match(/\bst-(\w+)/)[1]);
const counts = () => [...el.querySelectorAll('.sn-overview-item')].map((b) => b.textContent.replace(/\s+/g, ' ').trim());
// an event's card (Upcoming) or row (Past, a class's dates), by its title
const rowOf = (t) => [...el.querySelectorAll('.sn-hcard, .sn-hrow')].find((r) => r.querySelector('.evc-title, .sn-row-title')?.textContent === t);
const tab = (name) => act(async () => { [...el.querySelectorAll('[role="tab"]')].find((t) => t.firstChild.textContent === name).click(); });

const MIX = () => [
  event({ id: id(1), title: 'Morning Hatha', reviewed_at: '2026-11-20T06:00:00Z' }),
  event({ id: id(2), title: 'Kirtan', starts_at: at(0, -1), ends_at: at(0, 1) }),
  event({ id: id(3), title: 'Clay evening', status: 'draft', review_note: 'Please add the address.', reviewed_at: '2026-11-21T06:00:00Z' }),
  event({ id: id(4), title: 'Sound bath', status: 'in_review', submitted_at: '2026-11-22T06:00:00Z' }),
  event({ id: id(5), title: 'Breathwork', status: 'draft' }),
];

test('Upcoming is one grid, most urgent first, each card saying where it stands and what next; the counts narrow it', async () => {
  getMyHost.mockResolvedValue(built());
  listMyGatherings.mockResolvedValue(MIX());
  await open();
  expect(states()).toEqual(['sent_back', 'now', 'in_review', 'live', 'draft']);
  expect(counts()).toEqual(['All 5', '1 sent back', '1 happening now', '1 in review', '1 approved', '1 draft']);
  // Approved is filled, waiting drawn in lines — the band says the word and what it means
  expect(rowOf('Morning Hatha').querySelector('.sn-hcard-band').className).toContain('st-live');
  expect(rowOf('Morning Hatha').querySelector('.sn-hcard-say').textContent).toBe('On the calendar, guests can book');
  expect(rowOf('Breathwork').querySelector('.sn-hcard-say').textContent).toBe('Only you can see it');
  expect(rowOf('Kirtan').querySelector('.sn-status').textContent).toBe('Happening now');
  const live = rowOf('Morning Hatha');
  expect(live.querySelector('.sn-status').textContent).toBe('Approved');
  expect(live.querySelector('.sn-hrow-state').textContent).toBe('On the calendar since Fri 20 Nov');

  const back = rowOf('Clay evening');
  expect(back.querySelector('.sn-status').textContent).toBe('Sent back');
  expect(back.querySelector('.sn-hrow-note').textContent).toBe('The Conscious team’s note: “Please add the address.”');
  expect(back.querySelector('.sn-hrow-state').textContent).toBe('Sent back Sat 21 Nov');
  // changing it comes first; once changed (saved as a draft), it goes back from here
  expect(byText('a', 'Make changes').getAttribute('href')).toBe(`/sanctuary/host/edit/${id(3)}`);
  expect(byText('a', 'Make changes').className).toContain('strong');
  expect(byText('button', 'Send again').className).not.toContain('strong');
  expect(rowOf('Sound bath').querySelector('.sn-hrow-state').textContent).toBe('Sent for review Sun 22 Nov · you’ll hear by email');
  expect(rowOf('Breathwork').querySelector('.sn-status').textContent).toBe('Draft');

  // one count shows just those; again, or All, shows everything
  const only = (label) => act(async () => { [...el.querySelectorAll('.sn-overview-item')].find((b) => b.textContent.replace(/\s+/g, ' ').trim() === label).click(); });
  await only('1 approved');
  expect(states()).toEqual(['live']);
  expect($('.sn-overview-item[aria-pressed="true"]').textContent.replace(/\s+/g, ' ').trim()).toBe('1 approved');
  await only('1 approved');
  expect(states()).toHaveLength(5);
  await only('1 in review');
  expect(states()).toEqual(['in_review']);
  await only('All 5');
  expect(states()).toHaveLength(5);
});

test('a draft with no cover photo can’t be sent from the dashboard: the row says so and opens the editor', async () => {
  getMyHost.mockResolvedValue(built());
  const S = 'c0c0c0c0-0000-4000-8000-000000000001';
  listMyGatherings.mockResolvedValue([
    event({ id: id(41), title: 'Clay hour', status: 'draft', image_path: null }),
    event({ id: id(42), title: 'Breathwork', status: 'draft' }),
    ...[7, 14].map((d, i) => event({ id: id(43 + i), title: 'Yin', status: 'draft', image_path: null, series_id: S, starts_at: at(d), ends_at: at(d, 1) })),
  ]);
  await open();
  const bare = rowOf('Clay hour');
  expect(bare.querySelector('.sn-hrow-state').textContent).toBe('Add a cover photo to send it for review');
  expect([...bare.querySelectorAll('button')].some((b) => b.textContent === 'Send for review')).toBe(false);
  expect([...bare.querySelectorAll('a')].find((a) => a.textContent === 'Add a cover photo').getAttribute('href')).toBe(`/sanctuary/host/edit/${id(41)}`);
  // with a cover, the button is there as before
  expect([...rowOf('Breathwork').querySelectorAll('button')].some((b) => b.textContent === 'Send for review')).toBe(true);
  // a weekly class: its dates share their photos, so "this and later dates" adds the cover to them all
  expect(byText('button', 'Send all for review')).toBeUndefined();
  expect([...el.querySelectorAll('a')].filter((a) => a.textContent === 'Add a cover photo').map((a) => a.getAttribute('href')))
    .toContain(`/sanctuary/host/edit/${id(43)}`);
});

test('a weekly class says where its dates stand without being opened; “next” skips a cancelled date', async () => {
  getMyHost.mockResolvedValue(built());
  const s = 'c0ffee00-0000-4000-8000-000000000001';
  const nextOn = { starts_at: at(9), ends_at: at(9, 1) };
  listMyGatherings.mockResolvedValue([
    event({ id: id(11), series_id: s, title: 'Yin', status: 'cancelled', starts_at: at(2), ends_at: at(2, 1) }),
    event({ id: id(12), series_id: s, title: 'Yin', ...nextOn }),
    event({ id: id(13), series_id: s, title: 'Yin', starts_at: at(16), ends_at: at(16, 1) }),
  ]);
  await open();
  const head = $('.sn-hcard.is-series');
  expect([...head.querySelectorAll('.sn-hcard-band .sn-status')].map((c) => c.textContent)).toEqual(['2 approved', '1 cancelled']);
  expect(head.className).toContain('st-live');
  // its dates are edited from the first one still to come, not the cancelled one
  expect(byText('a', 'Edit dates and details').getAttribute('href')).toBe(`/sanctuary/host/edit/${id(12)}`);
  expect(head.querySelector('.sn-row-meta').textContent).toBe(`3 dates · next ${formatWhen(nextOn.starts_at, nextOn.ends_at)} · 0 reserved`);
  // one card for the class, its next date's postcard, "and 2 more dates"
  expect(head.querySelector('.evc-meta').textContent).toContain('and 2 more dates');
  expect(states()).toEqual(['live']);
  // its dates open beside it, each its own row
  await act(async () => { byText('button', 'Show dates').click(); });
  expect(head.className).toContain('is-open');
  expect(head.querySelectorAll('.sn-hcard-dates .sn-hrow.nested')).toHaveLength(3);
});

test('waiting when its date came: it says so, and offers a new date instead of waiting forever', async () => {
  getMyHost.mockResolvedValue(built());
  listMyGatherings.mockResolvedValue([event({ id: id(21), title: 'Full moon circle', status: 'in_review', starts_at: at(-2), ends_at: at(-2, 2) })]);
  await open();
  expect(states()).toEqual(['expired']);
  const r = rowOf('Full moon circle');
  expect(r.querySelector('.sn-status').textContent).toBe('Date passed');
  expect(r.querySelector('.sn-hrow-state').textContent).toBe('Its date came before the Conscious team could approve it.');
  expect(byText('a', 'Change the date').getAttribute('href')).toBe(`/sanctuary/host/edit/${id(21)}`);
});

test('Change the date opens the editor on an event whose date came, and a new date saves', async () => {
  Element.prototype.scrollIntoView = jest.fn(); // the editor scrolls to a problem; jsdom has no layout
  getMyHost.mockResolvedValue(built());
  for (const status of ['draft', 'in_review']) {
    // 6–8 pm in Auroville two days ago: one day, whatever time the test runs
    const late = event({ id: id(31), title: 'Full moon circle', status, starts_at: istToIso(ymd(-2), '18:00'), ends_at: istToIso(ymd(-2), '20:00') });
    getMyGathering.mockResolvedValue(late);
    saveGathering.mockReset();
    saveGathering.mockResolvedValue(late);
    listMyGatherings.mockResolvedValue([late]);
    await open(`/sanctuary/host/edit/${late.id}`);
    expect(text('h1')).toBe('Edit event');
    const next = ymd(10);
    await type(el.querySelector('#sn-e-date'), next);
    // a draft goes straight back for review; one already in review keeps waiting, with its new date
    await act(async () => { byText('button', status === 'draft' ? 'Send for review' : 'Save changes').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(saveGathering).toHaveBeenCalledTimes(1);
    expect(saveGathering.mock.calls[0][1].starts_at).toBe(istToIso(next, '18:00'));
    if (status === 'draft') expect(saveGathering.mock.calls[0][1].status).toBe('in_review');
    act(() => root.unmount()); root = null;
  }
});

// ── how long an event can run, and sending it in good time ──────────────────

test('the editor says how long an event can run before that is ever an error, and its date pickers stop there', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  getMyHost.mockResolvedValue(built());
  await open('/sanctuary/host/new');
  expect(text('.sn-when-limit')).toBe('One event can run up to 14 days. Make it multi-day for longer. For a class that meets every day or every week, choose it under Repeats below.');

  const first = ymd(10);
  await type(el.querySelector('#sn-e-date'), first);
  await act(async () => { byText('button', 'Make it multi-day').click(); });
  expect(text('.sn-when-limit')).toBe('Up to 14 days from start to end.');
  expect($('#sn-e-enddate').getAttribute('max')).toBe(addDays(first, 14));

  await act(async () => { byText('button', 'Every week').click(); });
  expect(text('label[for="sn-e-until"] .sn-hint')).toBe('Up to 3 months after the first date. You can add more dates later from Your events.');
  expect($('#sn-e-until').getAttribute('max')).toBe(seriesMaxUntil(first));
});

test('Every day is its own choice under Repeats: all seven days, one-day dates, four weeks to start with', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  getMyHost.mockResolvedValue(built());
  await open('/sanctuary/host/new');
  expect(el.textContent).toContain('Indian Standard Time (IST)');
  expect(el.textContent).not.toContain('Auroville time');

  const first = ymd(10);
  await type(el.querySelector('#sn-e-date'), first);
  await act(async () => { byText('button', 'Make it multi-day').click(); });
  await act(async () => { byText('button', 'Every day').click(); });
  expect($('#sn-e-repeat-daily').getAttribute('aria-checked')).toBe('true');
  // all seven days on, the end date gone (a multi-day event every day would overlap itself)
  expect([...el.querySelectorAll('.sn-day')].every((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);
  expect($('#sn-e-enddate')).toBeNull();
  expect([...el.querySelectorAll('button')].some((b) => b.textContent === 'Make it multi-day')).toBe(false);
  expect($('#sn-e-until').value).toBe(addDays(first, 27));
  // the same limit as every week: a daily class can run to three months
  expect($('#sn-e-until').getAttribute('max')).toBe(seriesMaxUntil(first));
  expect(text('label[for="sn-e-until"] .sn-hint')).toBe('Up to 3 months after the first date. You can add more dates later from Your events.');
  expect(text('.sn-repeat-preview')).toMatch(/^Every day, 28 dates · /);
  // the dates are listed under their months
  expect(el.querySelectorAll('.sn-series-m').length).toBeGreaterThanOrEqual(1);
  expect(el.querySelectorAll('.sn-series-days > span')).toHaveLength(28);
  expect($('.sn-when-limit')).toBeNull(); // no "make it multi-day" when it can't be

  // unticking a day makes it a weekly pattern; ticking it again is every day again
  await act(async () => { $('#sn-e-day-2').click(); });
  expect($('#sn-e-repeat-weekly').getAttribute('aria-checked')).toBe('true');
  await act(async () => { $('#sn-e-day-2').click(); });
  expect($('#sn-e-repeat-daily').getAttribute('aria-checked')).toBe('true');

  // every week starts from the first date's weekday, eight weeks out
  await act(async () => { byText('button', 'Every week').click(); });
  expect([...el.querySelectorAll('.sn-day[aria-pressed="true"]')]).toHaveLength(1);
  expect($('#sn-e-until').value).toBe(addDays(first, 49));
});

test('a repeat chosen before the first date: the date fills in the last date', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  getMyHost.mockResolvedValue(built());
  await open('/sanctuary/host/new');
  await act(async () => { byText('button', 'Every day').click(); });
  expect($('#sn-e-until').value).toBe('');
  const first = ymd(10);
  await type(el.querySelector('#sn-e-date'), first);
  expect($('#sn-e-until').value).toBe(addDays(first, 27));
  expect(text('.sn-repeat-preview')).toMatch(/^Every day, 28 dates · /);
});

test('a draft close to its date is nudged to go for review, on its row and in the editor; one further off is not', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  getMyHost.mockResolvedValue(built());
  const soon = event({ id: id(51), title: 'Clay morning', status: 'draft', starts_at: istToIso(ymd(1), '10:00'), ends_at: istToIso(ymd(1), '12:00') });
  const later = event({ id: id(52), title: 'Far off', status: 'draft', starts_at: at(30), ends_at: at(30, 1) });
  listMyGatherings.mockResolvedValue([soon, later]);
  await open();
  expect(rowOf('Clay morning').querySelector('.sn-hrow-state').textContent).toBe('Starts tomorrow. Send it soon so there’s time to approve it');
  expect(rowOf('Far off').querySelector('.sn-hrow-state')).toBeNull();
  act(() => root.unmount()); root = null;

  getMyGathering.mockResolvedValue(soon);
  await open(`/sanctuary/host/edit/${soon.id}`);
  expect(text('.sn-side-soon')).toBe('It starts tomorrow. Send it now so the Conscious team has time to approve it.');
  expect(text('.sn-side-note')).toContain('so send it well before the day');
  act(() => root.unmount()); root = null;

  getMyGathering.mockResolvedValue(later);
  await open(`/sanctuary/host/edit/${later.id}`);
  expect($('.sn-side-soon')).toBeNull();
});

test('a card’s places are what its bookings leave (the table has no seats_left); a draft with no cover keeps the card’s shape', async () => {
  getMyHost.mockResolvedValue(built());
  listMyGatherings.mockResolvedValue([
    event({ id: id(61), title: 'Clay morning', capacity: 10 }),
    event({ id: id(62), title: 'Bare draft', status: 'draft', image_path: null }),
  ]);
  listRsvps.mockResolvedValue([
    { offering_id: id(61), status: 'confirmed', seats: 3 },
    { offering_id: id(61), status: 'cancelled', seats: 5 },
  ]);
  await open();
  expect(rowOf('Clay morning').querySelector('.evc-seats').textContent).toBe('7 places left');
  expect(rowOf('Clay morning').querySelector('.sn-row-meta').textContent).toBe('3 of 10 reserved');
  expect(rowOf('Bare draft').querySelector('.evc-slot').textContent).toBe('No cover photo yet');
  expect(rowOf('Bare draft').querySelector('.evc').className).toContain('has-photo'); // lines up with the cards beside it
});

test('Past is date by date, as rows not cards: what was held, and what was called off', async () => {
  getMyHost.mockResolvedValue(built());
  listMyGatherings.mockResolvedValue([
    event({ id: id(41), title: 'Old Hatha', starts_at: at(-5), ends_at: at(-5, 1) }),
    event({ id: id(42), title: 'Old Kirtan', status: 'cancelled', starts_at: at(-4), ends_at: at(-4, 1) }),
  ]);
  await open();
  await tab('Past');
  expect(el.querySelectorAll('.sn-hcard')).toHaveLength(0);
  expect($('.sn-overview')).toBeNull(); // the counts are Upcoming's
  expect(rowOf('Old Hatha').querySelector('.sn-status').textContent).toBe('Held');
  expect(rowOf('Old Kirtan').querySelector('.sn-status').textContent).toBe('Cancelled');
});

// ── a weekly class: change its days or its last date ─────────────────────────

const SERIES = 'c0ffee00-0000-4000-8000-0000000000aa';
// three Mondays from next week, 6–7:30 pm in Auroville
function mondays(status = 'published') {
  let d = ymd(7);
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  return [0, 7, 14].map((n, i) => event({
    id: id(60 + i), series_id: SERIES, title: 'Yin, slowly', status,
    starts_at: istToIso(addDays(d, n), '18:00'), ends_at: istToIso(addDays(d, n), '19:30'),
  }));
}
async function editLater(rows, rsvps = []) {
  getMyHost.mockResolvedValue(built());
  getMyGathering.mockResolvedValue(rows[0]);
  listSeries.mockResolvedValue(rows);
  listRsvps.mockResolvedValue(rsvps);
  listMyGatherings.mockResolvedValue(rows);
  updateSeries.mockResolvedValue(rows.length);
  createSeries.mockResolvedValue([]);
  await open(`/sanctuary/host/edit/${rows[0].id}`, { scope: 'following' });
}
const day = (n) => el.querySelector(`#sn-e-day-${n}`);
const preview = () => text('.sn-repeat-preview');

test('“Edit dates and details” opens with the class’s days and last date, and nothing unsaved', async () => {
  const rows = mondays();
  await editLater(rows);
  // opened at its next date, "this and later" is every date still to come — said so
  expect(text('h1')).toBe('Edit every date to come');
  expect(text('.sn-scope [aria-checked="true"]')).toBe('Every date to come');
  expect(text('.sn-scope [aria-checked="false"]')).toBe(`Only ${formatDay(rows[0].starts_at)}`);
  expect(text('.sn-scope .sn-hint')).toMatch(/^Every date still to come takes these details and times\./);
  expect(text('label[for="sn-e-until"] .sn-hint')).toBe(`Up to 3 months after ${formatDay(rows[0].starts_at)}. Come back here any time to add more.`);
  expect(byText('button', 'Save every date to come')).toBeTruthy();
  expect(day(1).getAttribute('aria-pressed')).toBe('true');
  expect(day(4).getAttribute('aria-pressed')).toBe('false');
  expect(el.querySelector('#sn-e-until').value).toBe(isoDay(rows[2]));
  expect(preview()).toContain('The dates stay as they are.');
  expect(el.textContent).not.toContain('unsaved changes');
});

test('a class set further out than 3 months (before the limit changed) keeps its last date when its days change', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  let d = ymd(7);
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  const rows = [...Array(20)].map((_, i) => event({
    id: id(30 + i), series_id: SERIES, title: 'Yin, slowly', status: 'published',
    starts_at: istToIso(addDays(d, i * 7), '18:00'), ends_at: istToIso(addDays(d, i * 7), '19:30'),
  }));
  await editLater(rows);
  const last = isoDay(rows[19]);
  expect(last > seriesMaxUntil(d)).toBe(true);
  expect($('#sn-e-until').getAttribute('max')).toBe(last);
  await act(async () => { day(4).click(); }); // add Thursdays
  expect(preview()).not.toMatch(/Up to 3 months/);
  await act(async () => { byText('button', 'Save every date to come').click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(createSeries).toHaveBeenCalledTimes(1);
  // a Thursday in each of the class's weeks, through to its own last date — past the 3 months
  const added = createSeries.mock.calls[0][1];
  expect(added).toHaveLength(19);
  expect(isoDay(added[18])).toBe(addDays(last, -4));
  expect(setGatheringStatus).not.toHaveBeenCalled(); // nothing taken off
});

test('opened at a later date, “this and later” names that date and says earlier dates stay', async () => {
  const rows = mondays();
  getMyHost.mockResolvedValue(built());
  getMyGathering.mockResolvedValue(rows[1]);
  listSeries.mockResolvedValue(rows);
  listRsvps.mockResolvedValue([]);
  listMyGatherings.mockResolvedValue(rows);
  await open(`/sanctuary/host/edit/${rows[1].id}`, { scope: 'following' });
  const day1 = formatDay(rows[1].starts_at);
  expect(text('h1')).toBe('Edit this and later dates');
  expect(text('.sn-scope [aria-checked="true"]')).toBe(`${day1} and later`);
  expect(text('.sn-scope .sn-hint')).toBe(`${day1} and every date after it take these details and times. Change the days or the last date to add dates or take some off. Earlier dates stay as they are.`);
  expect(byText('button', 'Save this and later dates')).toBeTruthy();
  // one date alone names it too
  await act(async () => { byText('button', `Only ${day1}`).click(); });
  expect(text('.sn-scope .sn-hint')).toBe(`Only ${day1} changes. The class’s other dates stay as they are.`);
});

test('one date of a class, opened alone, says how the class repeats and leads to changing its days', async () => {
  const rows = mondays();
  await editLater(rows);
  act(() => root.unmount()); root = null;
  await open(`/sanctuary/host/edit/${rows[0].id}`);
  expect(text('h1')).toBe('Edit event');
  expect(text('.sn-when-series')).toMatch(/^This date is one of a class that meets every Mon, until /);
  await act(async () => { byText('button', 'Change its days or last date').click(); });
  expect(text('h1')).toBe('Edit every date to come');
  expect(day(1).getAttribute('aria-pressed')).toBe('true');
  expect($('.sn-when-series')).toBeNull();
});

test('a daily class with under two weeks to go still reads as every day', async () => {
  let d = ymd(7);
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  // ten days in a row: Wednesday comes round twice, Thursday to Sunday only once
  const rows = [...Array(10)].map((_, i) => event({
    id: id(80 + i), series_id: SERIES, title: 'Morning sit', status: 'published',
    starts_at: istToIso(addDays(d, i), '07:00'), ends_at: istToIso(addDays(d, i), '08:00'),
  }));
  await editLater(rows);
  expect([...el.querySelectorAll('.sn-day')].every((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);
  expect(preview()).toContain('The dates stay as they are.');
  act(() => root.unmount()); root = null;
  await open(`/sanctuary/host/edit/${rows[0].id}`);
  expect(text('.sn-when-series')).toMatch(/^This date is one of a class that meets every day, until /);
});

test('every week with an end date, then all seven days ticked: the end date can still be taken off', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  getMyHost.mockResolvedValue(built());
  await open('/sanctuary/host/new');
  await type(el.querySelector('#sn-e-date'), ymd(10));
  await act(async () => { byText('button', 'Make it multi-day').click(); });
  await act(async () => { byText('button', 'Every week').click(); });
  for (const b of [...el.querySelectorAll('.sn-day[aria-pressed="false"]')]) await act(async () => { b.click(); });
  expect($('#sn-e-repeat-daily').getAttribute('aria-checked')).toBe('true');
  await act(async () => { byText('button', 'Make it one day').click(); });
  expect($('#sn-e-enddate')).toBeNull();
});

test('adding Thursdays: new dates go to the Conscious team first; the rest keep their places', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  const rows = mondays();
  await editLater(rows);
  await act(async () => { day(4).click(); });
  expect(preview()).toContain('New dates go to the Conscious team before they’re on the calendar');
  expect(el.querySelectorAll('.sn-series-dates .sn-new')).toHaveLength(2);
  await act(async () => { byText('button', 'Save every date to come').click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(createSeries).toHaveBeenCalledTimes(1);
  const added = createSeries.mock.calls[0][1];
  expect(added).toHaveLength(2);
  expect(added.every((r) => r.series_id === SERIES && r.status === 'in_review')).toBe(true);
  expect(added.map((r) => new Date(r.starts_at).getUTCDay())).toEqual([4, 4]);
  expect(updateSeries).toHaveBeenCalledTimes(1);
  expect(setGatheringStatus).not.toHaveBeenCalled();
  expect(text('.sn-notice')).toContain('2 dates added. New dates go live once the Conscious team approves them.');
});

test('an earlier last date takes live dates off — only after saying who’s booked, and it can’t be undone', async () => {
  const rows = mondays();
  await editLater(rows, [{ offering_id: rows[2].id, seats: 3, status: 'confirmed' }]);
  await type(el.querySelector('#sn-e-until'), isoDay(rows[1]));
  expect(preview()).toContain('Takes off');
  expect(preview()).toContain('Takes off');
  expect(preview()).toContain('The 3 booked on it are emailed that it’s off.');
  await act(async () => { byText('button', 'Save every date to come').click(); });
  expect(setGatheringStatus).not.toHaveBeenCalled(); // asked first
  expect(text('[role="alertdialog"]')).toContain('3 people have a place. Each of them is emailed that it’s off.');
  expect(text('#sn-dialog-h')).toBe('Take 1 date off?');
  await act(async () => { byText('button', 'Take off and save').click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(updateSeries).toHaveBeenCalledTimes(1);
  expect(setGatheringStatus).toHaveBeenCalledWith(rows[2].id, 'cancelled');
  expect(createSeries).not.toHaveBeenCalled();
});

test('a date waiting for review that’s taken off steps back to draft and goes; no day at all is refused', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  const rows = mondays('in_review');
  await editLater(rows);
  await act(async () => { day(1).click(); }); // no days left
  await act(async () => { byText('button', 'Save every date to come').click(); });
  expect(text('.sn-repeat-preview')).toBe('Pick at least one day.');
  expect(updateSeries).not.toHaveBeenCalled();
  await act(async () => { day(1).click(); });
  await type(el.querySelector('#sn-e-until'), isoDay(rows[0]));
  await act(async () => { byText('button', 'Save every date to come').click(); });
  expect(text('#sn-dialog-h')).toBe('Take 2 dates off?'); // drafts and waiting dates ask too
  await act(async () => { byText('button', 'Take off and save').click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(setGatheringStatus.mock.calls).toEqual([[rows[1].id, 'draft'], [rows[2].id, 'draft']]);
  expect(deleteDraft.mock.calls).toEqual([[rows[1].id], [rows[2].id]]);
});

test('a real class — a cancelled week, a week moved to Tuesday — opens as it is, and saving details touches no dates', async () => {
  Element.prototype.scrollIntoView = jest.fn();
  const [a, b, c] = mondays();
  const tue = addDays(isoDay(c), 1);
  const rows = [a, { ...b, status: 'cancelled' }, { ...c, starts_at: istToIso(tue, '18:00'), ends_at: istToIso(tue, '19:30') },
    event({ id: id(63), series_id: SERIES, title: 'Yin, slowly', starts_at: istToIso(addDays(isoDay(c), 7), '18:00'), ends_at: istToIso(addDays(isoDay(c), 7), '19:30') })];
  await editLater(rows);
  expect(day(1).getAttribute('aria-pressed')).toBe('true');
  expect(day(2).getAttribute('aria-pressed')).toBe('false'); // one moved week isn't a new weekday
  expect(preview()).toContain('The dates stay as they are.');
  await type(el.querySelector('#sn-e-title'), 'Yin, very slowly');
  await act(async () => { byText('button', 'Save every date to come').click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(updateSeries).toHaveBeenCalledTimes(1);
  expect(createSeries).not.toHaveBeenCalled();
  expect(setGatheringStatus).not.toHaveBeenCalled();
  expect(deleteDraft).not.toHaveBeenCalled();
  expect(listSeries).toHaveBeenCalledTimes(1); // opened once; no fresh diff for a details-only save
});

// ── an event's photos: several, the first is the cover ──────────────────────

describe('the editor’s photos', () => {
  const P = (n) => `${UID}/${n}.jpg`;
  const thumbs = () => [...el.querySelectorAll('.sn-photos-item img')].map((i) => i.getAttribute('src').replace('https://img.test/', ''));
  const itemOf = (n) => [...el.querySelectorAll('.sn-photos-item')].find((li) => li.querySelector('img').getAttribute('src').endsWith(`/${n}.jpg`));
  const saved = () => saveGathering.mock.calls[saveGathering.mock.calls.length - 1][1];
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const framer = () => el.querySelector('.sn-framer');
  const press = async (label) => { await act(async () => { byText('.sn-framer button', label).click(); }); await tick(); };
  /** Choose files; each opens the framing tool, and (unless `frame: false`) its framing is used as it comes. */
  const pick = async (names, { frame = true } = {}) => {
    const input = el.querySelector('.sn-photos input[type="file"]');
    const files = names.map((n) => new File(['x'], n, { type: 'image/jpeg' }));
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await tick();
    for (let i = 0; frame && i < names.length && framer(); i += 1) await press('Use this framing');
  };
  const save = async () => {
    await act(async () => { byText('button', 'Save changes').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };
  async function edit(over = {}) {
    getMyHost.mockResolvedValue(built());
    // waiting for review: its one save button is "Save changes"
    const e = event({ status: 'in_review', image_path: null, ...over });
    getMyGathering.mockResolvedValue(e);
    saveGathering.mockResolvedValue(e);
    listMyGatherings.mockResolvedValue([e]);
    listRoomBusy.mockResolvedValue([]);
    await open(`/sanctuary/host/edit/${e.id}`);
    return e;
  }
  beforeEach(() => {
    uploadImage.mockReset(); saveGathering.mockClear(); localStorage.clear();
    const fp = jest.requireMock('./framePhoto');
    fp.loadPhoto.mockImplementation(async () => ({ url: 'blob:photo', width: 1200, height: 900, image: {}, revoke: () => {} }));
    fp.exportFrame.mockImplementation(async () => new File(['x'], 'photo.jpg', { type: 'image/jpeg' }));
  });

  test('an event opens with all its photos, the cover first and marked', async () => {
    await edit({ image_path: P(1), gallery_paths: [P(2), P(3)] });
    expect(thumbs()).toEqual([P(1), P(2), P(3)]);
    expect(itemOf(1).querySelector('.sn-photos-tag').textContent).toBe('Cover');
    expect(itemOf(2).querySelector('.sn-photos-tag')).toBeNull();
    // the preview is the card visitors will see, with the photos to step through
    expect(el.querySelectorAll('.sn-pv-card .evc-slide')).toHaveLength(3);
  });

  test('an event saved before photos could be several opens with its one', async () => {
    await edit({ image_path: P(1) });
    expect(thumbs()).toEqual([P(1)]);
    await save();
    expect(saved()).toMatchObject({ image_path: P(1), gallery_paths: [] });
  });

  test('choosing another cover, moving and removing: saved in that order, the first as the cover', async () => {
    await edit({ image_path: P(1), gallery_paths: [P(2), P(3)] });
    await act(async () => { [...itemOf(3).querySelectorAll('button')].find((b) => b.textContent === 'Make cover').click(); });
    expect(thumbs()).toEqual([P(3), P(1), P(2)]);
    await act(async () => { itemOf(2).querySelector('[aria-label="Move photo 3 earlier"]').click(); });
    expect(thumbs()).toEqual([P(3), P(2), P(1)]);
    await act(async () => { itemOf(1).querySelector('[aria-label="Remove photo 3"]').click(); });
    expect(thumbs()).toEqual([P(3), P(2)]);
    await save();
    expect(saved()).toMatchObject({ image_path: P(3), gallery_paths: [P(2)] });
  });

  test('several chosen at once upload one after another and join the list in order', async () => {
    await edit({ image_path: P(1) });
    uploadImage.mockResolvedValueOnce(P(2)).mockResolvedValueOnce(P(3));
    await pick(['two.jpg', 'three.jpg']);
    expect(uploadImage).toHaveBeenCalledTimes(2);
    expect(thumbs()).toEqual([P(1), P(2), P(3)]);
    await save();
    expect(saved()).toMatchObject({ image_path: P(1), gallery_paths: [P(2), P(3)] });
  });

  test('one that fails to upload says so in the tool, to try again or skip; the others still land', async () => {
    await edit();
    uploadImage.mockRejectedValueOnce(new Error('That photo didn’t upload.')).mockResolvedValueOnce(P(2));
    await pick(['one.jpg', 'two.jpg'], { frame: false });
    expect(text('#sn-framer-h')).toBe('Frame photo 1 of 2');
    await press('Use this framing');
    expect(text('.sn-framer .sn-failure')).toBe('That photo didn’t upload.');
    expect(text('#sn-framer-h')).toBe('Frame photo 1 of 2');
    await press('Skip this one');
    expect(text('#sn-framer-h')).toBe('Frame photo 2 of 2');
    await press('Use this framing');
    expect(framer()).toBeNull();
    expect(thumbs()).toEqual([P(2)]);
  });

  test('every photo is framed to 4:5 before it uploads: the framed copy is what’s saved', async () => {
    const { exportFrame } = jest.requireMock('./framePhoto');
    await edit();
    await pick(['wide.jpg'], { frame: false });
    expect(text('#sn-framer-h')).toBe('Frame your photo');
    expect(uploadImage).not.toHaveBeenCalled();
    uploadImage.mockResolvedValueOnce(P(1));
    await press('Use this framing');
    // a 1200 × 900 photo, untouched: the middle 720 × 900 of it, kept at its own pixels (never blown up)
    const [, rect, size] = exportFrame.mock.calls[0];
    expect(rect).toEqual({ sx: 240, sy: 0, sw: 720, sh: 900 });
    expect(size).toEqual({ width: 720, height: 900 });
    expect(uploadImage.mock.calls[0][1].name).toBe('photo.jpg');
    expect(thumbs()).toEqual([P(1)]);
  });

  test('Cancel adds nothing; a file that isn’t a photo, or too big, never opens the tool', async () => {
    await edit();
    await pick(['one.jpg'], { frame: false });
    await press('Cancel');
    expect(framer()).toBeNull();
    expect(uploadImage).not.toHaveBeenCalled();
    const input = el.querySelector('.sn-photos input[type="file"]');
    const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.gif', { type: 'image/gif' }), big], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(framer()).toBeNull();
    expect(text('.sn-failure')).toBe('Photos up to 20 MB, please.');
  });

  test('Reframe: a photo already added goes back in the tool, and the new copy takes its place', async () => {
    await edit({ image_path: P(1), gallery_paths: [P(2)] });
    await act(async () => { el.querySelector('[aria-label="Reframe photo 1"]').click(); });
    await tick();
    const { loadPhoto } = jest.requireMock('./framePhoto');
    expect(loadPhoto.mock.calls[loadPhoto.mock.calls.length - 1][0]).toEqual({ path: P(1) });
    uploadImage.mockResolvedValueOnce(P(9));
    await press('Use this framing');
    expect(thumbs()).toEqual([P(9), P(2)]);
    await save();
    expect(saved()).toMatchObject({ image_path: P(9), gallery_paths: [P(2)] });
  });

  test('never more than eight: the rest are not uploaded, and the picker goes when it’s full', async () => {
    await edit({ image_path: P(1), gallery_paths: [2, 3, 4, 5, 6, 7].map(P) });
    uploadImage.mockResolvedValueOnce(P(8)).mockResolvedValueOnce(P(9));
    await pick(['eight.jpg', 'nine.jpg']);
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(thumbs()).toHaveLength(8);
    expect(text('.sn-failure')).toContain('up to 8 photos');
    expect(el.querySelector('.sn-photos input[type="file"]')).toBeNull();
  });

  test('an event in review can’t lose its cover: removing every photo is refused, and saying so points at the photos', async () => {
    Element.prototype.scrollIntoView = jest.fn();
    await edit({ image_path: P(1), gallery_paths: [P(2)] });
    await act(async () => { itemOf(1).querySelector('[aria-label="Remove photo 1"]').click(); });
    await act(async () => { itemOf(2).querySelector('[aria-label="Remove photo 1"]').click(); });
    expect(thumbs()).toEqual([]);
    expect(text('.sn-side-todo')).toBe('Add a cover photo to save your changes.');
    await save();
    expect(saveGathering).not.toHaveBeenCalled();
    expect(text('#sn-e-photos-note')).toBe('Add a cover photo. Every event needs one to go on the calendar.');
    expect(el.querySelector('#sn-e-photos').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(el.querySelector('#sn-e-photos'));
    expect(text('.sn-side-warn')).toBe('One field needs a look before this can be saved.');
    // a photo added: the error goes, and it saves with that one as the cover
    uploadImage.mockResolvedValueOnce(P(5));
    await pick(['five.jpg']);
    expect(el.querySelector('#sn-e-photos-note').className).toBe('sn-hint');
    await save();
    expect(saved()).toMatchObject({ image_path: P(5), gallery_paths: [] });
  });

  test('no photo yet: the step, the drop zone, the hint and the preview all say a cover is required', async () => {
    await edit();
    const note = () => el.querySelector('#sn-e-photos')?.closest('.sn-step').querySelector('.sn-step-note')
      ?? el.querySelector('.sn-photos').closest('.sn-step').querySelector('.sn-step-note');
    expect(note().textContent).toBe('A cover photo is required');
    expect(text('.sn-photo-drop-h')).toBe('Add a cover photo');
    expect(text('#sn-e-photos-note')).toContain('Every event needs a cover photo');
    expect(text('.sn-pv-card .evc-slot')).toBe('Your cover photo goes here');
    // the preview shows the carousel to come, and a line says what more photos do
    expect(el.querySelector('.sn-pv-card .evc-arrow.is-ghost')).not.toBeNull();
    expect(text('.sn-pv-cap')).toContain('Add more photos and people swipe through them');
    // with one, the "required" note goes and the first is marked as the cover
    uploadImage.mockResolvedValueOnce(P(1));
    await pick(['one.jpg']);
    expect(note()).toBeNull();
    expect(itemOf(1).querySelector('.sn-photos-tag').textContent).toBe('Cover');
    expect(el.querySelector('.sn-pv-card .evc-slot')).toBeNull();
    uploadImage.mockResolvedValueOnce(P(2));
    await pick(['two.jpg']);
    expect(el.querySelector('.sn-pv-card .is-ghost')).toBeNull();
    expect(el.querySelectorAll('.sn-pv-card button.evc-arrow')).toHaveLength(2);
    expect(text('.sn-pv-cap')).toBe('The cover first, then people swipe or tap the arrows through all 2 photos. Try it here.');
  });

  test('a draft saves without a cover; sending it for review asks for one first', async () => {
    Element.prototype.scrollIntoView = jest.fn();
    await edit({ status: 'draft' });
    expect(text('.sn-side-todo')).toBe('Add a cover photo before sending it for review.');
    await act(async () => { byText('button', 'Send for review').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(saveGathering).not.toHaveBeenCalled();
    expect(text('#sn-e-photos-note')).toBe('Add a cover photo. Every event needs one to go on the calendar.');
    await act(async () => { byText('button', 'Save draft').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(saveGathering).toHaveBeenCalledTimes(1);
    expect(saved()).toMatchObject({ status: 'draft', image_path: null });
  });

  test('before the photos migration: saved with the cover, and the organiser is told the rest weren’t kept', async () => {
    const e = await edit({ image_path: P(1), gallery_paths: [P(2)] });
    saveGathering.mockImplementation(async (_host, _row, _id, opts) => { opts?.onPhotosLeftOut?.(); return e; });
    await save();
    expect(text('.sn-notice')).toContain('Only the first photo was saved');
    saveGathering.mockReset();
  });
});

// ── Publish again: a held or cancelled event, as a new copy for review ───────

describe('publish again', () => {
  const held = () => event({ id: id(61), title: 'Full moon kirtan', starts_at: at(-30), ends_at: at(-30, 2) });
  const off = () => event({ id: id(62), title: 'Sound bath', status: 'cancelled' });
  const acts = (t) => [...rowOf(t).querySelectorAll('a, button')].map((a) => a.textContent);

  test('a held event and a cancelled one lead with Publish again, and Duplicate goes', async () => {
    getMyHost.mockResolvedValue(built());
    listMyGatherings.mockResolvedValue([held(), off(), event({ id: id(63), title: 'Breath circle' })]);
    await open();
    expect(acts('Sound bath')).toContain('Publish again');
    expect(acts('Sound bath')).not.toContain('Duplicate');
    expect(acts('Breath circle')).not.toContain('Publish again'); // a live one is duplicated as before
    expect(acts('Breath circle')).toContain('Duplicate');
    await tab('Past');
    const again = [...rowOf('Full moon kirtan').querySelectorAll('a')].find((a) => a.textContent === 'Publish again');
    expect(again.className).toContain('strong');
    expect(again.getAttribute('href')).toBe('/sanctuary/host/new');
  });

  test('it opens as a new copy, dated forward, and goes for review as a new event', async () => {
    getMyHost.mockResolvedValue(built({ agreement_version: FACILITATOR_AGREEMENT.version }));
    const old = held();
    getMyGathering.mockResolvedValue(old);
    saveGathering.mockResolvedValue({ ...old, id: id(99), status: 'in_review' });
    await open('/sanctuary/host/new', { againOf: old.id });
    expect(getMyGathering).toHaveBeenCalledWith(old.id);
    expect(text('h1')).toBe('Publish again');
    const copy = againForm(old);
    const when = istToIso(copy.startDate, copy.startTime);
    expect(new Date(when).getTime()).toBeGreaterThan(Date.now() + DAY);
    expect(isoToIstParts(when).time).toBe(isoToIstParts(old.starts_at).time);
    expect(text('.sn-again-hint')).toBe(`A new copy of “Full moon kirtan”, set for ${formatDay(when)}, ${formatClock(when)}. Change anything you need, then send it for review. The Conscious team approves it before it’s on the calendar.`);
    expect($('#sn-e-date').value).toBe(copy.startDate);
    await act(async () => { byText('button', 'Send for review').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(saveGathering).toHaveBeenCalledTimes(1);
    const [, saved, savedId] = saveGathering.mock.calls[0];
    expect(savedId).toBeNull(); // a new row: the held one stays as it was
    expect(saved).toMatchObject({ title: 'Full moon kirtan', status: 'in_review', starts_at: when });
  });

  test('a cancelled one still to come keeps its date, and says its guests stay with the old one', async () => {
    getMyHost.mockResolvedValue(built());
    const o = off();
    getMyGathering.mockResolvedValue(o);
    await open('/sanctuary/host/new', { againOf: o.id });
    expect($('#sn-e-date').value).toBe(isoToIstParts(o.starts_at).date);
    expect(text('.sn-again-hint')).toMatch(/The cancelled one stays as it was, and its guests aren’t moved across\.$/);
  });
});

// ── the updated facilitator agreement (2026-12-14) ───────────────────────────

describe('the updated facilitator agreement', () => {
  const paid = () => event({ id: id(71), title: 'Yin workshop', status: 'draft', price_inr: 800 });
  const free = () => event({ id: id(72), title: 'Open circle', status: 'draft', starts_at: at(6), ends_at: at(6, 1) });
  const send = (t) => [...rowOf(t).querySelectorAll('button')].find((b) => b.textContent === 'Send for review');

  test('an organiser on an older version sees the note, reads it, and agrees', async () => {
    getMyHost.mockResolvedValue(built({ agreement_version: '2026-12-12', agreement_accepted_at: '2026-12-12T05:00:00Z' }));
    acceptAgreement.mockResolvedValue({ agreement_version: FACILITATOR_AGREEMENT.version, agreement_accepted_at: '2026-12-14T10:00:00Z' });
    await open();
    expect(text('.sn-agree-note')).toContain('We’ve updated the Facilitator Agreement. Guests now pay online for paid events, and we pay you within 7 days after each event, less our 10% and Razorpay’s charge.');
    await act(async () => { byText('button', 'Read and agree').click(); });
    expect(text('#sn-agree-lede')).toMatch(/^We’ve updated this agreement: guests now pay online/);
    expect([...el.querySelectorAll('.sn-agree h4')].map((h) => h.textContent)).toContain('6. Payments and payouts');
    expect(text('.sn-agree-sign')).toBe('Agreeing is your signature, as Asha Rao.');
    await act(async () => { byText('button', 'Agree').click(); });
    expect(acceptAgreement).toHaveBeenCalledWith(FACILITATOR_AGREEMENT.version);
    expect($('.sn-agree')).toBeNull();
    expect($('.sn-agree-note')).toBeNull();
    expect(auth.refreshHost).toHaveBeenCalled();
  });

  test('a paid event can’t go for review until they agree; a free one can', async () => {
    getMyHost.mockResolvedValue(built());
    listMyGatherings.mockResolvedValue([paid(), free()]);
    setGatheringStatus.mockResolvedValue({});
    await open();
    await act(async () => { send('Yin workshop').click(); });
    expect($('.sn-agree')).not.toBeNull();
    await act(async () => { byText('button', 'Go back').click(); });
    expect($('.sn-agree')).toBeNull();
    expect(setGatheringStatus).not.toHaveBeenCalled();
    expect(text('.sn-failure')).toBe(AGREE_FIRST);
    await act(async () => { send('Open circle').click(); });
    expect($('.sn-agree')).toBeNull();
    expect(setGatheringStatus).toHaveBeenCalledWith(id(72), 'in_review');
  });

  test('agreeing on the way sends it; a failed save keeps the dialog and says so', async () => {
    getMyHost.mockResolvedValue(built());
    listMyGatherings.mockResolvedValue([paid()]);
    setGatheringStatus.mockResolvedValue({});
    acceptAgreement.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ agreement_version: FACILITATOR_AGREEMENT.version, agreement_accepted_at: '2026-12-14T10:00:00Z' });
    await open();
    await act(async () => { send('Yin workshop').click(); });
    await act(async () => { byText('button', 'Agree').click(); });
    expect(text('.sn-agree .sn-failure')).toBe('That didn’t save. Check your connection and try again.');
    expect(setGatheringStatus).not.toHaveBeenCalled();
    await act(async () => { byText('button', 'Agree').click(); });
    expect($('.sn-agree')).toBeNull();
    expect(setGatheringStatus).toHaveBeenCalledWith(id(71), 'in_review');
  });

  test('one already on this version sees no note and is never asked', async () => {
    getMyHost.mockResolvedValue(built({ agreement_version: FACILITATOR_AGREEMENT.version, agreement_accepted_at: '2026-12-14T10:00:00Z' }));
    listMyGatherings.mockResolvedValue([paid()]);
    setGatheringStatus.mockResolvedValue({});
    await open();
    expect($('.sn-agree-note')).toBeNull();
    await act(async () => { send('Yin workshop').click(); });
    expect($('.sn-agree')).toBeNull();
    expect(setGatheringStatus).toHaveBeenCalledWith(id(71), 'in_review');
  });

  test('from the editor: sending a paid event asks first', async () => {
    getMyHost.mockResolvedValue(built());
    const d = paid();
    getMyGathering.mockResolvedValue(d);
    await open(`/sanctuary/host/edit/${d.id}`);
    await act(async () => { byText('button', 'Send for review').click(); });
    expect($('.sn-agree')).not.toBeNull();
    await act(async () => { byText('button', 'Go back').click(); });
    expect(saveGathering).not.toHaveBeenCalled();
    expect(text('#sn-e-failure')).toBe(AGREE_FIRST);
  });
});

// ── once guests have booked: cancelling, the price, and a change of date, time or place ──

describe('once guests have booked', () => {
  const guest = (offering, rid, over = {}) => ({
    id: rid, offering_id: offering, name: 'Meera Iyer', phone: '+919876543210', email: 'meera@example.com',
    seats: 2, status: 'confirmed', created_at: at(-1), ...over,
  });
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const buttonsOf = (t) => [...rowOf(t).querySelectorAll('button, a')].map((b) => b.textContent);
  const pressIn = (t, label) => act(async () => { [...rowOf(t).querySelectorAll('button')].find((b) => b.textContent === label).click(); });
  beforeEach(() => { Element.prototype.scrollIntoView = jest.fn(); });

  test('Cancel goes once an event has started; before that it says everyone is emailed, and anyone who paid refunded', async () => {
    getMyHost.mockResolvedValue(built());
    const paid = event({ id: id(70), title: 'Sound bath', price_inr: 800 });
    const free = event({ id: id(71), title: 'Breath circle', starts_at: at(6), ends_at: at(6, 1) });
    const now = event({ id: id(72), title: 'Kirtan', starts_at: at(0, -1), ends_at: at(0, 1) });
    listMyGatherings.mockResolvedValue([paid, free, now]);
    listRsvps.mockResolvedValue([guest(paid.id, 'r1'), guest(paid.id, 'r2', { seats: 1 }), guest(free.id, 'r3', { seats: 1 }), guest(now.id, 'r4')]);
    await open();
    expect(buttonsOf('Kirtan')).not.toContain('Cancel'); // under way: nothing to cancel here
    expect(buttonsOf('Kirtan')).toContain('See guests (2)');
    await pressIn('Sound bath', 'Cancel');
    expect(text('#sn-dialog-b')).toBe('3 people have a place. Each of them is emailed that it’s off, and anyone who paid is refunded in full. This can’t be undone.');
    await act(async () => { byText('button', 'Keep it on').click(); });
    await pressIn('Breath circle', 'Cancel');
    expect(text('#sn-dialog-b')).toBe('1 person has a place. They’re emailed that it’s off. This can’t be undone.');

    // started in the meantime: the database refuses, in plain words
    setGatheringStatus.mockRejectedValue(new Error('started'));
    await act(async () => { byText('button', 'Cancel event').click(); });
    expect(text('.sn-failure')).toBe('It has already started, so it can’t be cancelled here. Message us on WhatsApp.');
  });

  test('the other refusals read as sentences too, never as the database’s word', async () => {
    getMyHost.mockResolvedValue(built());
    listMyGatherings.mockResolvedValue([event({ id: id(73), title: 'Sound bath', status: 'in_review' })]);
    await open();
    setGatheringStatus.mockRejectedValue(new Error('published_only_cancel'));
    await pressIn('Sound bath', 'Move back to drafts');
    expect(text('.sn-failure')).toBe('A live event can only be cancelled, not taken back.');
    setGatheringStatus.mockRejectedValue(new Error('cancelled_final'));
    await pressIn('Sound bath', 'Move back to drafts');
    expect(text('.sn-failure')).toBe('This event was cancelled, so it can’t change. Use Publish again to run it again.');
  });

  test('Cancel all counts only the dates still to come and their places, not one under way', async () => {
    getMyHost.mockResolvedValue(built());
    const S = 'c0ffee00-0000-4000-8000-0000000000bb';
    const yin = (n, over) => event({ id: id(90 + n), series_id: S, title: 'Yin', price_inr: 500, ...over });
    const rows = [
      yin(0, { starts_at: at(0, -1), ends_at: at(0, 1) }), // under way
      yin(1, { starts_at: at(7), ends_at: at(7, 1) }),
      yin(2, { starts_at: at(14), ends_at: at(14, 1) }),
    ];
    listMyGatherings.mockResolvedValue(rows);
    listRsvps.mockResolvedValue([guest(rows[0].id, 'r1', { seats: 4 }), guest(rows[1].id, 'r2'), guest(rows[2].id, 'r3', { seats: 1 })]);
    await open();
    await act(async () => { byText('button', 'Cancel all').click(); });
    expect(text('#sn-dialog-h')).toBe('Cancel all 2 dates of “Yin”?');
    expect(text('#sn-dialog-b')).toBe('3 people have a place. Each of them is emailed that it’s off, and anyone who paid is refunded in full. This can’t be undone.');
    expect(byText('button', 'Cancel 2 dates')).toBeTruthy();
    await act(async () => { byText('button', 'Cancel 2 dates').click(); });
    expect(setSeriesStatus).toHaveBeenCalledWith(S, 'published', 'cancelled');
    // its date under way has no Cancel of its own either
    await act(async () => { byText('button', 'Show dates').click(); });
    const dates = [...el.querySelectorAll('.sn-hcard-dates .sn-hrow')];
    expect([...dates[0].querySelectorAll('button')].map((b) => b.textContent)).not.toContain('Cancel');
    expect([...dates[1].querySelectorAll('button')].map((b) => b.textContent)).toContain('Cancel');
  });

  test('the guest list: cancelling a place says who’s emailed and that a payment comes back; gone once it has started', async () => {
    getMyHost.mockResolvedValue(built());
    const g = event({ id: id(75), title: 'Sound bath', price_inr: 800 });
    getMyGathering.mockResolvedValue(g);
    listRsvps.mockResolvedValue([guest(g.id, 'r1'), guest(g.id, 'r2', { name: 'Ravi', email: null, seats: 1 })]);
    await open(`/sanctuary/host/rsvps/${g.id}`);
    expect(listRsvps).toHaveBeenCalledWith(g.id);
    const cancelFor = (name) => act(async () => { [...el.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(name)).querySelector('button').click(); });
    await cancelFor('Meera');
    expect(text('#sn-dialog-b')).toBe('Meera is emailed that their place is cancelled, and if they paid, it’s refunded in full. 2 places free up for someone else.');
    await act(async () => { byText('button', 'Keep it').click(); });
    await cancelFor('Ravi');
    expect(text('#sn-dialog-b')).toBe('Ravi gave no email, so let them know yourself. If they paid, it’s refunded in full. 1 place frees up for someone else.');
    setRsvpStatus.mockRejectedValue(new Error('place_final'));
    await act(async () => { byText('button', 'Cancel booking').click(); });
    expect(text('.sn-failure')).toBe('A cancelled place can’t be restored.');

    act(() => root.unmount()); root = null;
    getMyGathering.mockResolvedValue({ ...g, starts_at: at(0, -1), ends_at: at(0, 1) });
    await open(`/sanctuary/host/rsvps/${g.id}`);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el.querySelectorAll('tbody button')).toHaveLength(0);
  });

  test('a free event’s guest list says nothing of refunds', async () => {
    getMyHost.mockResolvedValue(built());
    const g = event({ id: id(76), title: 'Breath circle' });
    getMyGathering.mockResolvedValue(g);
    listRsvps.mockResolvedValue([guest(g.id, 'r1', { seats: 1 })]);
    await open(`/sanctuary/host/rsvps/${g.id}`);
    await act(async () => { el.querySelector('tbody button').click(); });
    expect(text('#sn-dialog-b')).toBe('Meera is emailed that their place is cancelled. 1 place frees up for someone else.');
  });

  test('the price holds once anyone has a place: the field is locked and says why, and the saved price is the booked one', async () => {
    getMyHost.mockResolvedValue(built());
    const live = event({ id: id(80), title: 'Sound bath', price_inr: 800, capacity: 20 });
    getMyGathering.mockResolvedValue(live);
    listRsvps.mockResolvedValue([guest(live.id, 'r1')]);
    saveGathering.mockResolvedValue(live);
    // a draft kept on this device from before, with another price in it
    const key = `sn-event-draft:${UID}:${live.id}`;
    localStorage.setItem(key, JSON.stringify({ ...offeringToForm(live), price: '1200' }));
    try {
      await open(`/sanctuary/host/edit/${live.id}`);
      expect(listRsvps).toHaveBeenCalledWith(live.id);
      const price = $('#sn-e-price');
      expect(price.disabled).toBe(true);
      expect(price.value).toBe('800');
      expect(text('label[for="sn-e-price"] .sn-hint')).toBe('Guests have booked at this price, so it can’t change. To change it, cancel and publish again.');
      // a new title is no change of date, time or place: it saves straight away, at the booked price
      await type($('#sn-e-title'), 'Sound bath, slowly');
      await act(async () => { byText('button', 'Save changes').click(); });
      await flush();
      expect($('[role="alertdialog"]')).toBeNull();
      expect(saveGathering.mock.calls[0][1]).toMatchObject({ title: 'Sound bath, slowly', price_inr: 800 });
    } finally { localStorage.removeItem(key); }
  });

  test('no places yet: the price can change; if someone books meanwhile, the refusal says why', async () => {
    getMyHost.mockResolvedValue(built());
    const live = event({ id: id(81), title: 'Sound bath', price_inr: 800 });
    getMyGathering.mockResolvedValue(live);
    listRsvps.mockResolvedValue([guest(live.id, 'r1', { status: 'cancelled' })]);
    saveGathering.mockRejectedValue(new Error('price_locked'));
    await open(`/sanctuary/host/edit/${live.id}`);
    expect($('#sn-e-price').disabled).toBe(false);
    await type($('#sn-e-price'), '900');
    await act(async () => { byText('button', 'Save changes').click(); });
    await flush();
    expect(saveGathering.mock.calls[0][1]).toMatchObject({ price_inr: 900 });
    expect(text('#sn-e-failure')).toBe('Guests have booked at this price, so it can’t change. To change it, cancel and publish again.');
  });

  test('a new date, time or place for a booked event asks before it’s emailed to the guests, then saves', async () => {
    getMyHost.mockResolvedValue(built());
    const live = event({ id: id(85), title: 'Sound bath', price_inr: 800, starts_at: istToIso(ymd(6), '18:00'), ends_at: istToIso(ymd(6), '19:30') });
    getMyGathering.mockResolvedValue(live);
    listRsvps.mockResolvedValue([guest(live.id, 'r1'), guest(live.id, 'r2', { seats: 1 }), guest(live.id, 'r3', { status: 'cancelled' })]);
    saveGathering.mockResolvedValue(live);
    await open(`/sanctuary/host/edit/${live.id}`);

    await type($('#sn-e-start'), '18:30');
    await act(async () => { byText('button', 'Save changes').click(); });
    expect(saveGathering).not.toHaveBeenCalled(); // asked first
    expect(text('#sn-dialog-h')).toBe('Email 2 guests the new details?');
    expect(text('#sn-dialog-b')).toBe('Everyone who booked is emailed the new time, with a new calendar file. Anyone who can’t make it can cancel for a full refund.');
    await act(async () => { byText('button', 'Keep editing').click(); });
    expect($('[role="alertdialog"]')).toBeNull();
    expect(saveGathering).not.toHaveBeenCalled();

    // a new day too; and Enter in a field asks the same
    await type($('#sn-e-date'), ymd(8));
    await act(async () => { $('form.sn-editor-grid').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(saveGathering).not.toHaveBeenCalled();
    expect(text('#sn-dialog-b')).toBe('Everyone who booked is emailed the new date and time, with a new calendar file. Anyone who can’t make it can cancel for a full refund.');
    await act(async () => { byText('button', 'Save and email guests').click(); });
    await flush();
    expect(saveGathering).toHaveBeenCalledTimes(1);
    expect(saveGathering.mock.calls[0][1]).toMatchObject({ starts_at: istToIso(ymd(8), '18:30'), price_inr: 800 });
  });

  test('a change of time with nobody booked, or a booked event’s details alone, saves as before', async () => {
    getMyHost.mockResolvedValue(built());
    const live = event({ id: id(86), title: 'Sound bath', starts_at: istToIso(ymd(6), '18:00'), ends_at: istToIso(ymd(6), '19:30') });
    getMyGathering.mockResolvedValue(live);
    listRsvps.mockResolvedValue([]);
    saveGathering.mockResolvedValue(live);
    await open(`/sanctuary/host/edit/${live.id}`);
    await type($('#sn-e-start'), '18:30');
    await act(async () => { byText('button', 'Save changes').click(); });
    await flush();
    expect($('[role="alertdialog"]')).toBeNull();
    expect(saveGathering).toHaveBeenCalledTimes(1);
  });

  test('“every date to come” of a booked class: a new time asks first, counting each guest once', async () => {
    const rows = mondays();
    await editLater(rows, [
      { offering_id: rows[1].id, seats: 2, status: 'confirmed' },
      { offering_id: rows[2].id, seats: 1, status: 'confirmed' },
      { offering_id: rows[2].id, seats: 1, status: 'confirmed' },
    ]);
    expect($('#sn-e-price').disabled).toBe(true); // later dates have places
    await type($('#sn-e-start'), '18:30');
    await act(async () => { byText('button', 'Save every date to come').click(); });
    expect(updateSeries).not.toHaveBeenCalled();
    expect(text('#sn-dialog-h')).toBe('Email 3 guests the new details?');
    expect(text('#sn-dialog-b')).toBe('Everyone who booked is emailed the new time, with a new calendar file. Anyone who can’t make it can cancel.');
    await act(async () => { byText('button', 'Save and email guests').click(); });
    await flush();
    expect(updateSeries).toHaveBeenCalledTimes(1);
    expect(updateSeries.mock.calls[0][3]).toBe('18:30');
  });

  test('taking a date off and a new time: one question, which says both', async () => {
    const rows = mondays();
    await editLater(rows, [
      { offering_id: rows[1].id, seats: 2, status: 'confirmed' },
      { offering_id: rows[2].id, seats: 1, status: 'confirmed' },
    ]);
    await type($('#sn-e-until'), isoDay(rows[1]));
    await type($('#sn-e-start'), '18:30');
    await act(async () => { byText('button', 'Save every date to come').click(); });
    expect(text('#sn-dialog-h')).toBe('Take 1 date off?');
    expect(text('#sn-dialog-b')).toBe(`${formatDay(rows[2].starts_at)} goes. 1 person has a place. They’re emailed that it’s off. The 1 guest on the dates that stay is emailed the new time. This can’t be undone.`);
  });
});

describe('price options in the editor (POS 20261218000000)', () => {
  const OPTS = [
    { id: 'adult', label: 'Adult', price_inr: 500, places: 1 },
    { id: 'couple', label: 'Couple', price_inr: 900, places: 2 },
  ];
  const saved = () => saveGathering.mock.calls[saveGathering.mock.calls.length - 1][1];
  const $id = (x) => el.querySelector(`#${x}`);
  const save = async () => {
    await act(async () => { byText('button', 'Save changes').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };
  async function edit(over = {}, rsvps = []) {
    getMyHost.mockResolvedValue(built());
    const e = event({ status: 'in_review', ...over });
    getMyGathering.mockResolvedValue(e);
    saveGathering.mockResolvedValue(e);
    listMyGatherings.mockResolvedValue([e]);
    listRoomBusy.mockResolvedValue([]);
    listRsvps.mockResolvedValue(rsvps);
    await open(`/sanctuary/host/edit/${e.id}`);
    return e;
  }
  beforeEach(() => { saveGathering.mockClear(); localStorage.clear(); });

  test('one price becomes rows: the price carries over, and the save sends them with the lowest as the price', async () => {
    await edit({ price_inr: 500 });
    await act(async () => { byText('button', 'Add price options').click(); });
    expect($id('sn-e-price')).toBeNull();
    expect($id('sn-e-opt-0-price').value).toBe('500');
    await type($id('sn-e-opt-0-label'), 'Adult');
    await type($id('sn-e-opt-1-label'), 'Couple');
    await type($id('sn-e-opt-1-price'), '900');
    await act(async () => {
      const sel = $id('sn-e-opt-1-places');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '2');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // the preview card says it the way the calendar will
    expect(text('.sn-pv-card .evc-price')).toBe('From ₹500');
    await save();
    const row = saved();
    expect(row.price_inr).toBe(500);
    expect(row.price_options.map(({ id: _id, ...o }) => o)).toEqual([
      { label: 'Adult', price_inr: 500, places: 1 }, { label: 'Couple', price_inr: 900, places: 2 },
    ]);
    row.price_options.forEach((o) => expect(o.id).toMatch(/^[A-Za-z0-9_-]{1,16}$/));
  });

  test('a saved event’s options come back with their ids, and an untouched save sends them as they were', async () => {
    await edit({ price_inr: 500, price_options: OPTS });
    expect($id('sn-e-opt-1-label').value).toBe('Couple');
    expect($id('sn-e-opt-1-places').value).toBe('2');
    await save();
    expect(saved().price_options).toEqual(OPTS);
  });

  test('taking rows out down to one is one price again, at that row’s price', async () => {
    await edit({ price_inr: 500, price_options: OPTS });
    await act(async () => { el.querySelector('[aria-label="Remove Adult"]').click(); });
    expect(el.querySelectorAll('.sn-opt-row')).toHaveLength(0);
    expect($id('sn-e-price').value).toBe('900');
    await save();
    expect(saved()).toMatchObject({ price_inr: 900, price_options: null });
  });

  test('a row missing its name is said on that field, and nothing is saved', async () => {
    await edit({ price_inr: 500 });
    await act(async () => { byText('button', 'Add price options').click(); });
    await type($id('sn-e-opt-0-label'), 'Adult');
    await type($id('sn-e-opt-1-price'), '300');
    await save();
    expect(saveGathering).not.toHaveBeenCalled();
    expect(text('.sn-opt-row:nth-of-type(2) .sn-err')).toBe('Name this price, like Adult or Student.');
    expect(document.activeElement).toBe($id('sn-e-opt-1-label'));
  });

  test('once anyone has booked, the options hold: shown, not editable, and saved exactly as they were', async () => {
    // only a live event's bookings are looked up (a draft or one in review has none)
    await edit({ status: 'published', price_inr: 500, price_options: OPTS }, [{ id: 'r1', offering_id: 'b7a6c1d2-0000-4000-8000-000000000001', seats: 3, status: 'confirmed', tickets: [] }]);
    expect($id('sn-e-opt-0-label').disabled).toBe(true);
    expect(el.querySelector('[aria-label="Remove Adult"]')).toBeNull();
    expect(byText('button', 'Add another price')).toBeUndefined();
    await save();
    expect(saved()).toMatchObject({ price_inr: 500, price_options: OPTS });
  });

  test('the guest list says what each guest took', async () => {
    getMyHost.mockResolvedValue(built());
    const g = event({ price_inr: 500, price_options: OPTS });
    getMyGathering.mockResolvedValue(g);
    listRsvps.mockResolvedValue([{
      id: 'r1', offering_id: g.id, name: 'Meera Iyer', phone: '+919876543210', email: 'meera@example.com', seats: 3, status: 'confirmed', created_at: at(-1),
      tickets: [{ id: 'adult', label: 'Adult', price_inr: 500, places: 1, qty: 1 }, { id: 'couple', label: 'Couple', price_inr: 900, places: 2, qty: 1 }],
    }]);
    await open(`/sanctuary/host/rsvps/${g.id}`);
    expect(text('.sn-guest-tickets')).toBe('1 × Adult, 1 × Couple');
  });
});
