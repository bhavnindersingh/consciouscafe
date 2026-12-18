import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SEO from '../../components/seo/SEO/SEO';
import { breadcrumb } from '../../utils/seoData';
import { getGathering, reservePlaces, imageUrl, listSeriesDates } from '../../services/sanctuaryService';
import { LIMITS } from '../../constants/sanctuary';
import {
  formatWhen, formatDay, formatTimes, priceLabel, isFree, isFull, seatsLabel, rsvpState, validateRsvp,
  rsvpErrorMessage, googleCalendarUrl, isUuid, kindLabel, repeatLabel, weekdaysOf, inHouse, mapsUrl, eventPhotos, whenParts,
  priceOptionsOf, priceFrom, optionPlacesNote, ticketLines, ticketSeats, ticketsSummary,
} from '../../utils/sanctuary';
import { KindTag, Field, GatheringVideo, PinnedBar, scrollToEl, PageSkeleton, useFieldErrors } from './parts';
import { PhotoCarousel } from './EventCard';
import { GoogleButton } from './SignInCard';
import { useAccountPrefill } from '../../hooks/useAccountPrefill';
import { useAuth } from '../../context/AuthContext';
import SignedInAs from '../../components/auth/SignedInAs';
import usePaymentState from '../../hooks/usePaymentState';
import { payForPlaces, goToPayment } from '../../services/sanctuaryPayService';
import { paysOnline, perPersonNote, paidTotals, totalBreakdown, payErrorMessage, rupees } from '../../utils/sanctuaryPay';
import './sanctuary.css';

const WHATSAPP_URL = 'https://wa.me/918754561269';

const CLOSED_COPY = {
  // the organiser or the café may have called it off: the page doesn't say who
  cancelled: ['This event has been cancelled.', 'It has been called off. Have a look at what else is on.'],
  past: ['This one has passed.', 'Have a look at what’s coming up next.'],
  started: ['This one is under way.', 'Reservations closed when it began.'],
  full: ['Every place is taken.', 'Message us on WhatsApp to hear if a place opens up.'],
};

/**
 * Google takes the visitor off the site and brings them back to this page; this
 * note (this tab only) puts them back in the form they left. It names the
 * event and goes stale, so a sign-in that ends somewhere else — a cancelled
 * Google screen, a fallback to the home page — never opens a form later.
 */
const BACK_KEY = 'sn-reserve-google';
const BACK_FOR_MS = 15 * 60e3;
export const googleReturn = {
  mark: (id) => { try { sessionStorage.setItem(BACK_KEY, JSON.stringify({ id, at: Date.now() })); } catch (e) { /* private mode */ } },
  is: (id) => {
    try {
      const v = JSON.parse(sessionStorage.getItem(BACK_KEY) || 'null');
      return Boolean(v) && v.id === id && Date.now() - v.at < BACK_FOR_MS;
    } catch (e) { return false; }
  },
  clear: () => { try { sessionStorage.removeItem(BACK_KEY); } catch (e) { /* private mode */ } },
};

/**
 * The booking form, shown once the visitor asks for it. `ask` moves them into
 * it: { to: 'head' } (they pressed Reserve — focus its heading, so a phone's
 * keyboard doesn't cover the Google button) or { to: 'field' } (back from
 * Google — the first field still empty, usually the phone).
 *
 * Every booking needs an email (free or paid): the confirmation, any change to
 * the date, time or place, and a reminder go there. A signed-in visitor's
 * account email counts.
 *
 * `pay` (the payment state) when the event is paid for online: then the email
 * also carries the receipt, the total is shown, and submitting
 * holds the places and goes to Razorpay; the place is made once it's paid
 * (sanctuary-pay, then /sanctuary/paid).
 */
