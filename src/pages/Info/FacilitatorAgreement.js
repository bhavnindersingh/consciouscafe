import React from 'react';
import { Link } from 'react-router-dom';
import SEO from '../../components/seo/SEO/SEO';
import { generatePageSEO } from '../../utils/seoData';
import { FACILITATOR_AGREEMENT } from '../../data/facilitatorAgreement';
import LegalDoc from './LegalDoc';

// The same words the organiser agrees to in the pop-up (HostPage.js), from one module.
const sections = FACILITATOR_AGREEMENT.sections.map((s) => ({
  id: s.id,
  title: s.title,
  body: <>{s.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</>,
}));

const FacilitatorAgreement = () => {
  const seoData = generatePageSEO('facilitator-agreement');

  return (
    <>
      <SEO
        title={seoData.title}
        description={seoData.description}
        keywords={seoData.keywords}
        url={seoData.url}
      />
      <LegalDoc
        eyebrow="Conscious Sanctuary · Legal"
        title={FACILITATOR_AGREEMENT.title}
        updated={FACILITATOR_AGREEMENT.updated}
        intro={
          <p>
            Organisers agree to this when they ask to hold classes, workshops or events with
            Conscious Sanctuary. It says what the Space provides, what the
            Facilitator is responsible for, and who carries the risk of the Activities. It is
            for organisers only: guests who book a place or a session, or order food, never sign it.
          </p>
        }
        disclaimer={
          <p>
            <strong>How it is agreed:</strong> organisers read it and agree when they send
            their introduction at <Link to="/sanctuary/host">Organise with the Sanctuary</Link>.
            Agreeing there is their signature; we keep the version and the time with their
            request. Questions about it: <a href="mailto:hello@consciouscafe.in">hello@consciouscafe.in</a>.
          </p>
        }
        sections={sections}
      />
    </>
  );
};

export default FacilitatorAgreement;
