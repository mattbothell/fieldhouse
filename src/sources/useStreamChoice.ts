// Which stream plays for a game, including the two automatic options:
// - auto-select: try the found streams one at a time and keep the first that starts quickly;
// - switch when buffering: move to another stream when the current one keeps buffering.
// Streams are tried one after another, never side by side, because many IPTV
// accounts allow only one connection.
import { useEffect, useRef, useState } from 'react';
import type { PlayerEvent } from '../components/Player';
import type { PlayableStream } from '.';

/** How long a stream gets to start before auto-select tries the next one. */
export const QUICK_START_MS = 12000;

interface Options {
  /** Stream to start with (the one watched last time). */
  initial?: PlayableStream | null;
  /** Every playable stream found so far, best first. */
  candidates: PlayableStream[];
  /** Sources are still answering, so more candidates may come. */
  searching: boolean;
  autoSelect: boolean;
  switchWhenBuffering: boolean;
  /** Called with a stream once it plays, or when it's picked by hand. */
  onKeep?: (stream: PlayableStream) => void;
}

export interface StreamChoice {
  current: PlayableStream | null;
  /** Play a stream picked by hand. */
  choose: (stream: PlayableStream) => void;
  /** Pass to the Player. */
  onEvent: (event: PlayerEvent) => void;
  startTimeoutMs?: number;
  /** What the automatic options just did, to show under the player. */
  note: string;
}

export function useStreamChoice({ initial, candidates, searching, autoSelect, switchWhenBuffering, onKeep }: Options): StreamChoice {
  const [current, setCurrent] = useState<PlayableStream | null>(initial ?? null);
  const [note, setNote] = useState('');
  // Streams that failed or kept buffering, by URL; skipped when looking for the next one.
  const bad = useRef(new Set<string>());
  // Of those, the ones that did play but kept buffering: better than nothing as a last resort.
  const slow = useRef(new Set<string>());
  const latest = useRef({ current, candidates, searching, autoSelect, switchWhenBuffering, onKeep });
  latest.current = { current, candidates, searching, autoSelect, switchWhenBuffering, onKeep };

  const next = (after: PlayableStream | null) => candidates.find((s) => s.url && s.url !== after?.url && !bad.current.has(s.url));

  // Auto-select: start the first candidate once there is one.
  const firstUrl = candidates[0]?.url;
  useEffect(() => {
    if (!autoSelect || current) return;
    const first = next(null);
    if (first) {
      setCurrent(first);
      setNote(`Trying ${first.label}…`);
    }
  }, [autoSelect, current, firstUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Waiting on more sources after every stream so far failed: pick up new ones as they come.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!stuck) return;
    const s = next(current);
    if (s) {
      setStuck(false);
      setCurrent(s);
      setNote(`Trying ${s.label}…`);
    } else if (!searching) {
      setStuck(false);
      const fallback = candidates.find((c) => c.url && slow.current.has(c.url));
      if (fallback) {
        bad.current.delete(fallback.url!);
        slow.current.delete(fallback.url!);
        setCurrent(fallback);
        setNote(`No other stream worked, so back to ${fallback.label}.`);
      } else {
        setNote(`None of the ${candidates.length} streams found would start. Try one by hand, or try again later.`);
      }
    }
  }, [stuck, candidates.length, searching]); // eslint-disable-line react-hooks/exhaustive-deps

  const moveOn = (why: (from: string, to: string) => string, from: PlayableStream) => {
    bad.current.add(from.url!);
    const to = next(from);
    if (to) {
      setCurrent(to);
      setNote(why(from.label, to.label));
    } else {
      // Nothing left untried yet; more may arrive while sources are still searching.
      setStuck(true);
      setNote(latest.current.searching ? `${from.label} didn't work. Waiting for more sources…` : '');
    }
  };

  const onEvent = (event: PlayerEvent) => {
    const { current: cur, autoSelect: auto, switchWhenBuffering: buffering, onKeep: keep } = latest.current;
    if (!cur) return;
    if (event === 'playing') {
      keep?.(cur);
      setNote((n) => (n.includes('Trying') ? `Picked automatically: ${cur.label}` : n));
    } else if (event === 'failed' && auto) {
      moveOn((from, to) => `${from} didn't start in time. Trying ${to}…`, cur);
    } else if (event === 'struggling' && buffering) {
      slow.current.add(cur.url!);
      moveOn((from, to) => `Switched to ${to} because ${from} kept buffering.`, cur);
    }
  };

  const choose = (stream: PlayableStream) => {
    bad.current.delete(stream.url ?? '');
    slow.current.delete(stream.url ?? '');
    setStuck(false);
    setCurrent(stream);
    setNote('');
    latest.current.onKeep?.(stream);
  };

  return { current, choose, onEvent, startTimeoutMs: autoSelect ? QUICK_START_MS : undefined, note };
}
