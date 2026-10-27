import { statusLine } from '../format';
import { eventKey } from '../schedule';
import type { SportEvent } from '../types';
import { Thumb } from './Thumb';

export function EventCard({ ev }: { ev: SportEvent }) {
  const [league, id] = eventKey(ev).split(':');
  return (
    <a className="card" href={`#/watch/${league}/${id}`}>
      <Thumb ev={ev} />
      <div className="card-body">
        <span className="card-title">{ev.title}</span>
        <div className="card-meta">
          <span className={ev.state === 'in' ? 'status live' : 'status'}>{statusLine(ev)}</span>
          {ev.broadcasts.length > 0 && <span className="muted truncate">{ev.broadcasts.slice(0, 2).join(', ')}</span>}
        </div>
      </div>
    </a>
  );
}
