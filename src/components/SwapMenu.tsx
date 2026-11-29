import { useEffect, useRef, useState } from 'react';
import { lastStream } from '../prefs';
import { eventKey } from '../schedule';
import { dropFinished, useSwapGames } from '../swap';
import type { SportEvent } from '../types';
import { Thumb } from './Thumb';

/**
 * The player's "Swap game" button: jump to another recently opened game. Going to
 * it closes this game's stream first, and it resumes on the stream it last used.
 */
export function SwapMenu({ current }: { current: SportEvent }) {
  const games = useSwapGames();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    void dropFinished();
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Finished games drop off every few minutes even if the menu isn't opened.
  useEffect(() => {
    const timer = setInterval(() => void dropFinished(), 120_000);
    return () => clearInterval(timer);
  }, []);

  if (games.length < 2) return null;
  const here = eventKey(current);

  return (
    <div className="swap" ref={box}>
      <button className={open ? 'btn-outline swap-btn on' : 'btn-outline swap-btn'} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
        Swap game · {games.length}
      </button>
      {open && (
        <div className="swap-panel" role="menu">
          <span className="field-label">Swap to · resumes the same stream</span>
          {games.map((g) => {
            const key = eventKey(g);
            const watching = key === here;
            const stream = lastStream(key);
            return (
              <a
                key={key}
                role="menuitem"
                className={watching ? 'swap-item on' : 'swap-item'}
                href={`#/watch/${g.league.key}/${g.id}`}
                aria-current={watching}
                onClick={(e) => (watching ? e.preventDefault() : setOpen(false))}
              >
                <span className="swap-thumb"><Thumb ev={g} /></span>
                <span className="stack-xs grow">
                  <span className="source-name truncate">{g.title}</span>
                  <span className="muted small truncate">{g.league.name}{stream ? ` · ${stream.label}` : ''}</span>
                </span>
                {watching && <span className="swap-now">WATCHING</span>}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