function RsvpForm({ gathering, onDone, ask, panel, pay }) {
  const maxSeats = gathering.capacity == null ? LIMITS.seatsPerRsvp : Math.min(LIMITS.seatsPerRsvp, gathering.seats_left);
  // price options (POS 20261218000000): a count of each instead of one number of places
  const options = priceOptionsOf(gathering);
  const cap = Math.max(1, Math.min(LIMITS.seatsPerRsvp, maxSeats));
  const [form, setForm] = useState(() => {
    // one of the first option that fits what's left, as one place is the plain form's start
    const fits = options.find((o) => Number(o.places) <= cap);
    return { name: '', phone: '', email: '', seats: 1, counts: fits ? { [fits.id]: 1 } : {} };
  });
  // Signed in: the account's email, fixed, so the place shows under Your
  // account, and its name; both go again on sign-out. (The booking also
  // carries their user_id — sanctuary_rsvp() reads it from the session.)
  const { accountEmail, accountName } = useAccountPrefill(setForm);
  // Back from Google the session is still being made: nothing about signing in
  // is drawn (no Google button, no email field) until it's known.
  const { loading: authLoading } = useAuth();
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const head = useRef(null);
  // blur-first: a field is checked when it's left, and its error goes as soon as it's edited
  const { errors, blur, clear, all } = useFieldErrors((f) => {
    // signed in, the account's email is the one (there's no field to fill)
    const checked = validateRsvp(accountEmail ? { ...f, email: accountEmail } : f, maxSeats, options);
    // paying online: the email is where the confirmation and receipt go
    if (pay && checked.errors.email && !String(f.email || '').trim()) {
      checked.errors.email = 'Your email, so we can send your confirmation and receipt.';
    }
    return checked;
  }, form);
  const lines = options.length ? ticketLines(options, form.counts) : null;
  const taken = lines ? ticketSeats(lines) : 0;
  const totals = pay ? paidTotals(gathering.price_inr, form.seats, pay.tax_rate, lines) : null;
  // paid at the venue, a booking of options still has a total worth knowing
  const venueTotal = !pay && lines && lines.length ? paidTotals(0, 0, 0, lines).basePaise : null;
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); clear(k); };
  const step = (id, by) => () => {
    setForm((f) => ({ ...f, counts: { ...f.counts, [id]: Math.max(0, (f.counts[id] || 0) + by) } }));
    clear('seats');
  };

  const formRef = useRef(form);
  formRef.current = form;
  useEffect(() => {
    if (!ask || authLoading) return;
    // the account's name counts as filled — the prefill lands a render later
    const f = formRef.current;
    const first = !f.name.trim() && !accountName ? 'name' : !f.phone.trim() ? 'phone' : 'seats';
    const target = ask.to === 'field' ? document.getElementById(`sn-r-${first}`) : head.current;
    target?.focus({ preventScroll: true });
    // bring the panel to the top unless it's already where the eye is (a sticky panel on a wide screen)
    const top = panel.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * 0.4) scrollToEl(panel.current);
  }, [ask, authLoading]); // panel and accountName are read as they are then

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const { errors: errs, value } = all();
    setFailure(null);
    if (Object.keys(errs).length) { document.getElementById(`sn-r-${Object.keys(errs)[0]}`)?.focus(); return; }
    if (accountEmail) value.email = accountEmail;
    setBusy(true);
    if (pay) {
      try {
        const res = await payForPlaces({ offeringId: gathering.id, ...value });
        goToPayment(res.redirectUrl);   // stays busy: the page is leaving for Razorpay
      } catch (err) {
        setFailure(payErrorMessage(err));
        setBusy(false);
      }
      return;
    }
    try {
      const res = await reservePlaces({ offeringId: gathering.id, ...value });
      onDone({ ...value, lines, seatsLeft: res?.seats_left ?? null });
    } catch (err) {
      setFailure(rsvpErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sn-form sn-rsvp" id="sn-rsvp" onSubmit={submit} noValidate aria-labelledby="sn-rsvp-h">
      <h2 className="sn-rsvp-h" id="sn-rsvp-h" tabIndex={-1} ref={head}>Your details</h2>
      {/* the shortcut, for anyone signed out: Google fills the name and email. Optional — nobody has to sign in to book */}
      {!authLoading && !accountEmail && (
        <div className="sn-rsvp-google">
          <GoogleButton returnPath={`/sanctuary/${gathering.id}`} onLeave={() => googleReturn.mark(gathering.id)} onStay={googleReturn.clear} />
          <p className="sn-hint">Fills in your name and email, and keeps this booking under Your account.</p>
          <p className="sn-or">or type them in</p>
        </div>
      )}
      <Field label="Your name" error={errors.name} htmlFor="sn-r-name">
        <input id="sn-r-name" onBlur={blur('name')} autoComplete="name" value={form.name} onChange={set('name')} maxLength={LIMITS.nameMax} />
      </Field>
      <Field label="Phone" error={errors.phone} hint="So the organiser can reach you if anything changes." htmlFor="sn-r-phone">
        <input id="sn-r-phone" onBlur={blur('phone')} type="tel" inputMode="tel" autoComplete="tel" placeholder="+91" value={form.phone} onChange={set('phone')} />
      </Field>
      {authLoading ? null : accountEmail ? <SignedInAs email={accountEmail} /> : (
        <Field label="Email" error={errors.email} hint={pay ? 'Your confirmation, receipt and a reminder go here. Sign in with this email any time to see the booking under Your account.' : 'Your confirmation, any changes and a reminder go here. Sign in with this email any time to see the booking under Your account.'} htmlFor="sn-r-email">
          <input id="sn-r-email" onBlur={blur('email')} type="email" autoComplete="email" value={form.email} onChange={set('email')} maxLength={LIMITS.emailMax} />
        </Field>
      )}
      {options.length ? (
        // a count of each option; + stops where the booking or the places left would run out
        <fieldset className={`sn-field sn-pick${errors.seats ? ' has-error' : ''}`} id="sn-r-seats" tabIndex={-1}>
          <legend className="sn-label">Places</legend>
          <ul className="sn-pick-list">
            {options.map((o) => {
              const n = form.counts[o.id] || 0;
              const note = optionPlacesNote(o.places);
              return (
                <li key={o.id} className="sn-pick-row">
                  <span className="sn-pick-name">
                    {o.label}
                    <span className="sn-pick-sub">{priceLabel(o.price_inr)}{note ? ` · ${note}` : ''}</span>
                  </span>
                  <span className="sn-stepper">
                    <button type="button" className="sn-step" onClick={step(o.id, -1)} disabled={n === 0} aria-label={`One fewer: ${o.label}`}>−</button>
                    <span className="sn-step-n" aria-live="polite">{n}<span className="sr-only"> {o.label}</span></span>
                    <button type="button" className="sn-step" onClick={step(o.id, 1)} disabled={taken + Number(o.places) > cap} aria-label={`One more: ${o.label}`}>+</button>
                  </span>
                </li>
              );
            })}
          </ul>
          {errors.seats ? <span className="sn-err" role="alert">{errors.seats}</span> : (
            <span className="sn-hint">
              {!options.some((o) => Number(o.places) <= cap)
                ? 'Not enough places are left for any of these. Message us on WhatsApp to hear if one opens up.'
                : `${taken} ${taken === 1 ? 'place' : 'places'}${cap < LIMITS.seatsPerRsvp ? `, ${cap} left` : `, up to ${cap} in one booking`}.`}
            </span>
          )}
        </fieldset>
      ) : (
        <Field label="Places" error={errors.seats} htmlFor="sn-r-seats">
          <select id="sn-r-seats" value={form.seats} onChange={set('seats')} onBlur={blur('seats')}>
            {Array.from({ length: Math.max(1, maxSeats) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n} {n === 1 ? 'place' : 'places'}</option>
            ))}
          </select>
        </Field>
      )}
      {totals && (
        <p className="sn-pay-total" aria-live="polite">
          <span>To pay</span> <strong>{rupees(totals.totalPaise)}</strong>
          <span className="sn-pay-breakdown">{totalBreakdown(gathering.price_inr, form.seats, pay.tax_rate, lines)}</span>
        </p>
      )}
      {venueTotal > 0 && (
        <p className="sn-pay-total" aria-live="polite">
          <span>To pay at the venue</span> <strong>{rupees(venueTotal)}</strong>
        </p>
      )}
      {failure && <p className="sn-failure" role="alert">{failure}</p>}
      <button type="submit" className="btn forest sn-submit" disabled={busy}>
        {pay
          ? (busy ? 'Opening payment…' : `Pay ${rupees(totals.totalPaise)} and reserve`)
          : (busy ? 'Reserving…' : taken > 1 || Number(form.seats) > 1 ? 'Reserve my places' : 'Reserve my place')}
      </button>
      {pay && (
        <p className="sn-fine">You pay on Razorpay’s secure page. Your places are held for {pay.hold_minutes || 10} minutes while you pay. If the event is cancelled, you get a full refund.</p>
      )}
      <p className="sn-fine">Your number is shared only with the organiser.</p>
    </form>
  );
}

