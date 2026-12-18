import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import SEO from '../../components/seo/SEO/SEO';
import { useAuth } from '../../context/AuthContext';
import {
  getMyHost, requestToHost, updateMyHost, listMyGatherings, getMyGathering, saveGathering,
  setGatheringStatus, deleteDraft, listRsvps, setRsvpStatus, uploadImage, imageUrl,
  createSeries, updateSeries, setSeriesStatus, deleteSeriesDrafts, uploadVideo, removeVideo, listRoomBusy, listSeries,
} from '../../services/sanctuaryService';
import { OFFERING_KINDS, LIMITS, IMAGE_TYPES, VIDEO_TYPES, WEEKDAYS, PHOTO_PICK_MAX_BYTES, HOST_ERROR_COPY } from '../../constants/sanctuary';
import {
  emptyOfferingForm, offeringToForm, duplicateForm, againForm, validateOffering, splitHostOfferings,
  seatsTaken, guestsBooked, formatWhen, canPublish, isPast, hasStarted, isUuid, formatDay, formatClock, hostErrorMessage, movedParts,
  groupHostSeries, repeatLabel, weekdaysOf, weekdayOf, addDays, validateRepeat, seriesRows,
  seriesSummary, durationMinutes, durationLabel, istToIso, parseVideoLink, elsewhere,
  withWhere, looksLikeSanctuary, roomWindow, roomClashes, busyLabel, roomTakenMessage, isoToIstParts, inHouse,
  profileGaps, listWords, hostEventState, hostStateCounts, HOST_STATE_ORDER, seriesChange,
  formPhotos, withPhotos, movePhoto, coverPhoto, hasCover, eventPhotos, reviewSoon, seriesMaxUntil, datesByMonth,
  organiserPhoneError, phoneRefused, newOptionId, withOptions, ticketsSummary,
} from '../../utils/sanctuary';
import {
  DateTile, KindTag, Field, Spinner, GatheringVideo, useKeyboardOpen,
  ConfirmButton, PageSkeleton, onRadioKeys, tabStop, useFieldErrors,
} from './parts';
import OrganiserPageEditor from './OrganiserPageEditor';
import SignInCard, { notOpenYet } from './SignInCard';
import EventCard from './EventCard';
import PhotoFramer from './PhotoFramer';
import AgreementDialog from './AgreementDialog';
import { AgreementGate, AgreementNote, useAgreementGate } from './agreementGate';
import { FACILITATOR_AGREEMENT } from '../../data/facilitatorAgreement';
import usePaymentState from '../../hooks/usePaymentState';
import './sanctuary.css';



/**
 * Before drafts at the Sanctuary go for review (the dashboard's Send buttons;
 * the editor checks the same): refuse a time a live event already has. Throws
 * the message to show. If the check itself fails, it lets them through — the
 * database still refuses a clash when the Conscious team approves.
 */
async function checkRoom(list) {
  const times = list.filter(inHouse);
  if (!times.length) return;
  const w = roomWindow(times);
  let busy;
  try { busy = await listRoomBusy(w.from, w.to); } catch { return; }
  const { taken } = roomClashes(busy, times, list.map((o) => o.id));
  if (!taken.length) return;
  if (taken.length === 1) throw new Error(roomTakenMessage(taken[0].busy));
  throw new Error(`The Sanctuary is taken on ${taken.length} of these dates. First ${formatDay(taken[0].want.starts_at)}: ${busyLabel(taken[0].busy)}. Use Edit to change the time.`);
}

// ── Before the dashboard ─────────────────────────────────────────────────────

const WHATSAPP = 'https://wa.me/918754561269';

/** The way in for a new organiser, named the same wherever it's shown. */
const JOIN_STEPS = ['Sign in', 'Introduce yourself', 'Hear from us'];

