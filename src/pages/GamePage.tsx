import { useEffect, useState } from 'react';
import { GameTabs } from '../components/GameTabs';
import { Thumb } from '../components/Thumb';
import { startTime, statusLine } from '../format';
import { useScoresShown } from '../prefs';
import { findEvent } from '../schedule';
import type { SportEvent } from '../types';

/** The website's game page: the game's stats and rosters. Watching is in the apps. */
export function GamePage({ leagueKey, id }: { leagueKey: string; id: string }) {
  const [ev, setEv] = useState<SportEvent | null | undefined>(undefined);
  const scores = useScoresShown();

  useEffect(() => {
    findEvent(leagueKey, id).then((e) => setEv(e ?? null));
  }, [leagueKey, id]);

  if (ev === undefined) return <main className="page"><p className="muted">Loading…</p></main>;
  if (ev === null) return <main className="page"><p className="notice">That event isn't on the schedule for the next few days. <a href="#/">Back to schedule</a></p></main>;

  return (
    <main className="page">
      <div className="watch-head">
        <a href="#/" className="square" aria-label="Back to schedule">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </a>
        <div className="stack-xs">
          <h1 className="watch-title">{ev.title}</h1>
          <span className="muted">
            {ev.league.name} · {ev.state === 'pre' ? `${new Date(ev.start).toLocaleDateString([], { weekday: 'short' })} ${startTime(ev.start)}` : statusLine(ev, scores)}
            {ev.broadcasts.length > 0 && ` · ${ev.broadcasts.join(', ')}`}
          </span>
        </div>
      </div>
      <div className="watch">
        <div className="watch-main game-art">
          <Thumb ev={ev} />
          <div className="notice-row">
            <span>Watch this game in the Fieldhouse app, with your own TV sources.</span>
            <a className="link-strong" href="#/download">Get the apps →</a>
          </div>
        </div>
        <aside className="watch-side">
          <GameTabs ev={ev} scores={scores} sources={null} />
        </aside>
      </div>
    </main>
  );
}
