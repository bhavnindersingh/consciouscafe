import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SEO from '../../components/seo/SEO/SEO';
import { useCart } from '../../context/CartContext';
import { getOrderStatus } from '../../services/foodOrderService';
import { CAFE_PHONE, CAFE_PHONE_TEL, STATUS_POLL_MS } from '../../constants/wellness';
import { keepPolling } from '../../utils/wellness';
import { foodOrderFromReturn, foodStateCopy, isFoodOrderState } from '../../utils/websiteOrdering';
import { Reveal, Spinner } from '../Sanctuary/parts';
import '../Sanctuary/sanctuary.css';
import '../Wellness/wellness.css';

/* Where Razorpay sends the guest back after paying for food:
   /order/placed?order=CWO…, with Razorpay's razorpay_* parameters added
   (foodOrderFromReturn reads past them). website-order-status is asked every
   few seconds while the payment is `pending`, for up to ~90 s; asking is also
   what sends a paid order to the kitchen when the webhook is slow. The bag is
   emptied here, once the order is confirmed — never before, so a failed
   payment loses nothing. */

const money = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const OrderPlacedPage = () => {
  const [params] = useSearchParams();
  const order = foodOrderFromReturn(params);
  const { clearCart, setBagOpen } = useCart();
  const [view, setView] = useState(order ? 'pending' : 'missing'); // an order state, or 'waiting' / 'missing'
  const [info, setInfo] = useState(null);
  const cleared = useRef(false);

  useEffect(() => {
    if (!order) return undefined;
    let on = true;
    let timer = null;
    const startedAt = Date.now();
    const ask = async () => {
      let state = 'pending';
      try {
        const res = await getOrderStatus(order);
        if (!on) return;
        setInfo(res);
        state = isFoodOrderState(res.state) ? res.state : 'pending';
      } catch (e) {
        if (!on) return;
        if (e && e.word === 'not_found') { setView('missing'); return; }
        // a blip — keep asking while there is time
      }
      if (keepPolling(state, startedAt)) { setView('pending'); timer = setTimeout(ask, STATUS_POLL_MS); }
      else setView(state === 'pending' ? 'waiting' : state);
    };
    ask();
    return () => { on = false; if (timer) clearTimeout(timer); };
  }, [order]);

  // Paid: the bag has become an order.
  useEffect(() => {
    if (view === 'confirmed' && !cleared.current) { cleared.current = true; clearCart(); }
  }, [view, clearCart]);

  const copy = foodStateCopy(view, { name: info?.name, refundState: info?.refundState });
  const showBill = info && Array.isArray(info.items) && ['confirmed', 'pending', 'waiting', 'cancelled'].includes(view);

  return (
    <main className="sn-view wl-view">
      <SEO title="Your order | Conscious Café" description="Your delivery order from Conscious Café, Auroville Road." noIndex />
      <div className="wl-result">
        <div className="wl-result-inner">
          <Reveal><span className="eyebrow">Delivery order{info?.ref ? ` · ${info.ref}` : ''}</span></Reveal>
          {/* a live region: the pending → confirmed change is announced */}
          <div role="status" aria-live="polite">
            <Reveal delay={1} as="h1" className="display">{copy.heading}</Reveal>
            <Reveal delay={2} as="p" className="lede">{copy.body}</Reveal>
          </div>

          {view === 'pending' && <Spinner label="Checking with Razorpay" />}

          {showBill && (
            <Reveal delay={2}>
              <dl className="sn-facts">
                {info.items.map((i, n) => (
                  <div key={n}><dt>{i.qty} ×</dt><dd>{i.name}</dd></div>
                ))}
                <div><dt>Packaging</dt><dd>{money(info.packaging)}</dd></div>
                <div><dt>GST</dt><dd>{money(info.gst)}</dd></div>
                <div>
                  <dt>{view === 'cancelled' ? 'Refund' : view === 'confirmed' ? 'Paid' : 'Total'}</dt>
                  <dd>{money(info.total)}</dd>
                </div>
              </dl>
            </Reveal>
          )}

          <Reveal delay={3} className="wl-result-acts">
            {view === 'failed' && (
              <button type="button" className="btn forest" onClick={() => setBagOpen(true)}>Back to your bag</button>
            )}
            {(view === 'confirmed' || view === 'waiting' || view === 'cancelled' || view === 'missing') && (
              <a className="btn" href={CAFE_PHONE_TEL}>Call {CAFE_PHONE}</a>
            )}
            {view !== 'pending' && <Link className="sn-act" to="/menu">See the menu</Link>}
          </Reveal>
        </div>
      </div>
    </main>
  );
};

export default OrderPlacedPage;
