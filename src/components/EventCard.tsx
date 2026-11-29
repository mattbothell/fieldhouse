import { hasScore, statusLine } from '../format';
import { useScoresShown } from '../prefs';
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
    </div>
  );
}
