/* One event as a card, and its photo carousel.

   What is pinned here is what breaks without anyone seeing it in a test run of
   the pages: the order of the card (what and when, the photos, then price,
   places and the way in), that a carousel's buttons are never inside a link,
   that a swipe's photos are fetched as they come rather than all at once, and
   that an event from before the photos migration still draws with its cover. */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import EventCard, { PhotoCarousel } from './EventCard';

jest.mock('../../services/sanctuaryService', () => ({
  imageUrl: (p) => (p ? `https://img.test/${p}` : null),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const event = (over = {}) => ({
  id: 'e1', kind: 'workshop', title: 'Sound bath under the banyan', status: 'published',
  starts_at: '2026-12-12T12:30:00Z', ends_at: '2026-12-12T14:00:00Z',
  location: 'Conscious Sanctuary, Auroville Road', at_sanctuary: true,
  host_name: 'Linda', series_id: null, price_inr: 500, capacity: 12, seats_left: 8,
  image_path: 'u/1.jpg', gallery_paths: ['u/2.jpg', 'u/3.jpg'], ...over,
});

const Where = () => <p id="where">{useLocation().pathname}</p>;

let root; let el;
beforeEach(() => { el = document.createElement('div'); document.body.appendChild(el); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

function draw(node) {
  root = createRoot(el);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/sanctuary']}>
        <Routes>
          <Route path="/sanctuary" element={node} />
          <Route path="/sanctuary/:id" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
  });
}
const $ = (s) => el.querySelector(s);
const $$ = (s) => [...el.querySelectorAll(s)];
const click = (node) => act(() => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
const srcs = () => $$('.evc-slide img').map((i) => i.getAttribute('src'));

describe('the card', () => {
  test('reads top to bottom: what and when, the photos, then price, places and the way in', () => {
    draw(<EventCard o={event()} />);
    const parts = [...$('.evc').children].map((c) => c.className.split(' ')[0]);
    expect(parts).toEqual(['evc-head', 'evc-photos', 'evc-foot']);
    expect($('.evc-head').textContent).toContain('Workshop');
    expect($('.evc-head').textContent).toContain('Sound bath under the banyan');
    expect($('.evc-head').textContent).toContain('with Linda');
    expect($('.evc-foot .evc-price').textContent).toBe('₹500');
    expect($('.evc-foot .evc-seats').textContent).toBe('8 places left');
    expect($('.evc-foot .evc-go').textContent).toBe('Reserve');
  });

  test('the title is the one link, and no button sits inside a link', () => {
    draw(<EventCard o={event()} />);
    const links = $$('.evc a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/sanctuary/e1');
    expect(links[0].textContent).toBe('Sound bath under the banyan');
    expect($$('.evc a button')).toHaveLength(0);
    expect($$('.evc button').length).toBeGreaterThan(0);
  });

  test('a tap on the photo opens the event; a tap on an arrow does not', () => {
    draw(<EventCard o={event()} />);
    click($('.evc-arrow.is-next'));
    expect($('#where')).toBeNull();
    click($('.evc-track'));
    expect($('#where').textContent).toBe('/sanctuary/e1');
  });

  test('no photo: no frame at all — what and when, then the lower edge', () => {
    draw(<EventCard o={event({ image_path: null, gallery_paths: [] })} />);
    expect($('.evc-photos')).toBeNull();
    expect($('.evc').classList.contains('has-photo')).toBe(false);
    expect([...$('.evc').children].map((c) => c.className.split(' ')[0])).toEqual(['evc-head', 'evc-foot']);
  });

  test('an event from before the photos migration (no gallery_paths) draws with its cover', () => {
    const { gallery_paths: _none, ...old } = event();
    draw(<EventCard o={old} />);
    expect(srcs()).toEqual(['https://img.test/u/1.jpg']);
    expect($$('.evc-arrow')).toHaveLength(0);
    expect($$('.evc-dot')).toHaveLength(0);
  });

  test('a full event says so and offers its details, not a place', () => {
    draw(<EventCard o={event({ seats_left: 0 })} />);
    expect($('.evc-seats').classList.contains('is-full')).toBe(true);
    expect($('.evc-go').textContent).toBe('See details');
  });

  test('the editor’s preview: an empty frame where the cover goes, and the carousel to come drawn faint until there are two', () => {
    draw(<EventCard o={event({ id: null, image_path: null, gallery_paths: [] })} emptyPhoto="Your cover photo goes here" ghostMore />);
    expect($('.evc-slot').textContent).toBe('Your cover photo goes here');
    expect($('.evc').classList.contains('has-photo')).toBe(true);
    expect($('.evc-arrow.is-ghost').getAttribute('aria-hidden')).toBe('true');
    expect($('.evc-arrow.is-ghost').tagName).toBe('SPAN'); // nothing to press
    expect($$('.evc-dots.is-ghost .evc-dot')).toHaveLength(3);
    act(() => root.unmount());
    draw(<EventCard o={event({ id: null, gallery_paths: [] })} ghostMore />);
    expect($$('.evc-slide')).toHaveLength(1);
    expect($('.evc-arrow.is-ghost')).not.toBeNull();
    act(() => root.unmount());
    // two or more: the real carousel, nothing faint
    draw(<EventCard o={event({ id: null })} ghostMore />);
    expect($('.is-ghost')).toBeNull();
    expect($$('button.evc-arrow')).toHaveLength(2);
    act(() => root.unmount());
    // on the calendar: never a ghost, never an empty frame
    draw(<EventCard o={event({ gallery_paths: [] })} />);
    expect($('.is-ghost')).toBeNull();
  });

  test('price over places, the last few said louder; room to spare and no limit are not', () => {
    draw(<EventCard o={event({ seats_left: 2 })} />);
    expect([...$('.evc-cost').children].map((c) => c.textContent)).toEqual(['₹500', 'Last 2 places']);
    expect($('.evc-seats').classList.contains('is-few')).toBe(true);
    act(() => root.unmount());
    draw(<EventCard o={event({ seats_left: 9 })} />);
    expect($('.evc-seats').classList.contains('is-few')).toBe(false);
    act(() => root.unmount());
    draw(<EventCard o={event({ capacity: null, seats_left: null })} />);
    expect($('.evc-seats').textContent).toBe('Open to all');
    expect($('.evc-seats').classList.contains('is-few')).toBe(false);
  });

  test('somewhere else: the place rides with the time; a weekly class says its days and other dates', () => {
    draw(<EventCard o={event({ at_sanctuary: false, location: 'Pitanga Hall', repeat: 'Every Tue & Thu', more: 3 })} />);
    expect($('.evc-meta').textContent).toContain('Pitanga Hall');
    expect($('.evc-meta').textContent).toContain('and 3 more dates');
    expect($('.evc-repeat').textContent).toBe('Every Tue & Thu');
  });

  test('the editor’s preview: no page yet, so nothing is a link and the photo is not a way in', () => {
    draw(<EventCard o={event({ id: null, title: '' })} emptyTitle="Your title" seats="12 places" heading="p" />);
    expect($$('.evc a')).toHaveLength(0);
    expect($('.evc-title').textContent).toBe('Your title');
    expect($('.evc-title').tagName).toBe('P');
    expect($('.evc-seats').textContent).toBe('12 places');
    click($('.evc-track'));
    expect($('#where')).toBeNull();
  });
});

describe('the photos', () => {
  const paths = ['u/1.jpg', 'u/2.jpg', 'u/3.jpg', 'u/4.jpg'];

  test('one photo is just the photo: no arrows, no dots, nothing to announce', () => {
    draw(<PhotoCarousel paths={['u/1.jpg']} label="Kirtan" />);
    expect(srcs()).toEqual(['https://img.test/u/1.jpg']);
    expect($$('button')).toHaveLength(0);
    expect($('.evc-photos').getAttribute('role')).toBeNull();
  });

  test('none: nothing is drawn', () => {
    draw(<PhotoCarousel paths={[]} />);
    expect($('.evc-photos')).toBeNull();
  });

  test('several: a dot each, the first on show, and only it and the next one fetched', () => {
    draw(<PhotoCarousel paths={paths} label="Kirtan" />);
    expect($('.evc-photos').getAttribute('aria-roledescription')).toBe('carousel');
    expect($('.evc-photos').getAttribute('aria-label')).toBe('Photos: Kirtan');
    expect($$('.evc-slide')).toHaveLength(4);
    expect($$('.evc-dot')).toHaveLength(4);
    expect($$('.evc-dot.on')).toHaveLength(1);
    expect($$('.evc-dot')[0].classList.contains('on')).toBe(true);
    // older uploads can be 5 MB each, unresized: not all at once
    expect(srcs()).toEqual(['https://img.test/u/1.jpg', 'https://img.test/u/2.jpg']);
    expect(el.textContent).toContain('Photo 1 of 4');
  });

  test('the arrows step through, stop at each end, and fetch the next photo as it nears', () => {
    draw(<PhotoCarousel paths={paths} label="Kirtan" />);
    const prev = $('.evc-arrow.is-prev'); const next = $('.evc-arrow.is-next');
    expect(prev.getAttribute('aria-disabled')).toBe('true');
    click(prev);   // nothing before the first
    expect(el.textContent).toContain('Photo 1 of 4');
    click(next);
    expect($$('.evc-dot')[1].classList.contains('on')).toBe(true);
    expect(el.textContent).toContain('Photo 2 of 4');
    expect(srcs()).toHaveLength(3);
    expect(prev.getAttribute('aria-disabled')).toBeNull();
    click(next); click(next);
    expect(el.textContent).toContain('Photo 4 of 4');
    expect(next.getAttribute('aria-disabled')).toBe('true');
    click(next);   // nothing after the last
    expect(el.textContent).toContain('Photo 4 of 4');
    expect(srcs()).toHaveLength(4);
    click(prev);
    expect(el.textContent).toContain('Photo 3 of 4');
  });

  test('← and → move it while it has focus', () => {
    draw(<PhotoCarousel paths={paths} />);
    const key = (k) => act(() => { $('.evc-arrow.is-next').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
    key('ArrowRight');
    expect(el.textContent).toContain('Photo 2 of 4');
    key('ArrowLeft');
    expect(el.textContent).toContain('Photo 1 of 4');
    key('ArrowLeft');   // already at the first
    expect(el.textContent).toContain('Photo 1 of 4');
  });

  test('a keyboard stepping to the last photo keeps its focus on the arrow, so ← still works', () => {
    draw(<PhotoCarousel paths={['u/1.jpg', 'u/2.jpg']} />);
    const next = $('.evc-arrow.is-next');
    next.focus();
    expect(document.activeElement).toBe(next);
    click(next);
    expect(el.textContent).toContain('Photo 2 of 2');
    // the button is not disabled (a disabled button drops focus): still focused, still in the carousel
    expect(next.disabled).toBe(false);
    expect(document.activeElement).toBe(next);
    expect($('.evc-photos').contains(document.activeElement)).toBe(true);
    act(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
    expect(el.textContent).toContain('Photo 1 of 2');
  });

  test('a swipe (the strip scrolled by hand) moves the dots to the photo it settles on', () => {
    draw(<PhotoCarousel paths={paths} />);
    const track = $('.evc-track');
    Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
    act(() => { track.scrollLeft = 610; track.dispatchEvent(new Event('scroll', { bubbles: true })); });
    expect(el.textContent).toContain('Photo 3 of 4');
    expect($$('.evc-dot')[2].classList.contains('on')).toBe(true);
  });

  test('only the photo on show is exposed to a screen reader', () => {
    draw(<PhotoCarousel paths={paths} />);
    const hidden = () => $$('.evc-slide').map((s) => s.getAttribute('aria-hidden'));
    expect(hidden()).toEqual([null, 'true', 'true', 'true']);
    click($('.evc-arrow.is-next'));
    expect(hidden()).toEqual(['true', null, 'true', 'true']);
  });
});