/**
 * Phones: the price and a Reserve button stay at the bottom of the screen while
 * the visitor reads; it steps away once the panel itself is on screen. Its
 * button opens the form and takes them there.
 */
function ReserveBar({ g, target, onReserve }) {
  return (
    <PinnedBar target={target}>
      {(away) => (
        <>
          <div className="sn-reserve-bar-info">
            <span className="sn-price">{priceFrom(g)}</span>
            <span className="sn-seats">{seatsLabel(g.seats_left, g.capacity)}</span>
          </div>
          <button type="button" className="btn forest" onClick={onReserve} tabIndex={away ? -1 : undefined}>Reserve</button>
        </>
      )}
    </PinnedBar>
  );
}

/**
 * The places as pulli — the dots a kolam is drawn round: one per place, the
 * open ones solid. Small rooms only (a market for 300 is just words), and only
 * while booking means something. The words beside it say the same thing.
 */
const PULLI_MAX = 40;
function Pulli({ capacity, left }) {
  if (capacity == null || capacity < 2 || capacity > PULLI_MAX) return null;
  const open = Math.max(0, Math.min(capacity, left ?? 0));
  return (
    <span className="sn-pulli" aria-hidden="true">
      {Array.from({ length: capacity }, (_, i) => <i key={i} className={i < open ? 'is-open' : undefined} />)}
    </span>
  );
}

