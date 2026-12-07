// Remote-control navigation for the launcher, like the Apple TV's focus engine.
// (Shared with the Fieldhouse TV app: src/tv/focus.ts, plus learned remote keys.)
//
// A TV remote (an MCE remote, or any remote through a FLIRC or similar IR receiver)
// reaches Windows as ordinary keys, so everything here runs on keydown:
//   arrows             move focus to the nearest item in that direction
//   Enter / OK         select (hold it for an item's extra options, like the Apple TV)
//   Back / Esc         go back
//   Play/Pause, Space  play or pause
// Focusable items are elements with a `data-tv` attribute. An open overlay
// (`data-tv-layer`) keeps focus inside it until it closes.
import { useEffect, useRef } from 'react';

export type TvKey = 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'playpause' | 'play' | 'pause' | 'stop' | 'next' | 'prev' | 'menu';

const KEYS: Record<string, TvKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'select',
  NumpadEnter: 'select',
  Escape: 'back',
  Backspace: 'back',
  BrowserBack: 'back',
  GoBack: 'back',
  ' ': 'playpause',
  MediaPlayPause: 'playpause',
  MediaPlay: 'play',
  MediaPause: 'pause',
  MediaStop: 'stop',
  MediaTrackNext: 'next',
  MediaFastForward: 'next',
  PageDown: 'next',
  MediaTrackPrevious: 'prev',
  MediaRewind: 'prev',
  PageUp: 'prev',
  ContextMenu: 'menu',
  F10: 'menu',
};

/** Buttons learned in Remote setup, on top of the defaults above (which always work). */
let custom: Record<string, TvKey> = {};
export function setCustomKeys(map: Record<string, TvKey>): void {
  custom = map;
}
const keyOf = (k: string): TvKey | undefined => custom[k] ?? KEYS[k];

/** While set, the next key press goes here instead (Remote setup learning a button). */
let capture: ((e: KeyboardEvent) => void) | null = null;
export function setKeyCapture(fn: ((e: KeyboardEvent) => void) | null): void {
  capture = fn;
}

/** Holding OK this long opens an item's extra options. */
const HOLD_MS = 650;

type Handler = (key: TvKey) => boolean | void;
const handlers: Handler[] = [];

/**
 * Lets a screen take keys before the default navigation: the newest handler goes
 * first, and returning true stops the key there.
 */
export function useTvKeys(handler: Handler, active = true): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const fn: Handler = (k) => ref.current(k);
    handlers.push(fn);
    return () => {
      handlers.splice(handlers.indexOf(fn), 1);
    };
  }, [active]);
}

function scope(): ParentNode {
  const layers = document.querySelectorAll('[data-tv-layer]');
  return layers.length ? layers[layers.length - 1] : document;
}

function focusables(root: ParentNode = scope()): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-tv]')].filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

export function focusEl(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  reveal(el);
}

/** Scrolls so a focused item is fully on screen, with room around it for the focus lift. */
function reveal(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const style = getComputedStyle(p);
    const r = el.getBoundingClientRect();
    const box = p.getBoundingClientRect();
    if (/(auto|scroll)/.test(style.overflowX) && p.scrollWidth > p.clientWidth) {
      const pad = Math.min(box.width * 0.08, 120);
      if (r.left < box.left + pad) p.scrollBy({ left: r.left - box.left - pad, behavior: 'smooth' });
      else if (r.right > box.right - pad) p.scrollBy({ left: r.right - box.right + pad, behavior: 'smooth' });
    }
    if (/(auto|scroll)/.test(style.overflowY) && p.scrollHeight > p.clientHeight) {
      // Vertical lists keep the focused row near the middle, as tvOS does.
      const target = r.top + r.height / 2 - (box.top + box.height / 2);
      if (r.top < box.top + box.height * 0.2 || r.bottom > box.bottom - box.height * 0.2) p.scrollBy({ top: target, behavior: 'smooth' });
    }
  }
}

