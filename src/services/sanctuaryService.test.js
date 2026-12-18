import { requestToHost, saveGathering, createSeries, updateSeries, reservePlaces, PRICE_OPTIONS_NOT_READY } from './sanctuaryService';
import { supabase } from './supabase/supabaseClient';

jest.mock('./supabase/supabaseClient', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() }, supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon' }));

// from('sanctuary_hosts').insert(row).select('*').single() → each answer in turn
function answers(...results) {
  const inserted = [];
  supabase.from.mockImplementation(() => ({
    insert: (row) => {
      inserted.push(row);
      return { select: () => ({ single: async () => results[inserted.length - 1] }) };
    },
  }));
  return inserted;
}

const ASK = { displayName: 'Asha Rao', phone: '', link: 'https://asha.example', intro: 'I hold sound baths.' };

beforeEach(() => { supabase.from.mockReset(); supabase.rpc.mockReset(); });

test('an introduction goes to intro — never to the profile’s public bio', async () => {
  const sent = answers({ data: { user_id: 'u1', status: 'requested' }, error: null });
  await expect(requestToHost('u1', ASK)).resolves.toEqual({ user_id: 'u1', status: 'requested' });
  expect(supabase.from).toHaveBeenCalledWith('sanctuary_hosts');
  expect(sent).toEqual([{ user_id: 'u1', display_name: 'Asha Rao', phone: null, link: 'https://asha.example', intro: 'I hold sound baths.' }]);
  expect(sent[0]).not.toHaveProperty('bio');
});

test('before POS 20261130000000 (no intro column) the request still lands — without it, not in bio', async () => {
  const sent = answers(
    { data: null, error: { code: 'PGRST204', message: "Could not find the 'intro' column of 'sanctuary_hosts' in the schema cache" } },
    { data: { user_id: 'u1', status: 'requested' }, error: null },
  );
  await expect(requestToHost('u1', ASK)).resolves.toEqual({ user_id: 'u1', status: 'requested' });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({ user_id: 'u1', display_name: 'Asha Rao', phone: null, link: 'https://asha.example' });
});

test('the facilitator agreement they agreed to goes with the request — its version only; the database stamps the time', async () => {
  const sent = answers({ data: { user_id: 'u1', status: 'requested' }, error: null });
  await requestToHost('u1', { ...ASK, agreementVersion: '2026-12-12' });
  expect(sent).toEqual([{ user_id: 'u1', display_name: 'Asha Rao', phone: null, link: 'https://asha.example', intro: 'I hold sound baths.', agreement_version: '2026-12-12' }]);
  expect(sent[0]).not.toHaveProperty('agreement_accepted_at');
});

test('before POS 20261212100000 (no agreement column) the request still lands, with its introduction', async () => {
  const sent = answers(
    { data: null, error: { code: 'PGRST204', message: "Could not find the 'agreement_version' column of 'sanctuary_hosts' in the schema cache" } },
    { data: { user_id: 'u1', status: 'requested' }, error: null },
  );
  await expect(requestToHost('u1', { ...ASK, agreementVersion: '2026-12-12' })).resolves.toEqual({ user_id: 'u1', status: 'requested' });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({ user_id: 'u1', display_name: 'Asha Rao', phone: null, link: 'https://asha.example', intro: 'I hold sound baths.' });
});

