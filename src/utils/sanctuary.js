/**
 * Conscious Sanctuary — pure rules: IST date/time maths, labels, validation.
 *
 * Every time is stored as a timestamptz and shown in Asia/Kolkata. A host types
 * a date and a clock time "as on the wall in Auroville"; istToIso() turns that
 * into an instant with an explicit +05:30, so a browser in another timezone
 * can't shift it. Never `new Date('YYYY-MM-DD')` — that is midnight UTC.
 */
import { OFFERING_KINDS, LIMITS, DEFAULT_LOCATION, RSVP_ERROR_COPY, HOST_ERROR_COPY, WEEKDAYS, EVENT_PHOTO } from '../constants/sanctuary';
import { phoneDigitsOk } from './account';

const TZ = 'Asia/Kolkata';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const labelFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});
const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true,
});
const monthFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, month: 'long', year: 'numeric' });
const longDayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });

const parts = (fmt, d) => Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
const valid = (d) => d instanceof Date && !Number.isNaN(d.getTime());

/** '2026-11-11', '07:00' (IST wall clock) → ISO instant, or null if either is malformed or impossible. */
export function istToIso(date, time) {
  if (!DATE_RE.test(date || '') || !TIME_RE.test(time || '')) return null;
  const d = new Date(`${date}T${time}:00+05:30`);
  if (!valid(d)) return null;
  // Date quietly rolls 2026-02-30 into March; refuse instead.
  const back = isoToIstParts(d.toISOString());
  return back.date === date && back.time === time ? d.toISOString() : null;
}

