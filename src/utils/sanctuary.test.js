import {
  organiserPhoneError, phoneRefused,
  istToIso, isoToIstParts, formatDay, formatClock, formatWhen, formatTimes, formatLongDay, formatWhenLong, whenParts, dateBlock, monthLabel, groupByMonth,
  kindLabel, filterByKind, priceLabel, seatsLabel, isFull, rsvpState, normalisePhone,
  validateRsvp, validateOffering, emptyOfferingForm, offeringToForm, duplicateForm,
  splitHostOfferings, seatsTaken, guestsBooked, rsvpErrorMessage, hostErrorMessage, movedParts, RSVP_EMAIL_NEEDED, googleCalendarUrl, isUuid, canPublish,
  cleanEmail, cleanCode, authErrorKind,
  weekdayOf, addDays, addMonths, seriesMaxUntil, datesByMonth, seriesDates, repeatLabel, weekdaysOf, validateRepeat, seriesRows, seriesSummary,
  durationMinutes, durationLabel, parseVideoLink, safeHttpsLink, elsewhere, mapsUrl, collapseSeries, groupHostSeries, istToday, shiftMonth, monthTitle, monthGrid, byDay,
  inHouse, withWhere, looksLikeSanctuary, roomWindow, roomClashes, roomTakenMessage,
  notYetPublic, profileGaps, listWords, hostEventState, hostStateCounts, seriesChange,
  eventPhotos, formPhotos, withPhotos, movePhoto, coverPhoto, hasCover, COVER_NEEDED,
  coverScale, clampPan, cropRect, framedSize, reviewSoon,
  searchText, eventMatches, organisersFromListings, organisersMatching,
  newOptionId, priceOptionsOf, withOptions, priceFrom, optionPlacesNote, ticketLines, ticketSeats, ticketsSummary,
} from './sanctuary';
import { OFFERING_KINDS, RSVP_ERROR_COPY, HOST_AUTH_COPY, HOST_ERROR_COPY, LIMITS } from '../constants/sanctuary';

// 7:00 am IST on Tue 10 Nov 2026 = 01:30 UTC
const SEVEN_IST = '2026-11-10T01:30:00.000Z';

describe('IST wall clock ↔ instant', () => {
  test('a wall-clock time in Auroville becomes the right instant', () => {
    expect(istToIso('2026-11-10', '07:00')).toBe(SEVEN_IST);
    expect(istToIso('2026-11-10', '23:30')).toBe('2026-11-10T18:00:00.000Z');
  });

  test('round-trips', () => {
    expect(isoToIstParts(SEVEN_IST)).toEqual({ date: '2026-11-10', time: '07:00' });
    expect(isoToIstParts('2026-11-10T18:30:00Z')).toEqual({ date: '2026-11-11', time: '00:00' });
  });

  test('refuses malformed or impossible input instead of rolling it over', () => {
    expect(istToIso('2026-02-30', '10:00')).toBeNull();
    expect(istToIso('2026-11-10', '24:00')).toBeNull();
    expect(istToIso('10/11/2026', '07:00')).toBeNull();
    expect(istToIso('', '07:00')).toBeNull();
    expect(isoToIstParts('nonsense')).toEqual({ date: '', time: '' });
  });
});

describe('labels', () => {
  test('day and clock', () => {
    expect(formatDay(SEVEN_IST)).toBe('Tue 10 Nov');
    expect(formatClock(SEVEN_IST)).toBe('7 am');
    expect(formatClock('2026-11-10T02:45:00Z')).toBe('8:15 am');
    expect(formatClock('2026-11-10T13:00:00Z')).toBe('6:30 pm');
  });

  test('one line for the time, same day and multi-day', () => {
    expect(formatWhen(SEVEN_IST, '2026-11-10T02:45:00Z')).toBe('Tue 10 Nov · 7 to 8:15 am');
    expect(formatWhen('2026-11-10T05:30:00Z', '2026-11-10T07:30:00Z')).toBe('Tue 10 Nov · 11 am to 1 pm');
    expect(formatWhen('2026-11-14T04:30:00Z', '2026-11-15T10:30:00Z')).toBe('Sat 14 Nov, 10 am to Sun 15 Nov, 4 pm');
  });

  test('formatTimes: just the time, for a list under its day', () => {
    expect(formatTimes(SEVEN_IST, '2026-11-10T02:45:00Z')).toBe('7 to 8:15 am');
    expect(formatTimes('2026-11-10T05:30:00Z', '2026-11-10T07:30:00Z')).toBe('11 am to 1 pm');
    expect(formatTimes('2026-11-14T04:30:00Z', '2026-11-15T10:30:00Z')).toBe('10 am to Sun 15 Nov, 4 pm');
    expect(formatTimes(SEVEN_IST, 'nonsense')).toBe('7 am');
    expect(formatTimes('nonsense', SEVEN_IST)).toBe('');
  });

  test('formatLongDay: the picked day in full, in IST', () => {
    expect(formatLongDay('2026-12-03T06:30:00Z')).toBe('Thursday 3 December');
    expect(formatLongDay('2026-12-03T20:00:00Z')).toBe('Friday 4 December'); // 1:30 am IST
  });

  test('formatWhenLong: the event page’s line, same day and multi-day', () => {
    expect(formatWhenLong(SEVEN_IST, '2026-11-10T02:45:00Z')).toBe('Tuesday 10 November, 7 to 8:15 am');
    expect(formatWhenLong('2026-11-10T05:30:00Z', '2026-11-10T07:30:00Z')).toBe('Tuesday 10 November, 11 am to 1 pm');
    expect(formatWhenLong('2026-12-04T05:30:00Z', '2026-12-06T14:30:00Z')).toBe('Friday 4 December, 11 am to Sunday 6 December, 8 pm');
    expect(formatWhenLong(SEVEN_IST, 'nonsense')).toBe('Tuesday 10 November, 7 am');
    expect(formatWhenLong('nonsense', SEVEN_IST)).toBe('');
  });

  test('whenParts: the event page’s When in two lines — the day, then the time and how long', () => {
    expect(whenParts(SEVEN_IST, '2026-11-10T02:45:00Z')).toEqual({ day: 'Tuesday 10 November', time: '7 to 8:15 am · 1 h 15 min' });
    expect(whenParts('2026-11-10T05:30:00Z', '2026-11-10T07:30:00Z')).toEqual({ day: 'Tuesday 10 November', time: '11 am to 1 pm · 2 hours' });
    // past midnight but under a day: still the day it starts
    expect(whenParts('2026-12-31T16:30:00Z', '2026-12-31T19:30:00Z')).toEqual({ day: 'Thursday 31 December', time: '10 pm to Fri 1 Jan, 1 am · 3 hours' });
    // over days: the days span, and when it starts and ends
    expect(whenParts('2026-12-04T05:30:00Z', '2026-12-06T14:30:00Z')).toEqual({ day: 'Friday 4 to Sunday 6 December', time: 'Starts 11 am, ends 8 pm · 3 days' });
    expect(whenParts('2026-11-30T04:30:00Z', '2026-12-02T11:30:00Z')).toEqual({ day: 'Monday 30 November to Wednesday 2 December', time: 'Starts 10 am, ends 5 pm · 3 days' });
    expect(whenParts(SEVEN_IST, 'nonsense')).toEqual({ day: 'Tuesday 10 November', time: '7 am' });
    expect(whenParts('nonsense', SEVEN_IST)).toEqual({ day: '', time: '' });
  });

  test('date tile and month heading use IST, not UTC', () => {
    // 20:00 UTC on 30 Nov is already 1 Dec in Auroville
    expect(dateBlock('2026-11-30T20:00:00Z')).toEqual({ weekday: 'Tue', day: '1', month: 'Dec' });
    expect(monthLabel('2026-11-30T20:00:00Z')).toBe('December 2026');
  });

  test('groups consecutive gatherings by month', () => {
    const g = groupByMonth([
      { id: 1, starts_at: '2026-11-10T01:30:00Z' },
      { id: 2, starts_at: '2026-11-28T01:30:00Z' },
      { id: 3, starts_at: '2026-12-02T01:30:00Z' },
    ]);
    expect(g.map((x) => [x.key, x.items.map((i) => i.id)])).toEqual([
      ['November 2026', [1, 2]],
      ['December 2026', [3]],
    ]);
  });

  test('kinds', () => {
    expect(kindLabel('class')).toBe('Class');
    expect(kindLabel('workshop', true)).toBe('Workshops');
    expect(kindLabel('retreat')).toBe('');
    expect(OFFERING_KINDS.map((k) => k.value)).toEqual(['event', 'class', 'workshop']);
    const items = [{ kind: 'event' }, { kind: 'class' }, { kind: 'class' }];
    expect(filterByKind(items, 'all')).toHaveLength(3);
    expect(filterByKind(items, 'class')).toHaveLength(2);
  });

  test('price: free unless a positive amount', () => {
    expect(priceLabel(null)).toBe('Free');
    expect(priceLabel(0)).toBe('Free');
    expect(priceLabel('0.00')).toBe('Free');
    expect(priceLabel(2500)).toBe('₹2,500');
    expect(priceLabel('1500.50')).toBe('₹1,500.5');
  });

  test('seats: NULL capacity is unlimited, never "full"', () => {
    expect(seatsLabel(null, null)).toBe('Open to all');
    expect(isFull({ capacity: null, seats_left: null })).toBe(false);
    expect(seatsLabel(0, 8)).toBe('Full');
    expect(isFull({ capacity: 8, seats_left: 0 })).toBe(true);
    expect(seatsLabel(1, 8)).toBe('Last place');
    expect(seatsLabel(3, 8)).toBe('Last 3 places');
    expect(seatsLabel(9, 12)).toBe('9 places left');
  });
});

