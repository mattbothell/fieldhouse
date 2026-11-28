import { useEffect, useRef, useState } from 'react';
import { useFavorites } from '../favorites';
import { setScoresShown, useMultiview, useScoresShown } from '../prefs';
import { WEB } from '../web';
import { Star } from './FavoritesPicker';

/**
 * The home page's View menu: live scores on/off, My teams and Multi-view, in one
 * button so the date row stays uncluttered. The button says when scores are off.
 */
export function ViewMenu({ onMyTeams }: { onMyTeams: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const scores = useScoresShown();
  const favs = useFavorites();
  const mv = useMultiview();

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const teamNames = favs.map((f) => f.name.split(' ').slice(-1)[0]);
  const games = mv.tiles.length;

  return (
    <div className="view-menu" ref={box}>
      <button className={open ? 'view-btn on' : 'view-btn'} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
        View
        {!scores && <span className="muted small">· Scores off</span>}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>

      {open && (
        <div className="view-panel" role="menu">
          <button className="view-item" role="menuitemcheckbox" aria-checked={scores} onClick={() => setScoresShown(!scores)}>
            <span className="stack-xs grow">
              <span className="source-name">Live scores</span>
              <span className="muted small">{scores ? 'Showing scores' : 'Hidden to avoid spoilers'}</span>
            </span>
            <span className={scores ? 'mini-switch on' : 'mini-switch'}><span /></span>
          </button>
          <div className="view-divider" />
          {!WEB && (
            <button className="view-item" role="menuitem" onClick={() => { setOpen(false); onMyTeams(); }}>
              <Star on size={20} />
              <span className="stack-xs grow">
                <span className="source-name">My teams</span>
                <span className="muted small truncate">{favs.length ? teamNames.join(', ') : 'Choose teams to list first'}</span>
              </span>
              {favs.length > 0 && <span className="muted small">{favs.length}</span>}
            </button>
          )}
          <a className="view-item" role="menuitem" href="#/multiview" onClick={() => setOpen(false)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5" /><rect x="13" y="4" width="8" height="7" rx="1.5" /><rect x="3" y="13" width="8" height="7" rx="1.5" /><rect x="13" y="13" width="8" height="7" rx="1.5" /></svg>
            <span className="stack-xs grow">
              <span className="source-name">Multi-view</span>
              <span className="muted small">{games ? `${games} ${games === 1 ? 'game' : 'games'} added` : 'Watch several games at once'}</span>
            </span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </a>
        </div>
      )}
    </div>
  );
}