/** ISO instant → { date: 'YYYY-MM-DD', time: 'HH:MM' } on the IST wall clock. */
export function isoToIstParts(iso) {
  const d = new Date(iso);
  if (!valid(d)) return { date: '', time: '' };
  const p = parts(partsFmt, d);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** 'Tue 11 Nov' (IST). */
export function formatDay(iso) {
  const p = parts(labelFmt, new Date(iso));
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** '7 am', '8:15 pm' (IST) — minutes only when they aren't :00. */
export function formatClock(iso, withPeriod = true) {
  const p = parts(clockFmt, new Date(iso));
  const t = p.minute === '00' ? p.hour : `${p.hour}:${p.minute}`;
  return withPeriod ? `${t} ${p.dayPeriod.toLowerCase()}` : t;
}

/**
 * One line for a gathering's time.
 *   same day:  'Tue 11 Nov · 7 to 8:15 am'   or  'Tue 11 Nov · 11 am to 1 pm'
 *   multi-day: 'Sat 15 Nov, 10 am to Sun 16 Nov, 4 pm'
 */
export function formatWhen(startsIso, endsIso) {
  const s = new Date(startsIso);
  const e = new Date(endsIso);
  if (!valid(s)) return '';
  if (!valid(e)) return `${formatDay(startsIso)} · ${formatClock(startsIso)}`;
  if (isoToIstParts(startsIso).date === isoToIstParts(endsIso).date) {
    return `${formatDay(startsIso)} · ${formatTimes(startsIso, endsIso)}`;
  }
  return `${formatDay(startsIso)}, ${formatClock(startsIso)} to ${formatDay(endsIso)}, ${formatClock(endsIso)}`;
}

/**
 * Just the time, for a list already under its day (the calendar pop-up):
 *   '7 to 8:15 am', '11 am to 1 pm', or '10 am to Sun 15 Nov, 4 pm' past midnight.
 */
export function formatTimes(startsIso, endsIso) {
  const s = new Date(startsIso);
  const e = new Date(endsIso);
  if (!valid(s)) return '';
  if (!valid(e)) return formatClock(startsIso);
  if (isoToIstParts(startsIso).date === isoToIstParts(endsIso).date) {
    const samePeriod = parts(clockFmt, s).dayPeriod === parts(clockFmt, e).dayPeriod;
    return `${samePeriod ? formatClock(startsIso, false) : formatClock(startsIso)} to ${formatClock(endsIso)}`;
  }
  return `${formatClock(startsIso)} to ${formatDay(endsIso)}, ${formatClock(endsIso)}`;
}

/** 'Thursday 3 December' — the day picked on the calendar. */
export function formatLongDay(iso) {
  const p = parts(longDayFmt, new Date(iso));
  return `${p.weekday} ${p.day} ${p.month}`;
}

/**
 * The time in full, for the line under an event page's title:
 *   same day:  'Tuesday 1 December, 7 to 8:15 am'
 *   multi-day: 'Friday 4 December, 11 am to Sunday 6 December, 8 pm'
 */
export function formatWhenLong(startsIso, endsIso) {
  const s = new Date(startsIso);
  const e = new Date(endsIso);
  if (!valid(s)) return '';
  if (!valid(e)) return `${formatLongDay(startsIso)}, ${formatClock(startsIso)}`;
  if (isoToIstParts(startsIso).date === isoToIstParts(endsIso).date) {
    return `${formatLongDay(startsIso)}, ${formatTimes(startsIso, endsIso)}`;
  }
  return `${formatLongDay(startsIso)}, ${formatClock(startsIso)} to ${formatLongDay(endsIso)}, ${formatClock(endsIso)}`;
}

/**
 * The event page's "When", in two lines: the day, then the time and how long.
 *   same day:   { day: 'Tuesday 10 November', time: '7 to 8:15 am · 1 h 15 min' }
 *   overnight:  { day: 'Thursday 31 December', time: '10 pm to Fri 1 Jan, 1 am · 3 hours' }
 *   multi-day:  { day: 'Friday 4 to Sunday 6 December', time: 'Starts 11 am, ends 8 pm · 3 days' }
 * Under a day long it's one day, however late it ends; longer, the days span.
 */
export function whenParts(startsIso, endsIso) {
  const s = new Date(startsIso);
  const e = new Date(endsIso);
  if (!valid(s)) return { day: '', time: '' };
  if (!valid(e) || e <= s) return { day: formatLongDay(startsIso), time: formatClock(startsIso) };
  const length = durationLabel(startsIso, endsIso);
  const withLength = (t) => (length ? `${t} · ${length}` : t);
  if (e - s < DAY_MS) return { day: formatLongDay(startsIso), time: withLength(formatTimes(startsIso, endsIso)) };
  const a = parts(longDayFmt, s);
  const b = parts(longDayFmt, e);
  const sameMonth = a.month === b.month && isoToIstParts(startsIso).date.slice(0, 4) === isoToIstParts(endsIso).date.slice(0, 4);
  const day = sameMonth
    ? `${a.weekday} ${a.day} to ${b.weekday} ${b.day} ${b.month}`
    : `${formatLongDay(startsIso)} to ${formatLongDay(endsIso)}`;
  return { day, time: withLength(`Starts ${formatClock(startsIso)}, ends ${formatClock(endsIso)}`) };
}

/** Calendar-tile pieces: { weekday: 'Tue', day: '11', month: 'Nov' }. */
export function dateBlock(iso) {
  const p = parts(labelFmt, new Date(iso));
  return { weekday: p.weekday, day: p.day, month: p.month };
}

/** 'November 2026' — the listing's month headings. */
export const monthLabel = (iso) => monthFmt.format(new Date(iso));

export function groupByMonth(items) {
  const groups = [];
  for (const item of items) {
    const key = monthLabel(item.starts_at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}

export function kindLabel(kind, plural = false) {
  const k = OFFERING_KINDS.find((x) => x.value === kind);
  if (!k) return '';
  return plural ? k.plural : k.label;
}

export const filterByKind = (items, kind) =>
  kind === 'all' ? items : items.filter((o) => o.kind === kind);

/** 'Free' for null/0, else '₹2,500'. Display only: what is charged online is the database's (utils/sanctuaryPay.js). */
export function priceLabel(price) {
  const n = Number(price);
  if (price === null || price === undefined || price === '' || !Number.isFinite(n) || n === 0) return 'Free';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export const isFree = (price) => priceLabel(price) === 'Free';

/** seats_left is NULL when capacity is NULL (unlimited) — never treat that as 0. */
export function seatsLabel(seatsLeft, capacity) {
  if (capacity === null || capacity === undefined) return 'Open to all';
  if (seatsLeft <= 0) return 'Full';
  if (seatsLeft === 1) return 'Last place';
  if (seatsLeft <= 3) return `Last ${seatsLeft} places`;
  return `${seatsLeft} places left`;
}

export const isFull = (o) => o.capacity !== null && o.capacity !== undefined && (o.seats_left ?? 0) <= 0;
export const hasStarted = (o, now = Date.now()) => new Date(o.starts_at).getTime() <= now;
export const isPast = (o, now = Date.now()) => new Date(o.ends_at).getTime() <= now;

/** Can a visitor reserve right now? Mirrors sanctuary_rsvp()'s 'closed' / 'full'. */
export function rsvpState(o, now = Date.now()) {
  if (!o) return 'missing';
  if (o.status === 'cancelled') return 'cancelled';
  if (hasStarted(o, now)) return isPast(o, now) ? 'past' : 'started';
  if (isFull(o)) return 'full';
  return 'open';
}

/**
 * '+919876543210' or null. Digits only; an Indian trunk 0 (09876543210) is
 * dropped and a bare 10-digit number is Indian. The database applies the same
 * rule minus the trunk-0 step, so the form sends THIS value — otherwise
 * '09876543210' and '9876543210' would be two different guests.
 */
export function normalisePhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
}

const blank = (v) => v === null || v === undefined || String(v).trim() === '';

/** The missing-email error: every reservation, free or paid, carries one (the database refuses one without: email_required). */
export const RSVP_EMAIL_NEEDED = 'Your email, so we can send your confirmation and any changes.';

/**
 * A reservation form → { errors, value }. Name, phone and email are all
 * needed: the confirmation, any change to the date, time or place, and a
 * reminder go to the email. (A signed-in visitor's account email counts: the
 * form passes it in as `email`.)
 */
export function validateRsvp(form, maxSeats = LIMITS.seatsPerRsvp, options = null) {
  const errors = {};
  const name = String(form.name || '').trim();
  const email = String(form.email || '').trim();
  // with price options the places are what the chosen options count as (form.counts: { id: n })
  const lines = options && options.length ? ticketLines(options, form.counts) : null;
  const seats = lines ? ticketSeats(lines) : Number(form.seats);
  if (!name) errors.name = 'Your name, please.';
  else if (name.length > LIMITS.nameMax) errors.name = 'A shorter name, please.';
  if (!normalisePhone(form.phone)) errors.phone = 'A phone number we can reach you on.';
  if (!email) errors.email = RSVP_EMAIL_NEEDED;
  else if (!email.includes('@') || email.length > LIMITS.emailMax) errors.email = 'That email doesn’t look right.';
  const cap = Math.max(1, Math.min(LIMITS.seatsPerRsvp, maxSeats ?? LIMITS.seatsPerRsvp));
  if (lines) {
    if (seats < 1) errors.seats = 'Choose at least one place.';
    else if (seats > cap) {
      errors.seats = cap < LIMITS.seatsPerRsvp
        ? `Only ${cap} ${cap === 1 ? 'place is' : 'places are'} left. Choose fewer.`
        : `Up to ${cap} places in one booking.`;
    }
  } else if (!Number.isInteger(seats) || seats < 1 || seats > cap) errors.seats = `Between 1 and ${cap} places.`;
  return {
    errors,
    value: {
      name, phone: normalisePhone(form.phone), email: email || null, seats,
      // the ids and counts only: the database prices them
      ...(lines ? { tickets: lines.map((l) => ({ id: l.id, qty: l.qty })) } : {}),
    },
  };
}

// ── Video ─────────────────────────────────────────────────────────────────

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const IG_ID = /^[A-Za-z0-9_-]{5,40}$/;
const VIMEO_HASH = /^[0-9a-f]{6,20}$/i;
const VIDEO_PROVIDERS = { youtube: 'YouTube', vimeo: 'Vimeo', instagram: 'Instagram' };

/**
 * A pasted video link → { provider, label, id, url, embed, vertical } or null.
 *
 * `url` is the canonical link we store; `embed` is the iframe address, built
 * only from the provider and the id parsed here — never the text as typed. The
 * column is a host's own text, so the page parses it again before showing it.
 * YouTube: watch?v=, youtu.be/, shorts/, embed/, live/. Vimeo: vimeo.com/<n>
 * (+ an unlisted hash), player.vimeo.com/video/<n>?h=. Instagram: reel/, p/, tv/.
 */
export function parseVideoLink(raw) {
  let s = String(raw || '').trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  const make = (provider, id, url, embed, vertical = false) => ({ provider, label: VIDEO_PROVIDERS[provider], id, url, embed, vertical });

  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    let id = null;
    let shorts = false;
    if (host === 'youtu.be') id = seg[0];
    else if (seg[0] === 'watch') id = u.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(seg[0])) { id = seg[1]; shorts = seg[0] === 'shorts'; }
    if (!id || !YT_ID.test(id)) return null;
    return make('youtube', id,
      shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
      `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`, shorts);
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const at = host === 'player.vimeo.com' ? (seg[0] === 'video' ? 1 : -1) : seg.findIndex((p) => /^\d+$/.test(p));
    const id = at >= 0 ? seg[at] : null;
    if (!id || !/^\d{1,12}$/.test(id)) return null;
    const h = host === 'player.vimeo.com' ? u.searchParams.get('h') : seg[at + 1];
    const hash = h && VIMEO_HASH.test(h) ? h.toLowerCase() : null;
    return make('vimeo', id,
      `https://vimeo.com/${id}${hash ? `/${hash}` : ''}`,
      `https://player.vimeo.com/video/${id}?dnt=1${hash ? `&h=${hash}` : ''}`);
  }
  if (host === 'instagram.com') {
    const at = seg.findIndex((p) => ['reel', 'reels', 'p', 'tv'].includes(p));
    const id = at >= 0 ? seg[at + 1] : null;
    if (!id || !IG_ID.test(id)) return null;
    const kind = seg[at] === 'p' ? 'p' : 'reel';
    return make('instagram', id, `https://www.instagram.com/${kind}/${id}/`, `https://www.instagram.com/${kind}/${id}/embed/`, true);
  }
  return null;
}

/**
 * A link someone else typed, safe to put in an href: an https address with no
 * spaces or quotes, else null (an organiser's own link, on their profile).
 */
export const safeHttpsLink = (link) => (typeof link === 'string' && /^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(link.trim()) ? link.trim() : null);

/**
 * Form values for a new event. `where` is 'sanctuary' (the one room — the
 * calendar) or 'outside' (anywhere else — Linda's curation); `location` is the
 * place when it's outside ('' at the Sanctuary, which has one address).
 */
export function emptyOfferingForm() {
  return {
    kind: 'event', title: '', description: '',
    startDate: '', startTime: '18:00', endDate: '', endTime: '20:00',
    where: 'sanctuary', location: '', price: '', capacity: '', imagePaths: [],
    videoMode: 'link', videoUrl: '', videoPath: null,
    // [] for one price, else 2–8 rows of { id, label, price, places } (strings as typed; see validateOffering)
    priceOptions: [],
  };
}

// ── Price options (POS 20261218000000) ──────────────────────────────────────
//
// An event has one price (price_inr) or 2–8 options, each a name, a price and
// how many places it counts as (a Couple counts as 2). A guest can take several
// of each in one booking, up to LIMITS.seatsPerRsvp places in all. The
// database keeps price_inr at the lowest option, so everything that asks "is it
// paid?" still reads price_inr, and prices what a guest takes itself: the
// browser sends only option ids and counts.

const OPTION_ID_RE = /^[A-Za-z0-9_-]{1,16}$/;
const OPTION_PRICE_RE = /^\d{1,8}(\.\d{1,2})?$/;

/**
 * A new option's id: random and short (the database allows 16 characters), made
 * once when the row is added and kept for good — never its position, or taking
 * one row out would point a guest's open page at another option's price.
 */
export function newOptionId() {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return `o${Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('')}`;
}

/** An event's price options as saved ([] for one price, or a row from before them). */
export const priceOptionsOf = (o) => (Array.isArray(o?.price_options) && o.price_options.length ? o.price_options : []);

/** A form from before price options (a draft kept in this browser) → the same form with none. */
export const withOptions = (form) => (Array.isArray(form.priceOptions) ? form : { ...form, priceOptions: [] });

/** '₹500' / 'Free' for one price; 'From ₹300' when the options' prices differ. */
export function priceFrom(o) {
  const opts = priceOptionsOf(o);
  if (!opts.length) return priceLabel(o?.price_inr);
  const prices = opts.map((p) => Number(p.price_inr));
  const low = Math.min(...prices);
  return Math.max(...prices) > low ? `From ${priceLabel(low)}` : priceLabel(low);
}

/** 'Couple · counts as 2 places' → the note under an option that is more than one place ('' for one). */
export const optionPlacesNote = (places) => (Number(places) > 1 ? `counts as ${Number(places)} places` : '');

/**
 * What a guest chose ({ [option id]: count }) → the lines, in the event's order,
 * counts above 0 only: [{ id, label, price_inr, places, qty }].
 */
export function ticketLines(options, counts) {
  return (options || [])
    .map((o) => ({ id: o.id, label: o.label, price_inr: Number(o.price_inr), places: Number(o.places) || 1, qty: Math.floor(Number(counts?.[o.id]) || 0) }))
    .filter((l) => l.qty > 0);
}

/** How many places those lines take. */
export const ticketSeats = (lines) => (lines || []).reduce((n, l) => n + (Number(l.qty) || 0) * (Number(l.places) || 1), 0);

/** '2 × Adult, 1 × Couple' — from the lines chosen, or the ones frozen on a booking ('' when none). */
export const ticketsSummary = (lines) => (Array.isArray(lines) ? lines : [])
  .filter((l) => l && Number(l.qty) > 0)
  .map((l) => `${Number(l.qty)} × ${l.label}`)
  .join(', ');

/** Paths in order: strings only, blanks and repeats dropped, capped at what an event may carry. */
const photoList = (paths) => {
  const out = [];
  for (const p of paths) {
    const path = typeof p === 'string' ? p.trim() : '';
    if (path && !out.includes(path)) out.push(path);
  }
  return out.slice(0, LIMITS.eventPhotosMax);
};

/**
 * An event's photos, in the organiser's order: the cover (`image_path`) first,
 * then `gallery_paths` (POS 20261201000000). THE one reader of the two columns
 * — a row from before that migration has no `gallery_paths` and gives its cover
 * alone; one with other photos and no cover leads with the first of those.
 */
export const eventPhotos = (o) => (o ? photoList([o.image_path, ...(Array.isArray(o.gallery_paths) ? o.gallery_paths : [])]) : []);

/**
 * Every event carries a cover photo before it goes to the Conscious team, and keeps one
 * while it's in review or live: the first of its photos. A draft may be saved
 * without one. (`validateOffering(form, { needCover })` asks it of the editor.)
 */
export const hasCover = (o) => eventPhotos(o).length > 0;
export const COVER_NEEDED = 'Add a cover photo. Every event needs one to go on the calendar.';

/**
 * The editor's photos, in order — the first is the cover. A draft kept in this
 * browser from before an event could carry several has the one `imagePath`.
 */
export const formPhotos = (form) => photoList(Array.isArray(form?.imagePaths) ? form.imagePaths : [form?.imagePath]);

/** A form from before `imagePaths` existed → the same form with it (as withWhere does for `where`). */
export function withPhotos(form) {
  if (Array.isArray(form.imagePaths)) return form;
  const { imagePath, ...rest } = form;
  return { ...rest, imagePaths: formPhotos({ imagePath }) };
}

/** A photo moved one place earlier (-1) or later (+1); the list as it was when it can't move. */
export function movePhoto(paths, path, step) {
  const i = paths.indexOf(path);
  const j = i + step;
  if (i < 0 || j < 0 || j >= paths.length) return paths;
  const out = [...paths];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/*
 * The framing tool's geometry (PhotoFramer.js). A photo `img` ({ w, h }, its own
 * pixels) sits in a `frame` ({ w, h }, on screen, 4:5). At zoom 1 it just covers
 * the frame; `zoom` multiplies that. `x`, `y` move it from centred, in screen
 * pixels. It always covers the frame: no zoom below 1, no move past an edge —
 * so a framed photo never has an empty band.
 */
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The scale at which the photo just covers the frame. */
export const coverScale = (img, frame) => Math.max(frame.w / img.w, frame.h / img.h);

/** `x`, `y` held so the photo still covers the frame at this zoom. */
export function clampPan(img, frame, zoom, x, y) {
  const s = coverScale(img, frame) * Math.max(1, zoom);
  const maxX = Math.max(0, (img.w * s - frame.w) / 2);
  const maxY = Math.max(0, (img.h * s - frame.h) / 2);
  // `|| 0`: no room either way clamps to -0, which reads as 0 everywhere but a strict test
  return { x: clampTo(x, -maxX, maxX) || 0, y: clampTo(y, -maxY, maxY) || 0 };
}

/** The part of the photo inside the frame, in the photo's own pixels — what's cut out and saved. */
export function cropRect(img, frame, zoom, x, y) {
  const s = coverScale(img, frame) * Math.max(1, zoom);
  const sw = Math.min(img.w, frame.w / s);
  const sh = Math.min(img.h, frame.h / s);
  return {
    sx: clampTo((img.w - sw) / 2 - x / s, 0, img.w - sw),
    sy: clampTo((img.h - sh) / 2 - y / s, 0, img.h - sh),
    sw, sh,
  };
}

/** The saved size: EVENT_PHOTO at most, and never more pixels than the part chosen (no blowing up). */
export function framedSize(rect, max = EVENT_PHOTO) {
  const width = Math.max(1, Math.round(Math.min(max.width, rect.sw)));
  return { width, height: Math.round((width * max.height) / max.width) };
}

/** A photo made the cover: first, the rest keeping their order. */
export const coverPhoto = (paths, path) => (paths.includes(path) ? [path, ...paths.filter((p) => p !== path)] : paths);

/** Typed as a place but naming the Sanctuary — which is "At Conscious Sanctuary", one room with a calendar. */
export const looksLikeSanctuary = (place) => /conscious\s*sanctuary/i.test(String(place || ''));

/**
 * A form from before `where` existed (a draft kept in this browser) → the same
 * form with it: the Sanctuary's own address means in-house, anything else outside.
 */
export function withWhere(form) {
  if (form.where === 'sanctuary' || form.where === 'outside') return form;
  const place = elsewhere(form.location);
  return { ...form, where: place ? 'outside' : 'sanctuary', location: place };
}

/** In the Sanctuary (the calendar) rather than outside it (Linda's curation). A row without the flag: by its place. */
export const inHouse = (o) => (typeof o.at_sanctuary === 'boolean' ? o.at_sanctuary : !elsewhere(o.location));

/** A saved row → form values (IST wall clock). endDate is '' when it ends the same day. */
export function offeringToForm(o) {
  const s = isoToIstParts(o.starts_at);
  const e = isoToIstParts(o.ends_at);
  return {
    kind: o.kind,
    title: o.title || '',
    description: o.description || '',
    startDate: s.date, startTime: s.time,
    endDate: e.date === s.date ? '' : e.date, endTime: e.time,
    where: inHouse(o) ? 'sanctuary' : 'outside',
    location: inHouse(o) ? '' : (o.location || ''),
    price: o.price_inr === null || o.price_inr === undefined ? '' : String(Number(o.price_inr)),
    capacity: o.capacity === null || o.capacity === undefined ? '' : String(o.capacity),
    imagePaths: eventPhotos(o),
    videoMode: o.video_path ? 'upload' : 'link',
    videoUrl: o.video_url || '',
    videoPath: o.video_path || null,
    // ids kept as saved: validateOffering gives back exactly what's stored, so an
    // edit that doesn't touch the prices doesn't read as a price change
    priceOptions: priceOptionsOf(o).map((p) => ({
      id: p.id, label: p.label, price: String(Number(p.price_inr)), places: String(Number(p.places) || 1),
    })),
  };
}

/** The same gathering a week (or `days`) later — how weekly classes repeat. */
export function duplicateForm(o, days = 7) {
  const shift = (iso) => new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
  return offeringToForm({ ...o, starts_at: shift(o.starts_at), ends_at: shift(o.ends_at) });
}

/**
 * A held or cancelled event published again, as a new copy (HostPage "Publish
 * again"): its details, on its own date while that's still more than a day
 * away (a cancelled one still to come), else on the same weekday and time, the
 * first week that's more than a day from now (time for the Conscious team to
 * look at it).
 */
export function againForm(o, now = Date.now()) {
  const start = new Date(o.starts_at).getTime();
  const lead = now + DAY_MS;
  const weeks = start > lead ? 0 : Math.floor((lead - start) / (7 * DAY_MS)) + 1;
  return duplicateForm(o, weeks * 7);
}

/**
 * Form → { errors, value } where value is the row to save (DB column names).
 * `needCover`: it's being sent for review, or it's already in review or live —
 * then no photo is an error (`photos`); a draft can be saved without one.
 */
export function validateOffering(form, { needCover = false } = {}) {
  const errors = {};
  const title = String(form.title || '').trim();
  const description = String(form.description || '').trim();
  const outside = form.where === 'outside';
  const place = String(form.location || '').trim();

  if (!OFFERING_KINDS.some((k) => k.value === form.kind)) errors.kind = 'Choose event, class or workshop.';
  if (title.length < LIMITS.titleMin) errors.title = 'Give it a title.';
  else if (title.length > LIMITS.titleMax) errors.title = `Keep the title under ${LIMITS.titleMax} characters.`;
  if (description.length > LIMITS.descriptionMax) errors.description = `Keep it under ${LIMITS.descriptionMax} characters.`;
  if (outside) {
    if (place.length < 2) errors.location = 'Write where it happens, so people can find it.';
    else if (place.length > LIMITS.locationMax) errors.location = 'A shorter place, please.';
    else if (looksLikeSanctuary(place)) errors.location = 'That’s the Sanctuary. Choose “At Conscious Sanctuary” above instead.';
  }

  const startsAt = istToIso(form.startDate, form.startTime);
  const endsAt = istToIso(form.endDate || form.startDate, form.endTime);
  if (!startsAt) errors.start = 'Pick a date and start time.';
  // No date yet is the start's error; only blame the end when its own time is missing.
  if (!endsAt && (startsAt || !TIME_RE.test(form.endTime || ''))) errors.end = 'Pick an end time.';
  if (startsAt && endsAt) {
    const span = new Date(endsAt) - new Date(startsAt);
    if (span <= 0) errors.end = 'It has to end after it starts.';
    else if (span > LIMITS.maxDays * DAY_MS) errors.end = `Up to ${LIMITS.maxDays} days at most.`;
  }

  // Price options: when there are any, they are the price (the one price field isn't shown).
  const optionRows = Array.isArray(form.priceOptions) ? form.priceOptions : [];
  let priceOptions = null;
  if (optionRows.length) {
    if (optionRows.length < 2) errors.options = 'Add a second price, or go back to one price.';
    else if (optionRows.length > LIMITS.priceOptionsMax) errors.options = `Up to ${LIMITS.priceOptionsMax} prices.`;
    const names = new Set();
    const ids = new Set();
    priceOptions = optionRows.map((row, i) => {
      const label = String(row.label || '').trim();
      const typed = String(row.price ?? '').trim();
      const places = Number(row.places);
      if (!label) errors[`opt-${i}-label`] = 'Name this price, like Adult or Student.';
      else if (label.length > LIMITS.priceOptionLabelMax) errors[`opt-${i}-label`] = `Up to ${LIMITS.priceOptionLabelMax} characters.`;
      else if (names.has(label.toLowerCase())) errors[`opt-${i}-label`] = 'Another price has this name. Give each its own.';
      names.add(label.toLowerCase());
      if (!OPTION_PRICE_RE.test(typed) || Number(typed) < 1) errors[`opt-${i}-price`] = 'A price from ₹1. (A free event has one price, left blank.)';
      if (!Number.isInteger(places) || places < 1 || places > LIMITS.seatsPerRsvp) errors[`opt-${i}-places`] = `From 1 to ${LIMITS.seatsPerRsvp} places.`;
      // a row always has an id from when it was added; one that doesn't (or repeats) gets its own
      const id = OPTION_ID_RE.test(row.id || '') && !ids.has(row.id) ? row.id : newOptionId();
      ids.add(id);
      return { id, label, price_inr: Number(typed), places };
    });
  }

  let price = null;
  if (!priceOptions && !blank(form.price)) {
    price = Number(form.price);
    if (!Number.isFinite(price) || price < 0 || Math.round(price * 100) !== price * 100 || price > 99999999) {
      errors.price = 'A price in rupees, or leave it blank for free.';
    }
  }
  let capacity = null;
  if (!blank(form.capacity)) {
    capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > LIMITS.capacityMax) {
      errors.capacity = `A number of places from 1 to ${LIMITS.capacityMax}, or blank for open.`;
    }
  }

  const photos = formPhotos(form);
  if (needCover && !photos.length) errors.photos = COVER_NEEDED;

  // One video at most: the tab the host left open decides which one is kept.
  let videoUrl = null;
  let videoPath = null;
  if (form.videoMode === 'upload') {
    videoPath = form.videoPath || null;
  } else if (!blank(form.videoUrl)) {
    const v = parseVideoLink(form.videoUrl);
    if (!v) errors.video = 'Paste a link to a YouTube, Vimeo or Instagram video.';
    else if (v.url.length > LIMITS.videoUrlMax) errors.video = 'That link is too long.';
    else videoUrl = v.url;
  }

  return {
    errors,
    value: {
      kind: form.kind,
      title,
      description: description || null,
      starts_at: startsAt,
      ends_at: endsAt,
      at_sanctuary: !outside,
      location: outside ? place : DEFAULT_LOCATION,
      // with options, the lowest of them (the database sets the same; readers of one price see it)
      price_inr: priceOptions ? Math.min(...priceOptions.map((p) => p.price_inr)) : price === 0 ? null : price,
      price_options: priceOptions,
      capacity,
      // the first photo is the cover; a reader of one photo reads image_path
      image_path: photos[0] || null,
      gallery_paths: photos.slice(1),
      video_url: videoUrl,
      video_path: videoPath,
    },
  };
}

/** Where it happens, when that isn't the Sanctuary itself ('' at the Sanctuary or unknown). */
export function elsewhere(location) {
  const l = String(location || '').trim();
  return !l || l.toLowerCase() === DEFAULT_LOCATION.toLowerCase() ? '' : l;
}

/** A Google Maps search for a place someone typed. */
export const mapsUrl = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(q || '').trim())}`;

/** Publishing something already under way would open RSVPs that the database refuses. */
export const canPublish = (o, now = Date.now()) => !hasStarted(o, now);

// ── One room ────────────────────────────────────────────────────────────────
// Conscious Sanctuary holds one thing at a time. The database refuses a second
// live event over a taken time (POS migration 20261127000000, constraint
// sanctuary_offerings_one_room); these let the editor say so before anyone saves.

const overlaps = (a, b) => new Date(a.starts_at) < new Date(b.ends_at) && new Date(b.starts_at) < new Date(a.ends_at);

/**
 * The span to ask sanctuary_room_busy() about for these wanted times:
 * { from, to } covering their IST days whole, or null.
 */
export function roomWindow(wanted) {
  const ok = wanted.filter((w) => w.starts_at && w.ends_at);
  if (!ok.length) return null;
  const first = isoToIstParts(ok.reduce((m, w) => (w.starts_at < m ? w.starts_at : m), ok[0].starts_at)).date;
  const last = isoToIstParts(ok.reduce((m, w) => (w.ends_at > m ? w.ends_at : m), ok[0].ends_at)).date;
  return { from: istToIso(first, '00:00'), to: istToIso(addDays(last, 1), '00:00') };
}

/**
 * What the wanted times run into, from sanctuary_room_busy() rows. `mine`: ids
 * to leave out (the event being edited). → { taken, held }: each a list of
 * { want, busy } — taken = a live event (it can't be approved over it), held =
 * someone's event waiting for review (whichever is approved first gets it).
 */
export function roomClashes(busy, wanted, mine = []) {
  const others = busy.filter((b) => !mine.includes(b.id));
  const taken = [];
  const held = [];
  for (const want of wanted) {
    if (!want.starts_at || !want.ends_at) continue;
    for (const b of others) {
      if (!overlaps(want, b)) continue;
      (b.status === 'published' ? taken : held).push({ want, busy: b });
    }
  }
  return { taken, held };
}

/** One busy slot, the way the editor says it: '“Kirtan evening”, Fri 4 Dec, 7 to 9 pm'. */
export const busyLabel = (b) => `${b.title ? `“${b.title}”, ` : ''}${formatWhen(b.starts_at, b.ends_at)}`;

/** The message when the Sanctuary is taken — the same words the database uses. */
export const roomTakenMessage = (b) => `The Sanctuary is taken then: ${busyLabel(b)}. Pick another time, or choose somewhere else.`;

/**
 * Organiser dashboard tabs. Upcoming: live or cancelled, not yet over. Drafts:
 * drafts and events waiting for review (neither is public). Past: over, newest first.
 */
export function splitHostOfferings(rows, now = Date.now()) {
  const byStart = (a, b) => new Date(a.starts_at) - new Date(b.starts_at);
  const notPublic = (o) => o.status === 'draft' || o.status === 'in_review';
  const drafts = rows.filter(notPublic).sort(byStart);
  const live = rows.filter((o) => !notPublic(o));
  return {
    upcoming: live.filter((o) => !isPast(o, now)).sort(byStart),
    drafts,
    past: live.filter((o) => isPast(o, now)).sort((a, b) => byStart(b, a)),
  };
}

/**
 * What an organiser has that visitors can't see yet, for their own profile:
 * { inReview, drafts } — events not yet over, a weekly class counted once.
 */
export function notYetPublic(rows, now = Date.now()) {
  const count = (status) => new Set(rows
    .filter((o) => o.status === status && !isPast(o, now))
    .map((o) => o.series_id || o.id)).size;
  return { inReview: count('in_review'), drafts: count('draft') };
}

/**
 * Where one of an organiser's events stands — the word their dashboard shows:
 *   'sent_back'  a draft the Conscious team returned (with a note, or stamped reviewed_at —
 *                only a send-back leaves that on a draft; POS 20261126200000)
 *   'now'        approved and under way
 *   'in_review'  waiting for the Conscious team
 *   'live'       approved: on the calendar, still to come
 *   'draft'      only they can see it
 *   'expired'    never went live, and its time has come — now it can't
 *   'cancelled'
 *   'done'       approved and over
 * HOST_STATE_ORDER is most urgent first: a tab's parts and the summary follow it.
 */
export const HOST_STATE_ORDER = ['sent_back', 'now', 'in_review', 'live', 'draft', 'expired', 'cancelled', 'done'];
export function hostEventState(o, now = Date.now()) {
  if (o.status === 'cancelled') return 'cancelled';
  if (o.status === 'published') {
    if (isPast(o, now)) return 'done';
    return hasStarted(o, now) ? 'now' : 'live';
  }
  if (hasStarted(o, now)) return 'expired';
  if (o.status === 'in_review') return 'in_review';
  return o.review_note || o.reviewed_at ? 'sent_back' : 'draft';
}

/**
 * [[state, n], …] for these events, most urgent first. A weekly class counts
 * once per state; with `dates`, each date counts (a series' own breakdown).
 */
export function hostStateCounts(rows, { now = Date.now(), dates = false } = {}) {
  const sets = new Map();
  for (const o of rows) {
    const s = hostEventState(o, now);
    if (!sets.has(s)) sets.set(s, new Set());
    sets.get(s).add(dates ? o.id : (o.series_id || o.id));
  }
  return HOST_STATE_ORDER.filter((s) => sets.has(s)).map((s) => [s, sets.get(s).size]);
}

/**
 * The parts of an organiser's profile still empty, in the words their own view
 * of it uses ('a profile photo', …). Tagline and photos of their space are
 * extras, so they aren't asked for.
 */
export function profileGaps(host) {
  if (!host) return [];
  return [
    !host.avatar_path && 'a profile photo',
    !String(host.bio || '').trim() && 'a few lines about your work',
    !host.cover_path && 'a cover photo',
  ].filter(Boolean);
}

/** 'a', 'a and b', 'a, b and c'. */
export const listWords = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** { [offering_id]: confirmed seats } from the host's RSVP rows. */
export function seatsTaken(rsvps) {
  const out = {};
  for (const r of rsvps) {
    if (r.status !== 'confirmed') continue;
    out[r.offering_id] = (out[r.offering_id] || 0) + Number(r.seats || 0);
  }
  return out;
}

/** { [offering_id]: confirmed bookings } — people to tell, one email each, however many places each holds. */
export function guestsBooked(rsvps) {
  const out = {};
  for (const r of rsvps) {
    if (r.status !== 'confirmed') continue;
    out[r.offering_id] = (out[r.offering_id] || 0) + 1;
  }
  return out;
}

/** What a visitor reads when sanctuary_rsvp() refuses. */
export function rsvpErrorMessage(error) {
  const key = error && String(error.message || '').trim();
  return RSVP_ERROR_COPY[key] || 'Something went wrong. Please try again, or message us on WhatsApp.';
}

/**
 * What an organiser reads when one of their changes fails: the database's
 * refusal words (HOST_ERROR_COPY) in plain sentences — the exact word, or the
 * word leading a longer message ("price_locked: …"). Any other message (our
 * own, like the Sanctuary being taken) passes through as it is; none at all
 * gives '' so the caller's fallback reads.
 */
export function hostErrorMessage(error) {
  const msg = String(error?.message || '').trim();
  if (HOST_ERROR_COPY[msg]) return HOST_ERROR_COPY[msg];
  // the word leading a longer message ("started: …"), or an underscore word anywhere in it
  const lead = msg.match(/^([a-z_]+):/);
  if (lead && HOST_ERROR_COPY[lead[1]]) return HOST_ERROR_COPY[lead[1]];
  const word = Object.keys(HOST_ERROR_COPY).find((k) => k.includes('_') && new RegExp(`(^|[^a-z_])${k}([^a-z_]|$)`).test(msg));
  return word ? HOST_ERROR_COPY[word] : msg;
}

/**
 * What a saved event's date, time or place change would move, against the row
 * as saved — the words the confirm uses: ['date'], ['time'], ['date', 'place']…
 * Compared as the form's own fields (IST wall clock), so a saved instant written
 * another way never reads as a change.
 */
export function movedParts(form, original) {
  if (!form || !original) return [];
  const was = offeringToForm(original);
  const out = [];
  if (form.startDate !== was.startDate || (form.endDate || '') !== (was.endDate || '')) out.push('date');
  if (form.startTime !== was.startTime || form.endTime !== was.endTime) out.push('time');
  if (form.where !== was.where || (form.where === 'outside' && String(form.location || '').trim() !== String(was.location || '').trim())) out.push('place');
  return out;
}

const calStamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** "Add to Google Calendar" link for a gathering. */
export function googleCalendarUrl(o, pageUrl) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: o.title,
    dates: `${calStamp(o.starts_at)}/${calStamp(o.ends_at)}`,
    details: [o.host_name ? `With ${o.host_name}` : '', pageUrl || ''].filter(Boolean).join('\n'),
    location: o.location || DEFAULT_LOCATION,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Route params are user input — only a uuid reaches the database. */
export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));

// ── Host sign-in by email code ──────────────────────────────────────────────

/** A plausible address, trimmed and lower-cased, or null. */
export function cleanEmail(s) {
  const e = String(s || '').trim().toLowerCase();
  return e.length <= LIMITS.emailMax && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** The code as typed ("123 456", "123-456") → digits, or null. Supabase sends 6–10. */
export function cleanCode(s) {
  const d = String(s || '').replace(/[\s-]/g, '');
  return /^\d{6,10}$/.test(d) ? d : null;
}

/**
 * Sort a Supabase Auth error into what the host is told (HOST_AUTH_COPY).
 * Reads both shapes GoTrue returns: `code` (new API) / `error_code` (old) and the message.
 */
export function authErrorKind(e) {
  if (!e) return null;
  const s = `${e.code || ''} ${e.error_code || ''} ${e.message || ''}`;
  if (/signup_disabled|otp_disabled|provider_disabled|address_not_authorized|signups not allowed|logins are disabled|not authorized|provider is not enabled/i.test(s)) return 'not_open';
  if (e.status === 429 || /rate_limit|rate limit|only request this after/i.test(s)) return 'slow_down';
  if (/email_address_invalid|email address .* is invalid/i.test(s)) return 'bad_email';
  if (/otp_expired|token has expired|is invalid/i.test(s)) return 'bad_code';
  return 'other';
}

// ── Weekly series ───────────────────────────────────────────────────────────
// A weekly class is N ordinary gatherings sharing a series_id. Dates here are
// calendar dates ('YYYY-MM-DD', as on the wall in Auroville), so the maths is
// done in UTC on purpose — no timezone can shift a day.

const dayNum = (date) => (DATE_RE.test(date || '') ? new Date(`${date}T00:00:00Z`) : null);

/** 0 = Sunday … 6 = Saturday, for a calendar date. */
export function weekdayOf(date) {
  const d = dayNum(date);
  return d && valid(d) ? d.getUTCDay() : null;
}

export function addDays(date, n) {
  const d = dayNum(date);
  if (!d || !valid(d)) return '';
  return new Date(d.getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

const daysBetween = (a, b) => Math.round((dayNum(b) - dayNum(a)) / DAY_MS);

/** Calendar months on: 30 Nov + 3 months = 28 Feb (a short month keeps its last day). */
export function addMonths(date, n) {
  const d = dayNum(date);
  if (!d || !valid(d)) return '';
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last))).toISOString().slice(0, 10);
}

/** The furthest last date a repeating class can be given from `start` in one go. */
export const seriesMaxUntil = (start) => addMonths(start, LIMITS.seriesMaxMonths);

/**
 * Every date from `start` to `until` (both included) that falls on one of
 * `weekdays`. Callers bound `until` (validateRepeat refuses one past the limit).
 */
export function seriesDates(start, until, weekdays) {
  const out = [];
  if (weekdayOf(start) === null || weekdayOf(until) === null || !weekdays?.length) return out;
  const want = new Set(weekdays.map(Number));
  for (let d = start; d <= until; d = addDays(d, 1)) {
    if (want.has(weekdayOf(d))) out.push(d);
  }
  return out;
}

/** "Every Tue & Thu" — from weekday numbers, Monday first. */
export function repeatLabel(weekdays, { long = false } = {}) {
  const names = WEEKDAYS.filter((w) => weekdays.includes(w.value)).map((w) => (long ? w.name : w.short));
  if (!names.length) return '';
  if (names.length === 7) return 'Every day';
  return `Every ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`}`;
}

