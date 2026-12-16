import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import NextGatherings, { HomeOrganisers } from './NextGatherings';
import { listGatherings, listOrganisers } from '../../services/sanctuaryService';

jest.mock('../../services/sanctuaryService', () => ({
  listGatherings: jest.fn(),
  listOrganisers: jest.fn(),
  imageUrl: (p) => `/img/${p}`,
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const row = (id, extra = {}) => ({
  id, kind: 'class', title: `Gathering ${id}`, status: 'published',
  starts_at: '2026-11-10T01:30:00Z', ends_at: '2026-11-10T02:45:00Z',
  host_name: 'Asha', series_id: null, price_inr: null, capacity: null, seats_left: null, image_path: null,
  ...extra,
});

let root; let el;
beforeEach(() => {
  jest.useFakeTimers();
  el = document.createElement('div'); document.body.appendChild(el);
  listOrganisers.mockResolvedValue(null); // sanctuary_organisers() not there yet, unless a test says so
});
afterEach(() => { act(() => root.unmount()); el.remove(); jest.useRealTimers(); });

// jsdom has no IntersectionObserver, so the fetch waits for the idle timer.
async function mount(node = <NextGatherings />) {
  root = createRoot(el);
  await act(async () => { root.render(<MemoryRouter>{node}</MemoryRouter>); });
  expect(el.textContent).toContain('Looking up the calendar');
  await act(async () => { jest.advanceTimersByTime(3000); });
  for (let i = 0; i < 4; i += 1) await act(async () => { await Promise.resolve(); });
}

test('empty calendar: a quiet note and the host link, no rows', async () => {
  listGatherings.mockResolvedValue([]);
  await mount();
  expect(el.querySelectorAll('.evc')).toHaveLength(0);
  expect(el.querySelector('.home-next-empty').textContent).toContain('Nothing on the Sanctuary’s calendar just yet');
  expect(el.querySelector('.home-next-empty a').getAttribute('href')).toBe('/sanctuary/host');
  expect(el.querySelector('.home-next-all').getAttribute('href')).toBe('/sanctuary');
});

test('one gathering reads as the next one and links to its page', async () => {
  listGatherings.mockResolvedValue([row('a')]);
  await mount();
  expect(el.querySelector('.home-next-h').textContent).toBe('Next at the Sanctuary');
  const cards = el.querySelectorAll('.evc');
  expect(cards).toHaveLength(1);
  // the card's link is its title
  expect(cards[0].querySelector('a.evc-link').getAttribute('href')).toBe('/sanctuary/a');
  expect(cards[0].querySelector('a.evc-link').textContent).toBe('Gathering a');
  expect(cards[0].textContent).toContain('Tue 10 Nov');
  expect(cards[0].textContent).toContain('with Asha');
});

test('its own section’s heading (an h2 the section is named by), each card’s title an h3, and no organisers in it', async () => {
  listGatherings.mockResolvedValue([row('a'), row('b', { starts_at: '2026-11-12T01:30:00Z', ends_at: '2026-11-12T02:45:00Z' })]);
  await mount();
  const h = el.querySelector('.home-next-h');
  expect(h.tagName).toBe('H2');
  expect(h.id).toBe('home-next-h');
  expect([...el.querySelectorAll('.evc')].map((c) => c.querySelector('h3')?.textContent)).toEqual(['Gathering a', 'Gathering b']);
  expect(el.querySelector('.home-orgs')).toBeNull();
  expect(listOrganisers).not.toHaveBeenCalled();
});

test('several: capped at three, a weekly series shown once with its other dates', async () => {
  listGatherings.mockResolvedValue([
    row('s1', { series_id: 'S' }),
    row('s2', { series_id: 'S', starts_at: '2026-11-12T01:30:00Z', ends_at: '2026-11-12T02:45:00Z' }),
    row('b', { kind: 'workshop', starts_at: '2026-11-15T04:30:00Z', ends_at: '2026-11-16T10:30:00Z' }),
    row('c', { kind: 'event', starts_at: '2026-11-21T13:00:00Z', ends_at: '2026-11-21T15:00:00Z' }),
    row('d', { starts_at: '2026-11-28T01:30:00Z', ends_at: '2026-11-28T02:45:00Z' }),
  ]);
  await mount();
  expect(el.querySelector('.home-next-h').textContent).toBe('What’s on at the Sanctuary');
  const links = [...el.querySelectorAll('.evc a.evc-link')].map((a) => a.getAttribute('href'));
  expect(links).toEqual(['/sanctuary/s1', '/sanctuary/b', '/sanctuary/c']);
  expect(el.querySelector('.evc').textContent).toContain('and 1 more date');
  expect(el.querySelector('.evc-repeat').textContent).toBe('Every Tue & Thu');
});

test('error: a short line and the calendar link, nothing thrown', async () => {
  listGatherings.mockRejectedValue(new Error('offline'));
  await mount();
  expect(el.querySelectorAll('.evc')).toHaveLength(0);
  expect(el.querySelector('.home-next-error').textContent).toContain('didn’t load');
  expect(el.querySelector('.home-next-error a').getAttribute('href')).toBe('/sanctuary');
});

test('only the Sanctuary’s own events, capped after filtering; the rest counted under Linda’s curation', async () => {
  const away = (id, extra = {}) => row(id, { at_sanctuary: false, location: 'Pondy Bazaar', ...extra });
  listGatherings.mockResolvedValue([
    away('x1'),
    row('a', { price_inr: 500, capacity: 12, seats_left: 3 }),
    away('x2', { starts_at: '2026-11-11T01:30:00Z', ends_at: '2026-11-11T02:45:00Z' }),
    row('b', { starts_at: '2026-11-12T01:30:00Z', ends_at: '2026-11-12T02:45:00Z', capacity: 10, seats_left: 0 }),
    row('c', { starts_at: '2026-11-13T01:30:00Z', ends_at: '2026-11-13T02:45:00Z' }),
    row('d', { starts_at: '2026-11-14T01:30:00Z', ends_at: '2026-11-14T02:45:00Z' }),
  ]);
  await mount();
  const cards = [...el.querySelectorAll('.evc')];
  expect(cards.map((c) => c.querySelector('a.evc-link').getAttribute('href'))).toEqual(['/sanctuary/a', '/sanctuary/b', '/sanctuary/c']);
  // price, places and the way in, along the card's lower edge
  expect(cards[0].querySelector('.evc-foot .evc-price').textContent).toBe('₹500');
  expect(cards[0].querySelector('.evc-foot .evc-seats').textContent).toBe('Last 3 places');
  expect(cards[0].querySelector('.evc-foot .evc-go').textContent).toBe('Reserve');
  expect(cards[1].querySelector('.evc-seats').classList.contains('is-full')).toBe(true);
  expect(cards[1].querySelector('.evc-go').textContent).toBe('See details');
  const awayLine = el.querySelector('.home-next-away');
  expect(awayLine.textContent).toContain('2 more events');
  expect(awayLine.querySelector('a').getAttribute('href')).toBe('/sanctuary#curation');
});

test('nothing in the Sanctuary but some elsewhere: the empty note, and the way to them', async () => {
  listGatherings.mockResolvedValue([row('x1', { at_sanctuary: false, location: 'Pondy Bazaar' })]);
  await mount();
  expect(el.querySelectorAll('.evc')).toHaveLength(0);
  expect(el.querySelector('.home-next-empty').textContent).toContain('Nothing on the Sanctuary’s calendar just yet');
  expect(el.querySelector('.home-next-away').textContent).toContain('1 more event in');
});

test('no outside events, no line about them', async () => {
  listGatherings.mockResolvedValue([row('a')]);
  await mount();
  expect(el.querySelector('.home-next-away')).toBeNull();
});

describe('the newest organisers (HomeOrganisers, further down the page)', () => {
  // both blocks, as the home page has them, so each is seen to stand without the other
  const both = <><NextGatherings /><HomeOrganisers /></>;
  const person = (id, extra = {}) => ({ id, display_name: `Organiser ${id}`, tagline: null, avatar_path: null, place_name: null, upcoming: 0, ...extra });

  test('the newest few, each a link to their page that comes back home', async () => {
    listGatherings.mockResolvedValue([row('a')]);
    listOrganisers.mockResolvedValue([
      person('h1', { tagline: 'Sound and silence', upcoming: 2, avatar_path: 'h1/me.jpg' }),
      person('h2', { place_name: 'Kuilapalayam' }), person('h3'), person('h4'), person('h5'),
    ]);
    await mount(both);
    const block = el.querySelector('.home-orgs');
    expect(block.querySelector('h3').textContent).toBe('Newest organisers');
    const links = [...block.querySelectorAll('.orgl-item')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/sanctuary/hosts/h1', '/sanctuary/hosts/h2', '/sanctuary/hosts/h3', '/sanctuary/hosts/h4']);
    expect(links[0].textContent).toContain('Organiser h1');
    expect(links[0].textContent).toContain('Sound and silence');
    expect(links[0].textContent).toContain('2 events coming up');
    expect(links[0].textContent).toContain('Visit organiser profile');
    expect(links[0].querySelector('img').getAttribute('src')).toBe('/img/h1/me.jpg');
    // no photo: their initial, so the names still line up
    expect(links[2].querySelector('.orgl-face').textContent).toBe('O');
    expect(links[1].textContent).toContain('Kuilapalayam');
  });

  test('before sanctuary_organisers() exists: whoever has something on, not called newest', async () => {
    listGatherings.mockResolvedValue([row('a', { host_id: 'asha' }), row('b', { host_id: 'asha' }), row('c', { host_id: 'ravi', host_name: 'Ravi' })]);
    await mount(both);
    const block = el.querySelector('.home-orgs');
    expect(block.querySelector('h3').textContent).toBe('Meet the organisers');
    expect([...block.querySelectorAll('.orgl-name')].map((n) => n.textContent)).toEqual(['Asha', 'Ravi']);
    expect(block.textContent).toContain('2 events coming up');
  });

  test('the calendar failing still leaves the organisers', async () => {
    listGatherings.mockRejectedValue(new Error('offline'));
    listOrganisers.mockResolvedValue([person('h1')]);
    await mount(both);
    expect(el.textContent).toContain('The calendar didn’t load just now');
    expect(el.querySelector('.home-orgs .orgl-item').getAttribute('href')).toBe('/sanctuary/hosts/h1');
  });

  test('no organisers, no section', async () => {
    listGatherings.mockResolvedValue([]);
    listOrganisers.mockResolvedValue([]);
    await mount(both);
    expect(el.querySelector('.home-orgs')).toBeNull();
  });
});
