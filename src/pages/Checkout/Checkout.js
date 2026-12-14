import React, { useState, useEffect } from 'react';
import { sendToWhatsApp } from '../../utils/whatsapp';
import { usePackagingRates } from '../../hooks/usePackagingRates';
import { calcTotals } from '../../utils/totals';
import { useAuth } from '../../context/AuthContext';
import { saveWebsiteOrder } from '../../services/accountService';
import { makeOrderRef, buildOrderPayload, phoneDigitsOk } from '../../utils/account';
import { useAccountPrefill } from '../../hooks/useAccountPrefill';
import SignedInAs from '../../components/auth/SignedInAs';
import { useOrderingState } from '../../hooks/useOrderingState';
import { placeOrder } from '../../services/foodOrderService';
import { checkoutMode, closedMessage, orderLines, orderErrorMessage } from '../../utils/websiteOrdering';

const money = (n) =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const WhatsAppGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.479 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" fill="currentColor"/>
  </svg>
);

const Checkout = ({ isOpen, onClose, cartItems = [], onOrderComplete }) => {
  const [customerInfo, setCustomerInfo] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    distance: ''
  });

  const [errors, setErrors] = useState({});
  const [distanceError, setDistanceError] = useState('');

  // Signed in: the account's email, fixed (so the order shows under Your
  // account), and its name; the name goes again on sign-out.
  const { session } = useAuth();
  const { accountEmail } = useAccountPrefill(setCustomerInfo, { email: false });
  const email = accountEmail || customerInfo.email;

  // Every order here is a delivery, so every dish is packed and carries its
  // category's packaging charge — the same rate card the POS bills from, read
  // live from Supabase each time this drawer opens.
  const { rates: packagingRates, loading: ratesLoading } = usePackagingRates(isOpen);
  const { subtotal, packaging, packagingKnown, gst, total } = calcTotals(cartItems, packagingRates);
  // Rates still in flight are not a failure — only warn once the fetch is done
  // and we still have nothing, so the wording doesn't flash on every open.
  const packagingPending = !packagingKnown && !ratesLoading;

  // Paying online (Mise OS Settings → Online orders, read live on each open):
  // 'online' pays through Razorpay; 'closed' shows the hours and takes
  // nothing; 'whatsapp' — switched off, or not deployed yet — is the old way.
  const { state: ordering, loading: orderingLoading } = useOrderingState(isOpen);
  const [closedNow, setClosedNow] = useState(null);  // the state a 'closed' refusal sent back
  const mode = orderingLoading ? 'loading' : checkoutMode(closedNow || ordering);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState(null);
  // The bill the server priced, when it differed from this page's (a price
  // changed while the bag sat in the browser) — shown, and sent back as the
  // total the guest agreed to.
  const [serverBill, setServerBill] = useState(null);
  useEffect(() => { setServerBill(null); setPayError(null); }, [cartItems]);
  useEffect(() => { if (isOpen) { setClosedNow(null); setPaying(false); } }, [isOpen]);
  const bill = serverBill ? { ...serverBill, packagingKnown: true } : { subtotal, packaging, packagingKnown, gst, total };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setCustomerInfo(prev => ({
      ...prev,
      [name]: value
    }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
    if (name === 'distance' && distanceError) {
      setDistanceError('');
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (!customerInfo.name.trim()) {
      newErrors.name = 'Your name, please.';
    }

    if (!customerInfo.phone.trim()) {
      newErrors.phone = 'A phone number we can reach you on.';
    } else if (!phoneDigitsOk(customerInfo.phone)) {
      newErrors.phone = 'A mobile number, 10 digits (or with the country code)';
    }

    if (!email.trim()) {
      newErrors.email = 'An email, for your order.';
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      newErrors.email = 'That email doesn’t look right.';
    }

    // Delivery details validation
    if (!customerInfo.address.trim()) {
      newErrors.address = 'Where should we bring it?';
    }

    // Distance validation
    const distance = parseFloat(customerInfo.distance);
    if (!customerInfo.distance.trim() || isNaN(distance) || distance <= 0) {
      setDistanceError('How far from the café, in km?');
      setErrors(newErrors);
      return false;
    } else if (distance > 6) {
      setDistanceError('We deliver within 6 km of the café.');
      setErrors(newErrors);
      return false;
    } else {
      setDistanceError('');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // The bag goes to Mise OS as what-and-how-many; it prices the order, holds
  // it and sends back Razorpay's page. The bag is kept: it is emptied on the
  // return page once the payment is confirmed, so a failed payment loses nothing.
  const payOnline = async (info) => {
    setPaying(true);
    setPayError(null);
    try {
      const res = await placeOrder({
        lines: orderLines(cartItems),
        name: info.name.trim(),
        phone: info.phone,
        email: info.email.trim(),
        address: info.address.trim(),
        distanceKm: parseFloat(info.distance),
        notes: info.notes.trim(),
        expectedTotal: bill.total,
      });
      window.location.assign(res.redirectUrl);
    } catch (err) {
      setPaying(false);
      if (err.word === 'price_changed' && err.body?.bill) {
        setServerBill(err.body.bill);
        setPayError(orderErrorMessage('price_changed', { total: err.body.bill.total }));
      } else if (err.word === 'closed') {
        setClosedNow(err.body?.ordering || { enabled: true, open_now: false });
      } else {
        setPayError(orderErrorMessage(err.word, { dishes: err.body?.dishes }));
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (mode === 'online') {
      if (!paying && validateForm()) payOnline({ ...customerInfo, email });
      return;
    }
    if (mode !== 'whatsapp') return;

    if (validateForm()) {
      const info = { ...customerInfo, email };
      // A ref for the chat and for Your account. The record is saved first and
      // never awaited: WhatsApp has to open inside this tap (a pop-up blocker
      // refuses it after an await), and the order travels on WhatsApp whether
      // or not the save lands.
      const ref = makeOrderRef();
      saveWebsiteOrder(
        buildOrderPayload(ref, cartItems, info, calcTotals(cartItems, packagingRates)),
        session?.access_token,
      ).catch(() => {});
      sendToWhatsApp(cartItems, info, packagingRates, ref);

      // Clear cart and close checkout
      onOrderComplete();
      onClose();

      // Show success message
      alert('Order sent to WhatsApp! We will contact you shortly to confirm your order.');
    }
  };

  return (
    <>
      <div className={`scrim ${isOpen ? 'open' : ''}`} onClick={onClose} />
      <aside className={`drawer checkout-drawer ${isOpen ? 'open' : ''}`} aria-hidden={!isOpen}>
        <div className="drawer-head">
          <h3>Checkout</h3>
          <button className="x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <form className="co-form" onSubmit={handleSubmit}>
          <div className="drawer-body">
            {/* Order Summary */}
            <section className="co-summary">
              <div className="co-sec-label">Your order</div>
              {cartItems.map(item => (
                <div className="co-sum-row" key={item.id}>
                  <span>{item.name} × {item.quantity}</span>
                  <span>{money(item.price * item.quantity)}</span>
                </div>
              ))}
              <div className="co-sum-row muted">
                <span>Subtotal</span>
                <span>{money(bill.subtotal)}</span>
              </div>
              <div className="co-sum-row muted">
                <span>Packaging</span>
                <span>
                  {bill.packagingKnown ? money(bill.packaging) : ratesLoading ? '…' : 'Confirmed on order'}
                </span>
              </div>
              <div className="co-sum-row muted">
                <span>GST (5%)</span>
                <span>{money(bill.gst)}</span>
              </div>
            </section>

            {/* Delivery Details */}
            <section className="co-fields">
              <div className="co-sec-label">Delivery details</div>
              <p className="co-required">Everything is needed unless it says optional.</p>

              <div className="co-group">
                <label htmlFor="name">Your name</label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  autoComplete="name"
                  value={customerInfo.name}
                  onChange={handleInputChange}
                  maxLength={80}
                  className={`co-input ${errors.name ? 'error' : ''}`}
                />
                {errors.name && <span className="co-error">{errors.name}</span>}
              </div>

              <div className="co-group">
                <label htmlFor="phone">Phone number</label>
                <input
                  type="tel"
                  id="phone"
                  name="phone"
                  value={customerInfo.phone}
                  onChange={handleInputChange}
                  className={`co-input ${errors.phone ? 'error' : ''}`}
                />
                {errors.phone && <span className="co-error">{errors.phone}</span>}
              </div>

              {accountEmail ? <SignedInAs email={accountEmail} /> : (
                <div className="co-group">
                  <label htmlFor="email">Email</label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    autoComplete="email"
                    value={customerInfo.email}
                    onChange={handleInputChange}
                    maxLength={200}
                    className={`co-input ${errors.email ? 'error' : ''}`}
                  />
                  {errors.email
                    ? <span className="co-error">{errors.email}</span>
                    : <p className="co-hint">Sign in with this email any time to see the order under Your account.</p>}
                </div>
              )}

              <div className="co-group">
                <label htmlFor="address">Delivery address</label>
                <textarea
                  id="address"
                  name="address"
                  value={customerInfo.address}
                  onChange={handleInputChange}
                  maxLength={500}
                  rows="3"
                  className={`co-input co-textarea ${errors.address ? 'error' : ''}`}
                  placeholder="Enter your full delivery address with landmarks"
                ></textarea>
                {errors.address && <span className="co-error">{errors.address}</span>}
              </div>

              <div className="co-group">
                <label htmlFor="distance">Distance from the café (km)</label>
                <input
                  type="number"
                  id="distance"
                  name="distance"
                  value={customerInfo.distance}
                  onChange={handleInputChange}
                  min="0"
                  max="6"
                  step="0.1"
                  className={`co-input ${distanceError ? 'error' : ''}`}
                  placeholder="Enter distance in km (e.g., 2.5)"
                />
                {distanceError && <span className="co-error">{distanceError}</span>}
                <p className="co-hint">📍 Delivery only available within 6 km radius from our cafe</p>
              </div>

              <div className="co-group">
                <label htmlFor="notes">Anything we should know? (optional)</label>
                <textarea
                  id="notes"
                  name="notes"
                  value={customerInfo.notes}
                  onChange={handleInputChange}
                  maxLength={1000}
                  rows="2"
                  className="co-input co-textarea"
                  placeholder="Special requests or delivery instructions"
                ></textarea>
              </div>
            </section>
          </div>

          <div className="drawer-foot">
            <div className="ftot">
              <span className="l">{packagingPending && !serverBill ? 'Subtotal + GST' : 'Total'}</span>
              <span className="v">{money(bill.total)}</span>
            </div>
            {payError && <p className="co-pay-error" role="alert">{payError}</p>}

            {mode === 'loading' && (
              <button type="button" className="btn solid co-submit" disabled>One moment…</button>
            )}

            {mode === 'online' && (
              <>
                <button type="submit" className="btn solid co-submit" disabled={paying}>
                  {paying ? 'Taking you to Razorpay…' : `Pay ${money(bill.total)} online`}
                </button>
                <p className="co-note">
                  {packagingPending && !serverBill
                    ? 'Packaging is charged per dish; you’ll see the full total before you pay. '
                    : ''}
                  You pay on Razorpay’s secure page. As soon as the payment is confirmed, your order goes to our kitchen.
                </p>
              </>
            )}

            {mode === 'closed' && (
              <>
                <p className="co-closed" role="status">{closedMessage(closedNow || ordering)}</p>
                <p className="co-note">Your bag is kept here for when we’re open.</p>
              </>
            )}

            {mode === 'whatsapp' && (
              <>
                <button type="submit" className="btn solid co-submit">
                  <WhatsAppGlyph />
                  <span>Send the order on WhatsApp</span>
                </button>
                <p className="co-note">
                  {packagingPending
                    ? "Packaging for delivery is charged per dish and will be added when we confirm, so the total above is not yet final. Your order is sent via WhatsApp, and we'll confirm availability and arrange delivery."
                    : "Delivery orders travel in packaging charged per dish. Your order is sent via WhatsApp, and we'll confirm availability and arrange delivery."}
                </p>
              </>
            )}
          </div>
        </form>
      </aside>
    </>
  );
};

export default Checkout;