/** The IST weekdays a set of gatherings fall on — for repeatLabel(). */
export const weekdaysOf = (rows) => [...new Set(rows.map((o) => weekdayOf(isoToIstParts(o.starts_at).date)))];

export const SERIES_TOO_FAR = `Up to ${LIMITS.seriesMaxMonths} months ahead at a time. Pick an earlier last date. You can add more dates later.`;

/**
 * The repeat part of the editor → { errors, dates }. `form.repeat` is 'once' or
 * 'weekly'; weekly needs days and an end date, and gives at least `min` dates —
 * 2 for a new series; 1 when changing an existing one's later dates. The last
 * date can be up to seriesMaxMonths after the first (`maxUntil` lets a class
 * already set further out keep its last date: the limit never takes dates off).
 */
export function validateRepeat(form, { min = 2, maxUntil = seriesMaxUntil(form.startDate) } = {}) {
  const errors = {};
  if (form.repeat !== 'weekly') return { errors, dates: [form.startDate] };
  if (!form.weekdays?.length) errors.repeat = 'Pick at least one day.';
  else if (!DATE_RE.test(form.untilDate || '')) errors.repeat = 'Pick the last date.';
  else if (form.untilDate < form.startDate) errors.repeat = 'The last date comes after the first.';
  else if (maxUntil && form.untilDate > maxUntil) errors.repeat = SERIES_TOO_FAR;
  if (errors.repeat) return { errors, dates: [] };
  const dates = seriesDates(form.startDate, form.untilDate, form.weekdays);
  if (dates.length < min) {
    errors.repeat = min > 1 ? 'That gives only one date. Choose “Once”, or more days.' : 'None of those days fall before the last date. Pick a later one.';
  }
  return { errors, dates };
}

