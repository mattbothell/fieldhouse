import { useEffect, useState } from 'react';
import { EventCard } from '../components/EventCard';
import { dayTitle } from '../format';
import { SPORT_FILTERS } from '../leagues';
import { setScoresShown, useMultiview, useScoresShown } from '../prefs';
import { dayFromToday, fetchDay } from '../schedule';
import type { LeagueGroup, Sport } from '../types';

const DAYS = 3;
const COLLAPSED = 8;

function Section({ group }: { group: LeagueGroup }) {
  const [open, setOpen] = useState(false);
  const { league, events } = group;
  const shown = open ? events : events.slice(0, COLLAPSED);
  const live = events.filter((e) => e.state === 'in').length;
  return (
    <section className="league">
      <div className="league-head">
        <h2>{league.name}</h2>
        <span className="muted">
          {events.length} {events.length === 1 ? 'event' : 'events'}
          {live > 0 && ` · ${live} live`}
        </span>
      </div>
      <div className="grid">
        {shown.map((ev) => <EventCard key={ev.id} ev={ev} />)}
      </div>
      {events.length > COLLAPSED && (
        <button className="btn-outline show-all" onClick={() => setOpen(!open)}>
          {open ? 'Show fewer' : `Show all ${events.length}`}
        </button>
      )}
    </section>
  );
}

export function Home() {
  const [offset, setOffset] = useState(0);
  const [sport, setSport] = useState<Sport | 'all'>('all');
  const [groups, setGroups] = useState<LeagueGroup[] | null>(null);
  const [error, setError] = useState('');
  const scores = useScoresShown();
  const mv = useMultiview();
  const day = dayFromToday(offset);

  useEffect(() => {
    let alive = true;
    setGroups(null);
    setError('');
    const load = (fresh: boolean) =>
      fetchDay(dayFromToday(offset), { fresh }).then(
        (g) => alive && setGroups(g),
        (err: Error) => alive && setError(err.message),
      );
    load(false);
    // Keep scores and live badges current on today's page.
    const timer = offset === 0 ? setInterval(() => load(true), 60_000) : undefined;
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [offset]);

  const visible = (groups ?? []).filter((g) => sport === 'all' || g.league.sport === sport);

  return (
    <main className="page">
      <div className="day-nav">
        <div className="day-step">
          <button className="round" aria-label="Previous day" disabled={offset === 0} onClick={() => setOffset(offset - 1)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <div className="day-label">
            <span className="day-title">{dayTitle(offset, day)}</span>
            <span className="muted">{day.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          </div>
          <button className="round" aria-label="Next day" disabled={offset === DAYS - 1} onClick={() => setOffset(offset + 1)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
        <div className="day-pills">
          {Array.from({ length: DAYS }, (_, i) => {
            const d = dayFromToday(i);
            return (
              <button key={i} className={i === offset ? 'pill on' : 'pill'} onClick={() => setOffset(i)}>
                {d.toLocaleDateString([], { weekday: 'short', day: 'numeric' })}
              </button>
            );
          })}
        </div>
        <div className="home-tools">
          <button className={scores ? 'scores-switch on' : 'scores-switch'} role="switch" aria-checked={scores} onClick={() => setScoresShown(!scores)}>
            <span className="switch-track"><span className="switch-knob" /></span>
            <span className="stack-xs">
              <span className="switch-title">{scores ? 'Scores on' : 'Scores off'}</span>
              <span className="muted small">{scores ? 'Click to hide spoilers' : 'Click to show live scores'}</span>
            </span>
          </button>
          <a className="mv-link" href="#/multiview">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5" /><rect x="13" y="4" width="8" height="7" rx="1.5" /><rect x="3" y="13" width="8" height="7" rx="1.5" /><rect x="13" y="13" width="8" height="7" rx="1.5" /></svg>
            Multi-view{mv.tiles.length > 0 && ` · ${mv.tiles.length}`}
          </a>
        </div>
      </div>

      <div className="chips">
        {SPORT_FILTERS.map((f) => (
          <button key={f.key} className={sport === f.key ? 'chip on' : 'chip'} onClick={() => setSport(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="notice">{error}</p>}
      {!groups && !error && <p className="muted">Loading the schedule…</p>}
      {groups && visible.length === 0 && <p className="muted">No events scheduled{sport !== 'all' ? ' for this sport' : ''} on this day.</p>}
      {visible.map((g) => <Section key={g.league.key} group={g} />)}
    </main>
  );
}
