import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SEO from '../../components/seo/SEO/SEO';
import { paymentStatus } from '../../services/sanctuaryPayService';
import { CAFE_PHONE, CAFE_PHONE_TEL, CAFE_WHATSAPP_URL, STATUS_POLL_MS } from '../../constants/wellness';
import { keepPolling } from '../../utils/wellness';
import { payOrderFromReturn, payStateCopy, PAY_STATES, rupees } from '../../utils/sanctuaryPay';
import { formatLongDay, formatClock, ticketsSummary } from '../../utils/sanctuary';
import { Reveal, Spinner } from './parts';
import './sanctuary.css';
import '../Wellness/wellness.css';

/* Where Razorpay sends a guest back after paying for a place at a paid event:
   /sanctuary/paid?order=CSE…, with Razorpay's own razorpay_* parameters added
   (payOrderFromReturn reads past them). sanctuary-pay-status is asked every few
   seconds while the payment is `pending`, for up to ~90 s; after that the page
   says so and gives the number. The other states are final the first time
   they are seen. The ice bath's twin is Wellness/BookedPage. */

const PaidPage = () => {
  const [params] = useSearchParams();
  const order = payOrderFromReturn(params);
  const [view, setView] = useState(order ? 'pending' : 'missing'); // a payment state, or 'waiting' / 'missing'
  const [info, setInfo] = useState(null);

  useEffect(() => {
    if (!order) return undefined;
    let on = true;
    let timer = null;
    const startedAt = Date.now();
    const ask = async () => {
      let state = 'pending';
      try {
        const res = await paymentStatus(order);
        if (!on) return;
        setInfo(res);
        state = PAY_STATES.includes(res.state) ? res.state : 'pending';
      } catch (e) {
        if (!on) return;
        if (e && e.word === 'not_found') { setView('missing'); return; }
        // a blip: keep asking while there is time
      }
      if (keepPolling(state, startedAt)) { setView('pending'); timer = setTimeout(ask, STATUS_POLL_MS); }
      else setView(state === 'pending' ? 'waiting' : state);
    };
    ask();
    return () => { on = false; if (timer) clearTimeout(timer); };
  }, [order]);

  const copy = payStateCopy(view, { name: info?.name, reason: info?.reason });
  const known = info && info.title && info.startsAt;
  const showFacts = known && ['confirmed', 'pending', 'waiting', 'refund'].includes(view);
  const eventPath = info?.offeringId ? `/sanctuary/${info.offeringId}` : '/sanctuary';

  return (
    <main className="sn-view wl-view">
      <SEO title="Your booking | Conscious Sanctuary" description="Classes, workshops and evenings at Conscious Sanctuary, Auroville Road." noIndex />
      <div className="wl-result">
        <div className="wl-result-inner">
          <Reveal><span className="eyebrow">Conscious Sanctuary</span></Reveal>
          {/* a live region: the pending → confirmed change is announced */}
          <div role="status" aria-live="polite">
            <Reveal delay={1} as="h1" className="display">{copy.heading}</Reveal>
            <Reveal delay={2} as="p" className="lede">{copy.body}</Reveal>
          </div>

          {view === 'pending' && <Spinner label="Checking with Razorpay" />}

          {showFacts && (
            <Reveal delay={2}>
              <dl className="sn-facts">
                <div><dt>Event</dt><dd>{info.title}</dd></div>
                <div><dt>When</dt><dd>{formatLongDay(info.startsAt)}, {formatClock(info.startsAt)}</dd></div>
                <div>
                  <dt>Places</dt>
                  <dd>
                    {info.seats} {info.seats === 1 ? 'place' : 'places'}
                    {ticketsSummary(info.tickets) ? ` (${ticketsSummary(info.tickets)})` : ''}
                  </dd>
                </div>
                {Number.isFinite(info.amountPaise) && (
                  <div>
                    <dt>{view === 'refund' ? 'Refund' : view === 'confirmed' ? 'Paid' : 'Amount'}</dt>
                    <dd>
                      {rupees(info.amountPaise)}
                      {Number.isFinite(info.taxPaise) && info.taxPaise > 0 ? ` (includes ${rupees(info.taxPaise)} tax)` : ''}
                    </dd>
                  </div>
                )}
                {order && <div><dt>Order</dt><dd>{order}</dd></div>}
              </dl>
            </Reveal>
          )}

          <Reveal delay={3} className="wl-result-acts">
            {view === 'confirmed' && <Link className="btn" to={eventPath}>See the event</Link>}
            {view === 'confirmed' && <Link className="sn-act" to="/account">Your account</Link>}
            {view === 'failed' && <Link className="btn forest" to={eventPath}>Try again</Link>}
            {(view === 'waiting' || view === 'cancelled' || view === 'missing') && <a className="btn" href={CAFE_PHONE_TEL}>Call {CAFE_PHONE}</a>}
            {view !== 'pending' && <Link className="sn-act" to="/sanctuary">See what else is on</Link>}
          </Reveal>

          {(view === 'confirmed' || view === 'waiting') && (
            <p className="wl-cancel-line">
              If you can’t make it, message us on <a href={CAFE_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp</a> and we’ll cancel your place and refund you in full.
            </p>
          )}
        </div>
      </div>
    </main>
  );
};

export default PaidPage;