test('with neither column, the request lands bare — the agreement dropped first, then intro', async () => {
  const NO = (c) => ({ data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of 'sanctuary_hosts' in the schema cache` } });
  const sent = answers(NO('agreement_version'), NO('intro'), { data: { user_id: 'u1', status: 'requested' }, error: null });
  await expect(requestToHost('u1', { ...ASK, agreementVersion: '2026-12-12' })).resolves.toEqual({ user_id: 'u1', status: 'requested' });
  expect(sent).toHaveLength(3);
  expect(sent[1]).not.toHaveProperty('agreement_version');
  expect(sent[2]).toEqual({ user_id: 'u1', display_name: 'Asha Rao', phone: null, link: 'https://asha.example' });
});

test('any other refusal is the caller’s to show — no retry', async () => {
  const sent = answers({ data: null, error: { code: '23505', message: 'duplicate key value' } });
  await expect(requestToHost('u1', ASK)).rejects.toMatchObject({ code: '23505' });
  expect(sent).toHaveLength(1);
});

// ── an event's other photos (gallery_paths, POS 20261201000000) ─────────────

const NO_COLUMN = { code: 'PGRST204', message: "Could not find the 'gallery_paths' column of 'sanctuary_offerings' in the schema cache" };
const NO_FUNCTION = { code: 'PGRST202', message: 'Could not find the function public.sanctuary_update_series(p_capacity, p_gallery_paths, …) in the schema cache' };
const EVENT = { kind: 'event', title: 'Kirtan', image_path: 'u1/1.jpg', gallery_paths: ['u1/2.jpg', 'u1/3.jpg'] };

// from('sanctuary_offerings').insert|update(…)[.eq()].select()[.single()] → each answer in turn
function offerings(...results) {
  const written = [];
  const answer = () => results[written.length - 1];
  const tail = () => {
    const t = { eq: () => t, select: () => Object.assign(Promise.resolve(answer()), { single: async () => answer() }) };
    return t;
  };
  supabase.from.mockImplementation(() => ({
    insert: (rows) => { written.push(rows); return tail(); },
    update: (row) => { written.push(row); return tail(); },
  }));
  return written;
}

test('an event is saved with its cover and its other photos', async () => {
  const sent = offerings({ data: { id: 'e1', ...EVENT }, error: null });
  const leftOut = jest.fn();
  await expect(saveGathering('u1', EVENT, null, { onPhotosLeftOut: leftOut })).resolves.toMatchObject({ id: 'e1' });
  expect(sent).toEqual([{ ...EVENT, host_id: 'u1' }]);
  expect(leftOut).not.toHaveBeenCalled();
});

test('before the photos migration the event still saves — with its cover, and the editor is told', async () => {
  const sent = offerings({ data: null, error: NO_COLUMN }, { data: { id: 'e1', image_path: 'u1/1.jpg' }, error: null });
  const leftOut = jest.fn();
  await expect(saveGathering('u1', EVENT, 'e1', { onPhotosLeftOut: leftOut })).resolves.toMatchObject({ id: 'e1' });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({ kind: 'event', title: 'Kirtan', image_path: 'u1/1.jpg' });
  expect(leftOut).toHaveBeenCalledTimes(1);
});

test('…and says nothing when there were no other photos to leave out', async () => {
  const sent = offerings({ data: null, error: NO_COLUMN }, { data: { id: 'e1' }, error: null });
  const leftOut = jest.fn();
  await saveGathering('u1', { ...EVENT, gallery_paths: [] }, null, { onPhotosLeftOut: leftOut });
  expect(sent).toHaveLength(2);
  expect(leftOut).not.toHaveBeenCalled();
});

test('a refusal that isn’t about the column is shown as it is — never retried without the photos', async () => {
  const sent = offerings({ data: null, error: { code: '23514', message: 'The Sanctuary is taken then: “Kirtan evening”.' } });
  await expect(saveGathering('u1', EVENT)).rejects.toMatchObject({ code: '23514' });
  expect(sent).toHaveLength(1);
});

test('a weekly class: every date carries the photos; before the migration, every date its cover', async () => {
  const rows = [{ ...EVENT, starts_at: 'a' }, { ...EVENT, starts_at: 'b' }];
  let sent = offerings({ data: [{ id: 'e1' }, { id: 'e2' }], error: null });
  await expect(createSeries('u1', rows)).resolves.toHaveLength(2);
  expect(sent[0].map((r) => r.gallery_paths)).toEqual([['u1/2.jpg', 'u1/3.jpg'], ['u1/2.jpg', 'u1/3.jpg']]);

  sent = offerings({ data: null, error: NO_COLUMN }, { data: [{ id: 'e1' }, { id: 'e2' }], error: null });
  const leftOut = jest.fn();
  await expect(createSeries('u1', rows, { onPhotosLeftOut: leftOut })).resolves.toHaveLength(2);
  expect(sent[1].every((r) => !('gallery_paths' in r) && r.image_path === 'u1/1.jpg' && r.host_id === 'u1')).toBe(true);
  expect(leftOut).toHaveBeenCalledTimes(1);
});

test('"this and later dates" sends the photos and says to set them', async () => {
  supabase.rpc.mockResolvedValueOnce({ data: 4, error: null });
  await expect(updateSeries('s1', '2026-12-01T00:00:00Z', EVENT, '18:00', 90)).resolves.toBe(4);
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  expect(supabase.rpc.mock.calls[0][1]).toMatchObject({ p_image_path: 'u1/1.jpg', p_gallery_paths: ['u1/2.jpg', 'u1/3.jpg'], p_set_gallery: true });
});

test('…and before the migration (no such arguments) updates the dates without them, keeping each one’s cover', async () => {
  supabase.rpc.mockResolvedValueOnce({ data: null, error: NO_FUNCTION }).mockResolvedValueOnce({ data: 4, error: null });
  const leftOut = jest.fn();
  await expect(updateSeries('s1', '2026-12-01T00:00:00Z', EVENT, '18:00', 90, { onPhotosLeftOut: leftOut })).resolves.toBe(4);
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
  const again = supabase.rpc.mock.calls[1][1];
  expect(again).not.toHaveProperty('p_gallery_paths');
  expect(again).not.toHaveProperty('p_set_gallery');
  expect(again).toMatchObject({ p_image_path: 'u1/1.jpg', p_set_video: true });
  expect(leftOut).toHaveBeenCalledTimes(1);
});


// ── price options (POS 20261218000000) ──────────────────────────────────────

const OPTS = [{ id: 'a', label: 'Adult', price_inr: 500, places: 1 }, { id: 'c', label: 'Couple', price_inr: 900, places: 2 }];

test('"this and later dates" sends the price options and says to set them (null for one price)', async () => {
  supabase.rpc.mockResolvedValue({ data: 3, error: null });
  await updateSeries('s1', '2026-12-01T00:00:00Z', { ...EVENT, price_inr: 500, price_options: OPTS }, '18:00', 90);
  expect(supabase.rpc.mock.calls[0][1]).toMatchObject({ p_price_options: OPTS, p_set_price_options: true });
  await updateSeries('s1', '2026-12-01T00:00:00Z', { ...EVENT, price_inr: 500, price_options: null }, '18:00', 90);
  expect(supabase.rpc.mock.calls[1][1]).toMatchObject({ p_price_options: null, p_set_price_options: true });
});

test('options are never dropped to save at one price: the organiser is told instead', async () => {
  supabase.rpc.mockResolvedValueOnce({ data: null, error: NO_FUNCTION });
  await expect(updateSeries('s1', '2026-12-01T00:00:00Z', { ...EVENT, price_options: OPTS }, '18:00', 90)).rejects.toThrow(PRICE_OPTIONS_NOT_READY);
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  const sent = offerings({ data: null, error: { code: 'PGRST204', message: "Could not find the 'price_options' column of 'sanctuary_offerings' in the schema cache" } });
  await expect(saveGathering('u1', { ...EVENT, price_options: OPTS })).rejects.toThrow(PRICE_OPTIONS_NOT_READY);
  expect(sent).toHaveLength(1);
});

test('reserving with options sends the ids and counts; without, no p_tickets', async () => {
  supabase.rpc.mockResolvedValue({ data: [{ rsvp_id: 'r1', seats_left: 5 }], error: null });
  await reservePlaces({ offeringId: 'o1', name: 'A', phone: '+919876543210', email: 'a@b.in', seats: 3, tickets: [{ id: 'a', qty: 1 }, { id: 'c', qty: 1 }] });
  expect(supabase.rpc.mock.calls[0]).toEqual(['sanctuary_rsvp', expect.objectContaining({ p_seats: 3, p_tickets: [{ id: 'a', qty: 1 }, { id: 'c', qty: 1 }] })]);
  await reservePlaces({ offeringId: 'o1', name: 'A', phone: '+919876543210', email: 'a@b.in', seats: 2 });
  expect(supabase.rpc.mock.calls[1][1]).not.toHaveProperty('p_tickets');
});