describe('rsvpState mirrors the database', () => {
  const now = new Date('2026-11-09T00:00:00Z').getTime();
  const base = { status: 'published', starts_at: SEVEN_IST, ends_at: '2026-11-10T02:45:00Z', capacity: 12, seats_left: 4 };
  test.each([
    ['open', base],
    ['full', { ...base, seats_left: 0 }],
    ['cancelled', { ...base, status: 'cancelled' }],
    ['started', { ...base, starts_at: '2026-11-08T23:00:00Z', ends_at: '2026-11-09T02:00:00Z' }],
    ['past', { ...base, starts_at: '2026-11-01T01:30:00Z', ends_at: '2026-11-01T03:00:00Z' }],
    ['open', { ...base, capacity: null, seats_left: null }],
  ])('%s', (want, o) => expect(rsvpState(o, now)).toBe(want));
  test('missing', () => expect(rsvpState(null)).toBe('missing'));
  test('canPublish only before it starts', () => {
    expect(canPublish(base, now)).toBe(true);
    expect(canPublish({ ...base, starts_at: '2026-11-08T00:00:00Z' }, now)).toBe(false);
  });
});

describe('phone', () => {
  test('normalises like sanctuary_rsvp()', () => {
    expect(normalisePhone('98765 43210')).toBe('+919876543210');
    expect(normalisePhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalisePhone('+33 6 12 34 56 78')).toBe('+33612345678');
    // trunk 0: the same guest as 9876543210, not a different identity
    expect(normalisePhone('09876543210')).toBe('+919876543210');
    expect(normalisePhone('12345')).toBeNull();
    expect(normalisePhone('')).toBeNull();
  });
});

describe('validateRsvp', () => {
  test('a good reservation', () => {
    const { errors, value } = validateRsvp({ name: '  Meera ', phone: '9876543210', email: ' meera@example.com ', seats: '2' });
    expect(errors).toEqual({});
    expect(value).toEqual({ name: 'Meera', phone: '+919876543210', email: 'meera@example.com', seats: 2 });
  });

  test('every reservation needs an email, free or paid (the database refuses one without: email_required)', () => {
    for (const email of ['', '   ', undefined, null]) {
      expect(validateRsvp({ name: 'Meera', phone: '9876543210', email, seats: 1 }).errors).toEqual({ email: RSVP_EMAIL_NEEDED });
    }
    expect(RSVP_EMAIL_NEEDED).toBe('Your email, so we can send your confirmation and any changes.');
    expect(validateRsvp({ name: 'Meera', phone: '9876543210', email: 'meera', seats: 1 }).errors.email).toBe('That email doesn’t look right.');
  });

  test('names each problem', () => {
    const { errors } = validateRsvp({ name: ' ', phone: '123', email: 'nope', seats: 0 });
    expect(Object.keys(errors).sort()).toEqual(['email', 'name', 'phone', 'seats']);
  });

  test('seats capped by what is left and by the per-booking limit', () => {
    expect(validateRsvp({ name: 'A', phone: '9876543210', seats: 3 }, 2).errors.seats).toBe('Between 1 and 2 places.');
    expect(validateRsvp({ name: 'A', phone: '9876543210', seats: 7 }, null).errors.seats).toBe('Between 1 and 6 places.');
  });
});

describe('validateOffering', () => {
  const good = {
    ...emptyOfferingForm(), kind: 'class', title: 'Morning Hatha', startDate: '2026-11-10',
    startTime: '07:00', endTime: '08:15', capacity: '12', price: '',
  };

  test('builds the row in DB column names', () => {
    const { errors, value } = validateOffering(good);
    expect(errors).toEqual({});
    expect(value).toEqual({
      kind: 'class', title: 'Morning Hatha', description: null,
      starts_at: SEVEN_IST, ends_at: '2026-11-10T02:45:00.000Z',
      at_sanctuary: true, location: 'Conscious Sanctuary, Auroville Road', price_inr: null, price_options: null, capacity: 12, image_path: null, gallery_paths: [],
      video_url: null, video_path: null,
    });
  });

  test('a cover photo: only asked for when it goes to review or is already there — a draft saves without', () => {
    expect(validateOffering(good).errors.photos).toBeUndefined();
    expect(validateOffering(good, { needCover: true }).errors).toEqual({ photos: COVER_NEEDED });
    const withCover = { ...good, imagePaths: ['u/1.jpg'] };
    expect(validateOffering(withCover, { needCover: true }).errors).toEqual({});
    expect(validateOffering(withCover, { needCover: true }).value.image_path).toBe('u/1.jpg');
  });

  test('hasCover: the first of its photos — the cover, or (a row from before) the first of the rest', () => {
    expect(hasCover({ image_path: 'u/1.jpg' })).toBe(true);
    expect(hasCover({ image_path: null, gallery_paths: ['u/2.jpg'] })).toBe(true);
    expect(hasCover({ image_path: null, gallery_paths: [] })).toBe(false);
    expect(hasCover({ image_path: '  ' })).toBe(false);
  });

  test('outside the Sanctuary it needs a place — and not the Sanctuary typed in', () => {
    const out = { ...good, where: 'outside' };
    expect(validateOffering(out).errors.location).toBe('Write where it happens, so people can find it.');
    expect(validateOffering({ ...out, location: 'conscious  sanctuary, auroville rd' }).errors.location).toMatch(/Choose “At Conscious Sanctuary”/);
    const { errors, value } = validateOffering({ ...out, location: ' The Clay House, Auroville ' });
    expect(errors).toEqual({});
    expect(value).toMatchObject({ at_sanctuary: false, location: 'The Clay House, Auroville' });
    // at the Sanctuary, whatever was typed for "outside" is left behind
    expect(validateOffering({ ...good, location: 'The Clay House' }).value).toMatchObject({ at_sanctuary: true, location: 'Conscious Sanctuary, Auroville Road' });
  });

  test('a multi-day workshop uses its end date', () => {
    const { value, errors } = validateOffering({ ...good, endDate: '2026-11-11', endTime: '16:00' });
    expect(errors).toEqual({});
    expect(value.ends_at).toBe('2026-11-11T10:30:00.000Z');
  });

  test('refuses an end before the start, and anything over 14 days', () => {
    expect(validateOffering({ ...good, endTime: '06:00' }).errors.end).toBe('It has to end after it starts.');
    expect(validateOffering({ ...good, endDate: '2026-11-30' }).errors.end).toBe('Up to 14 days at most.');
  });

  test('price and capacity', () => {
    expect(validateOffering({ ...good, price: '0' }).value.price_inr).toBeNull();
    expect(validateOffering({ ...good, price: '1500' }).value.price_inr).toBe(1500);
    expect(validateOffering({ ...good, price: '-1' }).errors.price).toBeTruthy();
    expect(validateOffering({ ...good, price: '10.005' }).errors.price).toBeTruthy();
    expect(validateOffering({ ...good, capacity: '' }).value.capacity).toBeNull();
    expect(validateOffering({ ...good, capacity: '2.5' }).errors.capacity).toBeTruthy();
    expect(validateOffering({ ...good, capacity: '0' }).errors.capacity).toBeTruthy();
  });

  test('a missing date is one error, not two', () => {
    expect(validateOffering({ ...good, startDate: '' }).errors).toEqual({ start: 'Pick a date and start time.' });
    expect(validateOffering({ ...good, startDate: '', endTime: '' }).errors.end).toBe('Pick an end time.');
    expect(validateOffering({ ...good, endTime: '' }).errors.end).toBe('Pick an end time.');
  });

  test('kind and title', () => {
    expect(validateOffering({ ...good, kind: 'retreat' }).errors.kind).toBeTruthy();
    expect(validateOffering({ ...good, title: 'Yo' }).errors.title).toBeTruthy();
  });
});

describe('reviewSoon — how close a not-yet-sent event is, in Auroville days', () => {
  const NOON = Date.parse('2026-12-01T06:30:00Z'); // 12 noon IST, Tue 1 Dec
  test('today, tomorrow, a few days — and nothing further off, or once it has started', () => {
    expect(reviewSoon('2026-12-01T12:30:00Z', NOON)).toBe('today'); // 6 pm
    expect(reviewSoon('2026-12-02T03:30:00Z', NOON)).toBe('tomorrow');
    expect(reviewSoon('2026-12-04T03:30:00Z', NOON)).toBe('in 3 days');
    expect(reviewSoon('2026-12-05T03:30:00Z', NOON)).toBeNull(); // 4 days: no nudge
    expect(reviewSoon('2026-12-01T05:30:00Z', NOON)).toBeNull(); // started an hour ago
    expect(reviewSoon('nonsense', NOON)).toBeNull();
  });
  test('days are Auroville days, not UTC ones', () => {
    // 11:30 pm IST on 1 Dec; 12:30 am IST on 2 Dec is the same UTC day but tomorrow here
    expect(reviewSoon('2026-12-01T19:00:00Z', Date.parse('2026-12-01T18:00:00Z'))).toBe('tomorrow');
  });
});