/** A class's dates by month, for the editor: [{ month: 'December 2026', days: [{ date, label: 'Tue 2' }] }]. */
export function datesByMonth(dates) {
  const out = [];
  for (const date of dates) {
    const at = new Date(istToIso(date, '12:00'));
    const month = monthFmt.format(at);
    const p = parts(labelFmt, at);
    if (out[out.length - 1]?.month !== month) out.push({ month, days: [] });
    out[out.length - 1].days.push({ date, label: `${p.weekday} ${p.day}` });
  }
  return out;
}

/**
 * A weekly class's dates from `fromIso` on, after its days or last date
 * change: { keep, drop } (rows) and { add } ('YYYY-MM-DD'), against `wanted`
 * (validateRepeat's dates for the new days and last date). An empty `wanted`
 * is the caller's error to refuse, never "take everything off".
 *   - A day that already has a date (cancelled ones too) is never added again,
 *     and a day whose start (`startTime`, IST) has come is never added.
 *   - Only dates not cancelled and not started can be taken off: those after
 *     the last date (`until`), and those on a weekday of the class's pattern
 *     (`pattern`, the days it was opened with) that's no longer chosen. A date
 *     moved off the pattern on its own stays unless it's past the last date.
 */
export function seriesChange(rows, fromIso, wanted, { now = Date.now(), startTime = '00:00', until = null, pattern = null } = {}) {
  const from = new Date(fromIso).getTime();
  const later = rows.filter((o) => new Date(o.starts_at).getTime() >= from)
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const open = later.filter((o) => o.status !== 'cancelled' && !hasStarted(o, now));
  const want = new Set(wanted);
  const last = until || wanted[wanted.length - 1] || '';
  const onPattern = (d) => !pattern || pattern.includes(weekdayOf(d));
  const dayOf = (o) => isoToIstParts(o.starts_at).date;
  const taken = new Set(later.map(dayOf));
  const goes = (d) => !want.has(d) && (d > last || onPattern(d));
  return {
    keep: open.filter((o) => !goes(dayOf(o))),
    drop: open.filter((o) => goes(dayOf(o))),
    add: wanted.filter((d) => !taken.has(d) && new Date(istToIso(d, startTime)).getTime() > now),
  };
}

