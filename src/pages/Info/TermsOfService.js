import React from 'react';
import SEO from '../../components/seo/SEO/SEO';
import { generatePageSEO } from '../../utils/seoData';
import LegalDoc from './LegalDoc';

const sections = [
  {
    id: 'acceptance',
    title: 'Acceptance of these terms',
    body: (
      <p>
        By visiting Conscious Café, ordering from us, booking a wellness session, or using
        our website, you agree to these terms. Please read them. They explain what you can
        expect from us and what we ask of you.
      </p>
    ),
  },
  {
    id: 'services',
    title: 'What we offer',
    body: (
      <>
        <p>Conscious Café is a vegetarian café and wellness space near Auroville. Our offerings include:</p>
        <ul>
          <li><strong>Dining</strong>: vegetarian and vegan food, specialty coffee, and house-made drinks, served in the café.</li>
          <li><strong>Takeaway and delivery</strong>: available within our local service area.</li>
          <li><strong>Wellness sessions</strong>: ice bath (cold therapy), sauna (heat therapy) and yogashala (yoga) sessions.</li>
          <li><strong>Community space</strong>: a space for workshops, events and gatherings.</li>
          <li><strong>Workshops and events</strong>: hosted by us and by visiting facilitators.</li>
        </ul>
        <p>Availability of menu items, sessions and events can change with the season, demand and staffing.</p>
      </>
    ),
  },
  {
    id: 'ordering-payment',
    title: 'Ordering and payment',
    body: (
      <>
        <p>
          Prices are listed in Indian Rupees (INR); GST is added on your bill. At the café we
          accept cash, UPI and major digital wallets, and cards. We may decline or cancel an
          order where an item is unavailable or where details cannot be confirmed.
        </p>
        <p>
          Online payments are handled by our payment partners. An order paid online is placed
          only once the payment is confirmed: if a payment fails or is declined, nothing is
          ordered.
        </p>
        <p>
          When you pay for a delivery order on this website, you pay through Razorpay, and
          the order reaches our kitchen once Razorpay confirms the payment. A paid order
          can’t be changed online. To cancel it, call us before we have started preparing it
          and we will refund it in full. If we cannot make an order you have paid for, we
          cancel it and refund the full amount. Refunds go back to the way you paid; how soon
          one shows in your account depends on your bank.
        </p>
      </>
    ),
  },
  {
    id: 'delivery',
    title: 'Delivery and takeaway',
    body: (
      <>
        <p>
          We deliver within 6 km of the café, and delivery within that distance is free. Our
          delivery partner brings your order; estimated times are guidance rather than a
          guarantee: preparation time, weather and traffic can affect them.
        </p>
        <p>
          We use eco-friendly packaging where we can, and a packaging charge applies per
          dish on delivery and takeaway orders. It is itemised on your bill at checkout,
          before GST. Some items, such as cold-pressed juices, are best enjoyed soon after
          delivery.
        </p>
      </>
    ),
  },
  {
    id: 'wellness',
    title: 'Wellness sessions and your health',
    body: (
      <>
        <p>
          Ice bath, sauna and yoga sessions can carry risk if you have certain health
          conditions. Before taking part, please:
        </p>
        <ul>
          <li>Consult a healthcare provider if you are pregnant, or have heart, blood-pressure, circulatory or other relevant conditions.</li>
          <li>Tell our team about any condition that may affect your safety during a session.</li>
          <li>Follow the guidance of our staff and facilitators at all times.</li>
        </ul>
        <p>
          You take part in wellness sessions at your own discretion. Any wellness information
          we share is general and is not medical advice.
        </p>
      </>
    ),
  },
  {
    id: 'allergens',
    title: 'Allergens and dietary information',
    body: (
      <p>
        Our kitchen handles nuts, gluten, soy, dairy and other allergens, and we cannot
        guarantee a dish is completely free from traces of them. Please tell our team about
        any allergy or dietary restriction before you order so we can guide you to suitable
        choices.
      </p>
    ),
  },
  {
    id: 'bookings',
    title: 'Bookings, cancellations and refunds',
    body: (
      <>
        <p>
          For reservations, wellness sessions, workshops and events, we ask for reasonable
          notice if your plans change so we can offer the space to someone else.
        </p>
        <ul>
          <li>An order can be cancelled, and is refunded in full, until we have begun preparing it. A delivery order paid on this website can’t be changed once paid (see Ordering and payment above).</li>
          <li>Some events and group bookings have their own terms, which we will share when you book.</li>
        </ul>
        <p>If something is not right with your order or experience, contact us and we will make it right.</p>
      </>
    ),
  },
  {
    id: 'sanctuary-payments',
    title: 'Ice bath and sauna: payment, cancellation and refunds',
    body: (
      <>
        <p>
          Ice bath, Ayurvedic sauna and contrast sessions are booked and paid for online at{' '}
          <a href="/sanctuary/restore">consciouscafe.in/sanctuary/restore</a>, through Razorpay.
          Prices are shown per person, and GST is added at checkout.
        </p>
        <ul>
          <li>
            Your place is held for a few minutes while you pay. If the payment does not go
            through, nothing is charged and the place is released.
          </li>
          <li>
            To cancel, call or WhatsApp us on <a href="tel:+918754561269">+91 87545 61269</a>{' '}
            or write to <a href="mailto:hello@consciouscafe.in">hello@consciouscafe.in</a>. Our team
            cancels the booking and refunds the full amount you paid, GST included.
          </li>
          <li>If we have to cancel a session, we refund the full amount.</li>
          <li>
            If your payment reaches us after the last place has been taken, we cancel the
            booking and refund the full amount automatically.
          </li>
          <li>
            Refunds go back through Razorpay to the account or card you paid from. How long they
            take to appear depends on your bank, usually a few working days.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'sanctuary-events',
    title: 'Sanctuary classes and events: payment, cancellation and refunds',
    body: (
      <>
        <p>
          Classes, workshops and events at Conscious Sanctuary are run by independent organisers.
          When one has a price, you pay for your place online through Razorpay when you reserve,
          and we take the payment on the organiser’s behalf. Free events are reserved without payment.
        </p>
        <ul>
          <li>
            Prices are per person, or per option where an event offers several (an option such as a
            couple’s may count as more than one place). 5% tax is added at checkout, and you see the
            total before you pay.
          </li>
          <li>
            Your places are held for 10 minutes while you pay. If the payment does not go through,
            nothing is charged and the places are released.
          </li>
          <li>
            To cancel your place before the event begins, call or WhatsApp us on{' '}
            <a href="tel:+918754561269">+91 87545 61269</a> or write to{' '}
            <a href="mailto:hello@consciouscafe.in">hello@consciouscafe.in</a>. We refund the full
            amount you paid, tax included.
          </li>
          <li>If the organiser or we cancel the event, or it is taken off the calendar, we refund the full amount automatically.</li>
          <li>
            If your payment reaches us after the last place has been taken, or you already had a
            place, we refund the full amount automatically.
          </li>
          <li>
            Refunds go back through Razorpay to the account or card you paid from. How long they
            take depends on your bank, usually a few working days.
          </li>
          <li>Each organiser is responsible for the class or event they run.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'house',
    title: 'In our space',
    body: (
      <>
        <p>To keep the café calm and welcoming for everyone, we ask guests to:</p>
        <ul>
          <li>Be considerate of the quiet, mindful atmosphere and of other guests.</li>
          <li>Support our low-waste approach and reusable packaging.</li>
          <li>Respect others' privacy when taking photos or filming, especially during wellness sessions and events.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'intellectual-property',
    title: 'Intellectual property',
    body: (
      <p>
        Our recipes, menus, branding, photography and website content belong to Conscious
        Café and may not be copied or used commercially without our permission.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Limitation of liability',
    body: (
      <p>
        We work hard to deliver good food and a safe, well-run space. To the extent permitted
        by law, our liability for any order or service is limited to its value. Nothing in
        these terms limits liability that cannot be limited under applicable law.
      </p>
    ),
  },
  {
    id: 'governing-law',
    title: 'Governing law',
    body: (
      <p>
        These terms are governed by the laws of India and the State of Tamil Nadu. We would
        always rather resolve a concern through a friendly conversation, but any disputes fall
        under the jurisdiction of the courts of Pondicherry.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        We may update these terms as our services or legal obligations change. Continuing to
        use our services after an update means you accept the revised terms. The date at the
        top of this page shows when we last changed them.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <div className="legal-contact">
        <p className="legal-contact-name">Conscious Café</p>
        <p>Near Auroville, Pondicherry, Tamil Nadu, India</p>
        <p>
          <a href="mailto:hello@consciouscafe.in">hello@consciouscafe.in</a><br />
          <a href="tel:+918754561269">+91 87545 61269</a>
        </p>
      </div>
    ),
  },
];

const TermsOfService = () => {
  const seoData = generatePageSEO('terms-of-service');

  return (
    <>
      <SEO
        title={seoData.title}
        description={seoData.description}
        keywords={seoData.keywords}
        url={seoData.url}
      />
      <LegalDoc
        eyebrow="Conscious Café · Legal"
        title="Terms of Service"
        updated="14 December 2026"
        intro={
          <p>
            These terms cover how we serve you: in the café, online, and across our wellness
            sessions, workshops and events. They are written plainly so you know where you
            stand when you visit or order.
          </p>
        }
        disclaimer={
          <p>
            <strong>A note:</strong> Conscious Café is an independent business near Auroville,
            Pondicherry. We are not affiliated with, endorsed by, or part of the Auroville
            Foundation.
          </p>
        }
        sections={sections}
      />
    </>
  );
};

export default TermsOfService;
