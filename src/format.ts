import type { SportEvent } from './types';

export function startTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Both teams' scores, when the game has them. */
export function hasScore(ev: SportEvent): boolean {
  return ev.state !== 'pre' && !!ev.away && !!ev.home && ev.away.score != null && ev.home.score != null;
}

/**
 * Start time before the game, clock and score during it, "Final" after.
 * With `scores` off, nothing that could give away the result is shown.
 */
export function statusLine(ev: SportEvent, scores = true): string {
  if (ev.state === 'pre') return startTime(ev.start);
  if (!scores) return ev.state === 'post' ? 'Finished · score hidden' : 'Live · score hidden';
  const score = ev.away && ev.home && ev.away.score != null ? `${ev.away.abbr} ${ev.away.score}–${ev.home.score} ${ev.home.abbr}` : '';
  if (ev.state === 'post') return score ? `Final · ${score}` : 'Final';
  return [ev.clock, score].filter(Boolean).join(' · ') || 'Live';
}

export function dayTitle(offset: number, day: Date): string {
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  return day.toLocaleDateString([], { weekday: 'long' });
}
