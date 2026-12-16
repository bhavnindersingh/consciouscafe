import React from 'react';
import { Link } from 'react-router-dom';
import LANDING_PAGES from '../../../data/landingPages.json';
import { maps } from '../../../utils/seoData';
import { useAuth } from '../../../context/AuthContext';
import { organiserLabel } from '../../../utils/account';

const shortLabel = (slug) =>
  slug.replace(/-auroville$/, '').replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());


const Printer = ({ s = 15 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="7" rx="1" />
  </svg>
);

const Footer = () => {
  // the organisers' way in: for anyone who isn't one yet, new or coming back; an organiser's own words once known
  const { isHost, hostRow } = useAuth();
  const orgLabel = isHost ? organiserLabel(hostRow) || 'Your events' : 'For organisers';
  return (
    <footer className="footer" id="visit">
      <div className="footer-top">
        <div className="ft-brand">
          <h3 className="ft-statement">Find us under the canopy, on Auroville Road.</h3>
          <Link className="btn on-dark ft-cta" to="/menu">
            See the menu
          </Link>
        </div>

        <div className="ft-col">
          <div className="col-label">Visit</div>
          <p className="line">Kuilapalayam Main Road</p>
          <p className="line">Auroville Road, Tamil Nadu 605101</p>
          <p className="line ft-hours">9:30 am to 9:30 pm, every day but Tuesday</p>
          <a className="ft-arrow" href={maps.directions} target="_blank" rel="noopener noreferrer">Get directions</a>
        </div>

        <div className="ft-col">
          <div className="col-label">Connect</div>
          <a href="https://www.instagram.com/consciouscafe.sanctuary/" target="_blank" rel="noopener noreferrer">Instagram</a>
          <Link className="ft-arrow" to="/visit">Contact us</Link>
          <a href="mailto:hello@consciouscafe.in">hello@consciouscafe.in</a>
          <a href="tel:+918754561269">+91 87545 61269</a>
          <Link className="ft-arrow" to="/account">Your account</Link>
          <Link className="ft-arrow" to="/sanctuary/host">{orgLabel}</Link>
        </div>

        <div className="ft-col">
          <div className="col-label">Menu</div>
          {[
            { id: 'food', label: 'Food' },
            { id: 'drinks', label: 'Drinks' },
            { id: 'patisserie', label: 'Patisserie' },
          ].map(({ id, label }) => (
            <div key={id} className="ft-menu-row">
              <Link className="ft-menu-link" to={`/menu/${id}`}>{label}</Link>
              <Link
                className="ft-print"
                to={`/print-menu?focus=${id}`}
                title={`Print ${label} menu (PDF)`}
                aria-label={`Print ${label} menu`}
              >
                <Printer s={13} />
              </Link>
            </div>
          ))}
          <Link className="ft-arrow" to="/menu">Full menu</Link>
        </div>
      </div>

      <div className="footer-explore">
        <div className="col-label">Explore</div>
        <div className="ft-explore-tags">
          {LANDING_PAGES.map(p => (
            <Link key={p.slug} className="ft-tag" to={`/${p.slug}`}>
              {shortLabel(p.slug)}
            </Link>
          ))}
        </div>
      </div>

      <div className="footer-bottom">
        <div className="ft-copy">
          <p>© 2026 Conscious Café, Auroville Road</p>
          {/* the legal entity, as on the GST certificate — WhatsApp's display-name review looks for this line */}
          <p className="ft-entity">Conscious Cafe is operated by Kavas Conscious Living LLP · GSTIN 33AAZFK1715F1ZA</p>
        </div>
        <nav className="ft-legal" aria-label="Legal">
          <Link to="/privacy-policy">Privacy</Link>
          <Link to="/terms-of-service">Terms</Link>
          <Link to="/facilitator-agreement">Facilitator agreement</Link>
        </nav>
      </div>
    </footer>
  );
};

export default Footer;