/** Where someone is on the way in: the steps behind them ticked, this one marked. `at` counts from 1. */
function JoinSteps({ at }) {
  return (
    <ol className="sn-join" aria-label="Becoming an organiser">
      {JOIN_STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < at ? 'done' : n === at ? 'now' : 'next';
        return (
          <li key={label} className={`is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="sn-join-n" aria-hidden="true">{state === 'done' ? '✓' : n}</span>
            <span>{label}{state === 'done' ? <span className="sr-only"> (done)</span> : null}</span>
          </li>
        );
      })}
    </ol>
  );
}

function SignIn() {
  // Grid areas (sanctuary.css): the invitation and its steps in column one, the
  // sign-in card in column two. On one column the card comes straight after the
  // heading, so someone coming back never scrolls past the pitch to sign in.
  return (
    <div className="sn-signin">
      <div className="sn-signin-head">
        <h1 className="display">Organise with the Sanctuary</h1>
        <p className="lede">
          Teach a class, run a workshop or gather people for an evening, in the Sanctuary or at your own
          space around Auroville.
        </p>
      </div>

      <ol className="sn-signin-steps" aria-label="How it works for a new organiser">
        <li><span><strong>Sign in</strong> with Google or your email.</span></li>
        <li><span><strong>Introduce yourself</strong> to the Conscious team (who you are and what you’d like to hold) and agree to our <Link to="/facilitator-agreement">facilitator agreement</Link>. We read every introduction and reply personally.</span></li>
        <li><span><strong>Hear from us.</strong> Then build your profile and send your events. The Conscious team looks at each event before it goes live, so send yours well before the day.</span></li>
      </ol>

      <SignInCard
        sub="New, or already organising with us, it’s the same way in."
        returnPath="/sanctuary/host"
        unavailable="Organiser sign-in opens very soon. Until then, message us on WhatsApp and we’ll set you up."
        fine="Already book or order with us? It’s the same sign-in, and your bookings stay under Your account. Signing in alone doesn’t make you an organiser."
      />
    </div>
  );
}

/** The introduction's rules: { errors, value }. */
export function validateIntro(form) {
  const v = { displayName: form.displayName.trim(), intro: form.intro.trim(), link: form.link.trim(), phone: form.phone.trim() };
  const errors = {};
  if (v.displayName.length < LIMITS.hostNameMin || v.displayName.length > LIMITS.hostNameMax) errors.displayName = 'Your name as people will know it, 2 to 80 characters.';
  if (!v.intro) errors.intro = 'Write a few lines about yourself and what you’d like to hold.';
  else if (v.intro.length < LIMITS.introMin) errors.intro = 'A little more, please: a few lines, so we know who we’re saying yes to.';
  if (v.link && !/^https?:\/\/\S+\.\S+/i.test(v.link)) errors.link = 'A full link, starting with https://';
  const phone = organiserPhoneError(v.phone);
  if (phone) errors.phone = phone;
  return { errors, value: v };
}

// in the order the form asks, so a send with gaps goes to the first one
const INTRO_FIELD_ID = { displayName: 'sn-h-name', intro: 'sn-h-intro', phone: 'sn-h-phone', link: 'sn-h-link' };

/**
 * Introduce yourself — a note to the Conscious team, not a profile. It goes to the
 * owners (Mise OS → Sanctuary → Requests, and their inbox) and is never shown
 * on the site; the profile is built after we've said yes.
 *
 * Sending it opens the facilitator agreement (AgreementDialog) once the form is
 * right; only "Agree and continue" sends, with the agreement's version. Going
 * back keeps everything typed. Every sign-up passes through it.
 */
function IntroForm({ initialName, email, onSubmit }) {
  const [form, setForm] = useState({ displayName: initialName || '', intro: '', link: '', phone: '' });
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [agreeing, setAgreeing] = useState(null); // the checked introduction, while the agreement is open
  const sendRef = useRef(null); // where focus goes back to when the agreement closes
  const closeAgreement = useCallback(() => setAgreeing(null), []);
  const { errors, blur, clear, all } = useFieldErrors(validateIntro, form);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); clear(k); };

  const submit = (e) => {
    e.preventDefault();
    const { errors: errs, value: v } = all();
    const first = Object.keys(INTRO_FIELD_ID).find((k) => errs[k]);
    if (first) { document.getElementById(INTRO_FIELD_ID[first])?.focus(); return; }
    setFailure(null);
    setAgreeing(v);
  };

  const agree = async () => {
    setBusy(true);
    try { await onSubmit({ ...agreeing, agreementVersion: FACILITATOR_AGREEMENT.version }); } catch (err) {
      setFailure(phoneRefused(err) ? organiserPhoneError('') : err.message || 'That didn’t send. Please try again.');
      setBusy(false);
      setAgreeing(null);
    }
  };

  return (
    <form className="sn-form sn-intro-form" onSubmit={submit} noValidate>
      <Field label="Your name" error={errors.displayName} hint="As people will know you on the calendar. You can change it later." htmlFor="sn-h-name">
        <input id="sn-h-name" value={form.displayName} onChange={set('displayName')} onBlur={blur('displayName')} maxLength={LIMITS.hostNameMax} autoComplete="name" />
      </Field>
      <Field label="Your introduction" error={errors.intro} hint="Who you are, what you’d like to hold (a class, a workshop, an evening) and where you’ve held it before." htmlFor="sn-h-intro">
        <textarea id="sn-h-intro" rows={7} value={form.intro} onChange={set('intro')} onBlur={blur('intro')} maxLength={LIMITS.introMax} />
      </Field>
      <Field label="Phone" error={errors.phone} hint="So the Conscious team can reach you about your events. Never shown on the site." htmlFor="sn-h-phone">
        <input id="sn-h-phone" type="tel" value={form.phone} onChange={set('phone')} onBlur={blur('phone')} maxLength={LIMITS.hostPhoneMax} autoComplete="tel" required />
      </Field>
      <Field label="Website or Instagram (optional)" error={errors.link} hint="So we can see your work." htmlFor="sn-h-link">
        <input id="sn-h-link" type="url" placeholder="https://" value={form.link} onChange={set('link')} onBlur={blur('link')} maxLength={LIMITS.linkMax} />
      </Field>
      <p className="sn-hint sn-agree-note">
        Before it’s sent, you’ll read and agree to our{' '}
        <a href="/facilitator-agreement" target="_blank" rel="noopener noreferrer">facilitator agreement<span className="sr-only"> (opens in a new tab)</span></a>.
      </p>
      {failure && <p className="sn-failure" role="alert">{failure}</p>}
      <button type="submit" ref={sendRef} className="btn forest sn-submit" disabled={busy}>{busy ? 'Sending…' : 'Send my introduction'}</button>
      {agreeing && (
        <AgreementDialog name={agreeing.displayName} email={email} busy={busy} onAgree={agree} onClose={closeAgreement} returnRef={sendRef} />
      )}
    </form>
  );
}

/** Someone who has introduced themselves: waiting to hear, or told no / paused. */
function StatusPanel({ host }) {
  if (host.status === 'requested') {
    // older requests wrote the introduction into bio (before POS 20261130000000)
    const sent = String(host.intro || host.bio || '').trim();
    return (
      <div className="sn-gate">
        <JoinSteps at={3} />
        <h1 className="display sn-gate-h">Thank you, {host.display_name.split(' ')[0]}. Your introduction is with us.</h1>
        <p className="lede">
          We read every one and reply personally, usually within a few days, by email{host.phone ? ' or phone' : ''}.
          Once we’ve said yes, this is where you build your profile and send your first event.
        </p>
        <section className="sn-yours" aria-labelledby="sn-yours-h">
          <h2 id="sn-yours-h" className="sn-yours-h">What you sent</h2>
          {sent && <p className="sn-yours-intro">{sent}</p>}
          <dl className="sn-facts">
            <div><dt>Name</dt><dd>{host.display_name}</dd></div>
            {host.email && <div><dt>Email</dt><dd>{host.email}</dd></div>}
            {host.phone && <div><dt>Phone</dt><dd>{host.phone}</dd></div>}
            {host.link && <div><dt>Link</dt><dd>{host.link}</dd></div>}
          </dl>
        </section>
        <div className="sn-gate-actions">
          <a className="btn" href={WHATSAPP} target="_blank" rel="noopener noreferrer">Message us on WhatsApp ↗</a>
        </div>
      </div>
    );
  }
  const copy = {
    declined: ['We can’t take this on right now.', 'Thank you for reaching out. If things change on either side, write to us.'],
    paused: ['Your organising is paused.', 'Your profile and events are hidden from the calendar for now. Message us to pick things back up.'],
  }[host.status] || ['Something’s not right with your organiser account.', 'Message us and we’ll sort it out.'];
  return (
    <div className="sn-gate">
      <h1 className="display sn-gate-h">{copy[0]}</h1>
      <p className="lede">{copy[1]}</p>
      {host.decision_note && <blockquote className="sn-note">{host.decision_note}</blockquote>}
      <div className="sn-gate-actions">
        <a className="btn" href={WHATSAPP} target="_blank" rel="noopener noreferrer">Message us on WhatsApp ↗</a>
      </div>
    </div>
  );
}

// ── The dashboard ───────────────────────────────────────────────────────────

/**
 * A row's actions. The first ones always show; the rest show inline where there's
 * room and fold into "More" on a phone (sanctuary.css), so a row is one line of
 * actions instead of two ragged ones.
 */
function RowActs({ main, more }) {
  const extra = more.filter(Boolean);
  const menu = useRef(null);
  // a menu closes on a tap anywhere else, and on Escape
  useEffect(() => {
    const close = (e) => {
      const d = menu.current;
      if (!d?.open) return;
      if (e.type === 'keydown' ? e.key === 'Escape' : !d.contains(e.target)) {
        d.open = false;
        if (e.type === 'keydown') d.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, []);
  return (
    <div className="sn-hrow-acts">
      {main}
      {extra.length > 0 && (
        <>
          <span className="sn-acts-wide">{extra}</span>
          <details className="sn-acts-more" ref={menu}>
            <summary className="sn-act">More</summary>
            <div className="sn-acts-menu">{extra}</div>
          </details>
        </>
      )}
    </div>
  );
}

/**
 * Where an event stands (hostEventState), in the organiser's words: the word
 * on its card's band and its row's chip; `n` words a count (a weekly class's
 * dates, the counts over Upcoming); `group` names Upcoming narrowed to it. The
 * words match the mails the Conscious team's review sends ("approved", "we'd like a change").
 */
const STATE = {
  sent_back: { word: 'Sent back', n: (k) => `${k} sent back`, group: 'Sent back to you' },
  now: { word: 'Happening now', n: (k) => `${k} happening now`, group: 'Happening now' },
  in_review: { word: 'In review', n: (k) => `${k} in review`, group: 'Waiting for the Conscious team' },
  live: { word: 'Approved', n: (k) => `${k} approved`, group: 'Approved' },
  draft: { word: 'Draft', n: (k) => `${k} ${k === 1 ? 'draft' : 'drafts'}`, group: 'Drafts' },
  expired: { word: 'Date passed', n: (k) => `${k} past the date`, group: 'Date passed' },
  cancelled: { word: 'Cancelled', n: (k) => `${k} cancelled`, group: 'Cancelled' },
  done: { word: 'Held', n: (k) => `${k} held`, group: 'Held' },
};

/** The line under a row's time: when it was approved, sent, sent back — or why it can't go live. */
function stateLine(o, s) {
  if (s === 'live' || s === 'now') {
    const since = o.reviewed_at ? `On the calendar since ${formatDay(o.reviewed_at)}` : '';
    const line = [since, o.edited_after_review && 'changed since approval'].filter(Boolean).join(' · ');
    return line ? line[0].toUpperCase() + line.slice(1) : null;
  }
  if (s === 'in_review') {
    // a review_note left on an event in review means it was sent back once, and sent again
    const sent = o.review_note ? 'Sent again' : 'Sent for review';
    return `${sent}${o.submitted_at ? ` ${formatDay(o.submitted_at)}` : ''} · you’ll hear by email`;
  }
  // it can't go to the Conscious team without one (hasCover) — say so where the send button would be
  if ((s === 'draft' || s === 'sent_back') && !hasCover(o)) {
    return [s === 'sent_back' && o.reviewed_at && `Sent back ${formatDay(o.reviewed_at)}`, 'Add a cover photo to send it for review'].filter(Boolean).join(' · ');
  }
  // close to its date and not sent yet: say how close, so it goes in good time (no lead time is promised)
  const soon = (s === 'draft' || s === 'sent_back') && reviewSoon(o.starts_at);
  if (soon) {
    return [s === 'sent_back' && o.reviewed_at && `Sent back ${formatDay(o.reviewed_at)}`, `Starts ${soon}. Send it soon so there’s time to approve it`]
      .filter(Boolean).join(' · ');
  }
  if (s === 'sent_back') return o.reviewed_at ? `Sent back ${formatDay(o.reviewed_at)}` : null;
  if (s === 'expired') return o.status === 'in_review' ? 'Its date came before the Conscious team could approve it.' : 'Its date has come, so it can’t go live.';
  return null;
}

/** A priced event: someone may have paid online, so a cancelled place is refunded. */
const priced = (o) => Number(o?.price_inr) > 0;

/**
 * What cancelling tells the organiser happens to the `t` places booked: every
 * guest is emailed it's off (the database mails them), and on a priced event
 * anyone who paid online is refunded in full, automatically.
 */
const offFor = (t, paid) => `${t} ${t === 1 ? 'person has' : 'people have'} a place. ${t === 1 ? 'They’re' : 'Each of them is'} emailed that it’s off${paid ? `, and ${t === 1 ? 'if they paid, it’s' : 'anyone who paid is'} refunded in full` : ''}.`;

/**
 * One event's actions — the same on its row (Past, a weekly class's dates) and
 * on its card (Upcoming): the first always show, the rest fold into More.
 * Nothing is cancelled once it has started (the database refuses: `started`).
 */
function eventActs({ o, s, t, nested, copied, onCopy, act, agreeFirst }) {
  const past = isPast(o);
  // held or cancelled: a new copy to change and send for review (the old one stays as it was)
  const again = s === 'done' || s === 'cancelled';
  const editTo = `/sanctuary/host/edit/${o.id}`;
  return {
    main: <>
      {again && <Link className="sn-act strong" to="/sanctuary/host/new" state={{ againOf: o.id }}>Publish again</Link>}
      {s === 'sent_back' && <Link className="sn-act strong" to={editTo}>Make changes</Link>}
      {s === 'expired' && <Link className="sn-act strong" to={editTo}>Change the date</Link>}
      {(s === 'draft' || s === 'sent_back') && canPublish(o) && (hasCover(o)
        // a sent-back event: changed (and saved as a draft), it goes back from here
        ? <button className={`sn-act${s === 'draft' ? ' strong' : ''}`} onClick={() => act(async () => { await agreeFirst([o]); await checkRoom([o]); await setGatheringStatus(o.id, 'in_review'); }, 'Sent for review. You’ll hear by email when it’s live.')}>{s === 'sent_back' ? 'Send again' : 'Send for review'}</button>
        // no cover photo: it can't go to the Conscious team yet, so the way there is the editor
        : s === 'draft' && <Link className="sn-act strong" to={editTo}>Add a cover photo</Link>
      )}
      {(o.status === 'published' || o.status === 'cancelled') && <Link className="sn-act" to={`/sanctuary/host/rsvps/${o.id}`}>See guests ({t})</Link>}
      {(s === 'draft' || s === 'in_review' || s === 'live' || s === 'now') && <Link className="sn-act" to={editTo}>Edit</Link>}
    </>,
    more: [
      o.status === 'in_review' && (
        <button key="w" className="sn-act" onClick={() => act(() => setGatheringStatus(o.id, 'draft'))}>Move back to drafts</button>
      ),
      !nested && !again && <Link key="d" className="sn-act" to="/sanctuary/host/new" state={{ duplicateOf: o.id }}>Duplicate</Link>,
      o.status === 'published' && !past && (
        <button key="c" className="sn-act" onClick={() => onCopy(o.id)}>{copied === o.id ? 'Copied' : 'Copy link'}</button>
      ),
      o.status === 'published' && !hasStarted(o) && (
        <ConfirmButton key="x" title={`Cancel “${o.title}”?`} confirmLabel="Cancel event" keepLabel="Keep it on"
          body={t ? `${offFor(t, priced(o))} This can’t be undone.` : 'It comes off the calendar. This can’t be undone.'}
          onConfirm={() => act(() => setGatheringStatus(o.id, 'cancelled'))}>Cancel</ConfirmButton>
      ),
      o.status === 'draft' && (
        <ConfirmButton key="del" title={`Delete the draft “${o.title}”?`} confirmLabel="Delete draft" body="It’s gone for good. It was never on the calendar."
          onConfirm={() => act(() => deleteDraft(o.id))}>Delete</ConfirmButton>
      ),
    ],
  };
}

/** Where a title (and a card) leads: a published event's own page (its owner strip has Edit and guests), or the editor for one not live yet. */
const openTo = (o) => (o.status === 'published' ? `/sanctuary/${o.id}`
  : o.status === 'draft' || o.status === 'in_review' ? `/sanctuary/host/edit/${o.id}` : null);

/** "3 of 20 reserved" — only once guests could book. */
const bookedLine = (o, t) => (o.status === 'published' || o.status === 'cancelled'
  ? (o.capacity ? `${t} of ${o.capacity} reserved` : `${t} reserved`) : '');

/** One event as a row: Past, and the dates under a weekly class's card. */
function HostRow({ o, taken, copied, onCopy, act, nested = false }) {
  const t = taken[o.id] || 0;
  const s = hostEventState(o);
  const titleTo = openTo(o);
  const line = stateLine(o, s);
  const booked = bookedLine(o, t);
  const { agreeFirst } = useAgreementGate();
  const { main, more } = eventActs({ o, s, t, nested, copied, onCopy, act, agreeFirst });
  return (
    <li className={`sn-hrow st-${s}${nested ? ' nested' : ''}`}>
      <DateTile iso={o.starts_at} small />
      <div className="sn-hrow-main">
        <div className="sn-hrow-tags">
          {!nested && <KindTag kind={o.kind} />}
          <span className={`sn-status st-${s}`}>{STATE[s].word}</span>
        </div>
        {!nested && (titleTo
          ? <Link className="sn-row-title sn-hrow-title" to={titleTo}>{o.title}</Link>
          : <span className="sn-row-title">{o.title}</span>)}
        <span className="sn-row-meta">
          {formatWhen(o.starts_at, o.ends_at)}
          {elsewhere(o.location) ? <> · {elsewhere(o.location)}</> : null}
          {booked ? <> · {booked}</> : null}
        </span>
        {line && <span className="sn-hrow-state">{line}</span>}
        {s === 'sent_back' && <SentBackNote note={o.review_note} />}
      </div>
      <RowActs main={main} more={more} />
    </li>
  );
}

const SentBackNote = ({ note }) => (
  <p className="sn-hrow-note">{note ? <>The Conscious team’s note: “{note}”</> : 'The Conscious team would like a change before it goes on the calendar.'}</p>
);

/**
 * Above each card, where it stands — the word, and what it means for them — so
 * Approved and waiting tell apart at a glance: Approved is filled forest, the
 * rest drawn in lines (In review dashed). The word carries it; colour only helps.
 */
const BAND = {
  sent_back: 'Make the change, then send it again',
  now: 'Guests are in',
  in_review: 'Waiting for the Conscious team',
  live: 'On the calendar, guests can book',
  draft: 'Only you can see it',
  expired: 'Its date came before it went live',
  cancelled: 'Off the calendar',
  done: 'Held',
};
const StateBand = ({ s, children }) => (
  <p className={`sn-hcard-band st-${s}`}>
    {children || (
      <>
        <span className={`sn-status st-${s}`}>{STATE[s].word}</span>
        <span className="sn-hcard-say">{BAND[s]}</span>
      </>
    )}
  </p>
);

/** The card's row: the places as the organiser's own bookings leave them (their rows come from the table, not the public RPC). */
const asCard = (o, t, extra = {}) => ({ ...o, seats_left: o.capacity == null ? null : Math.max(0, o.capacity - t), ...extra });

/** A card without a cover keeps its shape, and its frame says what goes there (it can't be sent for review without one). */
const NO_COVER = 'No cover photo yet';

/** The word on a card's way in, for its organiser: their live event's page, or its editor. */
const cardGo = (o, s) => (s === 'live' || s === 'now' ? 'See it live' : openTo(o) ? 'Edit' : null);

/**
 * One event on Upcoming, as the postcard guests see (EventCard) — its photo,
 * date, price and places — with where it stands above and its actions below,
 * outside the card (its title's link is stretched over all of it).
 */
function HostCard({ o, taken, copied, onCopy, act }) {
  const t = taken[o.id] || 0;
  const s = hostEventState(o);
  const line = stateLine(o, s);
  const booked = bookedLine(o, t);
  const { agreeFirst } = useAgreementGate();
  const { main, more } = eventActs({ o, s, t, nested: false, copied, onCopy, act, agreeFirst });
  return (
    <li className={`sn-hcard st-${s}`}>
      <div className="sn-hcard-card">
        <StateBand s={s} />
        <EventCard o={asCard(o, t)} showHost={false} to={openTo(o)} go={cardGo(o, s)} emptyPhoto={NO_COVER} />
        <div className="sn-hcard-foot">
          {(booked || line) && (
            <p className="sn-hcard-meta">
              {booked && <span className="sn-row-meta">{booked}</span>}
              {line && <span className="sn-hrow-state">{line}</span>}
            </p>
          )}
          {s === 'sent_back' && <SentBackNote note={o.review_note} />}
          <RowActs main={main} more={more} />
        </div>
      </div>
    </li>
  );
}

/**
 * A weekly class as one card — its next date's postcard, "and N more dates" —
 * with where its dates stand above (one word when they agree, counts when they
 * don't). Its dates open beside it as rows, each with its own actions.
 */
function SeriesCard({ rows, taken, copied, onCopy, act }) {
  const [open, setOpen] = useState(false);
  const { agreeFirst } = useAgreementGate();
  // where its dates stand, most urgent first: one word when they agree, counts when they don't
  const states = hostStateCounts(rows, { dates: true });
  const lead = states[0][0];
  // the next date that's still on, not a cancelled one
  const first = rows.find((o) => o.status !== 'cancelled') || rows[0];
  const booked = rows.reduce((n, o) => n + (taken[o.id] || 0), 0);
  const live = rows.filter((o) => o.status === 'published' && !isPast(o));
  // "Cancel all": the live dates still to come (one under way, or held, stays as it is) and their places
  const toCancel = rows.filter((o) => o.status === 'published' && !hasStarted(o));
  const toCancelBooked = toCancel.reduce((n, o) => n + (taken[o.id] || 0), 0);
  const drafts = rows.filter((o) => o.status === 'draft');
  const note = rows.find((o) => o.review_note && hostEventState(o) === 'sent_back')?.review_note;
  const editFrom = (rows.find((o) => o.status !== 'cancelled' && canPublish(o)) || first).id;
  const card = asCard(first, taken[first.id] || 0, { repeat: repeatLabel(weekdaysOf(rows)), more: rows.length - 1 });
  return (
    <li className={`sn-hcard is-series st-${lead}${open ? ' is-open' : ''}`}>
      <div className="sn-hcard-card">
        <StateBand s={lead}>
          {states.length === 1
            ? <><span className={`sn-status st-${lead}`}>{STATE[lead].word}</span><span className="sn-hcard-say">{BAND[lead]}</span></>
            : states.map(([s, k]) => <span key={s} className={`sn-status st-${s}`}>{STATE[s].n(k)}</span>)}
        </StateBand>
        <EventCard o={card} showHost={false} to={openTo(first)} go={cardGo(first, hostEventState(first))} emptyPhoto={NO_COVER} />
        <div className="sn-hcard-foot">
          <p className="sn-hcard-meta">
            <span className="sn-row-meta">{rows.length} dates · next {formatWhen(first.starts_at, first.ends_at)}{live.length ? ` · ${booked} reserved` : ''}</span>
          </p>
          {note && <p className="sn-hrow-note">The Conscious team’s note: “{note}”</p>}
          <RowActs
            main={<>
              <button className="sn-act" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Hide dates' : 'Show dates'}</button>
              {drafts.some(canPublish) && (drafts.every(hasCover)
                ? <button className="sn-act strong" onClick={() => act(async () => { await agreeFirst(drafts); await checkRoom(drafts); await setSeriesStatus(first.series_id, 'draft', 'in_review'); }, 'All dates sent for review. You’ll hear by email when they’re live.')}>Send all for review</button>
                // the dates share their photos, so "this and later dates" gives every one its cover
                : <Link className="sn-act strong" to={`/sanctuary/host/edit/${(drafts.find(canPublish) || drafts[0]).id}`} state={{ scope: 'following' }}>Add a cover photo</Link>
              )}
              <Link className="sn-act" to={`/sanctuary/host/edit/${editFrom}`} state={{ scope: 'following' }}>Edit dates and details</Link>
            </>}
            more={[
              drafts.length > 0 && (
                <ConfirmButton key="dd" title={`Delete every draft date of “${first.title}”?`} confirmLabel="Delete drafts" body="Dates already on the calendar stay. The drafts are gone for good."
                  onConfirm={() => act(() => deleteSeriesDrafts(first.series_id))}>Delete drafts</ConfirmButton>
              ),
              toCancel.length > 0 && (
                <ConfirmButton key="ca" keepLabel={toCancel.length === 1 ? 'Keep it on' : 'Keep them on'}
                  title={toCancel.length === 1 ? `Cancel 1 date of “${first.title}”?` : `Cancel all ${toCancel.length} dates of “${first.title}”?`}
                  confirmLabel={`Cancel ${datesWord(toCancel.length)}`}
                  body={toCancelBooked
                    ? `${offFor(toCancelBooked, priced(first))} This can’t be undone.`
                    : `${toCancel.length === 1 ? 'It comes' : 'They come'} off the calendar. This can’t be undone.`}
                  onConfirm={() => act(() => setSeriesStatus(first.series_id, 'published', 'cancelled'))}>Cancel all</ConfirmButton>
              ),
            ]}
          />
        </div>
      </div>
      {open && (
        <div className="sn-hcard-dates">
          <h4 className="sn-hcard-dates-h">Every date</h4>
          <ul className="sn-hlist sn-hlist-nested">
            {rows.map((o) => <HostRow key={o.id} o={o} taken={taken} copied={copied} onCopy={onCopy} act={act} nested />)}
          </ul>
        </div>
      )}
    </li>
  );
}

/** "1–20 of 34", Previous / Next — always shown; the buttons keep their words when they can't be used. */
function Pager({ page, size, total, onPage, label }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total ? page * size + 1 : 0;
  const to = Math.min(total, (page + 1) * size);
  return (
    <nav className="sn-pager" aria-label={label}>
      <span className="sn-pager-n">{from} to {to} of {total}</span>
      <button type="button" className="sn-act" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
      <button type="button" className="sn-act" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}

/**
 * A new organiser's first steps, until both are done: a profile people can
 * picture (profileGaps — the same list their own profile page names), and a
 * first event. The next step to take is the one primary button.
 */
function GetStarted({ gaps, hasEvents }) {
  const profileDone = gaps.length === 0;
  const steps = [
    {
      key: 'profile', done: profileDone, title: 'Build your profile',
      text: profileDone ? 'Done. It’s what people see when they tap your name.' : `Add ${listWords(gaps)}. People book people they can picture.`,
      to: '/sanctuary/host/profile', go: profileDone ? 'Edit your profile' : 'Build your profile',
    },
    {
      key: 'event', done: hasEvents, title: 'Create your first event',
      text: hasEvents ? 'Done. You’ll find it below.' : 'The Conscious team looks at each event before it goes live, so send it well before the day. You’ll hear by email.',
      to: '/sanctuary/host/new', go: 'Create an event',
    },
  ];
  const next = steps.find((x) => !x.done)?.key;
  return (
    <section className="sn-setup" aria-labelledby="sn-setup-h">
      <h2 id="sn-setup-h" className="sn-setup-h">{hasEvents ? 'Finish your profile' : 'Get ready for your first event'}</h2>
      <ol className="sn-setup-list">
        <li className="is-done">
          <span className="sn-setup-mark" aria-hidden="true">✓</span>
          <div className="sn-setup-text"><strong>You’re approved</strong><span>Welcome to the Sanctuary.</span></div>
        </li>
        {steps.map((x) => (
          <li key={x.key} className={x.done ? 'is-done' : ''}>
            <span className="sn-setup-mark" aria-hidden="true">{x.done ? '✓' : ''}</span>
            <div className="sn-setup-text">
              <strong>{x.title}{x.done ? <span className="sr-only"> (done)</span> : null}</strong>
              <span>{x.text}</span>
            </div>
            {!x.done && <Link className={`btn${x.key === next ? ' forest' : ''}`} to={x.to}>{x.go}</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}

const DASH_PAGE = 20;
const GUEST_PAGE = 50;

function Dashboard({ host }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [rows, setRows] = useState(null);
  const [taken, setTaken] = useState({});
  // Upcoming holds everything not over yet — live, waiting, drafts, sent back —
  // in parts by where it stands, so nothing hides behind another tab
  const [tab, setTab] = useState('upcoming');
  const [failure, setFailure] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice || null);
  const [copied, setCopied] = useState(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  // a notice handed over by the editor ("Sent for review…") shows once
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null });
  }, []);

  const load = useCallback(async () => {
    try {
      const [g, r] = await Promise.all([listMyGatherings(), listRsvps()]);
      setRows(g); setTaken(seatsTaken(r)); setFailure(null);
    } catch (e) {
      setFailure(e.message || 'Your events didn’t load. Check the connection and try again.');
      setRows((prev) => prev || []);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // Upcoming, narrowed to one state from the counts above it (null: all of it)
  const [only, setOnly] = useState(null);
  useEffect(() => { setPage(0); }, [tab, query, only]);

  const split = useMemo(() => {
    const { upcoming, drafts, past } = splitHostOfferings(rows || []);
    return { upcoming: [...upcoming, ...drafts].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)), past };
  }, [rows]);
  const act = async (fn, done) => {
    setFailure(null); setNotice(null);
    try { await fn(); await load(); if (done) setNotice(done); } catch (e) { setFailure(hostErrorMessage(e) || 'That didn’t work. Please try again.'); }
  };
  const copyLink = async (id) => {
    const url = `${window.location.origin}/sanctuary/${id}`;
    try { await navigator.clipboard.writeText(url); setCopied(id); setTimeout(() => setCopied(null), 2000); } catch { window.prompt('Copy this link', url); }
  };

  const TABS = [['upcoming', 'Upcoming'], ['past', 'Past']];
  const q = query.trim().toLowerCase();
  const list = useMemo(() => split[tab].filter((o) => !q || `${o.title} ${o.location}`.toLowerCase().includes(q)), [split, tab, q]);
  // Past stays date by date. Upcoming is one grid of cards, a weekly class once,
  // most urgent first (HOST_STATE_ORDER; a class by its most urgent date), then
  // soonest first — each card says where it stands, so no headings between them.
  const sorted = useMemo(() => {
    if (tab === 'past') return list.map((o) => ({ key: o.id, row: o }));
    const rank = (e) => HOST_STATE_ORDER.indexOf(e.group);
    return groupHostSeries(list)
      .map((e) => ({ ...e, group: e.series ? hostStateCounts(e.series, { dates: true })[0][0] : hostEventState(e.row) }))
      .sort((a, b) => rank(a) - rank(b));
  }, [list, tab]);
  // how many stand where (after any search), most urgent first: the counts above the grid
  const counts = useMemo(() => (tab === 'past' ? []
    : HOST_STATE_ORDER.map((g) => [g, sorted.filter((e) => e.group === g).length]).filter(([, n]) => n)), [sorted, tab]);
  const entries = only && tab === 'upcoming' ? sorted.filter((e) => e.group === only) : sorted;
  const shown = entries.slice(page * DASH_PAGE, (page + 1) * DASH_PAGE);
  // a count that's gone (its last event sent, say) lets go of the filter
  useEffect(() => { if (only && !counts.some(([g]) => g === only)) setOnly(null); }, [counts, only]);
  const shared = { taken, copied, onCopy: copyLink, act };
  const count = (k) => (rows ? (k === 'past' ? split[k].length : groupHostSeries(split[k]).length) : '…');
  const gaps = profileGaps(host);
  // a new organiser's checklist; before their first event, while it says "build your
  // profile" next, that's the page's one primary button
  const setup = Boolean(rows) && (gaps.length > 0 || rows.length === 0);
  const profileFirst = setup && gaps.length > 0 && rows.length === 0;

  return (
    <div className="sn-dash">
      <div className="sn-dash-head">
        <div>
          <h1 className="display sn-dash-h">Welcome, {host.display_name.split(' ')[0]}</h1>
        </div>
        <div className="sn-dash-tools">
          <button className={`btn${profileFirst ? '' : ' forest'}`} onClick={() => navigate('/sanctuary/host/new')}>Create an event</button>
          <div className="sn-dash-links">
            <Link className="sn-act" to="/sanctuary/host/profile">Edit your profile</Link>
            <Link className="sn-act" to={`/sanctuary/hosts/${host.user_id}`}>Visit your profile</Link>
          </div>
        </div>
      </div>

      {notice && (
        <p className="sn-notice" role="status">
          {notice}
          <button type="button" className="sn-act" onClick={() => setNotice(null)}>Dismiss</button>
        </p>
      )}
      <AgreementNote />
      {setup && <GetStarted gaps={gaps} hasEvents={rows.length > 0} />}

      <div className="sn-dash-bar">
        <div className="sn-filters" role="tablist" aria-label="Your events" onKeyDown={onRadioKeys}>
          {TABS.map(([k, label], i) => (
            <button key={k} role="tab" id={`sn-dtab-${k}`} aria-selected={tab === k} aria-controls="sn-dpanel" tabIndex={tabStop(tab === k, i === 0, true)}
              className={`sn-chip${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>
              {label}<span className="sn-chip-n">{count(k)}</span>
            </button>
          ))}
        </div>
        <label className="sn-search" htmlFor="sn-dsearch">
          <span className="sn-label">Search your events</span>
          <input id="sn-dsearch" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title or place" autoComplete="off" />
        </label>
      </div>

      {/* where Upcoming stands, at a glance — and a way to see just one kind */}
      {tab === 'upcoming' && counts.length > 1 && (
        <div className="sn-overview" role="group" aria-label="Show only">
          <button type="button" className={`sn-overview-item is-all${only ? '' : ' on'}`} aria-pressed={!only} onClick={() => setOnly(null)}>
            All <span className="sn-overview-n">{sorted.length}</span>
          </button>
          {counts.map(([g, n]) => (
            <button key={g} type="button" className={`sn-overview-item st-${g}${only === g ? ' on' : ''}`} aria-pressed={only === g}
              onClick={() => setOnly(only === g ? null : g)}>
              <span className="sn-overview-n">{n}</span> {STATE[g].n(n).replace(/^\d+ /, '')}
            </button>
          ))}
        </div>
      )}

      {failure && <p className="sn-failure" role="alert">{failure}</p>}

      {/* Upcoming is cards, so no frame round them; Past stays a framed list */}
      <div className={`sn-frame${tab === 'upcoming' && entries.length ? ' is-cards' : ''}`} role="tabpanel" id="sn-dpanel" aria-labelledby={`sn-dtab-${tab}`}>
        {!rows ? <PageSkeleton kind="list" label="Loading your events" /> : entries.length === 0 ? (
          q ? (
            <div className="sn-empty sn-empty-in">
              <p className="sn-empty-h">No events match “{query.trim()}”.</p>
              <p>Search looks at titles and places.</p>
              <button className="btn" onClick={() => setQuery('')}>Clear search</button>
            </div>
          ) : (
            <div className="sn-empty sn-empty-in">
              <p className="sn-empty-h">{tab === 'past' ? 'Nothing in the past yet.' : 'Nothing coming up yet.'}</p>
              <p>{tab === 'past'
                ? 'Events you’ve held land here once they’re over.'
                : 'Create an event and send it for review. Drafts, events waiting for the Conscious team and approved ones all show here.'}</p>
              {tab !== 'past' && !setup && <button className="btn" onClick={() => navigate('/sanctuary/host/new')}>Create an event</button>}
            </div>
          )
        ) : tab === 'past' ? (
          <ul className="sn-hlist">
            {shown.map((e) => <HostRow key={e.key} o={e.row} {...shared} />)}
          </ul>
        ) : (
          <ul className="sn-cards sn-hcards" aria-label={only ? STATE[only].group : 'Coming up'}>
            {shown.map((e) => (e.series
              ? <SeriesCard key={e.key} rows={e.series} {...shared} />
              : <HostCard key={e.key} o={e.row} {...shared} />))}
          </ul>
        )}
        {rows && <Pager page={page} size={DASH_PAGE} total={entries.length} onPage={setPage} label="Pages of your events" />}
      </div>
    </div>
  );
}

// ── Create / edit ───────────────────────────────────────────────────────────

/** An organiser's own space as one line ('Garden Shala, Auroville Road'), or ''. */
const placeLine = (h) => [h.place_name, h.place_address].filter(Boolean).join(', ').slice(0, LIMITS.locationMax);

// A new gathering happens once unless the host says otherwise.
const NO_REPEAT = { repeat: 'once', weekdays: [], untilDate: '' };
// "Every day" opens at four weeks of dates (27 days after the first); the organiser can take it to seriesMaxMonths
const DAILY_OPENS = 27;

/**
 * A weekly class from `row` on, as the editor's days and last date. The days
 * are its pattern — weekdays it meets on more than once, so one date moved to
 * another day doesn't become a whole new weekday. Under two weeks left, no day
 * can come round twice (a daily class with ten dates to go meets on Thursday
 * once), so every weekday it meets on counts — as it does when none repeats.
 */
function laterDays(dates, row) {
  const later = dates.filter((o) => o.status !== 'cancelled' && new Date(o.starts_at) >= new Date(row.starts_at));
  const list = later.length ? later : [row];
  const days = list.map((o) => weekdayOf(isoToIstParts(o.starts_at).date));
  const repeated = [...new Set(days.filter((d, i) => days.indexOf(d) !== i))];
  const short = new Date(list[list.length - 1].starts_at) - new Date(list[0].starts_at) < 14 * 864e5;
  return { weekdays: repeated.length && !short ? repeated : [...new Set(days)], untilDate: isoToIstParts(list[list.length - 1].starts_at).date };
}
const sameDays = (a, b) => a.length === b.length && a.every((d) => b.includes(d));

/** 'Mon 1 Dec, Mon 8 Dec and 3 more' — from 'YYYY-MM-DD' dates. */
const daysWords = (dates, max = 4) => {
  const days = dates.slice(0, max).map((d) => formatDay(istToIso(d, '12:00')));
  return dates.length > max ? `${days.join(', ')} and ${dates.length - max} more` : listWords(days);
};
const dayOfRow = (o) => isoToIstParts(o.starts_at).date;
const datesWord = (n) => (n === 1 ? '1 date' : `${n} dates`);

/** A date taken off a weekly class: a live one is cancelled (its guests are emailed, and refunded if they paid); the rest go. */
async function takeOff(o) {
  if (o.status === 'published') { await setGatheringStatus(o.id, 'cancelled'); return; }
  // only a draft can be deleted: one waiting for review steps back to draft first
  if (o.status === 'in_review') await setGatheringStatus(o.id, 'draft');
  await deleteDraft(o.id);
}

// One line under each kind, so a host can tell them apart before choosing.
const KIND_HINTS = {
  event: 'An evening or an afternoon: a talk, a concert, a circle.',
  class: 'A regular practice: yoga, movement, breath.',
  workshop: 'Deeper and hands-on, for a few hours or a weekend.',
};

// Which error a changed field can clear.
const ERROR_OF = {
  kind: 'kind', title: 'title', description: 'description', startDate: 'start', startTime: 'start',
  endDate: 'end', endTime: 'end', where: 'location', location: 'location', price: 'price', capacity: 'capacity',
  repeat: 'repeat', weekdays: 'repeat', untilDate: 'repeat',
  videoMode: 'video', videoUrl: 'video', videoPath: 'video', imagePaths: 'photos', priceOptions: 'options',
};

// Fields that move the wanted time — changing one clears a "the Sanctuary is taken" error.
const ROOM_FIELDS = new Set(['where', 'startDate', 'startTime', 'endDate', 'endTime', 'repeat', 'weekdays', 'untilDate']);

// The order the form reads in, so a failed save lands on the first problem.
// 'options' stands for the price option rows: their own errors are opt-<row>-<field> (validateOffering).
const ERROR_ORDER = ['kind', 'title', 'location', 'start', 'end', 'repeat', 'room', 'price', 'options', 'capacity', 'description', 'photos', 'video'];

/** A busy slot on the day being looked at: '7 to 9 pm', or the whole span when it runs over days. */
const slotLabel = (b) => (isoToIstParts(b.starts_at).date === isoToIstParts(b.ends_at).date
  ? `${formatClock(b.starts_at, false)} to ${formatClock(b.ends_at)}`
  : formatWhen(b.starts_at, b.ends_at));

/**
 * The Sanctuary is one room. Under the time, what else has it then: the day's
 * bookings for a one-off (each that overlaps marked), or which of a weekly
 * series' dates are taken. Live events block; ones waiting for review only hold.
 */
function RoomCheck({ state, wanted, clashes, mine, weekly, multiDay, error, following }) {
  if (!wanted.length) return null;
  const day = formatDay(wanted[0].starts_at);
  const taken = clashes.taken.length > 0;
  return (
    <div className={`sn-room${taken ? ' is-taken' : ''}${error ? ' has-error' : ''}`} aria-live="polite">
      {error && <p className="sn-err" role="alert">{error}</p>}
      {state.failed ? (
        <p className="sn-hint">Couldn’t check the Sanctuary’s other bookings just now. They’re checked again when you send this for review.</p>
      ) : state.rows === null ? (
        <Spinner label="Checking the Sanctuary’s calendar" />
      ) : weekly ? (
        <>
          {!taken && !clashes.held.length && <p className="sn-room-ok">The Sanctuary is free on all {wanted.length} dates at that time.</p>}
          {taken && (
            <>
              <p className="sn-room-h">Taken on {clashes.taken.length} of your dates</p>
              <ul className="sn-room-list">
                {clashes.taken.map((c) => <li key={`${c.want.starts_at}${c.busy.id}`} className="is-clash"><span className="sn-room-when">{formatDay(c.want.starts_at)}</span><span>{c.busy.title ? `“${c.busy.title}”, ` : ''}{slotLabel(c.busy)}</span></li>)}
              </ul>
              <p className="sn-hint">Change the time or the days, or choose somewhere else.</p>
            </>
          )}
          {clashes.held.length > 0 && (
            <p className="sn-hint">{clashes.held.length === 1 ? 'One of your dates overlaps' : `${clashes.held.length} of your dates overlap`} an event waiting for review. Whichever is approved first gets the time.</p>
          )}
        </>
      ) : (
        <>
          {(() => {
            const rows = state.rows.filter((b) => !mine.includes(b.id));
            const clash = new Set([...clashes.taken, ...clashes.held].map((c) => c.busy.id));
            if (!rows.length) return <p className="sn-room-ok">The Sanctuary is free all day on {day}.</p>;
            return (
              <>
                <p className="sn-room-h">The Sanctuary on {day}{multiDay ? ' and the days after' : ''}</p>
                <ul className="sn-room-list">
                  {rows.map((b) => (
                    <li key={b.id} className={clash.has(b.id) ? 'is-clash' : ''}>
                      <span className="sn-room-when">{slotLabel(b)}</span>
                      <span>{b.title || 'Held, waiting for review'}</span>
                      {clash.has(b.id) && <span className="sn-room-tag">{b.status === 'published' ? 'Clashes' : 'Overlaps'}</span>}
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
          {taken && !error && <p className="sn-room-warn">Your time overlaps {busyLabel(clashes.taken[0].busy)}. Pick another time, or choose somewhere else.</p>}
          {!taken && clashes.held.length > 0 && <p className="sn-hint">Someone has asked for part of this time and is waiting for review. Whichever is approved first gets it.</p>}
        </>
      )}
      {multiDay && <p className="sn-hint">A multi-day event has the Sanctuary day and night, from its start to its end.</p>}
      {following && <p className="sn-hint">Later dates are checked when you save.</p>}
    </div>
  );
}

/** A label over a group of buttons or radios. Field is a <label>, which can't hold several controls. */
const Group = ({ label, id, error, hint, children }) => (
  <div className={`sn-field${error ? ' has-error' : ''}`}>
    <span className="sn-label" id={id}>{label}</span>
    {children}
    {error ? <span className="sn-err" role="alert">{error}</span> : hint ? <span className="sn-hint">{hint}</span> : null}
  </div>
);

const Step = ({ title, note, children }) => (
  <section className="sn-step">
    <h2 className="sn-step-h">{title}{note && <span className="sn-step-note">{note}</span>}</h2>
    {children}
  </section>
);

/**
 * The card visitors will see on the calendar, built from the form as typed.
 * Nothing on it is a link: there is no page yet. The photos are its carousel:
 * with two or more it works here as it will on the calendar (try the arrows);
 * with fewer, its arrow and dots are drawn faint, and a line says what more do.
 */
function Preview({ value, hostName, repeat, more, editing }) {
  const n = eventPhotos(value).length;
  return (
    <div className="sn-pv-card">
      <EventCard
        heading="p"
        emptyTitle="Your title"
        emptyPhoto="Your cover photo goes here"
        ghostMore
        o={{ ...value, id: null, host_name: hostName, repeat, more, seats_left: value.capacity }}
        // editing: some places may be taken already, so show the total, not what's left
        seats={editing && value.capacity ? `${value.capacity} ${value.capacity === 1 ? 'place' : 'places'}` : undefined}
      />
      <p className="sn-pv-cap">
        {n >= 2
          ? `The cover first, then people swipe or tap the arrows through all ${n} photos. Try it here.`
          : n === 1
            ? 'Add more photos and people swipe through them, cover first, as the arrow and dots show.'
            : 'The cover leads the card. Add more photos and people swipe through them, as the arrow and dots show.'}
      </p>
    </div>
  );
}

/**
 * A weekly class's dates from here on, with what the new days or last date
 * change: dates added (new ones go to the Conscious team first, unless it's all drafts)
 * and dates taken off (anyone booked is emailed it's off, and refunded if they paid).
 */
/**
 * A class's dates under their months ("December 2026 — Tue 2 · Thu 4 …"), so a
 * daily class's three months still read at a glance. `added` marks the new ones.
 */
function SeriesDateList({ dates, added }) {
  return (
    <ul className="sn-series-dates" aria-label={`The ${dates.length === 1 ? 'date' : 'dates'}`}>
      {datesByMonth(dates).map((m) => (
        <li key={m.month}>
          <span className="sn-series-m">{m.month}</span>
          <span className="sn-series-days">
            {m.days.map((d) => <span key={d.date}>{d.label}{added?.has(d.date) && <span className="sn-new"> new</span>}</span>)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function LaterDates({ check, plan, weekdays, addStatus, booked, paid, current }) {
  // as it is, until the days or the last date change
  if (!check) {
    return (
      <>
        <div className="sn-repeat-preview" aria-live="polite">
          <p><strong>{repeatLabel(weekdays)}</strong>, {seriesSummary(current)}.</p>
          <p>The dates stay as they are.</p>
        </div>
        <SeriesDateList dates={current} />
      </>
    );
  }
  if (!plan) return <p className="sn-repeat-preview" aria-live="polite">{check.errors.repeat}</p>;
  const added = new Set(plan.add);
  return (
    <>
      <div className="sn-repeat-preview" aria-live="polite">
        <p><strong>{repeatLabel(weekdays)}</strong>, {seriesSummary(check.dates)}.</p>
        {plan.add.length > 0 && <p>Adds {daysWords(plan.add)}{addStatus === 'draft' ? '.' : '. New dates go to the Conscious team before they’re on the calendar.'}</p>}
        {plan.drop.length > 0 && (
          <p>
            Takes off {daysWords(plan.drop.map(dayOfRow))}.
            {booked ? ` ${booked === 1 ? 'The guest' : `The ${booked} booked`} on ${plan.drop.length === 1 ? 'it' : 'them'} ${booked === 1 ? 'is' : 'are'} emailed that it’s off${
              paid ? (booked === 1 ? ', and refunded in full if they paid' : ', and anyone who paid is refunded in full') : ''}.` : ''}
          </p>
        )}
        {!plan.add.length && !plan.drop.length && <p>The dates stay as they are.</p>}
      </div>
      <SeriesDateList dates={check.dates} added={added} />
    </>
  );
}

function Editor({ userId, hostName, place = '' }) {
  // whether guests pay for a priced event online (Mise OS, Sanctuary → Payments): only the price hint changes
  const payState = usePaymentState();
  const { gid } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const duplicateOf = location.state?.duplicateOf;
  // "Publish again" on a held or cancelled event: a new copy, dated forward (againForm)
  const againOf = location.state?.againOf;
  const [againSrc, setAgainSrc] = useState(null); // { title, status, startsAt } of the copy as first set
  const { agreeFirst } = useAgreementGate();
  // a new event starts at the Sanctuary; the organiser's own space is ready under "Somewhere else"
  const ownPlace = place && !looksLikeSanctuary(place) ? place : '';
  const [form, setForm] = useState(gid || duplicateOf || againOf ? null : { ...emptyOfferingForm(), location: ownPlace, ...NO_REPEAT });
  // Editing one date of a weekly series: just it, or it and every later date.
  const [scope, setScope] = useState(location.state?.scope === 'following' ? 'following' : 'one');
  const [original, setOriginal] = useState(null);
  // a weekly class's dates and who's booked on them — for changing its later dates
  const [series, setSeries] = useState(null);
  // who's booked on the event (or the class's dates), once known: { seats, people } by event id.
  // Places lock the price; a new date, time or place is emailed to every guest.
  const [booked, setBooked] = useState(null);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoFailure, setPhotoFailure] = useState(null);
  const [framing, setFraming] = useState(null); // { items: [{ source, replace? }], at } — photos waiting for the framing tool
  const [dragging, setDragging] = useState(false);
  const [multiDay, setMultiDay] = useState(false);
  const [clip, setClip] = useState({ busy: false, progress: 0, failure: null });
  // Clips this editor put in storage: the only ones it may delete when they're
  // replaced or dropped (a saved path can be shared by every date of a series).
  const uploadedHere = useRef(new Set());
  const stopClip = useRef(null);
  const typing = useKeyboardOpen();
  useEffect(() => {
    const stop = stopClip; // leaving mid-upload stops it
    return () => stop.current?.abort();
  }, []);

  useEffect(() => {
    const src = gid || duplicateOf || againOf;
    if (!src) return;
    if (!isUuid(src)) { navigate('/sanctuary/host', { replace: true }); return; }
    getMyGathering(src).then(async (row) => {
      if (!row) { navigate('/sanctuary/host', { replace: true }); return; }
      // every form carries the repeat fields, so nothing that reads them (goToError) meets undefined
      if (!gid && againOf) {
        const copy = againForm(row);
        setAgainSrc({ title: row.title, status: row.status, startsAt: istToIso(copy.startDate, copy.startTime) });
        setForm({ ...copy, ...NO_REPEAT });
        return;
      }
      if (!gid) { setForm({ ...duplicateForm(row), ...NO_REPEAT }); return; }
      // A weekly class: its days and last date from this date on, in the same first
      // form (so opening it never reads as unsaved changes). If they don't load,
      // "This and later dates" still changes the details, just not the dates.
      let later = {};
      let rsvps = null;
      if (row.series_id) {
        try {
          const [dates, all] = await Promise.all([listSeries(row.series_id), listRsvps()]);
          later = laterDays(dates, row);
          setSeries({ rows: dates, taken: seatsTaken(all), opened: later });
          rsvps = all;
        } catch { /* details only */ }
      } else if (row.status === 'published') {
        // not known, nothing is locked or asked here: the database still holds the price, and still mails the guests
        try { rsvps = await listRsvps(row.id); } catch { /* as if none */ }
      }
      if (rsvps) setBooked({ seats: seatsTaken(rsvps), people: guestsBooked(rsvps) });
      setOriginal(row); setForm({ ...offeringToForm(row), ...NO_REPEAT, ...later });
    }).catch((e) => setFailure(e.message));
  }, [gid, duplicateOf, againOf, navigate]);

  // Unsaved work survives a closed tab or a dropped connection: the form is kept
  // in this browser (localStorage, per organiser and event) until it's saved or
  // discarded. Nothing here is private — it's the event as typed.
  const draftKey = `sn-event-draft:${userId}:${gid || (duplicateOf ? `dup-${duplicateOf}` : againOf ? `again-${againOf}` : 'new')}`;
  const initial = useRef(null); // the form as it opened, as JSON
  const savedOk = useRef(false);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (!form || initial.current !== null) return;
    initial.current = JSON.stringify(form);
    try {
      const kept = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (kept && JSON.stringify(kept) !== initial.current) {
        // a draft kept by an older version may lack newer fields: lay it over the defaults
        setForm({ ...emptyOfferingForm(), ...NO_REPEAT, ...withOptions(withPhotos(withWhere(kept))) }); setRestored(true);
        if (kept.endDate) setMultiDay(true);
      }
    } catch { /* a broken draft is ignored */ }
  }, [form, draftKey]);
  const dirty = Boolean(form && initial.current !== null && JSON.stringify(form) !== initial.current);
  useEffect(() => {
    if (!form || initial.current === null || savedOk.current) return undefined;
    const t = setTimeout(() => {
      try { if (dirty) localStorage.setItem(draftKey, JSON.stringify(form)); else localStorage.removeItem(draftKey); } catch { /* storage off or full */ }
    }, 400);
    return () => clearTimeout(t);
  }, [form, dirty, draftKey]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { if (savedOk.current) return; e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // The Sanctuary's other bookings around the wanted time(s), fetched once the dates settle.
  const wanted = useMemo(() => {
    if (!form || form.where !== 'sanctuary') return [];
    const { value: v } = validateOffering(form);
    if (!v.starts_at || !v.ends_at || new Date(v.ends_at) <= new Date(v.starts_at)) return [];
    if (!gid && form.repeat === 'weekly') {
      const rep = validateRepeat(form);
      if (!rep.errors.repeat) return seriesRows(form, v, rep.dates, null).map((r) => ({ starts_at: r.starts_at, ends_at: r.ends_at }));
    }
    return [{ starts_at: v.starts_at, ends_at: v.ends_at }];
  }, [form, gid]);
  const roomKey = JSON.stringify(roomWindow(wanted));
  const [roomState, setRoomState] = useState({ key: '', rows: null, failed: false });
  useEffect(() => {
    const w = JSON.parse(roomKey);
    if (!w) return undefined;
    let on = true;
    const t = setTimeout(() => {
      listRoomBusy(w.from, w.to)
        .then((rows) => on && setRoomState({ key: roomKey, rows, failed: false }))
        .catch(() => on && setRoomState({ key: roomKey, rows: null, failed: true }));
    }, 300);
    return () => { on = false; clearTimeout(t); };
  }, [roomKey]);

  if (!form) return failure ? <p className="sn-failure" role="alert">{failure}</p> : <PageSkeleton kind="form" label="Opening the event" />;

  const discardDraft = () => {
    try { localStorage.removeItem(draftKey); } catch { /* fine */ }
    setForm(JSON.parse(initial.current)); setRestored(false); setErrors({});
  };
  /** Check one field when it's left (blur-first); typing clears it again (update). */
  const blurCheck = (k) => () => {
    const errs = { ...validateOffering(atPrice).errors, ...(form.repeat === 'weekly' && !gid ? validateRepeat(form).errors : {}), ...(laterCheck ? laterCheck.errors : {}) };
    setErrors((e) => (e[k] === errs[k] ? e : { ...e, [k]: errs[k] }));
  };

  /** Change fields, and drop any error they were showing. */
  const update = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    const keys = Object.keys(patch).map((k) => ERROR_OF[k]).filter(Boolean);
    if (Object.keys(patch).some((k) => ROOM_FIELDS.has(k))) keys.push('room');
    setErrors((e) => {
      if (!keys.some((k) => e[k])) return e;
      const next = { ...e };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  };
  const set = (k) => (e) => update({ [k]: e.target.value });

  // ── Price options: rows of { id, label, price, places }; [] is one price ──
  const dropOptionErrors = () => setErrors((e) => {
    const keys = Object.keys(e).filter((k) => k.startsWith('opt-') || k === 'options');
    if (!keys.length) return e;
    const next = { ...e };
    keys.forEach((k) => delete next[k]);
    return next;
  });
  const focusSoon = (id) => requestAnimationFrame(() => document.getElementById(id)?.focus());
  /** One field of one row typed into: its own error and the group's go. */
  const setOpt = (i, k) => (e) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, priceOptions: f.priceOptions.map((o, j) => (j === i ? { ...o, [k]: v } : o)) }));
    setErrors((er) => {
      const key = `opt-${i}-${k}`;
      if (!er[key] && !er.options) return er;
      const next = { ...er };
      delete next[key]; delete next.options;
      return next;
    });
  };
  /** One price → two rows: the price as typed carries over to the first. */
  const startOptions = () => {
    update({ priceOptions: [
      { id: newOptionId(), label: '', price: form.price, places: '1' },
      { id: newOptionId(), label: '', price: '', places: '1' },
    ] });
    dropOptionErrors();
    focusSoon('sn-e-opt-0-label');
  };
  const addOption = () => {
    const i = form.priceOptions.length;
    update({ priceOptions: [...form.priceOptions, { id: newOptionId(), label: '', price: '', places: '1' }] });
    focusSoon(`sn-e-opt-${i}-label`);
  };
  /** Down to one row, it's one price again: that row's price. */
  const removeOption = (i) => () => {
    const rest = form.priceOptions.filter((_, j) => j !== i);
    dropOptionErrors();
    if (rest.length < 2) {
      update({ priceOptions: [], price: rest[0]?.price ?? form.price });
      focusSoon('sn-e-price');
    } else {
      update({ priceOptions: rest });
      focusSoon(`sn-e-opt-${Math.min(i, rest.length - 1)}-label`);
    }
  };

  const isPublished = original?.status === 'published';
  const inSeries = Boolean(gid && original?.series_id);
  const following = inSeries && scope === 'following';
  // The dates a save changes: this one, or (this and later) every one from here not cancelled.
  // Once any of them has a place, the price holds (the database refuses: price_locked) —
  // and what's saved is the price as it was, whatever a restored draft or the other scope held.
  const savedRows = !original ? [] : following && series
    ? series.rows.filter((o) => o.status !== 'cancelled' && new Date(o.starts_at) >= new Date(original.starts_at))
    : [original];
  const priceLocked = Boolean(booked) && savedRows.some((o) => (booked.seats[o.id] || 0) > 0);
  const lockedPrice = original ? offeringToForm(original).price : '';
  // the price options hold with the price (the database's price_locked covers both)
  const lockedOptions = original ? offeringToForm(original).priceOptions : [];
  const atPrice = priceLocked ? { ...form, price: lockedPrice, priceOptions: lockedOptions } : form;
  const shownOptions = (priceLocked ? lockedOptions : form.priceOptions) || [];
  const weekly = !gid && form.repeat === 'weekly';
  const repeatCheck = weekly ? validateRepeat(form) : null;
  const seriesOk = Boolean(repeatCheck && !repeatCheck.errors.repeat);
  const { value } = validateOffering(atPrice);
  const showEndDate = multiDay || Boolean(form.endDate);
  const duration = durationLabel(value.starts_at, value.ends_at);
  const endsEarly = Boolean(value.starts_at && value.ends_at && !duration);
  const mine = gid ? [gid] : [];
  // "This and later dates" of a weekly class: its days and last date, and what they change
  // Untouched days and last date mean details only: the dates are never re-worked
  // just because the class was opened.
  const fromDate = original ? isoToIstParts(original.starts_at).date : '';
  const showLater = Boolean(following && series);
  const datesChanged = showLater && (!sameDays(form.weekdays, series.opened.weekdays) || form.untilDate !== series.opened.untilDate);
  // up to seriesMaxMonths from this date, or as far as the class already runs if that's further
  const laterMax = showLater ? [seriesMaxUntil(fromDate), series.opened.untilDate].filter(Boolean).sort().pop() : '';
  const laterCheck = datesChanged ? validateRepeat({ ...form, repeat: 'weekly', startDate: fromDate }, { min: 1, maxUntil: laterMax }) : null;
  const changeOf = (rows) => seriesChange(rows, original.starts_at, laterCheck.dates, { startTime: form.startTime, until: form.untilDate, pattern: series.opened.weekdays });
  const plan = laterCheck && !laterCheck.errors.repeat ? changeOf(series.rows) : null;
  const addStatus = original?.status === 'draft' ? 'draft' : 'in_review';
  const dropping = plan ? plan.drop : [];
  // "This and later dates" from the class's next date — how "Edit dates and
  // details" opens it — is every date still to come, and says so. From a date
  // further on it's that date and the ones after it; earlier dates stay.
  const openDay = original ? formatDay(original.starts_at) : '';
  const nextOpen = series ? series.rows.filter((o) => o.status !== 'cancelled' && canPublish(o))
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))[0] : null;
  const fromNext = Boolean(original && nextOpen && nextOpen.id === original.id);
  const heldBefore = series && original ? series.rows.filter((o) => o.status !== 'cancelled' && new Date(o.starts_at) < new Date(original.starts_at)).length : 0;
  const LATER = fromNext
    ? { opt: 'Every date to come', h: 'Edit every date to come', save: 'Save every date to come', done: 'Every date to come is updated.',
      side: 'Saving updates every date still to come.' }
    : { opt: `${openDay ? `${openDay} and` : 'This and'} later`, h: 'Edit this and later dates', save: 'Save this and later dates',
      done: 'This date and every later one are updated.', side: 'Saving updates this date and every later one; earlier dates stay as they are.' };
  const dropBooked = dropping.reduce((n, o) => n + (series.taken[o.id] || 0), 0);
  // A new date, time or place for guests who've booked: every one of them is emailed it
  // (the database does, with a new calendar file), so saving asks first. Dates being
  // taken off aren't counted: their guests hear it's off instead.
  const moved = movedParts(form, original);
  const tellRows = savedRows.filter((o) => o.status === 'published' && !dropping.some((d) => d.id === o.id));
  const toTell = moved.length && booked ? tellRows.reduce((n, o) => n + (booked.people[o.id] || 0), 0) : 0;
  const paid = priced(original);
  const what = listWords(moved);
  const guestsWord = `${toTell} ${toTell === 1 ? 'guest' : 'guests'}`;
  const tellBody = toTell === 1
    ? `They’re emailed the new ${what}, with a new calendar file. If they can’t make it, they can cancel${paid ? ' for a full refund' : ''}.`
    : `Everyone who booked is emailed the new ${what}, with a new calendar file. Anyone who can’t make it can cancel${paid ? ' for a full refund' : ''}.`;
  // Saving asks first when it takes dates off a class (it can't be undone), or mails guests a change; one question for both.
  const asks = following && dropping.length ? {
    title: `Take ${datesWord(dropping.length)} off?`, confirmLabel: 'Take off and save', keepLabel: 'Keep them',
    body: `${daysWords(dropping.map(dayOfRow))} ${dropping.length === 1 ? 'goes' : 'go'}.${dropBooked ? ` ${offFor(dropBooked, paid)}` : ''}${
      toTell ? ` The ${guestsWord} on the dates that stay ${toTell === 1 ? 'is' : 'are'} emailed the new ${what}.` : ''} This can’t be undone.`,
  } : toTell ? {
    title: `Email ${guestsWord} the new details?`, confirmLabel: 'Save and email guests', keepLabel: 'Keep editing', body: tellBody,
  } : null;
  const room = roomState.key === roomKey ? roomState : { rows: null, failed: false };
  const clashes = room.rows ? roomClashes(room.rows, wanted, mine) : { taken: [], held: [] };

  // Repeats is one choice — Once, Every day, Every week — but only two kinds of
  // event: "Every day" is a weekly series with all seven days ticked, so nothing
  // downstream needs a third. It's the one lit whenever all seven are ticked.
  const repeatChoice = form.repeat !== 'weekly' ? 'once' : form.weekdays.length === WEEKDAYS.length ? 'daily' : 'weekly';
  const setRepeat = (choice) => {
    if (choice === repeatChoice) return;
    if (choice === 'once') { update({ repeat: 'once' }); return; }
    const start = form.startDate;
    if (choice === 'daily') {
      // opens at four weeks of dates (the last date goes up to seriesMaxMonths).
      // Each date is one day — a multi-day event every day would overlap itself.
      setMultiDay(false);
      update({ repeat: 'weekly', weekdays: WEEKDAYS.map((w) => w.value), endDate: '', untilDate: start ? addDays(start, DAILY_OPENS) : '' });
      return;
    }
    // every week: the days already picked (fewer than all), else the first date's weekday
    const wd = weekdayOf(start);
    const keep = form.weekdays.length > 0 && form.weekdays.length < WEEKDAYS.length;
    update({
      repeat: 'weekly',
      weekdays: keep ? form.weekdays : (wd === null ? [] : [wd]),
      untilDate: keep && form.untilDate ? form.untilDate : (start ? addDays(start, 49) : ''),
    });
  };
  // a repeat chosen before the first date: the first date fills in its last date (and day)
  const setStart = (e) => {
    const start = e.target.value;
    const wd = weekdayOf(start);
    const patch = { startDate: start };
    if (form.repeat === 'weekly' && wd !== null) {
      if (!form.untilDate) patch.untilDate = addDays(start, repeatChoice === 'daily' ? DAILY_OPENS : 49);
      if (!form.weekdays.length) patch.weekdays = [wd];
    }
    update(patch);
  };
  // one date of a class, opened alone: its days are changed from "This and later dates"
  const toLaterDates = () => {
    pickScope('following');
    requestAnimationFrame(() => document.getElementById(`sn-e-day-${series.opened.weekdays[0]}`)?.focus());
  };
  // the later dates run from this date: undo a date moved under "This date only"
  const pickScope = (v) => {
    setScope(v);
    if (v === 'following' && original) {
      const o = offeringToForm(original);
      update({ startDate: o.startDate, endDate: o.endDate });
    }
  };
  const toggleDay = (v) => update({ weekdays: form.weekdays.includes(v) ? form.weekdays.filter((d) => d !== v) : [...form.weekdays, v] });
  const oneDay = () => { setMultiDay(false); update({ endDate: '' }); };
  const manyDays = () => { setMultiDay(true); if (form.startDate) update({ endDate: addDays(form.startDate, 1) }); };

  // Photos: the first is the cover. Each goes through the framing tool first
  // (PhotoFramer): cut to the events' one shape, 4:5, and the framed copy is what
  // uploads. Several chosen at once are framed one after another, each joining
  // the list as it lands; Reframe puts one already added back in the tool and
  // swaps in the new copy. A photo taken off the list stays in storage — a saved
  // path is shared by a weekly class's dates and by duplicates, so the editor
  // never deletes one.
  const photos = formPhotos(form);
  const photoRoom = LIMITS.eventPhotosMax - photos.length;
  const setPhotos = (next) => update({ imagePaths: next });
  const addPhotos = (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setPhotoFailure(null);
    let problem = null;
    const fine = list.filter((file) => {
      if (!IMAGE_TYPES.includes(file.type)) { problem = 'Use a JPG, PNG or WebP image.'; return false; }
      if (file.size > PHOTO_PICK_MAX_BYTES) { problem = 'Photos up to 20 MB, please.'; return false; }
      return true;
    });
    if (fine.length > photoRoom) problem = `An event carries up to ${LIMITS.eventPhotosMax} photos, so the rest weren’t added.`;
    if (problem) setPhotoFailure(problem);
    const take = fine.slice(0, Math.max(0, photoRoom));
    if (take.length) setFraming({ items: take.map((file) => ({ source: file })), at: 0 });
  };
  const reframe = (path) => { setPhotoFailure(null); setFraming({ items: [{ source: { path }, replace: path }], at: 0 }); };
  const nextFrame = () => setFraming((f) => (f && f.at + 1 < f.items.length ? { ...f, at: f.at + 1 } : null));
  /** The framed copy: uploaded, then added (or swapped in for the one reframed). A failure is shown in the tool. */
  const useFramed = async (file) => {
    const item = framing.items[framing.at];
    setUploading(true);
    try {
      const path = await uploadImage(userId, file);
      setForm((f) => ({
        ...f,
        imagePaths: item.replace
          ? formPhotos(f).map((p) => (p === item.replace ? path : p))
          : [...formPhotos(f), path].slice(0, LIMITS.eventPhotosMax),
      }));
      // a cover now: "add a cover photo" no longer applies
      setErrors((e) => { if (!e.photos) return e; const next = { ...e }; delete next.photos; return next; });
    } finally { setUploading(false); }
    nextFrame();
  };
  const onPick = (e) => { const files = [...(e.target.files || [])]; e.target.value = ''; addPhotos(files); };
  const drop = {
    onDragOver: (e) => { e.preventDefault(); if (!uploading) setDragging(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); },
    onDrop: (e) => { e.preventDefault(); setDragging(false); if (!uploading) addPhotos(e.dataTransfer.files); },
  };

  const dropClip = (path) => {
    if (!path || !uploadedHere.current.has(path)) return;
    uploadedHere.current.delete(path);
    removeVideo(path).catch(() => {});
  };
  const pickClip = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const before = form.videoPath;
    const ctrl = new AbortController();
    stopClip.current = ctrl;
    setClip({ busy: true, progress: 0, failure: null });
    try {
      const path = await uploadVideo(userId, file, {
        signal: ctrl.signal,
        onProgress: (p) => setClip((c) => ({ ...c, progress: p })),
      });
      uploadedHere.current.add(path);
      dropClip(before);
      update({ videoPath: path, videoMode: 'upload' });
      setClip({ busy: false, progress: 0, failure: null });
    } catch (err) {
      setClip({ busy: false, progress: 0, failure: err.aborted ? null : err.message });
    }
  };
  const clearClip = () => { dropClip(form.videoPath); update({ videoPath: null }); };
  const link = parseVideoLink(form.videoUrl);

  /** Bring the first field that needs attention into view and put the cursor in it. */
  const goToError = (errs) => {
    // the first price option field with an error stands where 'options' is in the order
    const optKey = Object.keys(errs).find((k) => k.startsWith('opt-'));
    const key = ERROR_ORDER.flatMap((k) => (k === 'options' && optKey ? ['options', optKey] : [k])).find((k) => errs[k]);
    if (key && key.startsWith('opt-')) {
      const el = document.getElementById(`sn-e-${key}`);
      if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }
      return;
    }
    const id = {
      kind: 'sn-e-kind-event', title: 'sn-e-title', start: 'sn-e-date', end: 'sn-e-end', room: 'sn-e-date',
      repeat: form.weekdays.length ? 'sn-e-until' : 'sn-e-day-1', location: form.where === 'outside' ? 'sn-e-loc' : 'sn-e-where-sanctuary', price: 'sn-e-price',
      capacity: 'sn-e-cap', description: 'sn-e-desc', photos: 'sn-e-photos', video: 'sn-e-video',
      options: form.priceOptions?.length ? 'sn-e-opt-0-label' : 'sn-e-opt-add',
    }[key];
    const el = id && document.getElementById(id);
    if (!el) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  };

  const save = async (status) => {
    if (uploading || clip.busy) {
      setFailure('A photo or video is still uploading. Save again once it’s finished.');
      requestAnimationFrame(() => document.getElementById('sn-e-failure')?.scrollIntoView({ block: 'center' }));
      return;
    }
    // a cover photo: to send it for review, and to keep one that's in review or live; never for a draft
    const needCover = status === 'in_review' || isPublished || original?.status === 'in_review';
    const { errors: errs, value: row0 } = validateOffering(atPrice, { needCover });
    // locked: the price exactly as saved (a 0 the form would read as free stays 0, not null)
    if (priceLocked) {
      row0.price_inr = original.price_inr ?? null;
      row0.price_options = original.price_options ?? null;
    }
    const rep = weekly ? validateRepeat(form) : { errors: {}, dates: [] };
    Object.assign(errs, rep.errors);
    if (laterCheck) Object.assign(errs, laterCheck.errors);
    if (status === 'in_review' && row0.starts_at && !canPublish(row0)) errs.start = 'That time has already passed.';
    setFailure(null);
    if (Object.keys(errs).length) { setErrors(errs); goToError(errs); return; }
    // a price: sent for review, or put on one already in review or live that had none
    const pricing = Number(row0.price_inr) > 0 && (status === 'in_review'
      || ((isPublished || original?.status === 'in_review') && !(Number(original?.price_inr) > 0)));
    if (pricing) {
      try { await agreeFirst([row0]); } catch (err) {
        setFailure(err.message);
        requestAnimationFrame(() => document.getElementById('sn-e-failure')?.scrollIntoView({ block: 'center' }));
        return;
      }
    }
    setBusy(true);
    // New days for a weekly class: what to add and take off, worked out from the
    // dates as they are now — a retry after a half-finished save mustn't add twice.
    const fromForm = { ...form, startDate: fromDate };
    let change = null;
    if (laterCheck) {
      try { change = changeOf(await listSeries(original.series_id)); } catch (err) {
        setFailure(hostErrorMessage(err) || 'Could not save. Please try again.'); setBusy(false); return;
      }
    }
    // One room: a time that's taken by a live event can't be approved, so say so now.
    // Asked fresh, not from what's on screen; the database checks again on approval.
    const times = following ? (change && addStatus !== 'draft' ? seriesRows(fromForm, row0, change.add, null) : [])
      : status === 'draft' ? [] : weekly ? seriesRows(form, row0, rep.dates, null) : [row0];
    if (row0.at_sanctuary && times.length) {
      const w = roomWindow(times);
      try {
        const { taken } = roomClashes(await listRoomBusy(w.from, w.to), times, mine);
        if (taken.length) {
          errs.room = taken.length === 1 ? roomTakenMessage(taken[0].busy)
            : `The Sanctuary is taken on ${taken.length} of these dates (listed here). Change the time or the days, or choose somewhere else.`;
        }
      } catch { /* couldn't ask — the database still refuses a clash */ }
    }
    setErrors(errs);
    if (Object.keys(errs).length) { setBusy(false); goToError(errs); return; }
    const row = { ...row0, ...(status ? { status } : {}) };
    // before POS migration 20261201000000 the event is saved with its cover photo only
    let photosLeftOut = false;
    const opts = { onPhotosLeftOut: () => { photosLeftOut = true; } };
    try {
      if (following) {
        // new dates first, then every later date's details; taking dates off can't be undone, so last
        if (change?.add.length) await createSeries(userId, seriesRows(fromForm, { ...row0, status: addStatus }, change.add, original.series_id), opts);
        await updateSeries(original.series_id, original.starts_at, row0, form.startTime, durationMinutes(row0), opts);
        for (const o of change?.drop || []) await takeOff(o);
      } else if (weekly) {
        await createSeries(userId, seriesRows(form, row, rep.dates, crypto.randomUUID()), opts);
      } else {
        await saveGathering(userId, row, gid || null, opts);
      }
      // a clip uploaded here and then left on the other tab would sit in storage unused
      if (form.videoPath && row0.video_path !== form.videoPath) dropClip(form.videoPath);
      savedOk.current = true;
      try { localStorage.removeItem(draftKey); } catch { /* fine */ }
      // where the event now stands: what was asked for, or (a save of a live or
      // in-review event, or of its later dates) what it already was
      const now = status || original?.status;
      const added = change?.add.length ? `${datesWord(change.add.length)} added${addStatus === 'draft' ? '' : '. New dates go live once the Conscious team approves them'}.` : '';
      const dropped = change?.drop.length ? `${datesWord(change.drop.length)} taken off.` : '';
      const notice = following ? [LATER.done, added, dropped].filter(Boolean).join(' ')
        : status === 'in_review' ? (weekly ? 'All dates sent for review. You’ll hear by email when they’re live.' : 'Sent for review. You’ll hear by email when it’s live.')
          : status === 'draft' ? 'Saved as a draft. Only you can see it.'
            : now === 'in_review' ? 'Changes saved. It goes live once the Conscious team approves it.'
              : 'Changes saved. They’re live now.';
      const photoNote = photosLeftOut ? ' Only the first photo was saved. The others can’t be kept just yet. Add them again in a little while.' : '';
      navigate('/sanctuary/host', { state: { notice: `${notice}${photoNote}` } });
    } catch (err) {
      // 23P01: two saves raced for the same time and the other one won
      setFailure(err.code === '23P01' ? 'Someone has just taken that time at the Sanctuary. Pick another time.' : hostErrorMessage(err) || 'Could not save. Please try again.');
      setBusy(false);
      // on a phone the message sits under the form, behind the save bar
      requestAnimationFrame(() => document.getElementById('sn-e-failure')?.scrollIntoView({ block: 'center' }));
    }
  };

  const errorCount = Object.keys(errors).length;
  const missing = [!value.title && 'a title', !value.starts_at && 'a date', !value.image_path && 'a cover photo'].filter(Boolean);
  const heading = following ? LATER.h : gid ? 'Edit event' : againOf ? 'Publish again' : duplicateOf ? 'Duplicate event' : 'New event';
  const inReview = original?.status === 'in_review';
  const sideNote = following
    ? LATER.side
    : isPublished
      ? 'This is live. Your changes show straight away; the Conscious team may take another look.'
      : inReview
        ? 'This is waiting for review. Your changes save to it, and it goes on the calendar once the Conscious team approves it.'
        : weekly && seriesOk
          ? `Submitting sends all ${repeatCheck.dates.length} dates for review together. Once the Conscious team approves them, they’re on the calendar and you’ll hear by email. Send them well before the first date.`
          : form.where === 'outside'
            ? 'The Conscious team looks at every event first, so send it well before the day. Once approved, it’s in Linda’s curation of what’s on around Auroville, and you’ll hear by email. A draft stays here, where only you can see it.'
            : 'The Conscious team looks at every event before it goes on the Sanctuary’s calendar, so send it well before the day. You’ll hear by email. A draft stays here, where only you can see it.';
  // not sent yet and close to its date: say how close (no lead time is promised)
  const soon = !isPublished && !inReview && !following ? reviewSoon(value.starts_at) : null;
  const descLen = form.description.length;

  return (
    <div className="sn-editor sn-editor-wide">
      <div className="sn-editor-head">
        <Link className="sn-back" to="/sanctuary/host">← Your events</Link>
        <h1 className="display sn-dash-h">{heading}</h1>
        {duplicateOf && <p className="sn-hint">Same details, one week later. Change anything before you save.</p>}
        {againOf && againSrc && (
          <p className="sn-hint sn-again-hint">
            A new copy of “{againSrc.title}”, set for {formatDay(againSrc.startsAt)}, {formatClock(againSrc.startsAt)}.
            Change anything you need, then send it for review. The Conscious team approves it before it’s on the calendar.
            {againSrc.status === 'cancelled' ? ' The cancelled one stays as it was, and its guests aren’t moved across.' : ''}
          </p>
        )}
        {restored && (
          <p className="sn-notice" role="status">
            Your unsaved changes from last time are back.
            <button type="button" className="sn-act" onClick={discardDraft}>Discard them</button>
          </p>
        )}
        <p className="sn-hint sn-required-note">Everything is needed unless it says optional. Your work is kept on this device as you type.</p>
        {original?.status === 'draft' && original?.review_note && (
          <div className="sn-sentback" role="note">
            <span className="sn-label">Sent back for changes</span>
            <p>“{original.review_note}”</p>
            <span className="sn-hint">Change what’s needed, then send it for review again.</span>
          </div>
        )}
        {inSeries && (
          <div className="sn-scope">
            <div className="sn-seg" role="radiogroup" aria-label="Change" onKeyDown={onRadioKeys}>
              {[['one', openDay ? `Only ${openDay}` : 'This date only'], ['following', LATER.opt]].map(([v, label], i) => (
                <button type="button" key={v} role="radio" aria-checked={scope === v} tabIndex={tabStop(scope === v, i === 0, true)}
                  className={`sn-seg-opt${scope === v ? ' on' : ''}`} onClick={() => pickScope(v)}>{label}</button>
              ))}
            </div>
            <p className="sn-hint">
              {following
                ? (series
                  ? `${fromNext ? 'Every date still to come takes' : `${openDay} and every date after it take`} these details and times. Change the days or the last date to add dates or take some off.${
                    fromNext ? (heldBefore ? ' Dates already held stay as they were.' : '') : ' Earlier dates stay as they are.'}`
                  : 'Every later date keeps its own day and takes these details, start time and length. Cancelled dates are left alone.')
                : `Only ${openDay || 'this date'} changes. The class’s other dates stay as they are.`}
            </p>
          </div>
        )}
      </div>

      <form className={`sn-editor-grid${typing ? ' kb-open' : ''}`} noValidate onSubmit={(e) => {
        e.preventDefault();
        // taking dates off, or a change that's emailed to guests, asks first, even from Enter in a field
        if (asks) { document.getElementById('sn-e-save')?.click(); return; }
        save(isPublished || following || inReview ? undefined : 'draft');
      }}>
        <div className="sn-steps">
          <Step title="What it is">
            <Group label="Kind" id="sn-e-kind-l" error={errors.kind}>
              <div className="sn-kinds" role="radiogroup" aria-labelledby="sn-e-kind-l">
                {OFFERING_KINDS.map((k) => (
                  <label key={k.value} className={`sn-kindcard k-${k.value}${form.kind === k.value ? ' on' : ''}`}>
                    <input type="radio" className="sr-only" name="sn-e-kind" id={`sn-e-kind-${k.value}`} value={k.value}
                      checked={form.kind === k.value} onChange={() => update({ kind: k.value })} />
                    <span className="sn-kindcard-name">{k.label}</span>
                    <span className="sn-kindcard-desc">{KIND_HINTS[k.value]}</span>
                  </label>
                ))}
              </div>
              <span className="sn-hint sn-kind-now">{KIND_HINTS[form.kind]}</span>
            </Group>
            <Field label="Title" error={errors.title} htmlFor="sn-e-title"
              hint={form.title.length > LIMITS.titleMax - 30 ? `${form.title.length} of ${LIMITS.titleMax} characters` : null}>
              <input id="sn-e-title" className="sn-title-input" value={form.title} onChange={set('title')} maxLength={LIMITS.titleMax}
                placeholder="Morning Hatha, Full-moon sound bath…" onBlur={blurCheck('title')} />
            </Field>
          </Step>

          <Step title="Where and when" note="Indian Standard Time (IST)">
            <Group label="Where" id="sn-e-where-l"
              hint={following ? 'A weekly series stays where it started. To hold it somewhere else, cancel the later dates and create a new one.'
                : form.where === 'outside' ? 'Somewhere around Auroville other than the Sanctuary. It goes in Linda’s curation, not on the Sanctuary’s calendar.'
                  : 'The Sanctuary holds one event at a time. You’ll see what’s already on once you pick a date.'}>
              <div className="sn-seg sn-where" role="radiogroup" aria-labelledby="sn-e-where-l" onKeyDown={onRadioKeys}>
                {[['sanctuary', 'At Conscious Sanctuary'], ['outside', 'Somewhere else']].map(([v, label], i) => (
                  <button type="button" key={v} id={`sn-e-where-${v}`} role="radio" aria-checked={form.where === v}
                    tabIndex={tabStop(form.where === v, i === 0, true)} disabled={following}
                    className={`sn-seg-opt${form.where === v ? ' on' : ''}`} onClick={() => update({ where: v })}>{label}</button>
                ))}
              </div>
            </Group>
            {form.where === 'outside' && (
              <>
                <Field label="The place" error={errors.location} htmlFor="sn-e-loc"
                  hint="The name people will look for, and the area, like “The Clay House, Kottakarai”. It links to a map.">
                  <input id="sn-e-loc" value={form.location} onChange={set('location')} maxLength={LIMITS.locationMax} onBlur={blurCheck('location')} />
                </Field>
                {ownPlace && form.location !== ownPlace && (
                  <div className="sn-places">
                    <button type="button" className="sn-place" onClick={() => update({ location: ownPlace })}>Use your place: {ownPlace.split(',')[0]}</button>
                  </div>
                )}
              </>
            )}
            {showEndDate ? (
              <div className="sn-grid2">
                <Field label={following ? 'From' : weekly ? 'First date' : 'Starts on'} error={errors.start} htmlFor="sn-e-date">
                  <input id="sn-e-date" type="date" value={form.startDate} onChange={setStart} disabled={following} onBlur={blurCheck('start')} />
                </Field>
                <Field label="Start time" htmlFor="sn-e-start">
                  <input id="sn-e-start" type="time" value={form.startTime} onChange={set('startTime')} onBlur={blurCheck('start')} />
                </Field>
                <Field label="Ends on" htmlFor="sn-e-enddate">
                  <input id="sn-e-enddate" type="date" value={form.endDate} min={form.startDate || undefined}
                    max={form.startDate ? addDays(form.startDate, LIMITS.maxDays) : undefined}
                    onChange={set('endDate')} disabled={following} onBlur={blurCheck('end')} />
                </Field>
                <Field label="End time" error={errors.end} htmlFor="sn-e-end">
                  <input id="sn-e-end" type="time" value={form.endTime} onChange={set('endTime')} onBlur={blurCheck('end')} />
                </Field>
              </div>
            ) : (
              <div className="sn-grid3">
                <Field label={following ? 'From' : weekly ? 'First date' : 'Date'} error={errors.start} htmlFor="sn-e-date">
                  <input id="sn-e-date" type="date" value={form.startDate} onChange={setStart} disabled={following} onBlur={blurCheck('start')} />
                </Field>
                <Field label="Starts" htmlFor="sn-e-start">
                  <input id="sn-e-start" type="time" value={form.startTime} onChange={set('startTime')} onBlur={blurCheck('start')} />
                </Field>
                <Field label="Ends" error={errors.end} htmlFor="sn-e-end">
                  <input id="sn-e-end" type="time" value={form.endTime} onChange={set('endTime')} onBlur={blurCheck('end')} />
                </Field>
              </div>
            )}
            <div className="sn-when-foot">
              <span className="sn-dur" aria-live="polite">
                {duration ? `Runs ${duration}` : endsEarly && !errors.end ? 'It ends before it starts. Check the times.' : ''}
              </span>
              {/* every day is one-day dates; an end date still showing can always be taken off */}
              {!following && (showEndDate
                ? <button type="button" className="sn-act" onClick={oneDay}>Make it one day</button>
                : repeatChoice !== 'daily' && <button type="button" className="sn-act" onClick={manyDays}>Make it multi-day</button>)}
            </div>
            {!following && (showEndDate || repeatChoice !== 'daily') && (
              <p className="sn-hint sn-when-limit">
                {showEndDate
                  ? `Up to ${LIMITS.maxDays} days from start to end.`
                  : `One event can run up to ${LIMITS.maxDays} days. Make it multi-day for longer.${!gid && !weekly
                    ? ' For a class that meets every day or every week, choose it under Repeats below.'
                    : gid && !inSeries ? ' To make it repeat, duplicate it from Your events and choose Every day or Every week on the copy.' : ''}`}
              </p>
            )}
            {inSeries && !following && series && (
              <p className="sn-hint sn-when-series">
                This date is one of a class that meets {repeatLabel(series.opened.weekdays).replace(/^Every/, 'every')}, until {formatDay(istToIso(series.opened.untilDate, '12:00'))}.{' '}
                <button type="button" className="sn-act" onClick={toLaterDates}>Change its days or last date</button>
              </p>
            )}

            {!gid && (
              <Group label="Repeats" id="sn-e-repeat-l" error={errors.repeat}
                hint={repeatChoice === 'daily' ? 'Every day from the first date to the last, each with its own places and guest list. Untick any day it skips.'
                  : repeatChoice === 'weekly' ? 'On the days you pick, each week, each date with its own places and guest list.' : null}>
                <div className="sn-seg" role="radiogroup" aria-labelledby="sn-e-repeat-l" onKeyDown={onRadioKeys}>
                  {[['once', 'Once'], ['daily', 'Every day'], ['weekly', 'Every week']].map(([v, label], i) => (
                    <button type="button" key={v} id={`sn-e-repeat-${v}`} role="radio" aria-checked={repeatChoice === v} tabIndex={tabStop(repeatChoice === v, i === 0, true)}
                      className={`sn-seg-opt${repeatChoice === v ? ' on' : ''}`} onClick={() => setRepeat(v)}>{label}</button>
                  ))}
                </div>
              </Group>
            )}
            {(weekly || showLater) && (
              <div className="sn-repeatbox">
                <Group label="On these days" id="sn-e-days-l">
                  <div className="sn-days" role="group" aria-labelledby="sn-e-days-l">
                    {WEEKDAYS.map((w) => (
                      <button type="button" key={w.value} id={`sn-e-day-${w.value}`} aria-pressed={form.weekdays.includes(w.value)} aria-label={w.name}
                        className={`sn-day${form.weekdays.includes(w.value) ? ' on' : ''}`} onClick={() => toggleDay(w.value)}>
                        {w.short}
                      </button>
                    ))}
                  </div>
                </Group>
                <Field label="Last date" htmlFor="sn-e-until"
                  hint={showLater ? `Up to ${LIMITS.seriesMaxMonths} months after ${openDay}. Come back here any time to add more.`
                    : `Up to ${LIMITS.seriesMaxMonths} months after the first date. You can add more dates later from Your events.`}>
                  <input id="sn-e-until" type="date" value={form.untilDate} min={form.startDate || undefined}
                    max={showLater ? laterMax || undefined : form.startDate ? seriesMaxUntil(form.startDate) : undefined}
                    onChange={set('untilDate')} onBlur={blurCheck('repeat')} />
                </Field>
                {showLater ? (
                  <LaterDates check={laterCheck} plan={plan} weekdays={form.weekdays} addStatus={addStatus} booked={dropBooked} paid={paid}
                    current={series.rows.filter((o) => o.status !== 'cancelled' && new Date(o.starts_at) >= new Date(original.starts_at)).map(dayOfRow)} />
                ) : (
                <>
                <p className="sn-repeat-preview" aria-live="polite">
                  {seriesOk
                    ? <><strong>{repeatLabel(form.weekdays)}</strong>, {seriesSummary(repeatCheck.dates)}. Each date has its own places and guest list.</>
                    : repeatCheck?.errors.repeat}
                </p>
                {seriesOk && <SeriesDateList dates={repeatCheck.dates} />}
                </>
                )}
              </div>
            )}
            <RoomCheck state={room} wanted={wanted} clashes={clashes} mine={mine} weekly={weekly && seriesOk}
              multiDay={showEndDate} error={errors.room} following={following} />
          </Step>

          <Step title="Price and places">
            {shownOptions.length > 0 && (
              // price options (POS 20261218000000): each a name, a price and how many places it counts as
              <fieldset className="sn-opts" id="sn-e-opts">
                <legend className="sn-label">Prices</legend>
                {shownOptions.map((o, i) => (
                  <div className="sn-opt-row" key={o.id || i}>
                    <Field label="Name" error={errors[`opt-${i}-label`]} htmlFor={`sn-e-opt-${i}-label`}>
                      <input id={`sn-e-opt-${i}-label`} value={o.label} onChange={setOpt(i, 'label')} onBlur={blurCheck(`opt-${i}-label`)}
                        maxLength={LIMITS.priceOptionLabelMax} disabled={priceLocked} autoComplete="off" />
                    </Field>
                    <Field label="Price" error={errors[`opt-${i}-price`]} htmlFor={`sn-e-opt-${i}-price`}>
                      <span className="sn-money">
                        <span aria-hidden="true">₹</span>
                        <input id={`sn-e-opt-${i}-price`} type="number" min="1" step="1" inputMode="decimal" value={o.price}
                          onChange={setOpt(i, 'price')} onBlur={blurCheck(`opt-${i}-price`)} disabled={priceLocked} />
                      </span>
                    </Field>
                    <Field label="Counts as" error={errors[`opt-${i}-places`]} htmlFor={`sn-e-opt-${i}-places`}>
                      <select id={`sn-e-opt-${i}-places`} value={o.places} onChange={setOpt(i, 'places')} onBlur={blurCheck(`opt-${i}-places`)} disabled={priceLocked}>
                        {Array.from({ length: LIMITS.seatsPerRsvp }, (_, n) => n + 1).map((n) => (
                          <option key={n} value={String(n)}>{n} {n === 1 ? 'place' : 'places'}</option>
                        ))}
                      </select>
                    </Field>
                    {!priceLocked && (
                      <button type="button" className="sn-act" onClick={removeOption(i)} aria-label={`Remove ${String(o.label || '').trim() || `price ${i + 1}`}`}>Remove</button>
                    )}
                  </div>
                ))}
                {errors.options ? <span className="sn-err" role="alert">{errors.options}</span> : (
                  <span className="sn-hint">
                    {priceLocked ? HOST_ERROR_COPY.price_locked
                      : `Guests choose how many of each, up to ${LIMITS.seatsPerRsvp} places in one booking${payState?.enabled ? `, and pay online when they reserve${Number(payState.tax_rate) > 0 ? `, with ${Number(payState.tax_rate)}% tax added` : ''}` : ', and pay at the venue'}. One that counts as 2 places takes 2 of the event’s places.`}
                  </span>
                )}
                {!priceLocked && shownOptions.length < LIMITS.priceOptionsMax && (
                  <div className="sn-opts-acts">
                    <button type="button" className="sn-act" id="sn-e-opt-add" onClick={addOption}>Add another price</button>
                  </div>
                )}
              </fieldset>
            )}
            <div className="sn-grid2">
              {!shownOptions.length && (
              <Field label={priceLocked ? 'Price per person' : 'Price per person (optional)'} error={errors.price} htmlFor="sn-e-price"
                hint={priceLocked ? HOST_ERROR_COPY.price_locked
                  : payState?.enabled ? `Blank if it’s free. Guests pay online when they reserve${Number(payState.tax_rate) > 0 ? `, with ${Number(payState.tax_rate)}% tax added` : ''}.` : 'Blank if it’s free. Guests pay at the venue.'}>
                <span className="sn-money">
                  <span aria-hidden="true">₹</span>
                  <input id="sn-e-price" type="number" min="0" step="1" inputMode="decimal" value={priceLocked ? lockedPrice : form.price}
                    disabled={priceLocked} placeholder={priceLocked && !lockedPrice ? 'Free' : undefined} onChange={set('price')} onBlur={blurCheck('price')} />
                </span>
              </Field>
              )}
              <Field label="Places (optional)" error={errors.capacity} hint="Blank for no limit." htmlFor="sn-e-cap">
                <input id="sn-e-cap" type="number" min="1" max={LIMITS.capacityMax} step="1" inputMode="numeric" value={form.capacity} onChange={set('capacity')} onBlur={blurCheck('capacity')} />
              </Field>
            </div>
            {!shownOptions.length && !priceLocked && (
              <div className="sn-opts-acts">
                <button type="button" className="sn-act" id="sn-e-opt-add" onClick={startOptions}>Add price options</button>
                <span className="sn-hint">Different prices for different guests, like Adult and Student, or a Couple that counts as 2 places.</span>
              </div>
            )}
          </Step>

          <Step title="In your words">
            <Field label="Description (optional)" error={errors.description} htmlFor="sn-e-desc"
              hint={descLen > LIMITS.descriptionMax - 1000
                ? `${descLen.toLocaleString('en-IN')} of ${LIMITS.descriptionMax.toLocaleString('en-IN')} characters`
                : 'Who it’s for, what to bring, what to expect. A blank line starts a new paragraph.'}>
              <textarea id="sn-e-desc" rows={9} value={form.description} onChange={set('description')} maxLength={LIMITS.descriptionMax} onBlur={blurCheck('description')} />
            </Field>
          </Step>

          {/* The cover is required (hasCover): said in the heading, on the empty drop
              zone, in the hint under it and in the panel's to-do — before anyone is
              told off for it. Drafts save without one. */}
          <Step title="Photos" note={photos.length ? undefined : 'A cover photo is required'}>
            <div className={`sn-photos${dragging ? ' drag' : ''}${errors.photos ? ' has-error' : ''}`} {...drop}>
              {photos.length > 0 && (
                <ul className="sn-photos-list">
                  {photos.map((path, i) => (
                    <li key={path} className={`sn-photos-item${i === 0 ? ' is-cover' : ''}`}>
                      <div className="sn-photos-frame">
                        <img src={imageUrl(path)} alt="" />
                        {i === 0 && <span className="sn-photos-tag">Cover</span>}
                        <button type="button" className="sn-photos-x" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((x) => x !== path))}>×</button>
                      </div>
                      <div className="sn-photos-acts">
                        <button type="button" className="sn-act" onClick={() => reframe(path)} disabled={uploading} aria-label={`Reframe photo ${i + 1}`}>Reframe</button>
                        {i > 0 && <button type="button" className="sn-act" onClick={() => setPhotos(coverPhoto(photos, path))}>Make cover</button>}
                        {photos.length > 1 && (
                          <>
                            <button type="button" className="sn-act sn-photos-move" aria-label={`Move photo ${i + 1} earlier`} disabled={i === 0} onClick={() => setPhotos(movePhoto(photos, path, -1))}>←</button>
                            <button type="button" className="sn-act sn-photos-move" aria-label={`Move photo ${i + 1} later`} disabled={i === photos.length - 1} onClick={() => setPhotos(movePhoto(photos, path, 1))}>→</button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {photoRoom > 0 && (
                <label className={`sn-photo-drop${photos.length ? ' is-more' : ' is-cover'}`}>
                  <input id="sn-e-photos" type="file" className="sr-only" accept={IMAGE_TYPES.join(',')} multiple onChange={onPick} disabled={uploading}
                    aria-invalid={errors.photos ? true : undefined} aria-describedby="sn-e-photos-note" />
                  <span className="sn-photo-drop-h">{uploading ? 'Uploading…' : photos.length ? 'Add more photos' : 'Add a cover photo'}</span>
                  <span className="sn-hint">
                    {photos.length ? `Choose up to ${photoRoom} more` : `The first one you add is the cover. Choose up to ${LIMITS.eventPhotosMax}`}
                    <span className="sn-photo-dnd">, or drop them here</span>. You’ll frame each one next. JPG, PNG or WebP, up to 20 MB each.
                  </span>
                </label>
              )}
            </div>
            {photoFailure
              ? <p className="sn-failure" role="alert">{photoFailure}</p>
              : errors.photos
                ? <p className="sn-err" id="sn-e-photos-note" role="alert">{errors.photos}</p>
                : (
                  <p className="sn-hint" id="sn-e-photos-note">
                    {photos.length > 1 ? `${photos.length} of ${LIMITS.eventPhotosMax}. ` : ''}
                    {photos.length
                      ? 'The first photo is the cover: it leads the event’s card on the calendar and the top of its page. With more than one, people swipe through them. Every photo is framed to the same shape, 4:5, so all events line up; Reframe changes what’s in the frame.'
                      : 'Every event needs a cover photo: a poster or a picture of it. It leads the event’s card on the calendar and the top of its page. You can save a draft without one; it can’t be sent for review until it has one.'}
                  </p>
                )}
          </Step>

          {framing && (
            <PhotoFramer
              key={`${framing.at}:${framing.items.length}`}
              source={framing.items[framing.at].source}
              step={framing.at + 1}
              of={framing.items.length}
              onUse={useFramed}
              onSkip={nextFrame}
              onCancel={() => setFraming(null)}
            />
          )}

          <Step title="Video" note="Optional">
            <Group label="Add a video" id="sn-e-video-l">
              <div className="sn-seg" role="radiogroup" aria-labelledby="sn-e-video-l" onKeyDown={onRadioKeys}>
                {[['link', 'Paste a link'], ['upload', 'Upload a clip']].map(([v, label], i) => (
                  <button type="button" key={v} role="radio" aria-checked={form.videoMode === v} tabIndex={tabStop(form.videoMode === v, i === 0, true)}
                    className={`sn-seg-opt${form.videoMode === v ? ' on' : ''}`} onClick={() => update({ videoMode: v })}>{label}</button>
                ))}
              </div>
            </Group>
            {form.videoMode === 'link' ? (
              <>
                <Field label="Link" error={errors.video} htmlFor="sn-e-video"
                  hint={link
                    ? `${link.label} video. It plays on your event’s page.`
                    : form.videoUrl.trim()
                      ? 'Paste the whole link, from the video’s Share button.'
                      : 'From YouTube, Vimeo or Instagram: tap Share, then Copy link.'}>
                  <input id="sn-e-video" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
                    value={form.videoUrl} onChange={set('videoUrl')} maxLength={500} placeholder="youtube.com/watch?v=… or an Instagram reel" onBlur={blurCheck('video')} />
                </Field>
                {link && <GatheringVideo url={form.videoUrl} title={form.title} className="sn-video-edit" />}
              </>
            ) : (
              <div className="sn-photo sn-clip">
                {clip.busy ? (
                  <div className="sn-upload" aria-live="polite">
                    <span className="sn-upload-h">Uploading… {Math.round(clip.progress * 100)}%</span>
                    <div className="sn-progress" role="progressbar" aria-label="Uploading video"
                      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clip.progress * 100)}>
                      <span style={{ width: `${Math.max(2, clip.progress * 100)}%` }} />
                    </div>
                    <span className="sn-hint">Keep this page open until it finishes.</span>
                    <button type="button" className="sn-act" onClick={() => stopClip.current?.abort()}>Stop</button>
                  </div>
                ) : form.videoPath ? (
                  <>
                    <GatheringVideo path={form.videoPath} title={form.title} className="sn-video-edit" />
                    <div className="sn-photo-acts">
                      <label className="sn-act">
                        Replace
                        <input type="file" className="sr-only" accept={[...VIDEO_TYPES, '.mp4', '.mov', '.webm'].join(',')} onChange={pickClip} />
                      </label>
                      <button type="button" className="sn-act" aria-label="Remove video" onClick={clearClip}>Remove</button>
                    </div>
                  </>
                ) : (
                  <label className="sn-photo-drop">
                    <input id="sn-e-video" type="file" className="sr-only" accept={[...VIDEO_TYPES, '.mp4', '.mov', '.webm'].join(',')} onChange={pickClip} />
                    <span className="sn-photo-drop-h">Add a clip</span>
                    <span className="sn-hint">MP4 or MOV, up to 50 MB: about a minute from a phone. Longer? Put it on YouTube and paste the link.</span>
                  </label>
                )}
                {clip.failure && <p className="sn-failure" role="alert">{clip.failure}</p>}
              </div>
            )}
          </Step>
        </div>

        <aside className="sn-panel sn-editor-side" aria-label="Preview and save">
          <div className="sn-side-top">
            <h2 className="sn-side-h">How it will look</h2>
            <Preview
              value={value}
              hostName={hostName}
              repeat={seriesOk ? repeatLabel(form.weekdays) : ''}
              more={seriesOk ? repeatCheck.dates.length - 1 : 0}
              editing={Boolean(gid)}
            />
            <p className="sn-side-note">{sideNote}</p>
          </div>
          {errorCount > 0 ? (
            <p className="sn-side-warn">{errorCount === 1 ? 'One field needs a look' : `${errorCount} fields need a look`} before this can be saved.</p>
          ) : missing.length > 0 ? (
            <p className="sn-side-todo">
              {isPublished || inReview ? `Add ${listWords(missing)} to save your changes.` : `Add ${listWords(missing)} before sending it for review.`}
            </p>
          ) : null}
          {soon && errorCount === 0 && (
            <p className="sn-side-soon">
              {weekly
                ? `The first date is ${soon}. Send them now so the Conscious team has time to approve them.`
                : `It starts ${soon}. Send it now so the Conscious team has time to approve it.`}
            </p>
          )}
          {failure && <p className="sn-failure" id="sn-e-failure" role="alert">{failure}</p>}
          {/* On a phone this row is pinned to the bottom of the screen (sanctuary.css). */}
          <div className="sn-editor-acts">
            {asks ? (
              <ConfirmButton id="sn-e-save" className="btn forest" disabled={busy}
                title={asks.title} confirmLabel={asks.confirmLabel} keepLabel={asks.keepLabel} body={asks.body}
                onConfirm={() => save()}>{busy ? 'Saving…' : following ? LATER.save : 'Save changes'}</ConfirmButton>
            ) : following ? (
              <button type="submit" className="btn forest" disabled={busy}>{busy ? 'Saving…' : LATER.save}</button>
            ) : isPublished || inReview ? (
              <button type="submit" className="btn forest" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            ) : (
              <>
                <button type="button" className="btn forest" disabled={busy} onClick={() => save('in_review')}>
                  {busy ? 'Sending…' : weekly ? 'Send all for review' : 'Send for review'} 
                </button>
                <button type="submit" className="btn" disabled={busy}>Save draft</button>
              </>
            )}
            <Link className="sn-act sn-leave" to="/sanctuary/host">Leave without saving</Link>
          </div>
        </aside>
      </form>
    </div>
  );
}

// ── Guests ──────────────────────────────────────────────────────────────────

function Guests() {
  const { gid } = useParams();
  const [g, setG] = useState(null);
  const [rows, setRows] = useState(null);
  const [failure, setFailure] = useState(null);
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [query]);

  const load = useCallback(async () => {
    try {
      const [o, r] = await Promise.all([getMyGathering(gid), listRsvps(gid)]);
      setG(o); setRows(r); setFailure(null);
    } catch (e) { setFailure(e.message); setRows((p) => p || []); }
  }, [gid]);
  useEffect(() => { if (isUuid(gid)) load(); else setRows([]); }, [gid, load]);

  if (!rows) return <PageSkeleton kind="list" label="Loading the guest list" />;
  if (!g) return <div className="sn-empty"><p className="sn-empty-h">This isn’t one of your events.</p><Link className="btn" to="/sanctuary/host">Go to your events</Link></div>;

  const confirmed = rows.filter((r) => r.status === 'confirmed');
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const found = rows.filter((r) => !q || r.name.toLowerCase().includes(q) || (r.email || '').toLowerCase().includes(q)
    || (digits.length >= 3 && r.phone.replace(/\D/g, '').includes(digits)));
  const shownGuests = found.slice(page * GUEST_PAGE, (page + 1) * GUEST_PAGE);
  const seats = confirmed.reduce((n, r) => n + r.seats, 0);
  // once it has started, a place can't be cancelled here (the database refuses: started)
  const started = hasStarted(g);
  // Who paid isn't on these rows (payments are the café's to see): on a priced event, say "if they paid".
  const offBody = (r) => {
    const first = r.name.split(' ')[0];
    const told = r.email
      ? `${first} is emailed that their place is cancelled${priced(g) ? ', and if they paid, it’s refunded in full' : ''}.`
      : `${first} gave no email, so let them know yourself.${priced(g) ? ' If they paid, it’s refunded in full.' : ''}`;
    return `${told} ${r.seats} ${r.seats === 1 ? 'place frees' : 'places free'} up for someone else.`;
  };
  const copyPhones = async () => {
    const text = confirmed.map((r) => `${r.name}\t${r.phone}`).join('\n');
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('Copy', text); }
  };

  return (
    <div className="sn-guests">
      <Link className="sn-back" to="/sanctuary/host">← Your events</Link>
      <span className="eyebrow">Guests</span>
      <h1 className="display sn-dash-h">{g.title}</h1>
      <p className="sn-row-meta">{formatWhen(g.starts_at, g.ends_at)} · {seats}{g.capacity ? ` of ${g.capacity}` : ''} places reserved by {confirmed.length} {confirmed.length === 1 ? 'person' : 'people'}</p>
      {failure && <p className="sn-failure" role="alert">{failure}</p>}
      {rows.length === 0 ? (
        <div className="sn-empty"><p className="sn-empty-h">No reservations yet.</p><p>Share the link to your gathering to get the word out.</p></div>
      ) : (
        <>
          <div className="sn-dash-bar">
            <button className="sn-act" onClick={copyPhones} disabled={!confirmed.length}>{copied ? 'Copied' : 'Copy names & numbers'}</button>
            <label className="sn-search" htmlFor="sn-gsearch">
              <span className="sn-label">Search guests</span>
              <input id="sn-gsearch" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, phone or email" autoComplete="off" />
            </label>
          </div>
          <div className="sn-frame">
          {found.length === 0 ? (
            <div className="sn-empty sn-empty-in">
              <p className="sn-empty-h">No guest matches “{query.trim()}”.</p>
              <p>Search looks at names, phone numbers and emails.</p>
              <button className="btn" onClick={() => setQuery('')}>Clear search</button>
            </div>
          ) : (
          <table className="sn-table">
            <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Places</th><th>Reserved</th><th /></tr></thead>
            <tbody>
              {shownGuests.map((r) => (
                <tr key={r.id} className={r.status === 'cancelled' ? 'is-cancelled' : ''}>
                  <td data-label="Name">{r.name}</td>
                  <td data-label="Phone"><a href={`tel:${r.phone}`}>{r.phone}</a></td>
                  <td data-label="Email" className={r.email ? '' : 'is-blank'}>{r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : 'Not given'}</td>
                  <td data-label="Places">
                    {r.seats}<span className="sn-narrow"> {r.seats === 1 ? 'place' : 'places'}</span>
                    {/* the price options they took (POS 20261218000000) */}
                    {ticketsSummary(r.tickets) && <span className="sn-guest-tickets">{ticketsSummary(r.tickets)}</span>}
                  </td>
                  <td data-label="Reserved"><span className="sn-narrow">Reserved </span>{formatDay(r.created_at)}, {formatClock(r.created_at)}</td>
                  <td>
                    {r.status !== 'confirmed'
                      ? <span className="sn-status st-cancelled">Cancelled</span>
                      : !started && (
                        <ConfirmButton title={`Cancel ${r.name}’s booking?`} confirmLabel="Cancel booking" keepLabel="Keep it" body={offBody(r)}
                          onConfirm={async () => {
                            setFailure(null);
                            try { await setRsvpStatus(r.id, 'cancelled'); await load(); } catch (e) { setFailure(hostErrorMessage(e) || 'That didn’t work. Please try again.'); }
                          }}>Cancel</ConfirmButton>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
          <Pager page={page} size={GUEST_PAGE} total={found.length} onPage={setPage} label="Pages of guests" />
          </div>
        </>
      )}
    </div>
  );
}


// ── The page ────────────────────────────────────────────────────────────────

const HostPage = () => {
  const { user, loading, signOut, refreshHost } = useAuth();
  const [host, setHost] = useState(undefined); // undefined = loading, null = never asked
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!user) { setHost(undefined); return; }
    let alive = true;
    getMyHost(user.id)
      .then((h) => alive && setHost(h))
      .catch((e) => alive && setFailure(e));
    return () => { alive = false; };
  }, [user]);

  // "Not you?": signed out, the page is the sign-in again — the way to try another account
  const out = () => signOut();

  let body;
  if (loading) body = <Spinner />;
  else if (!user) body = <SignIn />;
  else if (failure) {
    body = (
      <div className="sn-gate">
        <h1 className="display sn-gate-h">{notOpenYet(failure) ? 'Organising opens very soon.' : 'Something went wrong.'}</h1>
        <p className="lede">{notOpenYet(failure) ? 'We’re putting the finishing touches on it. Message us on WhatsApp in the meantime.' : 'Please reload the page and try again.'}</p>
        <button className="sn-act" onClick={out}>Sign out</button>
      </div>
    );
  } else if (host === undefined) body = <Spinner />;
  else if (host === null) {
    // Signed in but not an organiser: most people signed in are guests, here for
    // their bookings and orders. Asking to organise is a separate, optional
    // request — said before the form, with the way back to their account.
    const meta = user.user_metadata || {};
    body = (
      <div className="sn-gate">
        <JoinSteps at={2} />
        <h1 className="display sn-gate-h">Introduce yourself</h1>
        <p className="lede">
          A note to the Conscious team: who you are, and what you’d like to hold. Only the Conscious team reads it. Your profile, the page
          people see, comes after we’ve said yes.
        </p>
        <div className="sn-gate-note">
          <p>
            This is only for people who’d like to hold classes, workshops or events. Your account (your bookings and
            orders) stays just as it is, and nothing is sent until you agree to our facilitator agreement.
          </p>
          <p>Only here for your bookings? <Link className="sn-act" to="/account">Go to your account</Link></p>
        </div>
        <IntroForm
          initialName={meta.full_name || meta.name || ''}
          email={user.email}
          onSubmit={async (v) => { setHost(await requestToHost(user.id, v)); refreshHost?.(); }}
        />
        <p className="sn-gate-who">
          Signed in as <strong>{user.email}</strong>
          <button className="sn-act" onClick={out}>Not you? Sign out</button>
        </p>
      </div>
    );
  } else if (host.status !== 'approved') body = <StatusPanel host={host} />;
  else {
    body = (
      <AgreementGate host={host} onAgreed={(row) => { setHost(row); refreshHost?.(); }}>
      <Routes>
        <Route index element={<Dashboard host={host} />} />
        <Route path="new" element={<Editor userId={user.id} hostName={host.display_name} place={placeLine(host)} />} />
        <Route path="edit/:gid" element={<Editor userId={user.id} hostName={host.display_name} place={placeLine(host)} />} />
        <Route path="rsvps/:gid" element={<Guests />} />
        <Route path="profile" element={<OrganiserPageEditor host={host} onSaved={(row) => { setHost(row); refreshHost?.(); }} />} />
        <Route path="*" element={<Dashboard host={host} />} />
      </Routes>
      </AgreementGate>
    );
  }

  return (
    <main className="sn-view sn-host-view">
      <SEO title="Organise with us | Conscious Sanctuary" url="/sanctuary/host" noIndex />
      {body}
    </main>
  );
};

export default HostPage;
