import { hasScore, statusLine } from '../format';
import { addToMultiview, inMultiview, MULTIVIEW_MAX, removeEventFromMultiview, useMultiview, useScoresShown } from '../prefs';
import { eventKey } from '../schedule';
import type { SportEvent } from '../types';
import { Thumb } from './Thumb';

/** Big scores under the thumbnail, the leader's bright and the trailer's dimmed. */
export function ScoreBar({ ev }: { ev: SportEvent }) {
  const away = Number(ev.away!.score);
  const home = Number(ev.home!.score);
  return (
    <div className="score-bar" aria-label={`${ev.away!.abbr} ${ev.away!.score}, ${ev.home!.abbr} ${ev.home!.score}, ${ev.clock}`}>
      <span className="score-side">
        <span className="score-team">{ev.away!.abbr}</span>
        <span className={away >= home ? 'score-num' : 'score-num behind'}>{ev.away!.score}</span>
      </span>
      <span className={ev.state === 'in' ? 'score-clock live' : 'score-clock'}>{ev.state === 'post' ? 'Final' : ev.clock}</span>
      <span className="score-side end">
        <span className={home >= away ? 'score-num' : 'score-num behind'}>{ev.home!.score}</span>
        <span className="score-team">{ev.home!.abbr}</span>
      </span>
    </div>
  );
}

function MultiviewToggle({ ev }: { ev: SportEvent }) {
  const mv = useMultiview();
  const key = eventKey(ev);
  const added = inMultiview(key);
  const full = !added && mv.tiles.length >= MULTIVIEW_MAX;
  return (
    <button
      className={added ? 'card-add on' : 'card-add'}
      aria-label={added ? 'Remove from multi-view' : 'Add to multi-view'}
      title={full ? `Multi-view is full (${MULTIVIEW_MAX} games)` : added ? 'In multi-view. Click to remove.' : 'Add to multi-view'}
      disabled={full}
      onClick={() => (added ? removeEventFromMultiview(key) : addToMultiview({ title: ev.title, event: key }))}
    >
      {added ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      )}
    </button>
  );
}

export function EventCard({ ev, showLeague }: { ev: SportEvent; showLeague?: boolean }) {
  const scores = useScoresShown();
  const [league, id] = eventKey(ev).split(':');
  const bar = scores && hasScore(ev);
  return (
    <div className="card-wrap">
      <a className="card" href={`#/watch/${league}/${id}`}>
        <Thumb ev={ev} />
        {bar && <ScoreBar ev={ev} />}
        <div className="card-body">
          {showLeague && <span className="card-league">{ev.league.name}</span>}
          <span className="card-title">{ev.title}</span>
          <div className="card-meta">
            <span className={ev.state === 'in' ? 'status live' : 'status'}>
              {bar ? (ev.state === 'in' ? 'Live' : 'Final') : statusLine(ev, scores)}
            </span>
            {ev.broadcasts.length > 0 && <span className="muted truncate">{ev.broadcasts.slice(0, 2).join(', ')}</span>}
          </div>
        </div>
      </a>
      <MultiviewToggle ev={ev} />
    </div>
  );
}
