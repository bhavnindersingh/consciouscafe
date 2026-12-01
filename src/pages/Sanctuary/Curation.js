import React, { useState } from 'react';
import EventCard from './EventCard';

// Show this many before "Show all".
const FIRST = 6;

/**
 * "Linda's curation" on /sanctuary, under the Sanctuary's own calendar: events,
 * workshops and classes at other places around Auroville. Organisers add them
 * like any event ("Somewhere else" in the editor); the Conscious team approves each one.
 * `events`: published outside events, weekly series collapsed. None, nothing rendered.
 */
export default function Curation({ events }) {
  const [all, setAll] = useState(false);
  if (!events || !events.length) return null;
  return (
    <section className="section tight sn-cur" id="curation" aria-labelledby="sn-cur-h">
      <div className="sn-cur-head">
        <h2 id="sn-cur-h" className="sn-cur-h">Linda’s curation</h2>
        <p className="sn-cur-lede">Classes, workshops and evenings outside the Sanctuary, chosen by Linda. Reserve a place here, the same way.</p>
      </div>
      <ul className={`sn-cards evc-aligned sn-cur-list${all ? ' is-open' : ''}`}>
        {events.map((o) => <li key={o.id}><EventCard o={o} /></li>)}
      </ul>
      {events.length > FIRST && !all && (
        <button type="button" className="sn-act sn-cur-more" onClick={() => setAll(true)}>Show all {events.length}</button>
      )}
    </section>
  );
}