/** The one-word state for the phone's facts, where the panel is further down. */
const STATE_WORD = { cancelled: 'Cancelled', past: 'This has passed', started: 'Under way' };

/** The phone's own share sheet where there is one; elsewhere, the link copied. */
function ShareButton({ title, url }) {
  const [said, setSaid] = useState('');
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title, url }); return; }
      await navigator.clipboard.writeText(url);
      setSaid('Link copied. Paste it anywhere.');
    } catch (e) {
      if (e && e.name === 'AbortError') return; // closed the share sheet
      setSaid(`Copy this link: ${url}`);
    }
  };
  return (
    <div className="sn-share">
      <button type="button" className="sn-act" onClick={share}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6h14v-6" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
        Share this event
      </button>
      <span className="sn-share-said" role="status">{said}</span>
    </div>
  );
}

const jumpTo = (id) => (e) => { e.preventDefault(); scrollToEl(document.getElementById(id)); };

const GatheringPage = () => {
  const { id } = useParams();
  // The organiser looking at their own event (a host's id is their sign-in id)
  // gets their own words for it; everyone else, the public page as it is.
  const { user } = useAuth();
  const payState = usePaymentState();
  const [g, setG] = useState(undefined); // undefined = loading, null = not found
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [series, setSeries] = useState([]); // every upcoming date of its weekly series
  // The form stays shut until they ask for it: the page says what the event is
  // before it asks anything of them. null = shut; { to } = open (see RsvpForm).
  const [ask, setAsk] = useState(null);
  const panel = useRef(null);

  useEffect(() => {
    let alive = true;
    setG(undefined); setError(null); setDone(null); setSeries([]);
    // back from Google to this event: straight into the form they left
    setAsk(googleReturn.is(id) ? { to: 'field' } : null);
    if (!isUuid(id)) { setG(null); return undefined; }
    getGathering(id)
      .then((row) => {
        if (!alive) return;
        setG(row);
        if (row?.series_id) listSeriesDates(row.series_id).then((d) => alive && setSeries(d)).catch(() => {});
      })
      .catch((e) => alive && setError(e));
    return () => { alive = false; };
  }, [id]);
  // the note has done its work once the event is here (or isn't)
  useEffect(() => { if (g !== undefined) googleReturn.clear(); }, [g]);

  if (error) {
    return (
      <main className="sn-view sn-detail-view">
        <div className="sn-empty sn-pad">
          <p className="sn-empty-h">We couldn’t load this gathering.</p>
          <p>Check your connection and try again.</p>
          <button className="btn" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </main>
    );
  }
  if (g === undefined) return <main className="sn-view sn-detail-view"><PageSkeleton kind="detail" label="Loading the event" /></main>;
  if (g === null) {
    return (
      <main className="sn-view sn-detail-view">
        <SEO title="Not on the calendar | Conscious Sanctuary" noIndex />
        <div className="sn-empty sn-pad">
          <p className="sn-empty-h">This gathering isn’t on the calendar.</p>
          <p>It may have been taken down, or the link is incomplete.</p>
          <Link className="btn" to="/sanctuary">See what’s on</Link>
        </div>
      </main>
    );
  }

  const state = rsvpState(g);
  const booking = state === 'open' || state === 'full';
  const pageUrl = `${window.location.origin}/sanctuary/${g.id}`;
  // every photo, the cover first; the first is the page's share image
  const photos = eventPhotos(g);
  const img = imageUrl(photos[0]);
  const when = formatWhen(g.starts_at, g.ends_at);
  const w = whenParts(g.starts_at, g.ends_at);
  const free = isFree(g.price_inr);
  const options = priceOptionsOf(g);
  const pay = paysOnline(g, payState) ? payState : null;
  const kind = kindLabel(g.kind).toLowerCase() || 'event';
  // A weekly class is known as one from the start (series_id), so its row is drawn
  // with the page and nothing below it moves; the dates fill in when they arrive.
  const repeat = g.series_id ? repeatLabel(weekdaysOf(series.length ? series : [g]), { long: true }) : '';
  const lastDate = series.reduce((a, o) => (!a || o.starts_at > a.starts_at ? o : a), null);
  const others = series.filter((o) => o.id !== g.id);
  const otherDates = others.slice(0, 6);
  const moreDates = others.length - otherDates.length;
  const mine = Boolean(user?.id) && user.id === g.host_id;
  const reserve = () => setAsk({ to: 'head' });
  const host = (
    <>
      {g.host_avatar_path && <img className="sn-hostline-avatar" src={imageUrl(g.host_avatar_path)} alt="" />}
      <span className="sn-byline-text">
        <span className="sn-hostname">{g.host_name}</span>
        {g.host_id && <span className="sn-hostline-go">{mine ? 'Visit your profile' : 'Visit organiser profile'}</span>}
      </span>
    </>
  );

  return (
    <main className="sn-view sn-detail-view">
      <SEO
        title={`${g.title} | ${kindLabel(g.kind)} | Conscious Sanctuary`}
        description={(g.description || `${kindLabel(g.kind)} at ${g.location || 'Conscious Sanctuary, Auroville Road'}. ${when}.`).slice(0, 160)}
        url={`/sanctuary/${g.id}`}
        image={img || undefined}
        noIndex={state === 'past' || state === 'cancelled'}
        structuredData={[
          {
            '@context': 'https://schema.org',
            '@type': 'Event',
            name: g.title,
            startDate: g.starts_at,
            endDate: g.ends_at,
            eventStatus: g.status === 'cancelled' ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
            eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
            // the Sanctuary's own address only when it's there; organisers hold things anywhere
            location: { '@type': 'Place', name: g.location, ...(inHouse(g) ? { address: 'Auroville Road, Tamil Nadu 605101, India' } : {}) },
            ...(photos.length ? { image: photos.map(imageUrl) } : {}),
            ...(g.description ? { description: g.description } : {}),
            ...(g.host_name ? { organizer: { '@type': 'Person', name: g.host_name } } : {}),
            offers: options.length ? {
              '@type': 'AggregateOffer',
              lowPrice: Math.min(...options.map((o) => Number(o.price_inr))),
              highPrice: Math.max(...options.map((o) => Number(o.price_inr))),
              offerCount: options.length,
              priceCurrency: 'INR',
              availability: state === 'full' ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
              url: pageUrl,
            } : {
              '@type': 'Offer',
              price: free ? 0 : Number(g.price_inr),
              priceCurrency: 'INR',
              availability: state === 'full' ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
              url: pageUrl,
            },
          },
          breadcrumb([{ name: 'Home', path: '/' }, { name: 'Sanctuary', path: '/sanctuary' }, { name: g.title, path: `/sanctuary/${g.id}` }]),
        ]}
      />

      {/* Grid areas (sanctuary.css): the back link (and the organiser's own
          note) across the page; then column one reads top to bottom — the
          poster first (the photos; nothing when there are none), under it
          what it is and, at a glance, when, where and who; about; video;
          other dates. The reserve panel spans column two from the poster's
          top edge and sticks. On one column this source order is the reading
          order — the poster, the event, then the form — with the Reserve bar
          pinned meanwhile. Nothing is moved with CSS `order`: Tab follows it. */}
      <div className={`sn-detail${photos.length ? ' has-poster' : ''}`}>
        <div className="sn-detail-back">
          <Link className="sn-back" to="/sanctuary">← All events</Link>
          {mine && (
            <div className="sn-notice sn-owner-note" role="region" aria-label="Your event">
              <span>You organise this. This is the page your guests see.</span>
              <span className="sn-owner-acts">
                {/* as on the dashboard: an event that's over or called off can't be edited */}
                {state !== 'past' && state !== 'cancelled' && <Link className="sn-act" to={`/sanctuary/host/edit/${g.id}`}>Edit this event</Link>}
                <Link className="sn-act" to={`/sanctuary/host/rsvps/${g.id}`}>See your guests</Link>
              </span>
            </div>
          )}
        </div>
        {/* The poster leads: organisers' photos are posters, often with the event's
            own words on them, so it's shown whole in the events' one shape (4:5),
            nothing laid over it. One photo: itself. Several: one at a time, to
            swipe or step through. No photo: the title leads, as it always did. */}
        {photos.length === 1 && (
          <div className="sn-detail-img">
            <img src={img} alt="" loading="eager" />
          </div>
        )}
        {photos.length > 1 && (
          <div className="sn-detail-img is-many">
            <PhotoCarousel className="is-page" paths={photos} label={g.title} eager />
          </div>
        )}
        <header className="sn-detail-head">
          <p className="sn-row-tags">
            <KindTag kind={g.kind} />
            {!inHouse(g) && <span className="sn-away-tag">Linda’s curation</span>}
          </p>
          <h1 className="display sn-detail-title">{g.title}</h1>
          {/* At a glance: what a visitor decides on, before anything is asked of them */}
          <dl className="sn-facts sn-glance">
            <div>
              <dt>When</dt>
              <dd className="sn-detail-when">
                <span className="sn-glance-main">{w.day}</span>
                <span className="sn-glance-sub">{w.time}</span>
              </dd>
            </div>
            {repeat && (
              <div>
                <dt>Repeats</dt>
                <dd className="sn-detail-repeat">
                  <span className="sn-glance-main">{repeat}</span>
                  <span className="sn-glance-sub">
                    {!series.length ? '\u00a0' : others.length ? (
                      <>
                        Until {formatDay(lastDate.starts_at)}
                        {' · '}
                        <a href="#sn-more" onClick={jumpTo('sn-more')}>{others.length} other {others.length === 1 ? 'date' : 'dates'}</a>
                      </>
                    ) : 'The last date'}
                  </span>
                </dd>
              </div>
            )}
            <div>
              <dt>Where</dt>
              <dd className="sn-detail-where">
                {inHouse(g) ? (
                  <>
                    <span className="sn-glance-main">Conscious Sanctuary</span>
                    <span className="sn-glance-sub">Auroville Road</span>
                  </>
                ) : (
                  <>
                    <span className="sn-glance-main">{g.location}</span>
                    <span className="sn-glance-sub">
                      <a href={mapsUrl(g.location)} target="_blank" rel="noopener noreferrer">Open in Google Maps <span aria-hidden="true">↗</span><span className="sr-only"> (opens a map)</span></a>
                    </span>
                  </>
                )}
              </dd>
            </div>
            {g.host_name && (
              <div className="is-host">
                <dt>Organiser</dt>
                <dd>
                  {g.host_id ? (
                    <Link
                      className="sn-byline is-link"
                      to={`/sanctuary/hosts/${g.host_id}`}
                      // the profile's back link returns here, not to the calendar
                      state={{ from: { path: `/sanctuary/${g.id}`, label: g.title } }}
                    >
                      {host}
                    </Link>
                  ) : (
                    <div className="sn-byline">{host}</div>
                  )}
                </dd>
              </div>
            )}
            {/* one column only: the panel is a long way down, so what it costs and how full it is show here too */}
            <div className="is-narrow">
              <dt>Price</dt>
              <dd className="sn-detail-price">
                <span className="sn-glance-main">{priceFrom(g)}</span>
                {!free && <span className="sn-glance-sub">{perPersonNote(g, payState)}</span>}
              </dd>
            </div>
            <div className="is-narrow">
              <dt>{booking ? 'Places' : 'Status'}</dt>
              <dd><span className="sn-glance-main sn-glance-state">{STATE_WORD[state] || seatsLabel(g.seats_left, g.capacity)}</span></dd>
            </div>
          </dl>
        </header>

        {g.description && (
          <section className="sn-detail-about" aria-labelledby="sn-about-h">
            <h2 id="sn-about-h" className="sn-about-h">About this {kind}</h2>
            <div className="sn-prose">
              {g.description.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}
            </div>
          </section>
        )}
        {(g.video_url || g.video_path) && (
          <div className="sn-detail-video">
            <GatheringVideo url={g.video_url} path={g.video_path} title={g.title} />
          </div>
        )}

        <aside className={`sn-panel${ask && state === 'open' && !done ? ' is-open' : ''}`} aria-label="Reserve" id="reserve" ref={panel}>
          {/* what is being booked, for whoever reaches the form without the header in view */}
          <p className="sn-panel-when">{when}</p>
          <div className="sn-panel-price">
            {options.length ? (
              // every price, so the choice is plain before the form asks for it
              <ul className="sn-panel-opts" aria-label="Prices">
                {options.map((o) => (
                  <li key={o.id}>
                    <span className="sn-panel-opt">
                      {o.label}
                      {optionPlacesNote(o.places) && <span className="sn-panel-opt-note">{optionPlacesNote(o.places)}</span>}
                    </span>
                    <span className="sn-price">{priceLabel(o.price_inr)}</span>
                  </li>
                ))}
              </ul>
            ) : <span className="sn-price">{free ? 'Free' : priceLabel(g.price_inr)}</span>}
            {!free && <span className="sn-panel-per">{perPersonNote(g, payState)}</span>}
          </div>
          {booking && (
            <div className="sn-panel-places">
              <Pulli capacity={g.capacity} left={g.seats_left} />
              <span className={`sn-seats${state === 'full' ? ' full' : ''}`}>{seatsLabel(g.seats_left, g.capacity)}</span>
            </div>
          )}
          {otherDates.length > 0 && state === 'open' && !done && (
            <p className="sn-panel-note">
              Each date is reserved on its own.{' '}
              <a className="sn-panel-jump" href="#sn-more" onClick={jumpTo('sn-more')}>See other dates</a>
            </p>
          )}

          <div className="sn-panel-act">
            {done ? (
              <div className="sn-done" role="status">
                <p className="sn-done-h">You’re in, {done.name.split(' ')[0]}.</p>
                <p>
                  {done.seats} {done.seats === 1 ? 'place is' : 'places are'} held for you
                  {ticketsSummary(done.lines) ? ` (${ticketsSummary(done.lines)})` : ''}: {when}.
                </p>
                <a className="btn" href={googleCalendarUrl(g, pageUrl)} target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>
                {/* where the details go, and how to find the booking again — signed in, it's already there */}
                {done.email && (
                  <p className="sn-fine sn-done-mail">
                    We’ll email the details to {done.email}
                    {user
                      ? <>, and it’s under <Link to="/account">Your account</Link>.</>
                      : <>. To see it under <Link to="/account">Your account</Link>, sign in with that email.</>}
                  </p>
                )}
                {/* a place paid online is cancelled and refunded in full by the café. (Paying online
                    usually ends on /sanctuary/paid, which says the same.) */}
                {pay
                  ? <p className="sn-fine">If you can’t make it, message us on <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp</a> and we’ll cancel your place and refund you in full.</p>
                  : <p className="sn-fine">Can’t make it after all? Message us on <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp</a> so someone else can have your place.</p>}
              </div>
            ) : state === 'open' ? (
              ask ? (
                <RsvpForm
                  gathering={g}
                  ask={ask}
                  panel={panel}
                  pay={pay}
                  onDone={(d) => {
                    setDone(d);
                    // the RPC returns what is left after this booking
                    if (d.seatsLeft !== null) setG((prev) => ({ ...prev, seats_left: d.seatsLeft }));
                  }}
                />
              ) : (
                <div className="sn-panel-start">
                  <button type="button" className="btn forest sn-submit" onClick={reserve}>Reserve a place</button>
                  <p className="sn-fine">{pay
                    ? 'We’ll ask for your name, phone number and email, then you pay online. No account needed.'
                    : 'We’ll ask for your name, phone number and email. No account needed.'}</p>
                </div>
              )
            ) : (
              <div className="sn-closed">
                <p className="sn-done-h">{CLOSED_COPY[state][0]}</p>
                <p>{CLOSED_COPY[state][1]}</p>
                {state === 'full'
                  ? <a className="btn" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp us</a>
                  : <Link className="btn" to="/sanctuary">See what’s on</Link>}
              </div>
            )}
          </div>
          <ShareButton title={g.title} url={pageUrl} />
        </aside>

        {otherDates.length > 0 && (
          <section className="sn-more" id="sn-more" aria-labelledby="sn-more-h">
            <h2 id="sn-more-h" className="sn-more-h">Other dates</h2>
            <ul className="sn-dates">
              {otherDates.map((o) => (
                <li key={o.id}>
                  <Link className="sn-date" to={`/sanctuary/${o.id}`}>
                    <span className="sn-date-day">{formatDay(o.starts_at)}</span>
                    <span className="sn-date-time">{formatTimes(o.starts_at, o.ends_at)}</span>
                    <span className={`sn-seats${isFull(o) ? ' full' : ''}`}>{seatsLabel(o.seats_left, o.capacity)}</span>
                    <span className="sn-row-go">{isFull(o) ? 'See details' : 'Reserve'}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {moreDates > 0 && (
              <p className="sn-dates-more">
                {moreDates} more {moreDates === 1 ? 'date' : 'dates'} on the <Link to="/sanctuary?view=calendar">calendar</Link>.
              </p>
            )}
          </section>
        )}
      </div>
      {state === 'open' && !done && <ReserveBar g={g} target={panel} onReserve={reserve} />}
    </main>
  );
};

export default GatheringPage;
