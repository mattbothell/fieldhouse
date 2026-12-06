import { useEffect, useState } from 'react';
import { EventCard } from '../components/EventCard';
import { dayTitle } from '../format';
import { matchesFilter, SPORT_FILTERS, type SportFilter } from '../leagues';
import { byStatus, dayFromToday, fetchDay } from '../schedule';
import type { LeagueGroup, SportEvent } from '../types';
import { involvesFavorite, useFavorites } from '../favorites';
import { FavoritesPicker, Star } from '../components/FavoritesPicker';
import { ViewMenu } from '../components/ViewMenu';
import { WEB } from '../web';
import { useMe } from '../account';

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
  const [sport, setSport] = useState<SportFilter>('all');
  const [groups, setGroups] = useState<LeagueGroup[] | null>(null);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const me = useMe();
  const favs = useFavorites();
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

  const byLeague = (groups ?? []).filter((g) => matchesFilter(g.league, sport));
  // Only offer filters that have events that day.
  const filters = SPORT_FILTERS.filter((f) => f.key === 'all' || f.key === sport || (groups ?? []).some((g) => matchesFilter(g.league, f.key)));
  // Favorite teams (Mac app only for now): their games go first, in their own section.
  const favKeys = new Set(WEB ? [] : favs.map((f) => f.key));
  const favGames: SportEvent[] = byLeague
    .flatMap((g) => g.events.filter((e) => involvesFavorite(e, favKeys)))
    .sort(byStatus);
  const visible = favGames.length
    ? byLeague.map((g) => ({ ...g, events: g.events.filter((e) => !involvesFavorite(e, favKeys)) })).filter((g) => g.events.length)
    : byLeague;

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
          <ViewMenu onMyTeams={() => setPicking(true)} />
        </div>
      </div>

      {WEB && (
        <div className="notice-row">
          <span>Fieldhouse shows schedules, live scores, stats and rosters here. To watch, get the app for your computer, phone or TV box.</span>
          <a className="link-strong" href={me.signedIn ? '#/download' : '/login'}>{me.signedIn ? 'Get the apps →' : 'Login to download →'}</a>
        </div>
      )}

      <div className="chips">
        {filters.map((f) => (
          <button key={f.key} className={sport === f.key ? 'chip on' : 'chip'} onClick={() => setSport(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="notice">{error}</p>}
      {!groups && !error && <p className="muted">Loading the schedule…</p>}
      {favGames.length > 0 && (
        <section className="league favorites">
          <div className="league-head">
            <Star on size={22} />
            <h2>Your teams</h2>
            <span className="muted">{favGames.length} {favGames.length === 1 ? 'game' : 'games'} · shown first, then everything else</span>
          </div>
          <div className="grid">
            {favGames.map((ev) => <EventCard key={ev.id} ev={ev} showLeague />)}
          </div>
        </section>
      )}
      {groups && byLeague.length === 0 && <p className="muted">No events scheduled{sport !== 'all' ? ' for this sport' : ''} on this day.</p>}
      {visible.map((g) => <Section key={g.league.key} group={g} />)}
      {picking && <FavoritesPicker onClose={() => setPicking(false)} />}
    </main>
  );
}