/** One saved row per date: same times, same span (a multi-day one stays multi-day). */
export function seriesRows(form, value, dates, seriesId) {
  const span = form.endDate ? daysBetween(form.startDate, form.endDate) : 0;
  return dates.map((date) => ({
    ...value,
    series_id: seriesId,
    starts_at: istToIso(date, form.startTime),
    ends_at: istToIso(addDays(date, span), form.endTime),
  }));
}

/** "8 dates · Tue 10 Nov → Tue 29 Dec" */
export function seriesSummary(dates) {
  if (!dates.length) return '';
  const day = (d) => formatDay(istToIso(d, '12:00'));
  if (dates.length === 1) return `1 date · ${day(dates[0])}`;
  return `${dates.length} dates · ${day(dates[0])} → ${day(dates[dates.length - 1])}`;
}

/** Minutes between a row's start and end — what "this and following" keeps. */
export const durationMinutes = (value) => Math.round((new Date(value.ends_at) - new Date(value.starts_at)) / 60000);

/**
 * How long it runs, for the editor: '45 min', '1 hour', '1 h 30 min', '3 days'.
 * A day or more counts the IST calendar days it touches. '' unless it ends after it starts.
 */
export function durationLabel(startsIso, endsIso) {
  if (!startsIso || !endsIso) return '';
  const mins = Math.round((new Date(endsIso) - new Date(startsIso)) / 60000);
  if (!Number.isFinite(mins) || mins <= 0) return '';
  if (mins >= 24 * 60) return `${daysBetween(isoToIstParts(startsIso).date, isoToIstParts(endsIso).date) + 1} days`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (!h) return `${m} min`;
  if (!m) return h === 1 ? '1 hour' : `${h} hours`;
  return `${h} h ${m} min`;
}