/** The nearest focusable item from `from` in a direction. */
function nearest(from: HTMLElement, dir: 'up' | 'down' | 'left' | 'right', list: HTMLElement[]): HTMLElement | undefined {
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | undefined;
  let bestScore = Infinity;
  for (const el of list) {
    if (el === from || el.contains(from) || from.contains(el)) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    let main: number;
    let cross: number;
    let overlap: number;
    if (dir === 'left' || dir === 'right') {
      main = dir === 'right' ? b.left - a.right : a.left - b.right;
      if ((dir === 'right' ? bx <= ax : bx >= ax)) continue;
      cross = Math.abs(by - ay);
      overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    } else {
      main = dir === 'down' ? b.top - a.bottom : a.top - b.bottom;
      if ((dir === 'down' ? by <= ay : by >= ay)) continue;
      cross = Math.abs(bx - ax);
      overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    }
    // Items in the same row or column win; then the closest, then the best lined up.
    const score = Math.max(main, 0) + cross * (overlap > 0 ? 0.3 : 2.5) + (overlap > 0 ? 0 : 400);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

function move(dir: 'up' | 'down' | 'left' | 'right') {
  const list = focusables();
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !list.includes(cur)) {
    focusEl(list[0]);
    return;
  }
  const next = nearest(cur, dir, list);
  if (next) focusEl(next);
}

let holdTimer: ReturnType<typeof setTimeout> | undefined;
let held = false;
let selectDown = false;

/** While the on-screen keyboard is open, a real keyboard types into it too. */
let textSink: ((key: string) => boolean) | null = null;
export function setTextSink(fn: ((key: string) => boolean) | null): void {
  textSink = fn;
}

function onKeyDown(e: KeyboardEvent) {
  if (capture) {
    e.preventDefault();
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    const fn = capture;
    capture = null;
    fn(e);
    return;
  }
  if (textSink && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace') && textSink(e.key)) {
    e.preventDefault();
    return;
  }
  const key = keyOf(e.key);
  if (!key) return;
  e.preventDefault();

  if (key === 'select') {
    // Select fires on release, so holding can mean something else.
    if (e.repeat || selectDown) return;
    selectDown = true;
    held = false;
    const el = document.activeElement as HTMLElement | null;
    clearTimeout(holdTimer);
    if (el?.hasAttribute('data-tv-hold')) {
      holdTimer = setTimeout(() => {
        held = true;
        el.dispatchEvent(new CustomEvent('tvhold', { bubbles: true }));
      }, HOLD_MS);
    }
    return;
  }
  if (key === 'back') lastBackKey = Date.now();
  dispatch(key);
}

let lastBackKey = 0;

function onKeyUp(e: KeyboardEvent) {
  if (keyOf(e.key) !== 'select' || !selectDown) return;
  e.preventDefault();
  selectDown = false;
  clearTimeout(holdTimer);
  if (held) return;
  dispatch('select');
}

function dispatch(key: TvKey) {
  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i](key) === true) return;
  }
  if (key === 'up' || key === 'down' || key === 'left' || key === 'right') move(key);
  else if (key === 'select') (document.activeElement as HTMLElement | null)?.click();
  else if (key === 'menu') document.activeElement?.dispatchEvent(new CustomEvent('tvhold', { bubbles: true }));
}

/** Sends a key from outside the page (the remote's Back button arrives as an app command). */
export function pressKey(key: TvKey): void {
  // The same button press can come both ways; act on it once.
  if (key === 'back' && Date.now() - lastBackKey < 400) return;
  dispatch(key);
}

let started = false;
export function startFocusEngine(): void {
  if (started) return;
  started = true;
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  // Something always has focus, so the first press of the remote does something.
  window.addEventListener('focusout', () => {
    setTimeout(() => {
      if (document.activeElement === document.body) focusEl(focusables()[0]);
    }, 0);
  });
  // The mouse pointer hides while the remote is in use.
  let idle: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    document.body.classList.remove('tv-no-cursor');
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.add('tv-no-cursor'), 2500);
  };
  window.addEventListener('mousemove', wake);
  window.addEventListener('keydown', () => document.body.classList.add('tv-no-cursor'));
  wake();
}

/**
 * For an overlay: marks it as the focus layer, focuses its first item (or the one
 * marked `data-tv-first`), and puts focus back where it was when it closes.
 */
export function useLayerFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const root = ref.current;
    if (root) focusEl(root.querySelector<HTMLElement>('[data-tv-first]') ?? focusables(root)[0]);
    return () => {
      if (before && document.contains(before)) focusEl(before);
    };
  }, []);
  return ref;
}

/** Handles the hold-OK gesture on an element. */
export function onHold(fn: () => void) {
  return {
    'data-tv-hold': '',
    ref: (el: HTMLElement | null) => {
      if (!el) return;
      const listener = () => fn();
      // React has no prop for custom events; one listener per element is enough.
      (el as any).__tvhold && el.removeEventListener('tvhold', (el as any).__tvhold);
      (el as any).__tvhold = listener;
      el.addEventListener('tvhold', listener);
    },
  };
}
