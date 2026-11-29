// Swap game: the last few games opened, to jump between them quickly. Only the game
// on screen streams; the others are just remembered, along with the stream each was
// using (see lastStream in prefs.ts), so switching back resumes the same one.
// Starts empty each time the app opens; finished games drop off.
import { useSyncExternalStore } from 'react';
import { dayFromToday, eventKey, fetchDay, findEvent } from './schedule';
import type { SportEvent } from './types';

export const SWAP_MAX = 3;
/** A game that hasn't started joins only if it starts within this long. */
export const SWAP_LEAD_MS = 30 * 60_000;

/** Live, or starting within 30 minutes. */
export function swappable(ev: SportEvent, now = Date.now()): boolean {
  if (ev.state === 'in') return true;
  return ev.state === 'pre' && new Date(ev.start).getTime() - now <= SWAP_LEAD_MS;
}

let games: SportEvent[] = [];
const listeners = new Set<() => void>();
const set = (next: SportEvent[]) => {
  games = next;
  listeners.forEach((fn) => fn());
};

/** A game was opened: it goes to the front (a fourth pushes the oldest out). */
export function rememberGame(ev: SportEvent): void {
  if (!swappable(ev)) return;
  set([ev, ...games.filter((g) => eventKey(g) !== eventKey(ev))].slice(0, SWAP_MAX));
}

/** Re-checks every game's status and drops the ones that have ended. */
export async function dropFinished(): Promise<void> {
  await fetchDay(dayFromToday(0), { fresh: true }).catch(() => undefined);
  const fresh = await Promise.all(games.map((g) => findEvent(g.league.key, g.id).then((e) => e ?? g)));
  const live = fresh.filter((g) => g.state !== 'post');
  if (live.length !== games.length || live.some((g, i) => g !== games[i])) set(live);
}

export function useSwapGames(): SportEvent[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => games,
  );
}
