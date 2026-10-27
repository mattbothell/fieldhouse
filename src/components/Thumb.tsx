import type { SportEvent, Team } from '../types';

function Half({ side, team, flag }: { side: 'left' | 'right'; team: Team; flag: boolean }) {
  return (
    <div className={`thumb-half ${side}`} style={{ background: team.color }}>
      {team.logo && <img src={team.logo} alt="" loading="lazy" className={flag ? 'thumb-flag' : 'thumb-logo'} />}
    </div>
  );
}

/** Auto-generated event art: two teams split by a slash, two flags, or the league mark. */
export function Thumb({ ev }: { ev: SportEvent }) {
  const live = ev.state === 'in' && <span className="live-badge">LIVE</span>;
  const { away, home } = ev;

  if (away && home) {
    const flags = away.national && home.national;
    return (
      <div className="thumb" role="img" aria-label={ev.title}>
        <Half side="right" team={home} flag={flags} />
        <Half side="left" team={away} flag={flags} />
        <div className="thumb-slash" />
        {flags ? (
          <>
            <span className="flag-tag left">{away.abbr}</span>
            <span className="flag-tag right">{home.abbr}</span>
          </>
        ) : (
          <>
            <span className="initials left">{away.abbr}</span>
            <span className="initials right">{home.abbr}</span>
          </>
        )}
        {live}
      </div>
    );
  }

  return (
    <div className="thumb thumb-league" style={{ background: ev.league.color }} role="img" aria-label={ev.title}>
      {ev.leagueLogo ? <img src={ev.leagueLogo} alt="" className="league-logo" /> : <span className="league-mark">{ev.league.name}</span>}
      {live}
    </div>
  );
}