describe('durationLabel', () => {
  test('minutes, hours, hours and minutes', () => {
    expect(durationLabel(SEVEN_IST, '2026-11-10T02:15:00.000Z')).toBe('45 min');
    expect(durationLabel(SEVEN_IST, '2026-11-10T02:30:00.000Z')).toBe('1 hour');
    expect(durationLabel(SEVEN_IST, '2026-11-10T03:30:00.000Z')).toBe('2 hours');
    expect(durationLabel(SEVEN_IST, '2026-11-10T02:45:00.000Z')).toBe('1 h 15 min');
  });

  test('an overnight evening is still hours; a day or more counts IST days', () => {
    // 8 pm Tue → 2 am Wed IST
    expect(durationLabel('2026-11-10T14:30:00.000Z', '2026-11-10T20:30:00.000Z')).toBe('6 hours');
    // 10 am Sat → 4 pm Sun IST
    expect(durationLabel('2026-11-14T04:30:00.000Z', '2026-11-15T10:30:00.000Z')).toBe('2 days');
  });

  test('blank unless it ends after it starts', () => {
    expect(durationLabel(SEVEN_IST, SEVEN_IST)).toBe('');
    expect(durationLabel(SEVEN_IST, '2026-11-10T01:00:00.000Z')).toBe('');
    expect(durationLabel(null, SEVEN_IST)).toBe('');
    expect(durationLabel(SEVEN_IST, null)).toBe('');
  });
});

