import React from 'react';
import { Link } from 'react-router-dom';
import { imageUrl } from '../../services/sanctuaryService';
import './organiserList.css';

/* Organisers, each a link to their page (/sanctuary/hosts/:id): their photo —
   or their initial in a ring when they haven't added one, so the names still
   line up — and their name.
   Two places: the home page's newest organisers (cards: a few words about them,
   what they have coming up, "Visit organiser profile"), and /sanctuary beside
   the search (`compact`: a row of faces and names, which the search narrows).
   `organisers`: sanctuary_organisers() rows, or organisersFromListings().
   `from`: where the profile's back link returns ({ path, label }).
   Its own sheet, organiserList.css: the home page doesn't load sanctuary.css. */

const initialOf = (name) => (String(name || '').trim().charAt(0) || '?').toUpperCase();
const comingUp = (n) => (n > 0 ? `${n} ${n === 1 ? 'event' : 'events'} coming up` : '');

export default function OrganiserList({ organisers, compact = false, from, labelledBy }) {
  if (!organisers || !organisers.length) return null;
  return (
    <ul className={`orgl${compact ? ' is-compact' : ''}`} aria-labelledby={labelledBy}>
      {organisers.map((h) => {
        const about = compact ? '' : h.tagline || h.place_name || '';
        const soon = compact ? '' : comingUp(h.upcoming);
        return (
          <li key={h.id}>
            <Link className="orgl-item" to={`/sanctuary/hosts/${h.id}`} state={from ? { from } : undefined}>
              <span className={`orgl-face${h.avatar_path ? ' has-photo' : ''}`} aria-hidden="true">
                {h.avatar_path ? <img src={imageUrl(h.avatar_path)} alt="" loading="lazy" decoding="async" /> : initialOf(h.display_name)}
              </span>
              <span className="orgl-text">
                <span className="orgl-name">{h.display_name}</span>
                {about && <span className="orgl-about">{about}</span>}
                {soon && <span className="orgl-meta">{soon}</span>}
                {!compact && <span className="orgl-go">Visit organiser profile</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
