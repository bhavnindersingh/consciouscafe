import React, { useCallback, useRef } from 'react';
import { useFocusTrap } from './parts';
import { FACILITATOR_AGREEMENT as A } from '../../data/facilitatorAgreement';

/**
 * The facilitator agreement, read and agreed before an organiser's introduction
 * is sent. The introduction form opens it once everything in the form is right,
 * never by itself. "Agree and continue" sends the introduction with the
 * agreement's version (the database stamps the time); "Go back" or Escape
 * returns to the form with everything still typed, and nothing is sent.
 *
 * Not ConfirmDialog: that's an alertdialog for destructive choices (red verb,
 * focus on Keep). Here focus starts on the text, so it can be scrolled from the
 * keyboard, and never on Agree. A tap outside doesn't close it.
 *
 * Focus goes back to `returnRef` (the form's Send button) when it closes —
 * after Go back, Escape or a failed send. `close` keeps one identity while it's
 * open (busy is read through a ref), so the trap isn't torn down mid-send.
 *
 * `update`: an organiser already with us, asked to agree to a newer version
 * (agreementGate.js). Then the words say so, and Agree records it, nothing else.
 *
 * Only the heading, the one signature line and the two buttons are pinned;
 * everything else is in the scrolling text, so on a short phone screen the
 * buttons are never pushed out of sight (the dialog itself scrolls as a floor).
 */
export default function AgreementDialog({ name, email, busy, onAgree, onClose, returnRef, update = false, error = null }) {
  const box = useRef(null);
  const text = useRef(null);
  const busyNow = useRef(busy);
  busyNow.current = busy;
  const close = useCallback(() => { if (!busyNow.current) onClose(); }, [onClose]);
  useFocusTrap(box, close, text, returnRef);
  return (
    <div className="sn-dialog-scrim">
      <div className="sn-dialog sn-agree" role="dialog" aria-modal="true" aria-labelledby="sn-agree-h" aria-describedby="sn-agree-lede" ref={box}>
        <h2 id="sn-agree-h" className="sn-dialog-h">Facilitator agreement</h2>
        <div className="sn-agree-text" ref={text} tabIndex={0} role="region" aria-label={A.fullTitle}>
          <p id="sn-agree-lede" className="sn-agree-lede">
            {update
              ? 'We’ve updated this agreement: guests now pay online for paid events, and section 6, Payments and payouts, says how you are paid. Please read it and agree to it.'
              : 'Before your introduction goes to the Conscious team, please read this and agree to it.'}
            {' '}In it, you are “the Facilitator” and Conscious Sanctuary is “the Space”.
          </p>
          <h3 className="sn-agree-title">{A.fullTitle}</h3>
          {A.sections.map((s, i) => (
            <section key={s.id}>
              <h4>{i + 1}. {s.title}</h4>
              {s.paragraphs.map((p, j) => <p key={j}>{p}</p>)}
            </section>
          ))}
          <p className="sn-agree-record">
            {update
              ? <>We keep a record of this version of the agreement ({A.updated}) and the time you agreed.</>
              : <>We keep a record with your introduction: {email ? <>your email ({email}), </> : null}this
                version of the agreement ({A.updated}) and the time you agreed.</>}
            {' '}You can read it again any time: Facilitator agreement, at the foot of every page.
          </p>
        </div>
        <p className="sn-agree-sign">
          Agreeing is your signature{name ? <>, as <strong>{name}</strong></> : null}{update ? '.' : ', and sends your introduction.'}
        </p>
        {error && <p className="sn-failure" role="alert">{error}</p>}
        <div className="sn-dialog-acts">
          <button type="button" className="btn" onClick={close} disabled={busy}>Go back</button>
          <button type="button" className="btn forest" onClick={onAgree} disabled={busy}>{busy ? (update ? 'Saving…' : 'Sending…') : (update ? 'Agree' : 'Agree and continue')}</button>
        </div>
      </div>
    </div>
  );
}
