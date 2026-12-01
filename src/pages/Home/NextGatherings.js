import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { listGatherings, listOrganisers } from '../../services/sanctuaryService';
import { collapseSeries, inHouse, organisersFromListings } from '../../utils/sanctuary';
import EventCard from '../Sanctuary/EventCard';
import OrganiserList from '../Sanctuary/OrganiserList';

/* The home page's "What's on at the Sanctuary": the next few gatherings IN the
   Sanctuary — the same cards the /sanctuary calendar shows (EventCard: what and
   when, the photos, then price, places and Reserve), capped at a few, read from
   the live RPC. Here they stand side by side where there's room, since there
   are never more than three.
   Events elsewhere (Linda's curation) aren't "at the Sanctuary": a line under
   the list counts them and links to them. The fetch waits until the section is
   near the viewport (or the browser is idle) so the hero's first paint never
   queues behind it; the shell renders at once with a reserved height, so
   nothing below jumps when the cards arrive.
   Under them, the newest organisers (sanctuary_organisers(), newest approved
   first), each a link to their page — from the same fetch. Until that function
   exists they're whoever has something on (organisersFromListings), under a
   heading that doesn't say "newest". Either list failing leaves the other.
   Styles: the card's are eventCard.css (its own sheet — sanctuary.css only
   loads on /sanctuary), the organisers' organiserList.css; the section's are
   App.css, `home-next-*` and `home-orgs`. */

const MAX_ROWS = 3;
const MAX_ORGANISERS = 4;

/** Elsewhere around Auroville, in Linda's curation — only when there is some. */
const Away = ({ count }) => (count > 0 ? (
  <p className="home-next-away">
    Also around Auroville: {count} more {count === 1 ? 'event' : 'events'} in{' '}
    <Link className="tlink" to="/sanctuary#curation">Linda’s curation</Link>
  </p>
) : null);

/** Resolves when `el` is near the viewport, or after `ms` of idle time, whichever comes first. */
function whenNear(el, ms = 2500) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const timer = setTimeout(finish, ms);
    if (typeof IntersectionObserver === 'undefined' || !el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { clearTimeout(timer); io.disconnect(); finish(); }
    }, { rootMargin: '900px 0px' });
    io.observe(el);
  });
}

export default function NextGatherings() {
  const ref = useRef(null);
  const [state, setState] = useState({ status: 'loading', items: [], away: 0, organisers: [], newest: false });

  useEffect(() => {
    let alive = true;
    whenNear(ref.current)
      .then(() => Promise.allSettled([listGatherings(), listOrganisers()]))
      .then(([events, people]) => {
        if (!alive) return;
        const rows = events.status === 'fulfilled' ? events.value || [] : null;
        const listed = people.status === 'fulfilled' ? people.value : null; // null: not there yet
        const organisers = (listed || (rows ? organisersFromListings(rows) : [])).slice(0, MAX_ORGANISERS);
        if (!rows) {
          setState({ status: 'error', items: [], away: 0, organisers, newest: Boolean(listed) });
          return;
        }
        const all = collapseSeries(rows);
        // in-house first, then the cap — an outside event never takes a place here
        const here = all.filter(inHouse);
        setState({ status: 'ready', items: here.slice(0, MAX_ROWS), away: all.length - here.length, organisers, newest: Boolean(listed) });
      })
      .catch(() => alive && setState({ status: 'error', items: [], away: 0, organisers: [], newest: false }));
    return () => { alive = false; };
  }, []);

  const { status, items, away, organisers, newest } = state;
  const one = status === 'ready' && items.length === 1;

  return (
    <>
    <div className="home-next" ref={ref} aria-busy={status === 'loading'}>
      <div className="home-next-head">
        <h3 className="home-next-h">{one ? 'Next at the Sanctuary' : 'What’s on at the Sanctuary'}</h3>
        <Link className="tlink home-next-all" to="/sanctuary">Full calendar</Link>
      </div>

      {status === 'loading' && (
        <p className="home-next-note" role="status">Looking up the calendar…</p>
      )}

      {status === 'error' && (
        <div className="home-next-note home-next-error">
          <p>The calendar didn’t load just now.</p>
          <Link className="tlink" to="/sanctuary">Open the calendar</Link>
        </div>
      )}

      {status === 'ready' && items.length === 0 && (
        <div className="home-next-note home-next-empty">
          <p>Nothing on the Sanctuary’s calendar just yet. Classes, workshops and evenings appear here as organisers publish them.</p>
          <Link className="tlink" to="/sanctuary/host">Organise with us</Link>
          <Away count={away} />
        </div>
      )}

      {status === 'ready' && items.length > 0 && (
        <>
          <ul className="evc-list evc-aligned home-next-cards">
            {items.map((o) => <li key={o.id}><EventCard o={o} heading="h4" /></li>)}
          </ul>
          <Away count={away} />
        </>
      )}
    </div>

    {/* the people behind them: room kept while loading, nothing if there's no one */}
    {status === 'loading' ? (
      <div className="home-orgs is-waiting" aria-hidden="true" />
    ) : organisers.length > 0 && (
      <div className="home-orgs">
        <div className="home-next-head">
          <h3 className="home-next-h" id="home-orgs-h">{newest ? 'Newest organisers' : 'Meet the organisers'}</h3>
          <Link className="tlink home-next-all" to="/sanctuary/host">Organise with us</Link>
        </div>
        <OrganiserList organisers={organisers} labelledBy="home-orgs-h" from={{ path: '/', label: 'Home' }} />
      </div>
    )}
    </>
  );
}
