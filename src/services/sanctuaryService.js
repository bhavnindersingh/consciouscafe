/**
 * Conscious Sanctuary data — the POS database's sanctuary_* objects
 * (Manager Conscious Cafe, migrations 20261104200000_sanctuary.sql and
 * 20261105000000_sanctuary_v2.sql).
 *
 * Visitors (anon or signed in) only ever call the public functions;
 * the tables themselves are host- and admin-only under RLS. Hosts read and
 * write their own rows directly with their Google session.
 */
import { supabase, supabaseUrl, supabaseAnonKey } from './supabase/supabaseClient';
import {
  IMAGE_BUCKET, IMAGE_TYPES, IMAGE_MAX_BYTES, VIDEO_BUCKET, VIDEO_TYPES, VIDEO_MAX_BYTES,
} from '../constants/sanctuary';

const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

// PostgREST can't find the function with these arguments: the migration isn't applied yet.
const missingFunction = (e) => /PGRST202|42883/.test(`${e?.code || ''}`) || /could not find the function/i.test(e?.message || '');

// ── Public ─────────────────────────────────────────────────────────────────

/** Upcoming published gatherings by approved hosts, soonest first. */
export async function listGatherings() {
  return unwrap(await supabase.rpc('sanctuary_listings')) || [];
}

/** One published or cancelled gathering (past ones too, for shared links), or null. */
export async function getGathering(id) {
  const rows = unwrap(await supabase.rpc('sanctuary_offering', { p_id: id })) || [];
  return rows[0] || null;
}

/** Upcoming dates of one weekly series. */
export async function listSeriesDates(seriesId) {
  return unwrap(await supabase.rpc('sanctuary_listings').eq('series_id', seriesId)) || [];
}

/**
 * The Sanctuary's taken times between two instants — live events and ones
 * waiting for review (sanctuary_room_busy(), POS migration 20261127000000):
 * [{ id, starts_at, ends_at, status, title }], title only for live ones.
 * Signed-in organisers only; at most 200 days at a time.
 */
export async function listRoomBusy(fromIso, toIso) {
  return unwrap(await supabase.rpc('sanctuary_room_busy', { p_from: fromIso, p_to: toIso })) || [];
}

/** An approved host's public page: { id, display_name, bio, link } or null. */
export async function getHost(id) {
  const rows = unwrap(await supabase.rpc('sanctuary_host', { p_id: id })) || [];
  return rows[0] || null;
}

/**
 * Approved organisers, newest first (sanctuary_organisers(), POS migration
 * 20261202100000): [{ id, display_name, tagline, avatar_path, place_name, upcoming }].
 * null until that migration is applied — the caller then derives them from
 * the listings (organisersFromListings in utils/sanctuary.js).
 */
export async function listOrganisers() {
  const res = await supabase.rpc('sanctuary_organisers');
  if (res.error && missingFunction(res.error)) return null;
  return unwrap(res) || [];
}

/** That host's upcoming gatherings. */
export async function listHostGatherings(hostId) {
  return unwrap(await supabase.rpc('sanctuary_listings').eq('host_id', hostId)) || [];
}

/**
 * Reserve places. Throws the database's refusal as-is — its `message` is one of
 * invalid / not_found / closed / too_many / already_booked / full
 * (see rsvpErrorMessage in utils/sanctuary.js).
 */
export async function reservePlaces({ offeringId, name, phone, email, seats, tickets }) {
  const rows = unwrap(await supabase.rpc('sanctuary_rsvp', {
    p_offering_id: offeringId,
    p_name: name,
    p_phone: phone,
    p_email: email || null,
    p_seats: seats,
    // price options: the ids and counts; the database prices them and counts the places (POS 20261218000000)
    ...(tickets ? { p_tickets: tickets } : {}),
  })) || [];
  return rows[0] || null;
}

