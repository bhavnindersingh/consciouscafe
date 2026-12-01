/*
 * The framing tool's two jobs that need a real browser — reading a photo and
 * cutting the framed part out of it. Kept apart from PhotoFramer.js so tests
 * (jsdom: no image decoding, no canvas) can stand in for them; the geometry is
 * in utils/sanctuary.js (coverScale, clampPan, cropRect, framedSize).
 */
import { imageUrl } from '../../services/sanctuaryService';

/**
 * A photo to frame: a File the organiser picked, or `{ path }` — one already
 * stored (Reframe). Resolves to { url, width, height, image, revoke }.
 * A stored photo is fetched as a blob first: drawn straight from its URL (or a
 * cached copy of it), the canvas can be marked cross-origin and refuse to save.
 */
export async function loadPhoto(source) {
  let blob = source;
  if (source && source.path) {
    const res = await fetch(imageUrl(source.path), { mode: 'cors', cache: 'no-store' });
    if (!res.ok) throw new Error('That photo couldn’t be opened. Try again, or add it again from your device.');
    blob = await res.blob();
  }
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('That file couldn’t be read as a photo. Try a JPG, PNG or WebP.');
  }
  return { url, width: image.naturalWidth, height: image.naturalHeight, image, revoke: () => URL.revokeObjectURL(url) };
}

/**
 * The framed part of `photo` (cropRect's `rect`) at `size` (framedSize), as a
 * JPEG File. White under a transparent PNG, since a JPEG has no transparency.
 */
export function exportFrame(photo, rect, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo.image, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, size.width, size.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('That photo couldn’t be saved. Try again.')); return; }
      resolve(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.86);
  });
}
