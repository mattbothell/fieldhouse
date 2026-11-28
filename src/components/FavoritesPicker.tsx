import { useEffect, useState } from 'react';
import { groupTeams, TEAM_GROUPS, toggleFavorite, useFavorites, type FavoriteTeam } from '../favorites';

export function Star({ on, size = 20 }: { on: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={on ? 'var(--fav)' : 'none'} stroke={on ? 'var(--fav)' : 'currentColor'} strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 3l2.7 5.6 6.2.9-4.5 4.3 1.1 6.1L12 17l-5.5 2.9 1.1-6.1L3.1 9.5l6.2-.9z" />
    </svg>
  );
}

const SHOWN = 120;

/** Choose favorite teams: browse a league or search every league, tap the star. */
export function FavoritesPicker({ onClose }: { onClose: () => void }) {
  const chosen = useFavorites();
  const [group, setGroup] = useState(TEAM_GROUPS[0].key);
  const [query, setQuery] = useState('');
  const [teams, setTeams] = useState<FavoriteTeam[] | null>(null);
  const [error, setError] = useState('');
  const q = query.trim().toLowerCase();

  // Browsing shows one league; searching looks through all of them.
  useEffect(() => {
    let alive = true;
    setTeams(null);
    setError('');
    const groups = q ? TEAM_GROUPS.map((g) => g.key) : [group];
    Promise.allSettled(groups.map(groupTeams)).then((rs) => {
      if (!alive) return;
      const all = rs.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      if (!all.length && rs.some((r) => r.status === 'rejected')) setError((rs.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason.message);
      setTeams(all);
    });
    return () => {
      alive = false;
    };
  }, [group, q ? 'search' : '']); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const chosenKeys = new Set(chosen.map((f) => f.key));
  const shown = (teams ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || t.abbr.toLowerCase() === q);

  return (
    <div className="modal-backdrop top" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal picker" role="dialog" aria-modal="true" aria-labelledby="fav-title">
        <div className="row-tight between">
          <div className="stack-xs">
            <h2 id="fav-title" className="modal-title">My teams</h2>
            <span className="muted small">Games with these teams are listed first.</span>
          </div>
          <button className="square" aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {chosen.length > 0 && (
          <div className="fav-chips">
            {chosen.map((f) => (
              <button key={f.key} className="fav-chip" onClick={() => toggleFavorite(f)} aria-label={`Remove ${f.name}`}>
                <span className="team-dot" style={{ background: f.color }} />
                {f.name}
                <span className="muted small">{f.group}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            ))}
          </div>
        )}

        <input className="input grow-none" type="search" placeholder="Search teams in every league" aria-label="Search teams" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        {!q && (
          <div className="chips tight">
            {TEAM_GROUPS.map((g) => (
              <button key={g.key} className={g.key === group ? 'chip on' : 'chip'} aria-pressed={g.key === group} onClick={() => setGroup(g.key)}>{g.label}</button>
            ))}
          </div>
        )}

        <div className="team-list">
          {error && <p className="error-text small">{error}</p>}
          {!teams && !error && <p className="muted small">Loading teams…</p>}
          {teams && shown.length === 0 && !error && <p className="muted small">No teams match.</p>}
          {shown.slice(0, SHOWN).map((t) => {
            const on = chosenKeys.has(t.key);
            return (
              <button key={t.key} className={on ? 'team-row on' : 'team-row'} aria-pressed={on} onClick={() => toggleFavorite(t)}>
                <span className="team-badge" style={{ background: t.color }}>{t.abbr}</span>
                <span className="stack-xs grow"><span className="source-name">{t.name}</span>{q && <span className="muted small">{t.group}</span>}</span>
                <Star on={on} size={22} />
              </button>
            );
          })}
          {shown.length > SHOWN && <p className="muted small">Showing {SHOWN} of {shown.length}. Search to narrow it down.</p>}
        </div>
      </div>
    </div>
  );
}