export function imageUrl(path) {
  if (!path) return null;
  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

export function videoFileUrl(path) {
  if (!path) return null;
  return supabase.storage.from(VIDEO_BUCKET).getPublicUrl(path).data.publicUrl;
}

// ── Host ───────────────────────────────────────────────────────────────────

/** The signed-in person's host row, or null if they haven't asked to host yet. */
export async function getMyHost(userId) {
  return unwrap(await supabase.from('sanctuary_hosts').select('*').eq('user_id', userId).maybeSingle());
}

// PostgREST hasn't got a column this site writes: its migration isn't applied yet.
const missingColumn = (e) => /PGRST204|42703/.test(`${e?.code || ''}`) || /column .* (does not exist|of '.*' in the schema cache)/i.test(e?.message || '');

/**
 * Ask to organise. The database forces status 'requested' and takes the email
 * from the sign-in. `intro` is their introduction to the Conscious team — private, its own
 * column (POS 20261130000000), never the profile's public `bio`. Before that
 * migration is applied the request is sent without it (it still reaches us,
 * with their name, email, phone and link) — never written into bio instead.
 */
/**
 * The signed-in organiser agrees to this version of the Facilitator Agreement
 * (they had an older one, or none). Only this function can change that record
 * for them; the database stamps the time (sanctuary_accept_agreement, POS
 * migration 20261214100000). → { agreement_version, agreement_accepted_at }
 */
export async function acceptAgreement(version) {
  return unwrap(await supabase.rpc('sanctuary_accept_agreement', { p_version: version }));
}

export async function requestToHost(userId, { displayName, phone, link, intro, agreementVersion }) {
  const row = {
    user_id: userId,
    display_name: displayName,
    phone: phone || null,
    link: link || null,
    intro: intro || null,
  };
  // The facilitator agreement they agreed to in the pop-up (POS 20261212100000;
  // the database stamps the time, never the phone's clock).
  if (agreementVersion) row.agreement_version = agreementVersion;
  // A column the database doesn't have yet: go again without the newest first
  // (agreement_version), then without intro — the request itself always lands.
  const { agreement_version: _a, ...noAgreement } = row;
  const { intro: _i, ...bare } = noAgreement;
  const tries = row.agreement_version ? [row, noAgreement, bare] : [row, bare];
  let res;
  for (const r of tries) {
    res = await supabase.from('sanctuary_hosts').insert(r).select('*').single();
    if (!res.error || !missingColumn(res.error)) break;
  }
  return unwrap(res);
}

/**
 * The organiser's own row: details, and — when given — their page (tagline,
 * photos, their space). Photo paths are under '<user_id>/' in sanctuary-images
 * (uploadImage); the table refuses any other folder.
 */
export async function updateMyHost(userId, { displayName, phone, link, bio, page }) {
  const row = {
    display_name: displayName,
    phone: phone || null,
    link: link || null,
    bio: bio || null,
  };
  if (page) {
    Object.assign(row, {
      tagline: page.tagline || null,
      avatar_path: page.avatarPath || null,
      cover_path: page.coverPath || null,
      gallery_paths: page.galleryPaths || [],
      place_name: page.placeName || null,
      place_address: page.placeAddress || null,
    });
  }
  return unwrap(await supabase.from('sanctuary_hosts').update(row).eq('user_id', userId).select('*').single());
}

/** Remove a photo this page editor uploaded and then replaced or dropped (never a saved one). */
export async function removeImage(path) {
  if (!path) return;
  await supabase.storage.from(IMAGE_BUCKET).remove([path]);
}

/** Every gathering this host owns (RLS returns only theirs). */
export async function listMyGatherings() {
  return unwrap(await supabase.from('sanctuary_offerings').select('*').order('starts_at')) || [];
}

/** Every date of one of the organiser's weekly classes, soonest first. */
export async function listSeries(seriesId) {
  return unwrap(await supabase.from('sanctuary_offerings').select('*').eq('series_id', seriesId).order('starts_at')) || [];
}

export async function getMyGathering(id) {
  return unwrap(await supabase.from('sanctuary_offerings').select('*').eq('id', id).maybeSingle());
}

/*
 * An event's other photos (`gallery_paths`, POS 20261201000000). Until that
 * migration is applied the table has no such column and the RPC no such
 * argument, so a save that names it is refused whole. Each write below then
 * goes again without it — the event is saved with its cover photo — and calls
 * `onPhotosLeftOut` when that dropped photos the organiser had added, so the
 * editor can say so. Nothing is ever written somewhere else instead.
 */
const withoutGallery = ({ gallery_paths: _left, ...row }) => row;

/** Said when the database can't hold price options yet: nothing is saved with one price instead. */
export const PRICE_OPTIONS_NOT_READY = 'Price options can’t be saved just yet. Use one price for now, or try again later.';
const optionsRefused = (e) => missingColumn(e) && /price_options/.test(e?.message || '');
const hasGallery = (row) => Array.isArray(row.gallery_paths) && row.gallery_paths.length > 0;

/** Insert (no id) or update. `row` uses DB column names — see validateOffering(). */
export async function saveGathering(hostId, row, id = null, { onPhotosLeftOut } = {}) {
  const write = (r) => (id
    ? supabase.from('sanctuary_offerings').update(r).eq('id', id)
    : supabase.from('sanctuary_offerings').insert({ ...r, host_id: hostId })).select('*').single();
  const first = await write(row);
  if (first.error && optionsRefused(first.error)) throw new Error(PRICE_OPTIONS_NOT_READY);
  if (first.error && 'gallery_paths' in row && missingColumn(first.error)) {
    const saved = unwrap(await write(withoutGallery(row)));
    if (hasGallery(row)) onPhotosLeftOut?.();
    return saved;
  }
  return unwrap(first);
}

/** A weekly series in one insert (all or nothing). `rows` from seriesRows(). */
export async function createSeries(hostId, rows, { onPhotosLeftOut } = {}) {
  const write = (list) => supabase.from('sanctuary_offerings')
    .insert(list.map((r) => ({ ...r, host_id: hostId }))).select('id');
  const first = await write(rows);
  if (first.error && optionsRefused(first.error)) throw new Error(PRICE_OPTIONS_NOT_READY);
  if (first.error && rows.some((r) => 'gallery_paths' in r) && missingColumn(first.error)) {
    const saved = unwrap(await write(rows.map(withoutGallery))) || [];
    if (rows.some(hasGallery)) onPhotosLeftOut?.();
    return saved;
  }
  return unwrap(first) || [];
}

/**
 * "This and following": every not-cancelled date of the series from `fromIso`
 * on takes `value`'s details and its IST start time and length; each keeps its
 * own day. Returns how many dates changed.
 */
export async function updateSeries(seriesId, fromIso, value, startTime, minutes, { onPhotosLeftOut } = {}) {
  const args = {
    p_series_id: seriesId,
    p_from: fromIso,
    p_kind: value.kind,
    p_title: value.title,
    p_description: value.description,
    p_location: value.location,
    p_image_path: value.image_path,
    p_price_inr: value.price_inr,
    p_capacity: value.capacity,
    p_start_time: startTime,
    p_minutes: minutes,
    p_video_url: value.video_url,
    p_video_path: value.video_path,
    p_set_video: true,
  };
  const first = await supabase.rpc('sanctuary_update_series', {
    ...args, p_gallery_paths: value.gallery_paths || [], p_set_gallery: true,
    // every later date takes the same price options (or none) — POS 20261218000000
    p_price_options: value.price_options ?? null, p_set_price_options: true,
  });
  // before 20261201000000 the function has no photo arguments: the dates keep their cover
  if (first.error && missingFunction(first.error)) {
    // never saved without its options: the dates would go on at one price
    if (value.price_options) throw new Error(PRICE_OPTIONS_NOT_READY);
    const n = unwrap(await supabase.rpc('sanctuary_update_series', args));
    if (hasGallery(value)) onPhotosLeftOut?.();
    return n;
  }
  return unwrap(first);
}

/** Move every date of a series that is `from` and not yet started to `to`. */
export async function setSeriesStatus(seriesId, from, to) {
  return unwrap(await supabase.from('sanctuary_offerings').update({ status: to })
    .eq('series_id', seriesId).eq('status', from).gt('starts_at', new Date().toISOString()).select('id')) || [];
}

/** The series' drafts (the database refuses to delete anything else). */
export async function deleteSeriesDrafts(seriesId) {
  unwrap(await supabase.from('sanctuary_offerings').delete().eq('series_id', seriesId).eq('status', 'draft'));
}

export async function setGatheringStatus(id, status) {
  return unwrap(await supabase.from('sanctuary_offerings').update({ status }).eq('id', id).select('*').single());
}

/** Drafts only — the database refuses the rest (published ones are cancelled instead). */
export async function deleteDraft(id) {
  unwrap(await supabase.from('sanctuary_offerings').delete().eq('id', id).eq('status', 'draft'));
}

/** RSVPs for the host's own gatherings; pass an id for one gathering. */
export async function listRsvps(offeringId = null) {
  let q = supabase.from('sanctuary_rsvps').select('*').order('created_at');
  if (offeringId) q = q.eq('offering_id', offeringId);
  return unwrap(await q) || [];
}

export async function setRsvpStatus(id, status) {
  return unwrap(await supabase.from('sanctuary_rsvps').update({ status }).eq('id', id).select('*').single());
}

/** Upload under the host's own folder (the storage policy requires it). Returns the path. */
export async function uploadImage(userId, file) {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a JPG, PNG or WebP image.');
  if (file.size > IMAGE_MAX_BYTES) throw new Error('Images up to 5 MB, please.');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  unwrap(await supabase.storage.from(IMAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false }));
  return path;
}

