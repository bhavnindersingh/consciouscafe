import { againForm, istToIso, isoToIstParts } from './sanctuary';

const DAY = 864e5;
const NOW = Date.parse('2026-12-14T06:30:00Z'); // Mon 14 Dec, 12 pm in Auroville
const ev = (startsAt, hours = 1.5) => ({
  id: 'x', kind: 'class', title: 'Morning Hatha', description: 'Slow.', status: 'published', at_sanctuary: true,
  location: 'Conscious Sanctuary, Auroville Road', price_inr: 500, capacity: 12, image_path: 'u/c.jpg',
  starts_at: startsAt, ends_at: new Date(Date.parse(startsAt) + hours * 36e5).toISOString(),
});
const startOf = (f) => Date.parse(istToIso(f.startDate, f.startTime));

test('more than a day away (a cancelled one still to come): its own date', () => {
  const o = ev('2026-12-16T01:30:00Z'); // Wed 7 am IST
  const f = againForm(o, NOW);
  expect(startOf(f)).toBe(Date.parse(o.starts_at));
  expect(f.title).toBe('Morning Hatha');
  expect(f.price).toBe('500');
});

test('in the past: the same weekday and time, the first week more than a day from now', () => {
  const o = ev('2026-11-04T01:30:00Z'); // Wed 4 Nov, 7 am IST
  const f = againForm(o, NOW);
  expect(isoToIstParts(istToIso(f.startDate, f.startTime))).toEqual({ date: '2026-12-16', time: '07:00' });
  expect(f.endTime).toBe('08:30'); // the same length
});

test('within the next day: a week on, so there is time to look at it', () => {
  const o = ev(new Date(NOW + 20 * 36e5).toISOString());
  expect(startOf(againForm(o, NOW))).toBe(Date.parse(o.starts_at) + 7 * DAY);
  const exactly = ev(new Date(NOW + DAY).toISOString());
  expect(startOf(againForm(exactly, NOW))).toBe(NOW + 8 * DAY);
});

test('this morning, already over: next week', () => {
  const o = ev(new Date(NOW - 3 * 36e5).toISOString());
  expect(startOf(againForm(o, NOW))).toBe(Date.parse(o.starts_at) + 7 * DAY);
});
