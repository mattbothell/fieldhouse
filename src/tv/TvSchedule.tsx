// Today and the next two days, as on the Apple TV: "Your teams" first, then a row per
// league, with More sports and The Ocho under their own headings.
import { useEffect, useState } from 'react';
import { Thumb } from '../components/Thumb';
import { favoriteFrom, involvesFavorite, isFavorite, toggleFavorite, useFavorites } from '../favorites';
import { statusLine } from '../format';
import { useScoresShown } from '../prefs';
import { byStatus, dayFromToday, eventKey, fetchDay } from '../schedule';
import type { LeagueGroup, SportEvent } from '../types';
import { onHold } from './focus';
import { Menu, Spinner } from './widgets';

function dayName(offset: number): string {
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  return dayFromToday(offset).toLocaleDateString([], { weekday: 'long' });
}

function GameCard({ ev, showLeague, onPlay }: { ev: SportEvent; showLeague: boolean; onPlay: (ev: SportEvent) => void }) {
  const scores = useScoresShown();
  const [menu, setMenu] = useState(false);
  const teams = [ev.away, ev.home].filter((t) => t?.id);
  return (
    <div className="tv-game">
      <button data-tv="" className="tv-card" onClick={() => onPlay(ev)} {...(teams.length ? onHold(() => setMenu(true)) : {})}>
        <Thumb ev={ev} />
      </button>
      <div className="tv-game-text">
        {showLeague && <div className="tv-game-league">{ev.league.name.toUpperCase()}</div>}
        <div className="tv-game-title">{ev.title}</div>
        <div className={ev.state === 'in' ? 'tv-game-status live' : 'tv-game-status'}>
          {statusLine(ev, scores)}
          {ev.state === 'pre' && ev.broadcasts[0] && ` · ${ev.broadcasts[0]}`}
        </div>
      </div>
      {menu && (
        <Menu
          title={ev.title}
          onClose={() => setMenu(false)}
          options={teams.map((t) => {
            const fav = favoriteFrom(ev.league, t!);
            return { label: isFavorite(fav.key) ? `Remove ${t!.shortName} from My teams` : `Add ${t!.shortName} to My teams`, onSelect: () => toggleFavorite(fav) };
          })}
        />
      )}
    </div>
  );
}

function Row({ title, star, events, showLeague, onPlay }: { title: string; star?: boolean; events: SportEvent[]; showLeague?: boolean; onPlay: (ev: SportEvent) => void }) {
  return (
    <section className="tv-row-section">
      <h2 className="tv-row-title">{star && <span className="tv-star">★</span>}{title}</h2>
      <div className="tv-shelf">
        {events.map((ev) => <GameCard key={eventKey(ev)} ev={ev} showLeague={!!showLeague} onPlay={onPlay} />)}
      </div>
    </section>
  );
}

export function TvSchedule({ onPlay }: { onPlay: (ev: SportEvent) => void }) {
  const [offset, setOffset] = useState(0);
  const [groups, setGroups] = useState<LeagueGroup[] | null>(null);
  const [error, setError] = useState('');
  const favs = useFavorites();
  const day = dayFromToday(offset);

  useEffect(() => {
    let alive = true;
    setGroups(null);
    setError('');
    const load = (fresh: boolean) =>
      fetchDay(dayFromToday(offset), { fresh }).then(
        (g) => alive && setGroups(g),
        (err: Error) => alive && !fresh && setError(err.message),
      );
    void load(false);
    // Keep today's scores and live badges current.
    const timer = offset === 0 ? setInterval(() => void load(true), 60_000) : undefined;
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [offset]);

  const keys = new Set(favs.map((f) => f.key));
  const mine = (groups ?? []).flatMap((g) => g.events).filter((e) => involvesFavorite(e, keys)).sort(byStatus);
  const rows = (groups ?? []).map((g) => ({ g, events: g.events.filter((e) => !involvesFavorite(e, keys)) })).filter((r) => r.events.length);

  return (
    <div className="tv-page">
      <header className="tv-schedule-head">
        <h1 className="tv-big-title">{dayName(offset)}</h1>
        <span className="tv-date">{day.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <span className="grow" />
        {[0, 1, 2].map((i) => (
          <button key={i} data-tv="" className={i === offset ? 'tv-pill on' : 'tv-pill'} onClick={() => setOffset(i)}>
            {i < 2 ? dayName(i) : dayFromToday(i).toLocaleDateString([], { weekday: 'short' })}
          </button>
        ))}
      </header>

      {error && <p className="tv-message error">{error}</p>}
      {!groups && !error && <Spinner />}
      {groups && (
        <>
          {mine.length > 0 && <Row title="Your teams" star events={mine} showLeague onPlay={onPlay} />}
          {rows.map((r, i) => {
            const cat = r.g.league.category;
            const heading = cat && (i === 0 || rows[i - 1].g.league.category !== cat);
            return (
              <div key={r.g.league.key}>
                {heading && <h2 className="tv-category">{cat === 'ocho' ? 'The Ocho' : 'More sports'}</h2>}
                <Row title={r.g.league.name} events={r.events} onPlay={onPlay} />
              </div>
            );
          })}
          {groups.length === 0 && <p className="tv-message">No events scheduled on this day.</p>}
          <p className="tv-hint">Hold OK on a game to add either team to My teams.</p>
        </>
      )}
    </div>
  );
}
