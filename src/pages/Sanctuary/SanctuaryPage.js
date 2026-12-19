import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import SEO from '../../components/seo/SEO/SEO';
import { generatePageSEO, breadcrumb } from '../../utils/seoData';
import { listGatherings, listOrganisers } from '../../services/sanctuaryService';
import { useAuth } from '../../context/AuthContext';
import { organiserLabel } from '../../utils/account';
import { OFFERING_KINDS } from '../../constants/sanctuary';
import {
  filterByKind, groupByMonth, collapseSeries, inHouse, eventMatches, organisersFromListings, organisersMatching, searchText,
} from '../../utils/sanctuary';
import { Reveal, PageSkeleton, onRadioKeys, tabStop } from './parts';
import EventCard from './EventCard';
import CalendarView from './CalendarView';
import SanctuaryHero from './SanctuaryHero';
import Curation from './Curation';
import OrganiserList from './OrganiserList';
import './sanctuary.css';

const FILTERS = [{ value: 'all', plural: 'Everything' }, ...OFFERING_KINDS];
// Organisers with live events beside the search before anything is typed, newest first; a search shows all it finds.
const ORGANISERS_SHOWN = 8;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const foundWords = (events, organisers) => `${events ? plural(events, 'event', 'events') : 'No events'}${organisers ? ` and ${plural(organisers, 'organiser', 'organisers')}` : ''} found`;

