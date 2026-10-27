import { useEffect, useState, type MouseEvent } from 'react';

export const SKIP_SECONDS = 15;
export const SKIP_SECONDS_SHIFT = 30;

/** True while Shift is held, so the buttons can show 30 instead of 15. */
function useShiftHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const update = (e: KeyboardEvent) => setHeld(e.shiftKey);
    const release = () => setHeld(false);
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', release);
    };
  }, []);
  return held;
}

function SkipIcon({ forward, seconds }: { forward: boolean; seconds: number }) {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g transform={forward ? 'translate(24 0) scale(-1 1)' : undefined}>
        <path d="M4.5 9.5A8.5 8.5 0 1 1 3.5 12" />
        <path d="M4.5 4.5v5h5" />
      </g>
      <text x="12" y="15.4" textAnchor="middle" fontSize="7" fontWeight="700" fill="currentColor" stroke="none" fontFamily="Inter, system-ui, sans-serif">
        {seconds}
      </text>
    </svg>
  );
}

/** Back and forward buttons: 15 seconds a click, 30 with Shift held. */
export function SkipButtons({ onSkip, disabled }: { onSkip: (seconds: number) => void; disabled?: boolean }) {
  const shift = useShiftHeld();
  const seconds = shift ? SKIP_SECONDS_SHIFT : SKIP_SECONDS;
  const click = (e: MouseEvent, direction: 1 | -1) => onSkip(direction * (e.shiftKey ? SKIP_SECONDS_SHIFT : SKIP_SECONDS));
  return (
    <div className="row-tight">
      <button
        className="skip-btn"
        aria-label={`Back ${seconds} seconds`}
        title={`Back ${SKIP_SECONDS} seconds (Shift: ${SKIP_SECONDS_SHIFT})`}
        onClick={(e) => click(e, -1)}
        disabled={disabled}
      >
        <SkipIcon forward={false} seconds={seconds} />
      </button>
      <button
        className="skip-btn"
        aria-label={`Forward ${seconds} seconds`}
        title={`Forward ${SKIP_SECONDS} seconds (Shift: ${SKIP_SECONDS_SHIFT})`}
        onClick={(e) => click(e, 1)}
        disabled={disabled}
      >
        <SkipIcon forward seconds={seconds} />
      </button>
    </div>
  );
}

/** Moves playback by `seconds`, staying inside what can be played (a live stream's window, or the file). */
export function skipVideo(video: HTMLVideoElement, seconds: number) {
  const ranges = video.seekable.length ? video.seekable : video.buffered;
  const start = ranges.length ? ranges.start(0) : 0;
  const end = ranges.length ? ranges.end(ranges.length - 1) : Number.isFinite(video.duration) ? video.duration : video.currentTime;
  video.currentTime = Math.min(Math.max(video.currentTime + seconds, start), end);
}
