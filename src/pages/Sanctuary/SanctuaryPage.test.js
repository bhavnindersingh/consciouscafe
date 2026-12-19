import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import SanctuaryPage from './SanctuaryPage';
import { useAuth } from '../../context/AuthContext';
import { listGatherings, listOrganisers } from '../../services/sanctuaryService';

jest.mock('../../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../services/sanctuaryService', () => ({
  listGatherings: jest.fn(),
  listOrganisers: jest.fn(),
  imageUrl: () => '',
  videoFileUrl: () => '',
}));

global.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = jest.fn();
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));

let root; let el;
beforeEach(() => {
  el = document.createElement('div'); document.body.appendChild(el);
  listGatherings.mockResolvedValue([]);
  listOrganisers.mockResolvedValue(null);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

async function mount(auth, path = '/sanctuary') {
  useAuth.mockReturnValue(auth);
  root = createRoot(el);
  await act(async () => {
    root.render(<HelmetProvider><MemoryRouter initialEntries={[path]}><SanctuaryPage /></MemoryRouter></HelmetProvider>);
  });
}
const toolbar = () => el.querySelector('.sn-org-link')?.textContent ?? null;
const band = () => el.querySelector('.sn-org-again')?.textContent ?? null;
const go = () => el.querySelector('.sn-org-go')?.textContent ?? null;
const invite = () => [...el.querySelectorAll('.sn-band-acts button')].map((b) => b.textContent);

test('signed out: one door for organisers, new or coming back — and the band invites, with a way back in', async () => {
  await mount({ user: null, loading: false, isHost: false });
  expect(toolbar()).toBe('For organisers');
  expect(invite()).toEqual(['Become an organiser']);
  expect(band()).toBe('Already organising with us? Sign in');
});

test('an organiser: their events — and the band sends them there, not to become one', async () => {
  await mount({ user: { id: 'h1' }, loading: false, isHost: true, hostRow: { user_id: 'h1', status: 'approved' } });
  expect(toolbar()).toBe('Your events');
  expect(go()).toBe('Go to your events');
  expect(invite()).toEqual([]);
  expect(band()).toBeNull();
});

test('someone waiting on their introduction: their request, in their words', async () => {
  await mount({ user: { id: 'h1' }, loading: false, isHost: true, hostRow: { user_id: 'h1', status: 'requested' } });
  expect(toolbar()).toBe('Your organiser request');
  expect(go()).toBe('Go to your organiser request');
});

test('a signed-in customer who doesn’t organise is invited, never shown “Your events”', async () => {
  await mount({ user: { id: 'c1' }, loading: false, isHost: false });
  expect(toolbar()).toBe('For organisers');
  expect(invite()).toEqual(['Become an organiser']);
  expect(band()).toBeNull();
  expect(el.textContent).not.toContain('Your events');
});

test('while it isn’t known yet whether they organise, nothing shows', async () => {
  await mount({ user: { id: 'c1' }, loading: false, isHost: null });
  expect(toolbar()).toBeNull();
  expect(band()).toBeNull();
  expect(go()).toBeNull();
  expect(invite()).toEqual([]);
});

describe('search, and the organisers beside it', () => {
  const OUT = { user: null, loading: false, isHost: false };
  const ev = (id, extra = {}) => ({
    id, kind: 'class', title: `Gathering ${id}`, description: '', status: 'published', at_sanctuary: true,
    location: 'Conscious Sanctuary, Auroville Road', starts_at: '2026-12-10T01:30:00Z', ends_at: '2026-12-10T02:45:00Z',
    host_id: 'h-asha', host_name: 'Asha', series_id: null, price_inr: null, capacity: null, seats_left: null, image_path: null,
    ...extra,
  });
  const EVENTS = [
    ev('yoga', { title: 'Morning hatha yoga' }),
    ev('kirtan', { title: 'Kirtan evening', host_id: 'h-ravi', host_name: 'Ravi' }),
    ev('pottery', { title: 'Pottery by the lake', at_sanctuary: false, location: 'Kuilapalayam', host_id: 'h-ravi', host_name: 'Ravi' }),
  ];
  const ORGANISERS = [
    { id: 'h-mira', display_name: 'Mira', tagline: 'Breath and stillness', avatar_path: null, place_name: null, upcoming: 0 },
    { id: 'h-ravi', display_name: 'Ravi', tagline: null, avatar_path: 'h-ravi/me.jpg', place_name: null, upcoming: 2 },
    { id: 'h-asha', display_name: 'Asha', tagline: null, avatar_path: null, place_name: null, upcoming: 1 },
  ];
  const type = (value) => act(() => {
    const input = el.querySelector('#sn-find');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const organisers = () => [...el.querySelectorAll('.sn-finder .orgl-item')].map((a) => [a.querySelector('.orgl-name').textContent, a.getAttribute('href')]);
  // the calendar's list and Linda's curation — the hero always shows what's next, unsearched
  const listed = () => [...el.querySelectorAll('#whats-on, #curation')].map((n) => n.textContent).join(' ');
  const status = () => el.querySelector('.sn-calendar p[role="status"]').textContent;

  test('the organisers with something live, newest first, each a link to their page', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockResolvedValue(ORGANISERS);
    await mount(OUT);
    expect(el.querySelector('#sn-find-orgs').textContent).toBe('Organisers');
    // Mira has nothing on (upcoming 0), so she isn't shown
    expect(organisers()).toEqual([['Ravi', '/sanctuary/hosts/h-ravi'], ['Asha', '/sanctuary/hosts/h-asha']]);
  });

  test('no organiser has anything live: no organisers beside the search', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockResolvedValue(ORGANISERS.map((h) => ({ ...h, upcoming: 0 })));
    await mount(OUT);
    expect(el.querySelector('#sn-find-orgs')).toBeNull();
    expect(organisers()).toEqual([]);
  });

  test('a search narrows the events (and Linda’s curation), and shows who runs them', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockResolvedValue(ORGANISERS);
    await mount(OUT);
    await type('kirtan');
    expect(listed()).toContain('Kirtan evening');
    expect(listed()).not.toContain('Morning hatha yoga');
    expect(listed()).not.toContain('Pottery by the lake');
    expect(el.querySelector('#sn-find-orgs').textContent).toBe('Organisers your search found');
    expect(organisers()).toEqual([['Ravi', '/sanctuary/hosts/h-ravi']]);
    expect(status()).toBe('1 event and 1 organiser found');
    // by an organiser's name: their events, here and elsewhere
    await type('ravi');
    expect(listed()).toContain('Kirtan evening');
    expect(listed()).toContain('Pottery by the lake');
    expect(listed()).not.toContain('Morning hatha yoga');
  });

  test('an organiser with nothing on isn’t found, even by name; the list says nothing matched', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockResolvedValue(ORGANISERS);
    await mount(OUT);
    await type('stillness');
    expect(organisers()).toEqual([]);
    expect(el.querySelector('#sn-find-orgs')).toBeNull();
    expect(status()).toBe('No events found');
    expect(listed()).toContain('Nothing at the Sanctuary matches “stillness”.');
    expect(listed()).not.toContain('The organisers it found are above');
    expect(listed()).not.toContain('Become an organiser'); // not the quiet-calendar note
    const clear = [...el.querySelectorAll('.sn-empty button')].find((b) => b.textContent === 'Clear search');
    await act(async () => { clear.click(); });
    expect(el.querySelector('#sn-find').value).toBe('');
    expect(listed()).toContain('Morning hatha yoga');
  });

  test('the search comes back from the address (Back from an event or a profile)', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockResolvedValue(ORGANISERS);
    await mount(OUT, '/sanctuary?q=yoga');
    expect(el.querySelector('#sn-find').value).toBe('yoga');
    expect(listed()).toContain('Morning hatha yoga');
    expect(listed()).not.toContain('Kirtan evening');
    expect(organisers()).toEqual([['Asha', '/sanctuary/hosts/h-asha']]);
  });

  test('before sanctuary_organisers() exists: the organisers of what’s on', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockResolvedValue(null);
    await mount(OUT);
    expect(organisers()).toEqual([['Asha', '/sanctuary/hosts/h-asha'], ['Ravi', '/sanctuary/hosts/h-ravi']]);
  });

  test('the organisers failing leaves the calendar as it was', async () => {
    listGatherings.mockResolvedValue(EVENTS);
    listOrganisers.mockRejectedValue(new Error('offline'));
    await mount(OUT);
    expect(listed()).toContain('Morning hatha yoga');
    expect(organisers()).toEqual([['Asha', '/sanctuary/hosts/h-asha'], ['Ravi', '/sanctuary/hosts/h-ravi']]);
  });
});