/**
 * Public list: one entry per weekly series (its next date) plus every one-off,
 * in date order. Each series entry carries `more` (other dates) and `repeat`.
 */
export function collapseSeries(items) {
  const seen = new Map();
  const out = [];
  for (const o of items) {
    if (!o.series_id) { out.push(o); continue; }
    const head = seen.get(o.series_id);
    if (head) { head.more += 1; head.dates.push(o); continue; }
    const entry = { ...o, more: 0, dates: [o] };
    seen.set(o.series_id, entry);
    out.push(entry);
  }
  for (const e of seen.values()) e.repeat = repeatLabel(weekdaysOf(e.dates));
  return out;
}

// ── Search and organisers (/sanctuary's search, the home page's organisers) ──

/** What a search compares: lower case, accents off, spaces squeezed. */
export function searchText(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const searchWords = (query) => searchText(query).split(' ').filter(Boolean);
const hasAll = (words, ...fields) => {
  const hay = searchText(fields.filter(Boolean).join(' '));
  return words.every((w) => hay.includes(w));
};

/**
 * Does an event match what was typed? Every word must appear somewhere in its
 * title, description, place, organiser's name or kind ("yoga linda" finds
 * Linda's yoga). An empty search matches everything.
 */
export function eventMatches(o, query) {
  const words = searchWords(query);
  if (!words.length) return true;
  return hasAll(words, o.title, o.description, o.location, o.host_name, kindLabel(o.kind));
}

/**
 * The organisers behind a list of events, in the order they first appear:
 * [{ id, display_name, avatar_path, upcoming }] — the shape sanctuary_organisers()
 * gives, less tagline and place. `upcoming` counts a weekly class once. Used
 * until that function exists (listOrganisers() → null).
 */
export function organisersFromListings(rows) {
  const byId = new Map();
  for (const o of collapseSeries(rows || [])) {
    if (!o.host_id || !o.host_name) continue;
    const h = byId.get(o.host_id);
    if (h) { h.upcoming += 1; continue; }
    byId.set(o.host_id, { id: o.host_id, display_name: o.host_name, avatar_path: o.host_avatar_path || null, upcoming: 1 });
  }
  return [...byId.values()];
}

/**
 * The organisers a search finds: by their own name, words or place, or because
 * they run one of the events it found (`found` — the events already matched).
 * An empty search finds them all.
 */
export function organisersMatching(organisers, found, query) {
  const words = searchWords(query);
  if (!words.length) return organisers;
  const running = new Set((found || []).map((o) => o.host_id));
  return organisers.filter((h) => running.has(h.id) || hasAll(words, h.display_name, h.tagline, h.place_name));
}

/**
 * Host dashboard: a series becomes one group at the place of its first date;
 * one-offs stay single. → [{ key, row }] | [{ key, series: rows[] }]
 */
export function groupHostSeries(rows) {
  const groups = new Map();
  const out = [];
  for (const o of rows) {
    if (!o.series_id) { out.push({ key: o.id, row: o }); continue; }
    let g = groups.get(o.series_id);
    if (!g) { g = { key: o.series_id, series: [] }; groups.set(o.series_id, g); out.push(g); }
    g.series.push(o);
  }
  // A "series" left with one date in this tab reads better as a plain row.
  return out.map((g) => (g.series && g.series.length === 1 ? { key: g.series[0].id, row: g.series[0] } : g));
}

// ── Calendar view ───────────────────────────────────────────────────────────

/** Today's date in Auroville. */
export const istToday = (now = Date.now()) => isoToIstParts(new Date(now).toISOString()).date;

/**
 * How soon a not-yet-sent event starts, for the nudge to send it for review
 * in good time: 'today', 'tomorrow', 'in 3 days' (Auroville days) — or null
 * once it has started, or while it's further off than LIMITS.reviewNudgeDays.
 * No lead time is promised to organisers; this only says how close it is.
 */
export function reviewSoon(startsIso, now = Date.now()) {
  const s = new Date(startsIso);
  if (!valid(s) || s.getTime() <= now) return null;
  const days = daysBetween(istToday(now), isoToIstParts(startsIso).date);
  if (days > LIMITS.reviewNudgeDays) return null;
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** 'YYYY-MM' of a date, and n months on. */
export const monthOf = (date) => String(date || '').slice(0, 7);
export function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** "November 2026" for 'YYYY-MM'. */
export const monthTitle = (ym) => monthLabel(`${ym}-15T06:30:00Z`);

/** Weeks of a month, Monday first: [[{ date, day, inMonth }, ×7], …]. */
export function monthGrid(ym) {
  const first = `${ym}-01`;
  const lead = (weekdayOf(first) + 6) % 7; // days before the 1st, Monday first
  let d = addDays(first, -lead);
  const weeks = [];
  do {
    const week = [];
    for (let i = 0; i < 7; i += 1, d = addDays(d, 1)) {
      week.push({ date: d, day: Number(d.slice(8)), inMonth: monthOf(d) === ym });
    }
    weeks.push(week);
  } while (monthOf(d) === ym);
  return weeks;
}

/** { 'YYYY-MM-DD': gatherings[] } by IST start date. */
export function byDay(items) {
  const out = {};
  for (const o of items) {
    const k = isoToIstParts(o.starts_at).date;
    (out[k] = out[k] || []).push(o);
  }
  return out;
}

/**
 * An organiser's phone number is required (the owners' rule, 2026-12-12): the
 * introduction and the profile both ask for it, so the Conscious team can always
 * reach whoever holds an event. 10–15 digits, as bookings ask (phoneDigitsOk).
 * The database holds every organiser row to 10 digits or more (POS
 * 20261212200000, check sanctuary_hosts_phone_required). null when it's fine.
 */
export function organiserPhoneError(phone) {
  const p = String(phone || '').trim();
  if (!p) return 'Add your phone number, so the Conscious team can reach you.';
  if (p.length > LIMITS.hostPhoneMax) return 'That number is too long.';
  if (!phoneDigitsOk(p)) return 'A full phone number, with 10 to 15 digits.';
  return null;
}

/** The database's own refusal of a missing phone (a page open from before the rule), said as the form says it. */
export const phoneRefused = (e) => /sanctuary_hosts_phone_required/.test(`${e?.message || ''} ${e?.details || ''}`);
