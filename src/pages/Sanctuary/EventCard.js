import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { imageUrl } from '../../services/sanctuaryService';
import {
  dateBlock, kindLabel, formatWhen, priceLabel, seatsLabel, isFull, elsewhere, eventPhotos, parseVideoLink,
} from '../../utils/sanctuary';
import './eventCard.css';

/*
 * One event as a card — the Sanctuary's calendar list, Linda's curation, the
 * home page's "What's on" and the editor's preview all draw this one. It reads
 * like a print: what and when on top, the photos in the middle, and along the
 * deep lower edge what it costs, how many places are left and the way in.
 *
 * Self-contained on purpose: its own sheet (eventCard.css, `evc-` classes) and
 * nothing from parts.js, because the home page doesn't load sanctuary.css.
 *
 * The whole card opens the event, but it is not one big link: a carousel's
 * buttons can't sit inside an anchor, and a swipe through the photos must not
 * navigate. The title is the link, stretched over the card (`.evc-link::after`);
 * the photos sit above it and open the event on a tap of their own.
 */

const still = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

const Chevron = ({ back }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * An event's photos, one at a time: swipe (the track is a scroll-snap strip, so
 * a phone's own scrolling does it), the two arrows, or ←/→ while one of them
 * has focus. Nothing moves on its own. Every photo fills one 4:5 frame — the
 * events' one shape, framed by the organiser as it's added (PhotoFramer.js) —
 * so the card never changes height and every event lines up.
 *
 * `paths` are storage paths (eventPhotos()). Only the photo on show and the one
 * after it are fetched: a framed photo is at most 1080×1350, but one added
 * before the framing tool can be an unresized upload of up to 5 MB.
 * `onOpen`: a tap on the photo itself (the card opens its event).
 * `empty`: words for an empty frame when there are no photos (the editor's
 * preview — where the cover will go); without it, no photos draws nothing.
 * `ghost`: the editor's preview with fewer than two photos — the arrow and the
 * dots a carousel will have, drawn faint and inert, so the organiser sees what
 * more photos turn into before adding them.
 */
export function PhotoCarousel({ paths, label = '', onOpen, eager = false, className = '', empty = '', ghost = false }) {
  const track = useRef(null);
  const heading = useRef(null);   // the slide an arrow asked for, until the scroll gets there
  const settle = useRef(null);
  const [at, setAt] = useState(0);
  const [reach, setReach] = useState(1);
  const n = paths.length;

  useEffect(() => () => clearTimeout(settle.current), []);
  // a different set of photos (the editor reorders them): back to the first
  const key = paths.join('|');
  useEffect(() => {
    setAt(0); setReach(1); heading.current = null;
    if (track.current) track.current.scrollLeft = 0;
  }, [key]);

  const ghosts = ghost && n < 2 && (
    <>
      <span className="evc-arrow is-next is-ghost" aria-hidden="true"><Chevron /></span>
      <div className="evc-dots is-ghost" aria-hidden="true"><span className="evc-dot on" /><span className="evc-dot" /><span className="evc-dot" /></div>
    </>
  );
  if (!n) {
    if (!empty) return null;
    return (
      <div className={`evc-photos is-slot${className ? ` ${className}` : ''}`}>
        <div className="evc-track"><span className="evc-slot">{empty}</span></div>
        {ghosts}
      </div>
    );
  }

  const show = (i) => { setAt(i); setReach((r) => Math.max(r, i + 1)); };
  const go = (i) => {
    const to = Math.max(0, Math.min(n - 1, i));
    const el = track.current;
    if (el) {
      // while it glides, the scroll events pass through the slides between — not news
      heading.current = to;
      clearTimeout(settle.current);
      settle.current = setTimeout(() => { heading.current = null; }, 700);
      const left = el.clientWidth * to;
      if (el.scrollTo) el.scrollTo({ left, behavior: still() ? 'auto' : 'smooth' }); else el.scrollLeft = left;
    }
    show(to);
  };
  const onScroll = () => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const i = Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (heading.current !== null) {
      if (i === heading.current) heading.current = null;
      return;
    }
    if (i !== at) show(i);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
  };

  return (
    <div
      className={`evc-photos${n > 1 ? ' is-many' : ''}${className ? ` ${className}` : ''}`}
      {...(n > 1 ? { role: 'group', 'aria-roledescription': 'carousel', 'aria-label': label ? `Photos: ${label}` : 'Photos', onKeyDown } : {})}
    >
      {/* a tap on the photo opens the event; keyboards and screen readers use the title's link */}
      <div className={`evc-track${onOpen ? ' is-link' : ''}`} ref={track} onScroll={n > 1 ? onScroll : undefined} onClick={onOpen}>
        {paths.map((path, i) => (
          <div className="evc-slide" key={path} aria-hidden={n > 1 && i !== at ? true : undefined}>
            {i <= reach && <img src={imageUrl(path)} alt="" loading={eager && i === 0 ? 'eager' : 'lazy'} draggable={false} />}
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          {/* aria-disabled, not disabled: a keyboard on the last photo would lose its focus with the button, and ←/→ with it */}
          <button type="button" className="evc-arrow is-prev" aria-label="Previous photo" aria-disabled={at === 0 || undefined} onClick={() => go(at - 1)}><Chevron back /></button>
          <button type="button" className="evc-arrow is-next" aria-label="Next photo" aria-disabled={at === n - 1 || undefined} onClick={() => go(at + 1)}><Chevron /></button>
          <div className="evc-dots" aria-hidden="true">
            {paths.map((path, i) => <span key={path} className={`evc-dot${i === at ? ' on' : ''}`} />)}
          </div>
          <span className="sr-only" aria-live="polite">Photo {at + 1} of {n}</span>
        </>
      )}
      {ghosts}
    </div>
  );
}

const hasVideo = (o) => Boolean(o.video_path || parseVideoLink(o.video_url));

/**
 * `o`: a row from sanctuary_listings() (collapseSeries adds `repeat` and
 * `more`), or the editor's row as typed — one without an `id` has no page yet,
 * so nothing on it is a link. `heading`: the title's tag, for the page's outline.
 * `seats`: the places line in other words (the editor shows the total, not what's left).
 * `emptyPhoto`: the editor's preview before a photo is added — an empty frame
 * with these words, where the cover will go (every event needs one).
 * `ghostMore`: the editor's preview — with fewer than two photos, the carousel's
 * arrow and dots drawn faint (PhotoCarousel's `ghost`).
 * `to`: where the card leads, in place of the event's public page (the
 * organiser's own card: a draft opens its editor); null for nowhere.
 * `go`: the word on the way in, in place of Reserve (the organiser's "Edit");
 * null for none. Either way it's the quiet button, never the forest one.
 */
export default function EventCard({
  o, showHost = true, heading: Heading = 'h3', eager = false, emptyTitle = '', emptyPhoto = '', ghostMore = false, seats, to: toProp, go,
}) {
  const navigate = useNavigate();
  const photos = eventPhotos(o);
  const slot = !photos.length && Boolean(emptyPhoto);
  const full = isFull(o);
  // "Last 3 places" and fewer (seatsLabel's wording) — said a little louder; never on the editor's total
  const few = !seats && !full && o.capacity != null && o.seats_left != null && o.seats_left <= 3;
  const to = toProp !== undefined ? toProp : o.id ? `/sanctuary/${o.id}` : null;
  const d = o.starts_at ? dateBlock(o.starts_at) : null;
  const place = elsewhere(o.location);
  return (
    <article className={`evc${photos.length || slot ? ' has-photo' : ''}${to ? ' is-link' : ''}`}>
      <header className="evc-head">
        <div className={`evc-tile${d ? '' : ' is-empty'}`} aria-hidden="true">
          <span className="evc-tile-dow">{d ? d.weekday : ' '}</span>
          <span className="evc-tile-day">{d ? d.day : '–'}</span>
          <span className="evc-tile-mon">{d ? d.month : ' '}</span>
        </div>
        <div className="evc-main">
          <p className="evc-tags">
            <span className={`evc-kind is-${o.kind}`}>{kindLabel(o.kind)}</span>
            {o.repeat && <span className="evc-repeat">{o.repeat}</span>}
            {hasVideo(o) && (
              <span className="evc-video"><svg width="9" height="9" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16l14-8z" fill="currentColor" /></svg>Video</span>
            )}
          </p>
          <Heading className={`evc-title${o.title ? '' : ' is-empty'}`}>
            {to ? <Link className="evc-link" to={to}>{o.title}</Link> : (o.title || emptyTitle)}
          </Heading>
          <p className="evc-meta">
            {o.starts_at ? formatWhen(o.starts_at, o.ends_at || undefined) : 'Pick a date and time'}
            {place ? <> · <span className="evc-place">{place}</span></> : null}
            {showHost && o.host_name ? <> · with {o.host_name}</> : null}
            {o.more ? <> · and {o.more} more {o.more === 1 ? 'date' : 'dates'}</> : null}
          </p>
        </div>
      </header>
      <PhotoCarousel paths={photos} label={o.title} eager={eager} onOpen={to ? () => navigate(to) : undefined} empty={emptyPhoto} ghost={ghostMore} />
      <footer className="evc-foot">
        {/* what it costs, and under it how many places are left: two facts, two lines */}
        <div className="evc-cost">
          <span className="evc-price">{priceLabel(o.price_inr)}</span>
          <span className={`evc-seats${full ? ' is-full' : few ? ' is-few' : ''}`}>{seats || seatsLabel(o.seats_left, o.capacity)}</span>
        </div>
        {/* the card's link is its title; this is where the eye looks for the way in */}
        {go === undefined
          ? <span className={`evc-go${full ? ' is-quiet' : ''}`} aria-hidden="true">{full ? 'See details' : 'Reserve'}</span>
          : go && <span className="evc-go is-quiet" aria-hidden="true">{go}</span>}
      </footer>
    </article>
  );
}
