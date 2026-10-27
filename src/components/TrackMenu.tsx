import { useId, useState } from 'react';
import type { Engine } from '../player/engines';

/** Quality, audio language and subtitle choices for the current stream. */
export function TrackMenu({ engine, onChange }: { engine: Engine | null; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!engine) return null;
  const t = engine.tracks();
  const hasQuality = t.qualities.length > 1;
  const hasAudio = t.audio.length > 1;
  const hasSubs = t.subs.length > 0;
  if (!hasQuality && !hasAudio && !hasSubs) return null;

  return (
    <div className="popover-anchor">
      <button className="btn-outline icon-btn" aria-label="Playback settings" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
        <span>{hasQuality ? (t.quality < 0 ? 'Auto' : t.qualities.find((q) => q.id === t.quality)?.label) : 'Settings'}</span>
      </button>
      {open && (
        <div className="popover stack-sm">
          {hasQuality && (
            <label className="stack-xs" htmlFor={`${id}-q`}>
              <span className="field-label">Quality</span>
              <select id={`${id}-q`} className="select" value={t.quality} onChange={(e) => { engine.setQuality(Number(e.target.value)); onChange(); }}>
                <option value={-1}>Auto</option>
                {[...t.qualities].reverse().map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
              </select>
            </label>
          )}
          {hasAudio && (
            <label className="stack-xs" htmlFor={`${id}-a`}>
              <span className="field-label">Audio</span>
              <select id={`${id}-a`} className="select" value={t.audioTrack} onChange={(e) => { engine.setAudio(Number(e.target.value)); onChange(); }}>
                {t.audio.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </label>
          )}
          {hasSubs && (
            <label className="stack-xs" htmlFor={`${id}-s`}>
              <span className="field-label">Subtitles</span>
              <select id={`${id}-s`} className="select" value={t.sub} onChange={(e) => { engine.setSub(Number(e.target.value)); onChange(); }}>
                <option value={-1}>Off</option>
                {t.subs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  );
}