// Some phones hand over a clip with no type; go by the name then.
const VIDEO_EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

/**
 * Upload a clip under the host's own folder. supabase-js reports no progress, and
 * 50 MB over a phone connection takes a while, so this posts to the same storage
 * endpoint with XMLHttpRequest and calls onProgress(0–1). Returns the path.
 * `signal` (an AbortSignal) stops it.
 */
export async function uploadVideo(userId, file, { onProgress, signal } = {}) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const type = VIDEO_TYPES.includes(file.type) ? file.type : (!file.type && VIDEO_EXT[ext]) || null;
  if (!type) throw new Error('Use an MP4, MOV or WebM video.');
  if (file.size > VIDEO_MAX_BYTES) throw new Error('Clips up to 50 MB, please. For anything longer, put it on YouTube and paste the link.');
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Your sign-in has expired. Sign in again, then upload.');

  const path = `${userId}/${crypto.randomUUID()}.${{ 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }[type]}`;
  const url = `${supabaseUrl}/storage/v1/object/${VIDEO_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', supabaseAnonKey);
    xhr.setRequestHeader('Content-Type', type);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', 'max-age=31536000');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { resolve(); return; }
      let msg = '';
      try { msg = JSON.parse(xhr.responseText).message || ''; } catch { /* not json */ }
      reject(new Error(xhr.status === 413 || /size/i.test(msg)
        ? 'That clip is over 50 MB. Try a shorter one, or put it on YouTube and paste the link.'
        : 'That video didn’t upload. Check your connection and try again.'));
    };
    xhr.onerror = () => reject(new Error('That video didn’t upload. Check your connection and try again.'));
    xhr.onabort = () => reject(Object.assign(new Error('Upload stopped.'), { aborted: true }));
    if (signal) signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });
  return path;
}

/**
 * Remove a clip this editor uploaded and the host then replaced or removed. Never
 * call it for a path that was already saved: the dates of a weekly series share one.
 */
export async function removeVideo(path) {
  if (!path) return;
  await supabase.storage.from(VIDEO_BUCKET).remove([path]);
}
