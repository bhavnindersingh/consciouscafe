/**
 * Conscious Sanctuary vocabularies.
 *
 * JS twin of the CHECK constraints in the POS repo:
 *   Manager Conscious Cafe/backend/supabase/migrations/20261104200000_sanctuary.sql
 *   (video: 20261125000000_sanctuary_video.sql)
 *   (an event's photos: 20261201000000_sanctuary_event_photos.sql)
 * Change both together — a value the database doesn't know is a failed save,
 * and one this file doesn't know renders as a blank label.
 */

export const OFFERING_KINDS = [
  { value: 'event', label: 'Event', plural: 'Events' },
  { value: 'class', label: 'Class', plural: 'Classes' },
  { value: 'workshop', label: 'Workshop', plural: 'Workshops' },
];

export const HOST_STATUSES = ['requested', 'approved', 'declined', 'paused'];
// 'in_review': an organiser's event waiting for an executive (POS migrations
// 20261126100000 / 20261126200000). Only 'published' rows are public.
export const OFFERING_STATUSES = ['draft', 'in_review', 'published', 'cancelled'];
export const RSVP_STATUSES = ['confirmed', 'cancelled'];

// Limits mirrored from the same migration (CHECKs and sanctuary_rsvp()).
export const LIMITS = {
  titleMin: 3,
  titleMax: 120,
  descriptionMax: 5000,
  locationMax: 200,
  capacityMax: 1000,
  maxDays: 14,
  seatsPerRsvp: 6,
  nameMax: 80,
  emailMax: 200,
  hostNameMin: 2,
  hostNameMax: 80,
  bioMax: 2000,
  introMin: 20,          // an introduction to the Conscious team: a sentence at least
  introMax: 2000,        // sanctuary_hosts_intro_check (20261130000000)
  taglineMax: 120,       // an organiser's page (20261126100000)
  placeNameMax: 120,
  placeAddressMax: 200,
  galleryMax: 12,
  linkMax: 300,
  hostPhoneMax: 20,
  codeResendSeconds: 60, // Supabase's default gap between two sign-in emails to one address
  seriesMaxMonths: 3,    // a repeating class: its last date up to this many months after its first (more can be added later)
  videoUrlMax: 300,      // sanctuary_offerings_video_url_check
  eventPhotosMax: 8,     // an event's photos: the cover + 7 (sanctuary_offerings_gallery_check, 20261201000000)
  reviewNudgeDays: 3,    // a draft this close to its date is nudged to go for review — when to nudge, never shown as a rule
  // price options (POS 20261218000000, sanctuary_price_options_ok): one price, or 2–8 of these,
  // each a name, a price from ₹1 and how many of a booking's places it counts as (1 to seatsPerRsvp)
  priceOptionsMax: 8,
  priceOptionLabelMax: 40,
};

// Weekdays as JavaScript numbers them (0 = Sunday), listed Monday first.
export const WEEKDAYS = [
  { value: 1, short: 'Mon', name: 'Monday' },
  { value: 2, short: 'Tue', name: 'Tuesday' },
  { value: 3, short: 'Wed', name: 'Wednesday' },
  { value: 4, short: 'Thu', name: 'Thursday' },
  { value: 5, short: 'Fri', name: 'Friday' },
  { value: 6, short: 'Sat', name: 'Saturday' },
  { value: 0, short: 'Sun', name: 'Sunday' },
];

export const DEFAULT_LOCATION = 'Conscious Sanctuary, Auroville Road';
export const IMAGE_BUCKET = 'sanctuary-images';
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/**
 * An event's photos all have one shape, 4:5 (a portrait post), and fill it on
 * the card and the event's page. The editor's framing tool cuts each one to it
 * and saves at most this size (never larger than the part of the photo chosen).
 */
export const EVENT_PHOTO = { width: 1080, height: 1350 };
/** A photo picked for framing may be bigger than an upload: what's saved is the framed, smaller one. */
export const PHOTO_PICK_MAX_BYTES = 20 * 1024 * 1024;

// A gathering's video: a link (YouTube / Vimeo / Instagram — parseVideoLink) or
// a clip in this bucket. Twin of 20261125000000_sanctuary_video.sql (bucket
// limit and mime list); 50 MB is also Supabase's per-file upload ceiling.
export const VIDEO_BUCKET = 'sanctuary-videos';
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

// The exact messages sanctuary_rsvp() raises (SQLSTATE P0001), and what a
// visitor reads for each. Anything else is a network or server failure.
export const RSVP_ERROR_COPY = {
  invalid: 'Please check your name, phone number and number of places.',
  not_found: 'This gathering is no longer on the calendar.',
  closed: 'Reservations for this one have closed.',
  too_many: 'This number already holds several reservations today. Message us if you need more.',
  already_booked: 'This phone number already has a place reserved for this one.',
  full: 'Not enough places left. Try fewer, or message us to join the waitlist.',
  payment_required: 'This one is now paid online. Reload the page to reserve and pay.',
  // every reservation carries an email (owner's decision, 2026-12-14): confirmation and any changes go there
  email_required: 'Please add your email, so we can send your confirmation.',
  // the event's price options changed while the page was open (or it gained some)
  prices_changed: 'The prices for this one have just changed. Reload the page to see them.',
};

/**
 * What an organiser reads when the database refuses one of their changes
 * (hostErrorMessage in utils/sanctuary.js). The words are the messages the
 * POS migration's guards raise: a cancelled event is final, a live one can
 * only be cancelled, nothing is cancelled once it has started, a cancelled
 * place stays cancelled, and the price holds once anyone has a place.
 */
export const HOST_ERROR_COPY = {
  cancelled_final: 'This event was cancelled, so it can’t change. Use Publish again to run it again.',
  published_only_cancel: 'A live event can only be cancelled, not taken back.',
  started: 'It has already started, so it can’t be cancelled here. Message us on WhatsApp.',
  started_time: 'It has already started, so its date and time can’t change now.',
  time_passed: 'That time has already passed. Choose a time still to come.',
  place_final: 'A cancelled place can’t be restored.',
  price_locked: 'Guests have booked at this price, so it can’t change. To change it, cancel and publish again.',
  // the database's check on price options (POS 20261218000000), should the form's own ever be passed
  sanctuary_offerings_price_options_ok: 'Check the prices: each needs its own name, a price from ₹1, and from 1 to 6 places.',
};

// What a host reads when email sign-in refuses — keyed by authErrorKind().
export const HOST_AUTH_COPY = {
  not_open: 'Host sign-in opens very soon. Until then, message us on WhatsApp and we’ll set you up.',
  slow_down: 'We sent you a code a moment ago. Use that one, or wait a minute and ask for a new one.',
  bad_code: 'That code didn’t work. It may have expired. Use the newest email, or send a new code.',
  bad_email: 'That email doesn’t look right.',
  other: 'We couldn’t sign you in just now. Please try again.',
};
