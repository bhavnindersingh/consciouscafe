import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import AgreementDialog from './AgreementDialog';
import { acceptAgreement } from '../../services/sanctuaryService';
import { FACILITATOR_AGREEMENT, needsAgreement } from '../../data/facilitatorAgreement';

/**
 * An approved organiser who agreed to an older Facilitator Agreement (or none)
 * is asked to agree to this one: a note on their dashboard (AgreementNote), and
 * before any event with a price goes for review (agreeFirst). Free events are
 * never held up. Agreeing goes through acceptAgreement (the database records
 * the version and the time); the organiser record is then updated in place.
 */

export const AGREE_FIRST = 'To send an event with a price for review, agree to the updated facilitator agreement first.';

const Gate = createContext({ needed: false, ask: async () => true, agreeFirst: async () => {} });

export const useAgreementGate = () => useContext(Gate);

const priced = (rows) => [].concat(rows || []).some((o) => Number(o?.price_inr) > 0);

export function AgreementGate({ host, onAgreed, children }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const waiting = useRef(null);
  const needed = needsAgreement(host);

  const settle = (ok) => {
    setOpen(false);
    const done = waiting.current;
    waiting.current = null;
    done?.(ok);
  };

  // → true once they've agreed (straight away when they already had)
  const ask = useCallback(() => {
    if (!needsAgreement(host)) return Promise.resolve(true);
    return new Promise((resolve) => { waiting.current = resolve; setError(null); setOpen(true); });
  }, [host]);

  // before sending these for review: throws (the dashboard shows it) when there's a price and they say no
  const agreeFirst = useCallback(async (rows) => {
    if (!priced(rows) || !needsAgreement(host)) return;
    if (!(await ask())) throw new Error(AGREE_FIRST);
  }, [ask, host]);

  const agree = async () => {
    setBusy(true); setError(null);
    try {
      const rec = await acceptAgreement(FACILITATOR_AGREEMENT.version);
      onAgreed({ ...host, ...(rec || {}) });
      settle(true);
    } catch (e) {
      setError('That didn’t save. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const value = useMemo(() => ({ needed, ask, agreeFirst }), [needed, ask, agreeFirst]);
  return (
    <Gate.Provider value={value}>
      {children}
      {open && (
        <AgreementDialog update name={host?.display_name} busy={busy} error={error} onAgree={agree} onClose={() => settle(false)} />
      )}
    </Gate.Provider>
  );
}

/** The note on the dashboard, while they haven't agreed. */
export function AgreementNote() {
  const { needed, ask } = useAgreementGate();
  if (!needed) return null;
  return (
    <div className="sn-nudge sn-agree-note" role="region" aria-label="Updated facilitator agreement">
      <p>
        <strong>We’ve updated the Facilitator Agreement.</strong> Guests now pay online for paid events,
        and we pay you within 7 days after each event, less our 10% and Razorpay’s charge. Please read
        it and agree before you send a paid event for review.
      </p>
      <button type="button" className="btn" onClick={() => ask()}>Read and agree</button>
    </div>
  );
}