describe('parseVideoLink', () => {
  const yt = (url) => parseVideoLink(url) && [parseVideoLink(url).id, parseVideoLink(url).url];

  test('YouTube in every shape people paste', () => {
    const watch = ['dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'];
    expect(yt('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toEqual(watch);
    expect(yt('youtube.com/watch?v=dQw4w9WgXcQ')).toEqual(watch);
    expect(yt('https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ')).toEqual(watch);
    expect(yt('https://youtu.be/dQw4w9WgXcQ?si=abc')).toEqual(watch);
    expect(yt('https://www.youtube.com/embed/dQw4w9WgXcQ')).toEqual(watch);
    expect(yt('https://www.youtube.com/live/dQw4w9WgXcQ?feature=shared')).toEqual(watch);
    const s = parseVideoLink('https://youtube.com/shorts/dQw4w9WgXcQ?feature=share');
    expect([s.url, s.vertical]).toEqual(['https://www.youtube.com/shorts/dQw4w9WgXcQ', true]);
    expect(parseVideoLink('https://youtu.be/dQw4w9WgXcQ').embed).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1');
  });

  test('Vimeo, public and unlisted', () => {
    expect(parseVideoLink('https://vimeo.com/76979871')).toMatchObject({ provider: 'vimeo', url: 'https://vimeo.com/76979871', embed: 'https://player.vimeo.com/video/76979871?dnt=1' });
    expect(parseVideoLink('https://vimeo.com/channels/staffpicks/76979871').url).toBe('https://vimeo.com/76979871');
    expect(parseVideoLink('https://vimeo.com/76979871/a1b2c3d4e5').embed).toBe('https://player.vimeo.com/video/76979871?dnt=1&h=a1b2c3d4e5');
    expect(parseVideoLink('https://player.vimeo.com/video/76979871?h=a1b2c3d4e5').url).toBe('https://vimeo.com/76979871/a1b2c3d4e5');
  });

  test('Instagram reels and posts', () => {
    expect(parseVideoLink('https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=xyz')).toMatchObject({
      provider: 'instagram', url: 'https://www.instagram.com/reel/C1a2B3c4D5e/', embed: 'https://www.instagram.com/reel/C1a2B3c4D5e/embed/', vertical: true,
    });
    expect(parseVideoLink('instagram.com/reels/C1a2B3c4D5e').url).toBe('https://www.instagram.com/reel/C1a2B3c4D5e/');
    expect(parseVideoLink('https://www.instagram.com/meera.yoga/reel/C1a2B3c4D5e/').id).toBe('C1a2B3c4D5e');
    expect(parseVideoLink('https://www.instagram.com/p/C1a2B3c4D5e/').embed).toBe('https://www.instagram.com/p/C1a2B3c4D5e/embed/');
  });

  test('anything else is not a video we can show', () => {
    ['', '   ', 'hello', 'https://example.com/video.mp4', 'javascript:alert(1)', 'https://youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ"onload="x', 'https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://www.instagram.com/meera.yoga/', 'https://vimeo.com/about',
      'ftp://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ <script>',
    ].forEach((bad) => expect(parseVideoLink(bad)).toBeNull());
  });
});

describe('where it is', () => {
  test('the Sanctuary itself reads as no extra place', () => {
    expect(elsewhere('Conscious Sanctuary, Auroville Road')).toBe('');
    expect(elsewhere('  conscious sanctuary, auroville road ')).toBe('');
    expect(elsewhere('')).toBe('');
    expect(elsewhere('Pitanga, Auroville')).toBe('Pitanga, Auroville');
  });
  test('maps link', () => {
    expect(mapsUrl('Pitanga, Auroville')).toBe('https://www.google.com/maps/search/?api=1&query=Pitanga%2C%20Auroville');
  });
});

describe('safeHttpsLink', () => {
  test('https addresses pass, trimmed', () => {
    expect(safeHttpsLink(' https://insider.in/pottery ')).toBe('https://insider.in/pottery');
    expect(safeHttpsLink('https://www.instagram.com/p/x/')).toBe('https://www.instagram.com/p/x/');
  });
  test('anything else is no link', () => {
    [null, undefined, '', 'http://x.com', 'javascript:alert(1)', 'https://x.com/"onmouseover', 'https://local host', 'https://nodot', 'insider.in']
      .forEach((bad) => expect(safeHttpsLink(bad)).toBeNull());
  });
});

describe('the video in validateOffering', () => {
  const good = {
    ...emptyOfferingForm(), kind: 'class', title: 'Morning Hatha', startDate: '2026-11-10', startTime: '07:00', endTime: '08:15',
  };

  test('a pasted link is stored in its canonical form', () => {
    const { errors, value } = validateOffering({ ...good, videoUrl: ' youtu.be/dQw4w9WgXcQ ' });
    expect(errors).toEqual({});
    expect([value.video_url, value.video_path]).toEqual(['https://www.youtube.com/watch?v=dQw4w9WgXcQ', null]);
  });

  test('a link we cannot show is an error', () => {
    expect(validateOffering({ ...good, videoUrl: 'https://example.com/v' }).errors.video).toBeTruthy();
  });

  test('the open tab decides: an upload wins on the upload tab, a link on the link tab', () => {
    const both = { ...good, videoUrl: 'https://youtu.be/dQw4w9WgXcQ', videoPath: 'u/v.mp4' };
    const up = validateOffering({ ...both, videoMode: 'upload' }).value;
    const link = validateOffering({ ...both, videoMode: 'link' }).value;
    expect([up.video_url, up.video_path]).toEqual([null, 'u/v.mp4']);
    expect([link.video_url, link.video_path]).toEqual(['https://www.youtube.com/watch?v=dQw4w9WgXcQ', null]);
  });

  test('a bad link left behind on the link tab does not block an upload', () => {
    expect(validateOffering({ ...good, videoMode: 'upload', videoUrl: 'nonsense', videoPath: 'u/v.mp4' }).errors).toEqual({});
  });
});

describe('forms from saved rows', () => {
  const row = {
    kind: 'workshop', title: 'Clay', description: 'Hands in the earth', starts_at: '2026-11-14T04:30:00Z',
    ends_at: '2026-11-14T10:30:00Z', location: 'The shala', price_inr: '2500.00', capacity: 8, image_path: 'u/1.jpg',
  };

  test('offeringToForm reads IST and leaves endDate blank for a same-day one', () => {
    expect(offeringToForm(row)).toEqual({
      kind: 'workshop', title: 'Clay', description: 'Hands in the earth', startDate: '2026-11-14', startTime: '10:00',
      endDate: '', endTime: '16:00', where: 'outside', location: 'The shala', price: '2500', capacity: '8', imagePaths: ['u/1.jpg'],
      videoMode: 'link', videoUrl: '', videoPath: null, priceOptions: [],
    });
  });

  test('in or out of the Sanctuary: the flag when there is one, else the place', () => {
    expect(offeringToForm({ ...row, at_sanctuary: true, location: 'Conscious Sanctuary, Auroville Road' })).toMatchObject({ where: 'sanctuary', location: '' });
    expect(offeringToForm({ ...row, at_sanctuary: false })).toMatchObject({ where: 'outside', location: 'The shala' });
    expect(inHouse({ location: 'Conscious Sanctuary, Auroville Road' })).toBe(true);
    expect(inHouse({ location: 'The shala' })).toBe(false);
    expect(inHouse({ location: 'The shala', at_sanctuary: true })).toBe(true);
    expect(looksLikeSanctuary('At CONSCIOUS SANCTUARY')).toBe(true);
    expect(looksLikeSanctuary('Conscious Café kitchen')).toBe(false);
  });

  test('a draft kept from before "where" existed opens the right way', () => {
    expect(withWhere({ title: 'x', location: 'Conscious Sanctuary, Auroville Road' })).toMatchObject({ where: 'sanctuary', location: '' });
    expect(withWhere({ title: 'x', location: 'The shala' })).toMatchObject({ where: 'outside', location: 'The shala' });
    const f = { where: 'outside', location: 'Pitanga' };
    expect(withWhere(f)).toBe(f);
  });

  test('a saved upload opens on the upload tab, a saved link on the link tab', () => {
    expect(offeringToForm({ ...row, video_path: 'u/v.mp4' })).toMatchObject({ videoMode: 'upload', videoPath: 'u/v.mp4', videoUrl: '' });
    expect(offeringToForm({ ...row, video_url: 'https://vimeo.com/76979871' })).toMatchObject({ videoMode: 'link', videoUrl: 'https://vimeo.com/76979871' });
  });

  test('duplicateForm is the same gathering a week later', () => {
    const f = duplicateForm(row);
    expect([f.startDate, f.startTime, f.endTime, f.title]).toEqual(['2026-11-21', '10:00', '16:00', 'Clay']);
    expect(validateOffering(f).errors).toEqual({});
  });
});

describe('host dashboard', () => {
  const now = new Date('2026-11-09T00:00:00Z').getTime();
  test('splits drafts, upcoming and past', () => {
    const rows = [
      { id: 'a', status: 'published', starts_at: '2026-11-20T01:30:00Z', ends_at: '2026-11-20T03:00:00Z' },
      { id: 'b', status: 'draft', starts_at: '2026-11-25T01:30:00Z', ends_at: '2026-11-25T03:00:00Z' },
      { id: 'c', status: 'published', starts_at: '2026-11-01T01:30:00Z', ends_at: '2026-11-01T03:00:00Z' },
      { id: 'd', status: 'cancelled', starts_at: '2026-11-12T01:30:00Z', ends_at: '2026-11-12T03:00:00Z' },
      { id: 'e', status: 'published', starts_at: '2026-10-01T01:30:00Z', ends_at: '2026-10-01T03:00:00Z' },
    ];
    const s = splitHostOfferings(rows, now);
    expect(s.upcoming.map((o) => o.id)).toEqual(['d', 'a']);
    expect(s.drafts.map((o) => o.id)).toEqual(['b']);

    expect(s.past.map((o) => o.id)).toEqual(['c', 'e']);
  });

  test('an event waiting for review sits with the drafts, never with what is live', () => {
    const rows = [
      { id: 'r', status: 'in_review', starts_at: '2026-11-21T01:30:00Z', ends_at: '2026-11-21T03:00:00Z' },
      { id: 'd', status: 'draft', starts_at: '2026-11-22T01:30:00Z', ends_at: '2026-11-22T03:00:00Z' },
      { id: 'p', status: 'published', starts_at: '2026-11-23T01:30:00Z', ends_at: '2026-11-23T03:00:00Z' },
    ];
    const s = splitHostOfferings(rows, new Date('2026-11-09T00:00:00Z').getTime());
    expect([s.drafts.map((o) => o.id), s.upcoming.map((o) => o.id)]).toEqual([['r', 'd'], ['p']]);
  });

  test('seatsTaken counts confirmed seats only', () => {
    expect(seatsTaken([
      { offering_id: 'a', seats: 2, status: 'confirmed' },
      { offering_id: 'a', seats: 1, status: 'cancelled' },
      { offering_id: 'a', seats: 3, status: 'confirmed' },
      { offering_id: 'b', seats: 1, status: 'confirmed' },
    ])).toEqual({ a: 5, b: 1 });
  });
});

describe('an organiser looking at their own profile', () => {
  const now = new Date('2026-11-09T00:00:00Z').getTime();
  const at = (day) => ({ starts_at: `2026-11-${day}T01:30:00Z`, ends_at: `2026-11-${day}T03:00:00Z` });
  test('notYetPublic counts what visitors can’t see yet — a weekly class once, nothing already over', () => {
    expect(notYetPublic([
      { id: 'r1', status: 'in_review', series_id: 's', ...at(20) },
      { id: 'r2', status: 'in_review', series_id: 's', ...at(27) },
      { id: 'r3', status: 'in_review', ...at(21) },
      { id: 'd1', status: 'draft', ...at(22) },
      { id: 'old', status: 'draft', starts_at: '2026-11-01T01:30:00Z', ends_at: '2026-11-01T03:00:00Z' },
      { id: 'p', status: 'published', ...at(23) },
    ], now)).toEqual({ inReview: 2, drafts: 1 });
    expect(notYetPublic([], now)).toEqual({ inReview: 0, drafts: 0 });
  });

  test('profileGaps names what is still empty; a blank bio counts as empty', () => {
    expect(profileGaps({ avatar_path: null, bio: '  ', cover_path: null })).toEqual(['a profile photo', 'a few lines about your work', 'a cover photo']);
    expect(profileGaps({ avatar_path: 'u/a.jpg', bio: 'Potter.', cover_path: 'u/c.jpg' })).toEqual([]);
    expect(profileGaps(null)).toEqual([]);
  });

  test('listWords', () => {
    expect(listWords([])).toBe('');
    expect(listWords(['a'])).toBe('a');
    expect(listWords(['a', 'b'])).toBe('a and b');
    expect(listWords(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('misc', () => {
  test('every database refusal has visitor copy', () => {
    for (const key of ['invalid', 'not_found', 'closed', 'too_many', 'already_booked', 'full', 'email_required']) {
      expect(rsvpErrorMessage({ message: key })).toBe(RSVP_ERROR_COPY[key]);
    }
    expect(rsvpErrorMessage({ message: 'email_required' })).toBe('Please add your email, so we can send your confirmation.');
    expect(rsvpErrorMessage(new Error('Failed to fetch'))).toMatch(/try again/);
    expect(rsvpErrorMessage(null)).toMatch(/try again/);
  });

  test('google calendar link carries UTC stamps', () => {
    const url = googleCalendarUrl(
      { title: 'Morning Hatha', starts_at: SEVEN_IST, ends_at: '2026-11-10T02:45:00Z', host_name: 'Asha', location: 'The shala' },
      'https://consciouscafe.in/sanctuary/x'
    );
    expect(url).toContain('dates=20261110T013000Z%2F20261110T024500Z');
    expect(url).toContain('text=Morning+Hatha');
  });

  test('isUuid', () => {
    expect(isUuid('6f1c2a9e-3b7d-4e2a-9c1f-0a5b8d7e6f40')).toBe(true);
    expect(isUuid('../etc')).toBe(false);
  });
});

describe('host sign-in by email code', () => {
  test('cleanEmail trims, lower-cases, refuses junk', () => {
    expect(cleanEmail('  Asha.Rao@Example.com ')).toBe('asha.rao@example.com');
    expect(cleanEmail('asha@example')).toBeNull();
    expect(cleanEmail('asha example.com')).toBeNull();
    expect(cleanEmail('')).toBeNull();
    expect(cleanEmail(`${'a'.repeat(200)}@x.in`)).toBeNull();
  });

  test('cleanCode accepts the code however it was pasted', () => {
    expect(cleanCode('123456')).toBe('123456');
    expect(cleanCode(' 123 456 ')).toBe('123456');
    expect(cleanCode('123-456')).toBe('123456');
    expect(cleanCode('12345')).toBeNull();
    expect(cleanCode('12345a')).toBeNull();
  });

  test('authErrorKind reads both GoTrue error shapes', () => {
    // new API: { code, message }; old: { error_code, msg } — supabase-js puts either in .code
    expect(authErrorKind({ status: 422, code: 'signup_disabled', message: 'Signups not allowed for this instance' })).toBe('not_open');
    expect(authErrorKind({ status: 422, code: 'otp_disabled', message: 'Signups not allowed for otp' })).toBe('not_open');
    expect(authErrorKind({ status: 400, code: 'email_provider_disabled', message: 'Email logins are disabled' })).toBe('not_open');
    expect(authErrorKind({ status: 400, code: 'email_address_not_authorized', message: 'Email address not authorized' })).toBe('not_open');
    expect(authErrorKind({ status: 429, code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 41 seconds.' })).toBe('slow_down');
    expect(authErrorKind({ status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' })).toBe('bad_code');
    expect(authErrorKind({ status: 400, code: 'email_address_invalid', message: 'Email address "x@y" is invalid' })).toBe('bad_email');
    expect(authErrorKind({ status: 0, message: 'Failed to fetch' })).toBe('other');
    expect(authErrorKind(null)).toBeNull();
  });

  test('every kind has copy', () => {
    for (const k of ['not_open', 'slow_down', 'bad_code', 'bad_email', 'other']) expect(HOST_AUTH_COPY[k]).toBeTruthy();
  });
});

describe('weekly series', () => {
  test('calendar-date maths ignores timezones', () => {
    expect(weekdayOf('2026-11-10')).toBe(2); // a Tuesday
    expect(weekdayOf('nope')).toBeNull();
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // across a DST change elsewhere
  });

  test('seriesDates picks the chosen weekdays, both ends included', () => {
    expect(seriesDates('2026-11-10', '2026-11-24', [2])).toEqual(['2026-11-10', '2026-11-17', '2026-11-24']);
    expect(seriesDates('2026-11-10', '2026-11-19', [2, 4])).toEqual(['2026-11-10', '2026-11-12', '2026-11-17', '2026-11-19']);
    expect(seriesDates('2026-11-10', '2026-11-09', [2])).toEqual([]);
    expect(seriesDates('2026-11-10', '2026-11-24', [])).toEqual([]);
  });

  test('repeatLabel reads naturally, Monday first', () => {
    expect(repeatLabel([2])).toBe('Every Tue');
    expect(repeatLabel([4, 2])).toBe('Every Tue & Thu');
    expect(repeatLabel([1, 3, 5])).toBe('Every Mon, Wed & Fri');
    expect(repeatLabel([1], { long: true })).toBe('Every Monday');
    expect(repeatLabel([4, 2], { long: true })).toBe('Every Tuesday & Thursday');
    expect(repeatLabel([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
  });

  test('weekdaysOf reads the IST day, not the UTC one', () => {
    // 05:00 IST Wed = 23:30 UTC Tue
    expect(weekdaysOf([{ starts_at: '2026-11-10T23:30:00Z' }])).toEqual([3]);
  });

  const base = { repeat: 'weekly', startDate: '2026-11-10', weekdays: [2], untilDate: '2026-12-29' };
  test('validateRepeat: once, weekly, and the limits', () => {
    expect(validateRepeat({ repeat: 'once', startDate: '2026-11-10' })).toEqual({ errors: {}, dates: ['2026-11-10'] });
    expect(validateRepeat(base).dates).toHaveLength(8);
    expect(validateRepeat({ ...base, weekdays: [] }).errors.repeat).toMatch(/at least one day/);
    expect(validateRepeat({ ...base, untilDate: '' }).errors.repeat).toMatch(/last date/);
    expect(validateRepeat({ ...base, untilDate: '2026-11-01' }).errors.repeat).toMatch(/after the first/);
    expect(validateRepeat({ ...base, untilDate: '2026-11-12' }).errors.repeat).toMatch(/only one date/);
    // one rule, in time: up to 3 months after the first date, however many days
    expect(validateRepeat({ ...base, untilDate: '2027-02-10' }).errors).toEqual({});
    expect(validateRepeat({ ...base, untilDate: '2027-02-11' }).errors.repeat).toMatch(/^Up to 3 months ahead at a time\. .* add more dates later\.$/);
    const daily = validateRepeat({ ...base, weekdays: [1, 2, 3, 4, 5, 6, 0], untilDate: '2027-02-10' });
    expect(daily.errors).toEqual({});
    expect(daily.dates).toHaveLength(93);
    // a class already set further out keeps its last date: the limit never takes dates off
    expect(validateRepeat({ ...base, untilDate: '2027-05-04' }, { min: 1, maxUntil: '2027-05-04' }).errors).toEqual({});
  });

  test('addMonths keeps the day, or a short month’s last one', () => {
    expect(addMonths('2026-11-10', 3)).toBe('2027-02-10');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29');
    expect(addMonths('2026-12-31', 1)).toBe('2027-01-31');
    expect(addMonths('nope', 3)).toBe('');
    expect(seriesMaxUntil('2026-11-10')).toBe('2027-02-10');
  });

  test('datesByMonth: each month once, its days under it', () => {
    expect(datesByMonth(['2026-11-24', '2026-12-01', '2026-12-08', '2027-01-05'])).toEqual([
      { month: 'November 2026', days: [{ date: '2026-11-24', label: 'Tue 24' }] },
      { month: 'December 2026', days: [{ date: '2026-12-01', label: 'Tue 1' }, { date: '2026-12-08', label: 'Tue 8' }] },
      { month: 'January 2027', days: [{ date: '2027-01-05', label: 'Tue 5' }] },
    ]);
    expect(datesByMonth([])).toEqual([]);
  });

  test('seriesRows: same IST times on every date; a multi-day span is kept', () => {
    const form = { startDate: '2026-11-10', startTime: '07:00', endDate: '', endTime: '08:15' };
    const rows = seriesRows(form, { title: 'Hatha', starts_at: 'x', ends_at: 'y' }, ['2026-11-10', '2026-11-17'], 'S1');
    expect(rows).toEqual([
      { title: 'Hatha', series_id: 'S1', starts_at: '2026-11-10T01:30:00.000Z', ends_at: '2026-11-10T02:45:00.000Z' },
      { title: 'Hatha', series_id: 'S1', starts_at: '2026-11-17T01:30:00.000Z', ends_at: '2026-11-17T02:45:00.000Z' },
    ]);
    const weekend = seriesRows({ startDate: '2026-11-14', startTime: '10:00', endDate: '2026-11-15', endTime: '17:00' }, {}, ['2026-11-21'], 'S2');
    expect(weekend[0].ends_at).toBe('2026-11-22T11:30:00.000Z');
  });

  test('seriesSummary and durationMinutes', () => {
    expect(seriesSummary(['2026-11-10', '2026-11-17', '2026-12-29'])).toBe('3 dates · Tue 10 Nov → Tue 29 Dec');
    expect(durationMinutes({ starts_at: '2026-11-10T01:30:00Z', ends_at: '2026-11-10T02:45:00Z' })).toBe(75);
  });

  test('collapseSeries keeps one entry per series, in date order', () => {
    const items = [
      { id: 'a', series_id: 'S', starts_at: '2026-11-10T01:30:00Z' },
      { id: 'b', series_id: null, starts_at: '2026-11-11T12:00:00Z' },
      { id: 'c', series_id: 'S', starts_at: '2026-11-12T01:30:00Z' },
      { id: 'd', series_id: 'S', starts_at: '2026-11-17T01:30:00Z' },
    ];
    const out = collapseSeries(items);
    expect(out.map((o) => o.id)).toEqual(['a', 'b']);
    expect(out[0].more).toBe(2);
    expect(out[0].repeat).toBe('Every Tue & Thu');
  });

  test('groupHostSeries groups a series where it first appears; a lone date stays a row', () => {
    const rows = [
      { id: 'a', series_id: 'S' }, { id: 'b', series_id: null }, { id: 'c', series_id: 'S' }, { id: 'd', series_id: 'T' },
    ];
    const g = groupHostSeries(rows);
    expect(g.map((x) => x.key)).toEqual(['S', 'b', 'd']);
    expect(g[0].series.map((o) => o.id)).toEqual(['a', 'c']);
    expect(g[2].row.id).toBe('d');
  });
});

describe('calendar view', () => {
  test('istToday is the Auroville date', () => {
    expect(istToday(Date.parse('2026-11-10T19:00:00Z'))).toBe('2026-11-11'); // 00:30 IST next day
  });

  test('month helpers', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthTitle('2026-11')).toBe('November 2026');
  });

  test('monthGrid: Monday-first weeks covering the whole month', () => {
    const g = monthGrid('2026-11'); // 1 Nov 2026 is a Sunday
    expect(g[0][0]).toEqual({ date: '2026-10-26', day: 26, inMonth: false });
    expect(g[0][6]).toEqual({ date: '2026-11-01', day: 1, inMonth: true });
    expect(g[g.length - 1].some((c) => c.date === '2026-11-30')).toBe(true);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(monthGrid('2027-02')).toHaveLength(4); // Feb 2027 starts on a Monday and ends on a Sunday
  });

  test('byDay buckets by the IST date', () => {
    const m = byDay([{ id: 'x', starts_at: '2026-11-10T19:00:00Z' }, { id: 'y', starts_at: '2026-11-11T03:00:00Z' }]);
    expect(Object.keys(m)).toEqual(['2026-11-11']);
    expect(m['2026-11-11'].map((o) => o.id)).toEqual(['x', 'y']);
  });
});

describe('one room', () => {
  // Fri 4 Dec 2026, IST: Kirtan 7–9 pm is live; a request 10–11 am waits for review
  const kirtan = { id: 'k', status: 'published', title: 'Kirtan evening', starts_at: '2026-12-04T13:30:00+00:00', ends_at: '2026-12-04T15:30:00+00:00' };
  const held = { id: 'h', status: 'in_review', title: null, starts_at: '2026-12-04T04:30:00+00:00', ends_at: '2026-12-04T05:30:00+00:00' };
  const at = (from, to) => ({ starts_at: istToIso('2026-12-04', from), ends_at: istToIso('2026-12-04', to) });

  test('roomWindow covers the IST days of every wanted time', () => {
    expect(roomWindow([at('19:00', '21:00')])).toEqual({ from: '2026-12-03T18:30:00.000Z', to: '2026-12-04T18:30:00.000Z' });
    expect(roomWindow([at('19:00', '21:00'), { starts_at: istToIso('2026-12-11', '19:00'), ends_at: istToIso('2026-12-11', '21:00') }]).to).toBe('2026-12-11T18:30:00.000Z');
    expect(roomWindow([{ starts_at: null, ends_at: null }])).toBeNull();
  });

  test('a live event takes the time; one in review only holds it', () => {
    const r = roomClashes([kirtan, held], [at('20:00', '21:30'), at('10:30', '12:00')]);
    expect(r.taken.map((c) => c.busy.id)).toEqual(['k']);
    expect(r.held.map((c) => c.busy.id)).toEqual(['h']);
  });

  test('back to back is fine, and the event being edited is not in its own way', () => {
    expect(roomClashes([kirtan], [at('17:30', '19:00'), at('21:00', '22:00')]).taken).toEqual([]);
    expect(roomClashes([kirtan], [at('19:00', '21:00')], ['k']).taken).toEqual([]);
  });

  test('the message names what is on', () => {
    expect(roomTakenMessage(kirtan)).toBe('The Sanctuary is taken then: “Kirtan evening”, Fri 4 Dec · 7 to 9 pm. Pick another time, or choose somewhere else.');
  });
});

describe('where an organiser’s event stands', () => {
  const now = new Date('2026-11-09T06:00:00Z').getTime();
  const on = (startH, endH) => ({ starts_at: new Date(now + startH * 36e5).toISOString(), ends_at: new Date(now + endH * 36e5).toISOString() });
  const ahead = on(48, 50);

  test('approved: still to come, under way, over — or cancelled', () => {
    expect(hostEventState({ status: 'published', ...ahead }, now)).toBe('live');
    expect(hostEventState({ status: 'published', ...on(-1, 1) }, now)).toBe('now');
    expect(hostEventState({ status: 'published', ...on(-3, -1) }, now)).toBe('done');
    expect(hostEventState({ status: 'cancelled', ...ahead }, now)).toBe('cancelled');
  });

  test('not live yet: a draft, waiting, or sent back — by a note, or by the review stamp alone', () => {
    expect(hostEventState({ status: 'draft', ...ahead }, now)).toBe('draft');
    expect(hostEventState({ status: 'in_review', ...ahead }, now)).toBe('in_review');
    expect(hostEventState({ status: 'draft', review_note: 'Add the address.', ...ahead }, now)).toBe('sent_back');
    expect(hostEventState({ status: 'draft', review_note: null, reviewed_at: '2026-11-08T10:00:00Z', ...ahead }, now)).toBe('sent_back');
    // sent again after a send-back: the old note stays on the row, but it's waiting again
    expect(hostEventState({ status: 'in_review', review_note: 'Add the address.', ...ahead }, now)).toBe('in_review');
  });

  test('never approved and its time has come: it can’t go live now, whatever it was', () => {
    expect(hostEventState({ status: 'in_review', ...on(-1, 1) }, now)).toBe('expired');
    expect(hostEventState({ status: 'draft', ...on(-3, -1) }, now)).toBe('expired');
    expect(hostEventState({ status: 'draft', review_note: 'Add the address.', ...on(-3, -1) }, now)).toBe('expired');
  });

  test('hostStateCounts: most urgent first; a weekly class once per state, or each date with `dates`', () => {
    const rows = [
      { id: 'a', status: 'published', series_id: 's', ...ahead },
      { id: 'b', status: 'published', series_id: 's', ...on(216, 218) },
      { id: 'c', status: 'cancelled', series_id: 's', ...on(384, 386) },
      { id: 'd', status: 'draft', review_note: 'Shorter title?', ...ahead },
      { id: 'e', status: 'in_review', ...ahead },
    ];
    expect(hostStateCounts(rows, { now })).toEqual([['sent_back', 1], ['in_review', 1], ['live', 1], ['cancelled', 1]]);
    expect(hostStateCounts(rows.slice(0, 3), { now, dates: true })).toEqual([['live', 2], ['cancelled', 1]]);
    expect(hostStateCounts([], { now })).toEqual([]);
  });
});

describe('changing a weekly class’s later dates', () => {
  const now = new Date('2026-11-09T06:00:00Z').getTime();
  // Mondays 16, 23, 30 Nov and 7 Dec, 6 pm IST
  const mon = (date, over = {}) => ({ id: date, status: 'published', starts_at: istToIso(date, '18:00'), ends_at: istToIso(date, '19:30'), ...over });
  const rows = [mon('2026-11-16'), mon('2026-11-23'), mon('2026-11-30', { status: 'cancelled' }), mon('2026-12-07', { status: 'in_review' })];
  const from = rows[1].starts_at;

  test('seriesChange: keeps what still falls on the days, adds the new days, takes off what’s past the last date', () => {
    const c = seriesChange(rows, from, ['2026-11-23', '2026-11-26', '2026-12-03'], { now });
    expect(c.keep.map((o) => o.id)).toEqual(['2026-11-23']);
    expect(c.add).toEqual(['2026-11-26', '2026-12-03']);
    expect(c.drop.map((o) => o.id)).toEqual(['2026-12-07']);
  });

  test('a cancelled week is never added back, a started date never added, and nothing moves when nothing changed', () => {
    // opened on the 16th while it's under way (6 pm IST = 12:30 UTC)
    const during = new Date('2026-11-16T13:00:00Z').getTime();
    const mondays = ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'];
    const c = seriesChange(rows, rows[0].starts_at, mondays, { now: during, startTime: '18:00', until: '2026-12-07', pattern: [1] });
    expect(c.add).toEqual([]);
    expect(c.drop).toEqual([]);
    expect(c.keep.map((o) => o.id)).toEqual(['2026-11-23', '2026-12-07']);
  });

  test('a date moved off the pattern stays when a day is added; it goes only once it’s past the last date', () => {
    const moved = [...rows, mon('2026-11-24', { id: 'moved' })]; // one week held on a Tuesday
    const plus = seriesChange(moved, from, ['2026-11-23', '2026-11-26', '2026-12-03', '2026-12-07'], { now, until: '2026-12-07', pattern: [1] });
    expect(plus.drop).toEqual([]);
    expect(plus.add).toEqual(['2026-11-26', '2026-12-03']);
    const shorter = seriesChange(moved, from, ['2026-11-23'], { now, until: '2026-11-23', pattern: [1] });
    expect(shorter.drop.map((o) => o.id)).toEqual(['moved', '2026-12-07']);
  });

  test('validateRepeat for later dates: one date is enough; none is an error, never “take everything off”', () => {
    const form = { repeat: 'weekly', startDate: '2026-11-23', weekdays: [1], untilDate: '2026-11-23' };
    expect(validateRepeat(form, { min: 1 })).toEqual({ errors: {}, dates: ['2026-11-23'] });
    expect(validateRepeat(form).errors.repeat).toBe('That gives only one date. Choose “Once”, or more days.');
    expect(validateRepeat({ ...form, weekdays: [] }, { min: 1 }).errors.repeat).toBe('Pick at least one day.');
    expect(validateRepeat({ ...form, weekdays: [2] }, { min: 1 })).toEqual({ errors: { repeat: 'None of those days fall before the last date. Pick a later one.' }, dates: [] });
    expect(seriesSummary(['2026-11-23'])).toBe('1 date · Mon 23 Nov');
  });
});

describe('an event’s photos', () => {
  test('the cover first, then the others in the organiser’s order', () => {
    expect(eventPhotos({ image_path: 'u/1.jpg', gallery_paths: ['u/2.jpg', 'u/3.jpg'] })).toEqual(['u/1.jpg', 'u/2.jpg', 'u/3.jpg']);
  });

  test('a row from before the migration has no gallery_paths: its cover alone', () => {
    expect(eventPhotos({ image_path: 'u/1.jpg' })).toEqual(['u/1.jpg']);
    expect(eventPhotos({ image_path: null })).toEqual([]);
    expect(eventPhotos({ image_path: 'u/1.jpg', gallery_paths: null })).toEqual(['u/1.jpg']);
    expect(eventPhotos(null)).toEqual([]);
  });

  test('other photos and no cover: the first of them leads; blanks and repeats are dropped', () => {
    expect(eventPhotos({ image_path: null, gallery_paths: ['u/2.jpg', 'u/3.jpg'] })).toEqual(['u/2.jpg', 'u/3.jpg']);
    expect(eventPhotos({ image_path: 'u/1.jpg', gallery_paths: ['', null, 'u/1.jpg', ' ', 'u/2.jpg'] })).toEqual(['u/1.jpg', 'u/2.jpg']);
  });

  test('never more than an event may carry', () => {
    const many = Array.from({ length: 12 }, (_, i) => `u/${i}.jpg`);
    expect(eventPhotos({ image_path: 'u/c.jpg', gallery_paths: many })).toHaveLength(LIMITS.eventPhotosMax);
  });

  test('the form keeps them in one list; saving splits it into the cover and the rest', () => {
    const form = offeringToForm({
      kind: 'event', title: 'Kirtan', starts_at: '2026-11-14T13:00:00Z', ends_at: '2026-11-14T15:00:00Z',
      location: 'Conscious Sanctuary, Auroville Road', at_sanctuary: true, image_path: 'u/1.jpg', gallery_paths: ['u/2.jpg', 'u/3.jpg'],
    });
    expect(form.imagePaths).toEqual(['u/1.jpg', 'u/2.jpg', 'u/3.jpg']);
    expect(validateOffering(form).value).toMatchObject({ image_path: 'u/1.jpg', gallery_paths: ['u/2.jpg', 'u/3.jpg'] });
    // whichever is first is the cover
    const swapped = { ...form, imagePaths: coverPhoto(form.imagePaths, 'u/3.jpg') };
    expect(validateOffering(swapped).value).toMatchObject({ image_path: 'u/3.jpg', gallery_paths: ['u/1.jpg', 'u/2.jpg'] });
    // none left: no cover, and an empty list — which clears the column
    expect(validateOffering({ ...form, imagePaths: [] }).value).toMatchObject({ image_path: null, gallery_paths: [] });
  });

  test('a duplicate carries every photo', () => {
    const o = {
      kind: 'event', title: 'Kirtan', starts_at: '2026-11-14T13:00:00Z', ends_at: '2026-11-14T15:00:00Z',
      location: 'Conscious Sanctuary, Auroville Road', at_sanctuary: true, image_path: 'u/1.jpg', gallery_paths: ['u/2.jpg'],
    };
    expect(duplicateForm(o).imagePaths).toEqual(['u/1.jpg', 'u/2.jpg']);
  });

  test('a draft kept from before an event could carry several still opens with its one photo', () => {
    const old = { ...emptyOfferingForm(), title: 'Kirtan', imagePath: 'u/1.jpg' };
    delete old.imagePaths;
    expect(formPhotos(old)).toEqual(['u/1.jpg']);
    const now = withPhotos(old);
    expect(now.imagePaths).toEqual(['u/1.jpg']);
    expect(now).not.toHaveProperty('imagePath');
    expect(withPhotos({ ...old, imagePath: null }).imagePaths).toEqual([]);
    // a form that already has the list is left as it is
    const fresh = { ...emptyOfferingForm(), imagePaths: ['u/2.jpg'] };
    expect(withPhotos(fresh)).toBe(fresh);
    // and it saves as that one photo
    expect(validateOffering({ ...old, startDate: '2026-11-10', startTime: '07:00', endTime: '08:15' }).value)
      .toMatchObject({ image_path: 'u/1.jpg', gallery_paths: [] });
  });

  test('moving a photo earlier or later, and choosing the cover', () => {
    const p = ['a', 'b', 'c'];
    expect(movePhoto(p, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(movePhoto(p, 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(movePhoto(p, 'a', -1)).toBe(p);   // already first
    expect(movePhoto(p, 'c', 1)).toBe(p);    // already last
    expect(movePhoto(p, 'x', 1)).toBe(p);
    expect(coverPhoto(p, 'c')).toEqual(['c', 'a', 'b']);
    expect(coverPhoto(p, 'x')).toBe(p);
  });
});

describe('the framing tool’s geometry: every photo cut to 4:5, always covering the frame', () => {
  const frame = { w: 400, h: 500 };
  const wide = { w: 3000, h: 2000 };   // a landscape photo
  const tall = { w: 1080, h: 1920 };   // a phone story

  test('at zoom 1 the photo just covers the frame — its short side fills it', () => {
    expect(coverScale(wide, frame)).toBe(0.25);     // 2000 × 0.25 = 500 high, 750 wide
    expect(coverScale(tall, frame)).toBeCloseTo(400 / 1080);
  });

  test('it can’t be moved past an edge: no empty band, however far it’s dragged', () => {
    // 750 wide in a 400 frame: 175 either way; no room up or down
    expect(clampPan(wide, frame, 1, 999, -40)).toEqual({ x: 175, y: 0 });
    expect(clampPan(wide, frame, 1, -999, 0)).toEqual({ x: -175, y: 0 });
    // zoomed 2×: 1500 × 1000, so 550 sideways and 250 up and down
    expect(clampPan(wide, frame, 2, 999, 999)).toEqual({ x: 550, y: 250 });
    // below 1 counts as 1
    expect(clampPan(wide, frame, 0.5, 999, 0)).toEqual({ x: 175, y: 0 });
  });

  test('the part cut out, in the photo’s own pixels: centred, moved, zoomed', () => {
    expect(cropRect(wide, frame, 1, 0, 0)).toEqual({ sx: 700, sy: 0, sw: 1600, sh: 2000 });
    // moved right by its whole room: the photo's left edge is in the frame
    expect(cropRect(wide, frame, 1, 175, 0)).toEqual({ sx: 0, sy: 0, sw: 1600, sh: 2000 });
    // zoomed 2×: half as much of it, still 4:5
    const z = cropRect(wide, frame, 2, 0, 0);
    expect(z).toEqual({ sx: 1100, sy: 500, sw: 800, sh: 1000 });
    expect(z.sw / z.sh).toBeCloseTo(4 / 5);
  });

  test('saved at 1080 × 1350 at most, and never blown up past the photo’s own pixels', () => {
    expect(framedSize({ sw: 1600, sh: 2000 })).toEqual({ width: 1080, height: 1350 });
    expect(framedSize({ sw: 720, sh: 900 })).toEqual({ width: 720, height: 900 });
  });
});

describe('search and organisers', () => {
  const ev = (id, extra = {}) => ({
    id, kind: 'class', title: 'Morning hatha yoga', description: 'Slow, steady practice.',
    location: 'Conscious Sanctuary, Auroville Road', host_id: 'h-linda', host_name: 'Linda Mercy', ...extra,
  });

  test('searchText lower-cases, drops accents and squeezes spaces', () => {
    expect(searchText('  Café   Créme ')).toBe('cafe creme');
    expect(searchText(null)).toBe('');
  });

  test('every word typed must appear somewhere: title, description, place, organiser or kind', () => {
    const o = ev('a');
    expect(eventMatches(o, '')).toBe(true);
    expect(eventMatches(o, 'YOGA')).toBe(true);
    expect(eventMatches(o, 'yoga linda')).toBe(true); // title + organiser
    expect(eventMatches(o, 'steady')).toBe(true); // description
    expect(eventMatches(o, 'auroville')).toBe(true); // place
    expect(eventMatches(o, 'class')).toBe(true); // kind
    expect(eventMatches(o, 'yoga bhuvi')).toBe(false);
    expect(eventMatches(ev('b', { title: 'Kirtan évening' }), 'evening')).toBe(true);
  });

  test('organisers behind the listings: once each, a weekly class counted once, nameless rows skipped', () => {
    const rows = [
      ev('a', { series_id: 's1', host_avatar_path: 'h-linda/me.jpg' }),
      ev('b', { series_id: 's1' }),
      ev('c', { host_id: 'h-bhuvi', host_name: 'Bhuvi' }),
      ev('d'),
      ev('e', { host_id: null, host_name: null }),
    ];
    expect(organisersFromListings(rows)).toEqual([
      { id: 'h-linda', display_name: 'Linda Mercy', avatar_path: 'h-linda/me.jpg', upcoming: 2 },
      { id: 'h-bhuvi', display_name: 'Bhuvi', avatar_path: null, upcoming: 1 },
    ]);
    expect(organisersFromListings(null)).toEqual([]);
  });

  test('a search finds organisers by name, tagline or place, or by an event of theirs it found', () => {
    const orgs = [
      { id: 'h-linda', display_name: 'Linda Mercy', tagline: 'Yoga and sound', place_name: 'Auroville' },
      { id: 'h-bhuvi', display_name: 'Bhuvi', tagline: 'Dance', place_name: 'Pondicherry' },
      { id: 'h-kavas', display_name: 'Kavas Conscious Living', tagline: null, place_name: null },
    ];
    expect(organisersMatching(orgs, [], '')).toBe(orgs);
    expect(organisersMatching(orgs, [], 'kavas').map((h) => h.id)).toEqual(['h-kavas']);
    expect(organisersMatching(orgs, [], 'pondicherry').map((h) => h.id)).toEqual(['h-bhuvi']);
    expect(organisersMatching(orgs, [], 'sound').map((h) => h.id)).toEqual(['h-linda']);
    // found through an event they run, though nothing of theirs says "kirtan"
    expect(organisersMatching(orgs, [{ host_id: 'h-bhuvi' }], 'kirtan').map((h) => h.id)).toEqual(['h-bhuvi']);
    expect(organisersMatching(orgs, [], 'nobody')).toEqual([]);
  });
});

describe('what organisers are told when the database refuses a change', () => {
  test('each refusal word reads as a plain sentence', () => {
    expect(hostErrorMessage({ message: 'cancelled_final' })).toBe('This event was cancelled, so it can’t change. Use Publish again to run it again.');
    expect(hostErrorMessage({ message: 'published_only_cancel' })).toBe('A live event can only be cancelled, not taken back.');
    expect(hostErrorMessage({ message: 'started_time' })).toBe('It has already started, so its date and time can’t change now.');
    expect(hostErrorMessage({ message: 'time_passed' })).toBe('That time has already passed. Choose a time still to come.');
    expect(hostErrorMessage({ message: 'started' })).toBe('It has already started, so it can’t be cancelled here. Message us on WhatsApp.');
    expect(hostErrorMessage({ message: 'started' })).toBe('It has already started, so it can’t be cancelled here. Message us on WhatsApp.');
    expect(hostErrorMessage({ message: 'place_final' })).toBe('A cancelled place can’t be restored.');
    expect(hostErrorMessage({ message: 'price_locked' })).toBe('Guests have booked at this price, so it can’t change. To change it, cancel and publish again.');
  });

  test('a word leading or inside a longer message is still found; plain English is not mistaken for one', () => {
    expect(hostErrorMessage({ message: ' price_locked ' })).toBe(HOST_ERROR_COPY.price_locked);
    expect(hostErrorMessage({ message: 'started: the event is under way' })).toBe(HOST_ERROR_COPY.started);
    expect(hostErrorMessage({ message: 'refused (cancelled_final)' })).toBe(HOST_ERROR_COPY.cancelled_final);
    expect(hostErrorMessage({ message: 'Upload started twice' })).toBe('Upload started twice');
  });

  test('any other message passes through; none gives nothing, so the caller’s own words show', () => {
    expect(hostErrorMessage(new Error('The Sanctuary is taken then: Kirtan.'))).toBe('The Sanctuary is taken then: Kirtan.');
    expect(hostErrorMessage(new Error(''))).toBe('');
    expect(hostErrorMessage(null)).toBe('');
  });

  test('no long dashes in any of it', () => {
    expect(Object.values(HOST_ERROR_COPY).join(' ') + Object.values(RSVP_ERROR_COPY).join(' ')).not.toMatch(/[—–]/);
  });
});

describe('guests to tell, and what a change moves', () => {
  test('guestsBooked counts confirmed bookings, one per guest however many places', () => {
    expect(guestsBooked([
      { offering_id: 'a', seats: 3, status: 'confirmed' },
      { offering_id: 'a', seats: 1, status: 'confirmed' },
      { offering_id: 'a', seats: 2, status: 'cancelled' },
      { offering_id: 'b', seats: 1, status: 'confirmed' },
    ])).toEqual({ a: 2, b: 1 });
  });

  const saved = {
    kind: 'class', title: 'Hatha', starts_at: istToIso('2026-12-20', '07:00'), ends_at: istToIso('2026-12-20', '08:15'),
    at_sanctuary: true, location: 'Conscious Sanctuary, Auroville Road', price_inr: 500, capacity: 10,
  };
  const form = (over = {}) => ({ ...offeringToForm(saved), ...over });

  test('only the date, the times or the place count; a new title or price moves nothing', () => {
    expect(movedParts(form({ title: 'Slow Hatha', price: '600', capacity: '12' }), saved)).toEqual([]);
    expect(movedParts(form({ startDate: '2026-12-21' }), saved)).toEqual(['date']);
    expect(movedParts(form({ startTime: '07:30' }), saved)).toEqual(['time']);
    expect(movedParts(form({ endTime: '08:30' }), saved)).toEqual(['time']);
    expect(movedParts(form({ endDate: '2026-12-21' }), saved)).toEqual(['date']);
    expect(movedParts(form({ where: 'outside', location: 'The Clay House' }), saved)).toEqual(['place']);
    expect(movedParts(form({ startDate: '2026-12-22', startTime: '18:00', endTime: '19:00' }), saved)).toEqual(['date', 'time']);
  });

  test('somewhere else: a new place counts, the same one typed again does not', () => {
    const away = { ...saved, at_sanctuary: false, location: 'The Clay House' };
    expect(movedParts({ ...offeringToForm(away), location: ' The Clay House ' }, away)).toEqual([]);
    expect(movedParts({ ...offeringToForm(away), location: 'Garden Shala' }, away)).toEqual(['place']);
    expect(movedParts(offeringToForm(away), null)).toEqual([]);
  });
});

// ── an organiser's phone (required, 2026-12-12; POS 20261212200000) ─────────

test('organiserPhoneError: an organiser must give a full phone number', () => {
  expect(organiserPhoneError('')).toMatch(/Add your phone number/);
  expect(organiserPhoneError('   ')).toMatch(/Add your phone number/);
  expect(organiserPhoneError(null)).toMatch(/Add your phone number/);
  expect(organiserPhoneError('98765')).toMatch(/10 to 15 digits/);
  expect(organiserPhoneError('9999999999')).toMatch(/10 to 15 digits/);
  expect(organiserPhoneError('+91 98765 43210 0000000')).toBe('That number is too long.');
  expect(organiserPhoneError('+91 98765 43210')).toBeNull();
  expect(organiserPhoneError(' 98765-43210 ')).toBeNull();
});

test('phoneRefused: the database’s own refusal is recognised, nothing else is', () => {
  expect(phoneRefused({ message: 'new row for relation "sanctuary_hosts" violates check constraint "sanctuary_hosts_phone_required"' })).toBe(true);
  expect(phoneRefused({ message: 'duplicate key value' })).toBe(false);
  expect(phoneRefused(null)).toBe(false);
});


// ── Price options (POS 20261218000000) ──────────────────────────────────────

describe('price options', () => {
  const OPTS = [
    { id: 'adult', label: 'Adult', price_inr: 500, places: 1 },
    { id: 'student', label: 'Student', price_inr: 300, places: 1 },
    { id: 'couple', label: 'Couple', price_inr: 900, places: 2 },
  ];
  const START = '2026-12-20T12:30:00.000Z';
  const END = '2026-12-20T14:30:00.000Z';
  const saved = {
    kind: 'workshop', title: 'Sound bath', description: null, starts_at: START, ends_at: END,
    at_sanctuary: true, location: 'Conscious Sanctuary, Auroville Road', price_inr: 300, price_options: OPTS,
    capacity: 20, image_path: 'u1/a.jpg', gallery_paths: [], video_url: null, video_path: null,
  };

  test('a new id is short, random and one the database takes', () => {
    const a = newOptionId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{1,16}$/);
    expect(newOptionId()).not.toBe(a);
  });

  test('an event saved and opened again gives back exactly what was stored', () => {
    // a save that doesn't touch the prices mustn't read as a price change (price_locked, edited_after_review)
    const { errors, value } = validateOffering(offeringToForm(saved));
    expect(errors).toEqual({});
    expect(value.price_options).toEqual(OPTS);
    expect(value.price_inr).toBe(300);
  });

  test('the form keeps the options with their ids through a duplicate', () => {
    expect(duplicateForm(saved).priceOptions).toEqual([
      { id: 'adult', label: 'Adult', price: '500', places: '1' },
      { id: 'student', label: 'Student', price: '300', places: '1' },
      { id: 'couple', label: 'Couple', price: '900', places: '2' },
    ]);
  });

  test('one price: no options are sent, and none are kept', () => {
    const { value } = validateOffering({ ...offeringToForm({ ...saved, price_options: null, price_inr: 450 }) });
    expect(value.price_options).toBeNull();
    expect(value.price_inr).toBe(450);
    expect(emptyOfferingForm().priceOptions).toEqual([]);
  });

  test('each row says what is wrong with it, by its own field', () => {
    const form = {
      ...offeringToForm(saved),
      priceOptions: [
        { id: 'a', label: '  ', price: '500', places: '1' },
        { id: 'b', label: 'Adult', price: '0', places: '1' },
        { id: 'c', label: ' adult ', price: '12.345', places: '7' },
        { id: 'd', label: 'x'.repeat(LIMITS.priceOptionLabelMax + 1), price: 'abc', places: '0' },
      ],
    };
    const { errors } = validateOffering(form);
    expect(errors['opt-0-label']).toMatch(/Name this price/);
    expect(errors['opt-1-price']).toMatch(/from ₹1/);
    expect(errors['opt-2-label']).toMatch(/Another price has this name/);
    expect(errors['opt-2-price']).toBeDefined();
    expect(errors['opt-2-places']).toBe(`From 1 to ${LIMITS.seatsPerRsvp} places.`);
    expect(errors['opt-3-label']).toMatch(/Up to 40/);
    expect(errors['opt-3-places']).toBeDefined();
    expect(errors.price).toBeUndefined();
  });

  test('one row alone, or too many, is a choice to make, not a price', () => {
    const one = validateOffering({ ...offeringToForm(saved), priceOptions: [{ id: 'a', label: 'Adult', price: '5', places: '1' }] });
    expect(one.errors.options).toBe('Add a second price, or go back to one price.');
    const rows = Array.from({ length: LIMITS.priceOptionsMax + 1 }, (_, i) => ({ id: `o${i}`, label: `P${i}`, price: '5', places: '1' }));
    expect(validateOffering({ ...offeringToForm(saved), priceOptions: rows }).errors.options).toMatch(/Up to 8/);
  });

  test('a row without an id, or with another row’s, gets its own', () => {
    const { value } = validateOffering({ ...offeringToForm(saved), priceOptions: [
      { id: 'same', label: 'A', price: '5', places: '1' }, { id: 'same', label: 'B', price: '6', places: '1' }, { label: 'C', price: '7', places: '1' },
    ] });
    const ids = value.price_options.map((o) => o.id);
    expect(ids[0]).toBe('same');
    expect(new Set(ids).size).toBe(3);
    ids.forEach((id) => expect(id).toMatch(/^[A-Za-z0-9_-]{1,16}$/));
  });

  test('prices with paise are kept exactly (1.15 is not refused for floating point)', () => {
    const { errors, value } = validateOffering({ ...offeringToForm(saved), priceOptions: [
      { id: 'a', label: 'A', price: '1.15', places: '1' }, { id: 'b', label: 'B', price: '2', places: '2' },
    ] });
    expect(errors).toEqual({});
    expect(value.price_options[0].price_inr).toBe(1.15);
    expect(value.price_inr).toBe(1.15);
  });

  test('a draft from before options gets none', () => {
    const { priceOptions: _gone, ...old } = emptyOfferingForm();
    expect(withOptions(old).priceOptions).toEqual([]);
    const has = { ...old, priceOptions: [{ id: 'a' }] };
    expect(withOptions(has)).toBe(has);
  });

  test('how the price reads in lists', () => {
    expect(priceFrom(saved)).toBe('From ₹300');
    expect(priceFrom({ price_inr: 500, price_options: [{ price_inr: 500 }, { price_inr: 500 }] })).toBe('₹500');
    expect(priceFrom({ price_inr: 450 })).toBe('₹450');
    expect(priceFrom({ price_inr: null })).toBe('Free');
    expect(priceOptionsOf({ price_options: null })).toEqual([]);
    expect(optionPlacesNote(2)).toBe('counts as 2 places');
    expect(optionPlacesNote(1)).toBe('');
  });

  test('what a guest chose: lines in the event’s order, places, and the words', () => {
    const lines = ticketLines(OPTS, { couple: 1, adult: 2, student: 0, gone: 3 });
    expect(lines).toEqual([
      { id: 'adult', label: 'Adult', price_inr: 500, places: 1, qty: 2 },
      { id: 'couple', label: 'Couple', price_inr: 900, places: 2, qty: 1 },
    ]);
    expect(ticketSeats(lines)).toBe(4);
    expect(ticketsSummary(lines)).toBe('2 × Adult, 1 × Couple');
    expect(ticketsSummary(null)).toBe('');
  });

  test('reserving with options: the places come from them, and only ids and counts go', () => {
    const base = { name: 'Asha', phone: '9876543210', email: 'a@b.in' };
    const ok = validateRsvp({ ...base, counts: { adult: 2, couple: 1 } }, 6, OPTS);
    expect(ok.errors).toEqual({});
    expect(ok.value).toMatchObject({ seats: 4, tickets: [{ id: 'adult', qty: 2 }, { id: 'couple', qty: 1 }] });
    expect(validateRsvp({ ...base, counts: {} }, 6, OPTS).errors.seats).toBe('Choose at least one place.');
    expect(validateRsvp({ ...base, counts: { couple: 4 } }, 6, OPTS).errors.seats).toBe('Up to 6 places in one booking.');
    expect(validateRsvp({ ...base, counts: { couple: 2 } }, 3, OPTS).errors.seats).toBe('Only 3 places are left. Choose fewer.');
    // without options, as before: no tickets
    const plain = validateRsvp({ ...base, seats: 2 });
    expect(plain.value).not.toHaveProperty('tickets');
    expect(plain.value.seats).toBe(2);
  });

  test('the database’s words for both refusals', () => {
    expect(rsvpErrorMessage({ message: 'prices_changed' })).toBe(RSVP_ERROR_COPY.prices_changed);
    expect(hostErrorMessage({ message: 'new row for relation "sanctuary_offerings" violates check constraint "sanctuary_offerings_price_options_ok"' }))
      .toBe(HOST_ERROR_COPY.sanctuary_offerings_price_options_ok);
  });
});
