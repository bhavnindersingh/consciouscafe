import React, { useCallback, useEffect, useRef, useState } from 'react';
import { coverScale, clampPan, cropRect, framedSize } from '../../utils/sanctuary';
import { loadPhoto, exportFrame } from './framePhoto';
import { useFocusTrap, Spinner } from './parts';

/*
 * The framing tool: every event photo is cut to one shape, 4:5, before it's
 * uploaded, so every card and event page shows its photos the same way. The
 * organiser moves the photo under a fixed 4:5 window — drag (or arrow keys),
 * zoom (the slider, a pinch, the wheel, or + and −) — over a dimmed view of
 * what falls outside, with thirds drawn on the window to place things by.
 * The photo always covers the window (utils: clampPan), so a framed photo
 * never has an empty band. "Use this framing" hands the framed JPEG to
 * `onUse` (which uploads it; a failure shows here, to try again or skip).
 *
 * `source`: a File, or `{ path }` (a photo already stored — Reframe).
 * `step` / `of`: where it is in a batch of photos chosen together.
 */

const ZOOM_MAX = 4;
const EDGE = 24; // the dimmed margin round the window, so what's cut off shows
const FIRST_FRAME = { w: 320, h: 400 }; // until the view is measured (and in tests)

/** The 4:5 window that fits the view with a margin all round. */
const fitFrame = (vw, vh) => {
  const h = Math.max(80, Math.min(vh - 2 * EDGE, ((vw - 2 * EDGE) * 5) / 4));
  return { w: (h * 4) / 5, h };
};

export default function PhotoFramer({ source, step = 1, of = 1, onUse, onSkip, onCancel }) {
  const box = useRef(null);
  const view = useRef(null);
  const [photo, setPhoto] = useState(null);
  const [failure, setFailure] = useState(null);
  const [frame, setFrame] = useState(FIRST_FRAME);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => { if (!busy) onCancel(); }, [busy, onCancel]);
  useFocusTrap(box, close, view);

  useEffect(() => {
    let alive = true;
    let loaded = null;
    loadPhoto(source)
      .then((p) => { if (alive) { loaded = p; setPhoto(p); } else p.revoke?.(); })
      .catch((err) => { if (alive) setFailure(err.message || 'That photo couldn’t be opened.'); });
    return () => { alive = false; loaded?.revoke?.(); };
  }, [source]);

  // the window's size follows the view's (a phone turned, a window resized)
  useEffect(() => {
    const el = view.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setFrame(fitFrame(r.width, r.height));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const img = photo ? { w: photo.width, h: photo.height } : null;
  const scale = img ? coverScale(img, frame) * zoom : 1;
  // a resized window keeps the photo covering it
  // (on the frame's size only: a zoom or a move clamps as it happens)
  useEffect(() => { if (img) setPan((p) => clampPan(img, frame, zoom, p.x, p.y)); }, [frame.w, frame.h]);

  const zoomTo = (z) => {
    if (!img) return;
    const next = Math.min(ZOOM_MAX, Math.max(1, z));
    setZoom(next);
    setPan((p) => clampPan(img, frame, next, p.x, p.y));
  };
  const moveBy = (dx, dy) => { if (img) setPan((p) => clampPan(img, frame, zoom, p.x + dx, p.y + dy)); };

  // the wheel zooms; added by hand so it can stop the page scrolling behind
  const zoomBy = useRef(null);
  zoomBy.current = (f) => zoomTo(zoom * f);
  useEffect(() => {
    const el = view.current;
    if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); zoomBy.current(e.deltaY < 0 ? 1.08 : 1 / 1.08); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // one finger (or the mouse) moves it; two pinch to zoom
  const pointers = useRef(new Map());
  const pinch = useRef(null);
  const spread = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const onPointerDown = (e) => {
    if (!img) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) pinch.current = { d: spread(), z: zoom };
  };
  const onPointerMove = (e) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) { zoomTo((pinch.current.z * spread()) / (pinch.current.d || 1)); return; }
    moveBy(e.clientX - prev.x, e.clientY - prev.y);
  };
  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onKeyDown = (e) => {
    const d = e.shiftKey ? 40 : 10;
    const by = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (by) { e.preventDefault(); moveBy(...by); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(zoom * 1.1); }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomTo(zoom / 1.1); }
  };

  const use = async () => {
    if (!photo || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const rect = cropRect(img, frame, zoom, pan.x, pan.y);
      const file = await exportFrame(photo, rect, framedSize(rect));
      await onUse(file);
    } catch (err) {
      setFailure(err.message || 'That photo didn’t save. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="sn-dialog-scrim sn-framer-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sn-dialog sn-framer" role="dialog" aria-modal="true" aria-labelledby="sn-framer-h" aria-describedby="sn-framer-b" ref={box}>
        <h2 id="sn-framer-h" className="sn-dialog-h">{of > 1 ? `Frame photo ${step} of ${of}` : 'Frame your photo'}</h2>
        <p id="sn-framer-b" className="sn-framer-b">
          Drag it and zoom until the frame holds what matters. What’s inside the frame is what people see, on the event’s card and its page, the same shape as every other event.
        </p>
        <div
          className={`sn-framer-view${photo ? ' is-ready' : ''}`} ref={view} tabIndex={0}
          role="group" aria-label="The photo in its frame. Arrow keys move it; plus and minus zoom."
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          {photo && (
            <img
              className="sn-framer-img" src={photo.url} alt="" draggable={false}
              style={{ width: img.w * scale, height: img.h * scale, transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px)` }}
            />
          )}
          <div className="sn-framer-frame" style={{ width: frame.w, height: frame.h }} aria-hidden="true" />
          {!photo && !failure && <div className="sn-framer-wait"><Spinner label="Opening the photo" /></div>}
        </div>
        <div className="sn-framer-zoom">
          <label className="sn-framer-zoom-l">
            <span className="sn-label">Zoom</span>
            <input type="range" min="1" max={ZOOM_MAX} step="0.01" value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} disabled={!photo || busy} />
          </label>
          <button type="button" className="sn-act" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} disabled={!photo || busy}>Centre it again</button>
        </div>
        {failure && <p className="sn-failure" role="alert">{failure}</p>}
        <div className="sn-dialog-acts sn-framer-acts">
          <button type="button" className="btn" onClick={of > 1 ? onSkip : close} disabled={busy}>{of > 1 ? 'Skip this one' : 'Cancel'}</button>
          <button type="button" className="btn forest" onClick={use} disabled={!photo || busy}>{busy ? 'Saving…' : 'Use this framing'}</button>
        </div>
      </div>
    </div>
  );
}