const SanctuaryPage = () => {
  const navigate = useNavigate();
  // An organiser is someone with a host profile — anyone may sign in (Your account).
  const { user, loading: authLoading, isHost, hostRow } = useAuth();
  // one way in for organisers, new or coming back; an organiser's own words (organiserLabel) once known
  const mine = isHost ? organiserLabel(hostRow) || 'Your events' : null;
  const orgLink = mine || 'For organisers';
  const seo = generatePageSEO('sanctuary');
  const [items, setItems] = useState(null);
  // sanctuary_organisers(), newest first; null until it answers, or while that function isn't there yet
  const [organisers, setOrganisers] = useState(null);
  const [error, setError] = useState(null);
  const [kind, setKind] = useState('all');
  const [attempt, setAttempt] = useState(0);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'calendar' ? 'calendar' : 'list';
  // the search lives in the address (?q=), so Back from an event or a profile finds it again
  const query = params.get('q') || '';
  const q = searchText(query);
  const setParam = (key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const setView = (v) => setParam('view', v === 'calendar' ? 'calendar' : '');
  const setQuery = (v) => setParam('q', v);

  useEffect(() => {
    let alive = true;
    setError(null);
    listGatherings()
      .then((rows) => alive && setItems(rows))
      .catch((e) => alive && setError(e));
    // the organisers are an extra: if they fail, they're found from the events instead
    listOrganisers()
      .then((rows) => alive && setOrganisers(rows))
      .catch(() => alive && setOrganisers(null));
    return () => { alive = false; };
  }, [attempt]);

  // /sanctuary#curation (the home page links here): the curation section exists
  // only once the listings have arrived, and the app has just scrolled to the
  // top for the new page — so go to it after both, once.
  const { hash } = useLocation();
  useEffect(() => {
    if (!items || hash !== '#curation') return undefined;
    const t = setTimeout(() => {
      const el = document.getElementById('curation');
      if (!el) return;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    }, 350);
    return () => clearTimeout(t);
  }, [items, hash]);

  // The Sanctuary is one room with one calendar: in-house events only. Events
  // elsewhere around Auroville are Linda's curation, further down.
  // The search narrows both, and the calendar; the hero always shows what's next.
  const found = useMemo(() => (items || []).filter((o) => eventMatches(o, q)), [items, q]);
  const here = useMemo(() => found.filter(inHouse), [found]);
  const away = useMemo(() => collapseSeries(found.filter((o) => !inHouse(o))), [found]);
  // A weekly class counts (and lists) once; the calendar shows every date.
  const collapsed = useMemo(() => collapseSeries(here), [here]);
  const heroEvents = useMemo(() => collapseSeries((items || []).filter(inHouse)), [items]);
  // Who organises them: only organisers with something live — a published event
  // that hasn't ended (`upcoming`, counted by the database) — newest first; one
  // with nothing on isn't shown here, even by name in a search (the owners asked,
  // 2026-12-18). Before sanctuary_organisers() exists, whoever has something on.
  // A search narrows them too.
  const allOrganisers = useMemo(
    () => (organisers || (items ? organisersFromListings(items) : [])).filter((h) => h.upcoming > 0),
    [organisers, items],
  );
  const shownOrganisers = useMemo(() => (q
    ? organisersMatching(allOrganisers, found, q)
    : allOrganisers.slice(0, ORGANISERS_SHOWN)), [allOrganisers, found, q]);
  const backHere = q ? { path: `/sanctuary?q=${encodeURIComponent(query)}`, label: 'Your search' } : { path: '/sanctuary', label: 'All events' };
  const counts = useMemo(() => {
    const c = { all: collapsed.length };
    for (const k of OFFERING_KINDS) c[k.value] = collapsed.filter((o) => o.kind === k.value).length;
    return c;
  }, [collapsed]);
  const groups = useMemo(() => groupByMonth(filterByKind(collapsed, kind)), [collapsed, kind]);
  const dated = useMemo(() => filterByKind(here, kind), [here, kind]);

  return (
    <main className="sn-view">
      <SEO
        title={seo.title}
        description={seo.description}
        keywords={seo.keywords}
        url={seo.url}
        structuredData={[breadcrumb([{ name: 'Home', path: '/' }, { name: 'Sanctuary', path: '/sanctuary' }])]}
      />

      <SanctuaryHero events={heroEvents} onSeeWhatsOn={() => {
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        document.getElementById('whats-on')?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
      }} />

      <section className="section tight sn-calendar" id="whats-on" aria-labelledby="sn-cal-h">
        <h2 id="sn-cal-h" className="sr-only">What’s on</h2>
        {/* find an event, or the person behind it: each organiser links to their page */}
        <div className="sn-finder">
          <label className="sn-search" htmlFor="sn-find">
            <span className="sn-label">Search events and organisers</span>
            <input id="sn-find" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, place or organiser" autoComplete="off" />
          </label>
          {shownOrganisers.length > 0 && (
            <div className="sn-finder-orgs">
              <span className="sn-label" id="sn-find-orgs">{q ? 'Organisers your search found' : 'Organisers'}</span>
              <OrganiserList compact organisers={shownOrganisers} labelledBy="sn-find-orgs" from={backHere} />
            </div>
          )}
        </div>
        {/* what a search found, said to a screen reader as it's typed */}
        <p className="sr-only" role="status">{q && items ? foundWords(collapsed.length + away.length, shownOrganisers.length) : ''}</p>
        <div className="sn-toolbar">
        {/* one choice of several: a radio group, arrow keys move it */}
        <div className="sn-filters" role="radiogroup" aria-label="Show" onKeyDown={onRadioKeys}>
          {FILTERS.map((f, i) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={kind === f.value}
              tabIndex={tabStop(kind === f.value, i === 0, true)}
              className={`sn-chip${kind === f.value ? ' on' : ''}`}
              onClick={() => setKind(f.value)}
              disabled={!items}
            >
              {f.plural}{items ? <span className="sn-chip-n">{counts[f.value]}</span> : null}
            </button>
          ))}
        </div>
        <div className="sn-toolbar-end">
          <div className="sn-seg sn-view-switch" role="radiogroup" aria-label="Show as" onKeyDown={onRadioKeys}>
            {[['list', 'List'], ['calendar', 'Calendar']].map(([v, label], i) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} tabIndex={tabStop(view === v, i === 0, true)}
                className={`sn-seg-opt${view === v ? ' on' : ''}`} onClick={() => setView(v)}>{label}</button>
            ))}
          </div>
          {!authLoading && isHost !== null && (
            <Link className="sn-act sn-org-link" to="/sanctuary/host">{orgLink}</Link>
          )}
        </div>
        </div>

        {error ? (
          <div className="sn-empty">
            <p className="sn-empty-h">We couldn’t load the calendar.</p>
            <p>Check your connection and try again.</p>
            <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
        ) : !items ? (
          <PageSkeleton kind="list" label="Loading what’s on" />
        ) : groups.length === 0 && q ? (
          <div className="sn-empty">
            <p className="sn-empty-h">
              Nothing {kind === 'all' ? '' : `among the ${FILTERS.find((f) => f.value === kind).plural.toLowerCase()} `}at the Sanctuary matches “{query.trim()}”.
            </p>
            <p>
              Search looks at titles, descriptions, places and organisers
              {away.length ? '. Linda’s curation, below, has something that does' : shownOrganisers.length ? '. The organisers it found are above' : ''}.
            </p>
            <button className="btn" onClick={() => setQuery('')}>Clear search</button>
          </div>
        ) : groups.length === 0 ? (
          <div className="sn-empty">
            <p className="sn-empty-h">
              {kind === 'all' ? 'The calendar is quiet for now.' : `No ${FILTERS.find((f) => f.value === kind).plural.toLowerCase()} on the calendar yet.`}
            </p>
            <p>New events appear here as organisers add them{away.length && kind === 'all' ? '. Meanwhile, see what’s on around Auroville below' : ', or bring one of your own'}.</p>
            {kind !== 'all'
              ? <button className="btn" onClick={() => setKind('all')}>See everything</button>
              : <button className="btn" onClick={() => navigate('/sanctuary/host')}>Become an organiser</button>}
          </div>
        ) : view === 'calendar' ? (
          <CalendarView items={dated} />
        ) : (
          groups.map((g) => (
            <div className="sn-month is-cards" key={g.key}>
              <h3 className="sn-month-h">{g.key}</h3>
              {/* the curation's grid of cards (three across, one on a phone): what and when, the photos, then price, places and Reserve */}
              <ul className="sn-cards evc-aligned">
                {g.items.map((o) => <li key={o.id}><EventCard o={o} heading="h4" /></li>)}
              </ul>
            </div>
          ))
        )}
      </section>

      <Curation events={away} />

      <section className="section forest sn-host-band">
        <div className="sn-band-inner">
          <Reveal as="h2" className="display">Teach, make or gather people? Organise it with us.</Reveal>
          <Reveal delay={2} as="p" className="lede">
            A class, a weekend workshop, a sound circle: in the Sanctuary, or at your own space around
            Auroville for Linda’s curation. Sign in, make your organiser profile, and send us your events;
            the Conscious team looks at each one before it goes live.
          </Reveal>
          <Reveal delay={3}>
            <div className="sn-band-acts">
              {/* an organiser is sent to their own page, not invited to become one; nothing until it's known */}
              {mine ? (
                <Link className="btn on-dark sn-org-go" to="/sanctuary/host">Go to {mine.toLowerCase()}</Link>
              ) : isHost === false ? (
                <>
                  <button className="btn on-dark" onClick={() => navigate('/sanctuary/host')}>Become an organiser</button>
                  {!user && <Link className="sn-org-again" to="/sanctuary/host">Already organising with us? Sign in</Link>}
                </>
              ) : null}
            </div>
          </Reveal>
        </div>
      </section>
    </main>
  );
};

export default SanctuaryPage;
