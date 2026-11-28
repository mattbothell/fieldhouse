// Saved app data (sources, playlists, settings) with change notifications so pages
// re-render. The Mac app and local server keep it in this browser's localStorage.
// The website keeps it in the signed-in account on the server (encrypted there),
// so it follows the person across devices; this module holds a copy in memory.
import { WEB } from '../web';

const listeners = new Set<() => void>();
const cache = new Map<string, unknown>();

/** Website: loads the account's saved data before the app first renders. */
export async function hydrate(): Promise<void> {
  if (!WEB) return;
  const res = await fetch('/api/prefs', { cache: 'no-store' });
  if (res.status === 401 || res.status === 403) {
    location.replace('/login');
    return new Promise(() => undefined);
  }
  if (!res.ok) throw new Error(`Couldn't load your saved data (${res.status}).`);
  for (const [k, v] of Object.entries((await res.json()) as Record<string, unknown>)) cache.set(k, v);
}

export function load<T>(key: string, fallback: T): T {
  if (WEB) return cache.has(key) ? (cache.get(key) as T) : fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function persist<T>(key: string, value: T): void {
  if (!WEB) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or blocked: keep running with in-memory state.
    }
    return;
  }
  const previous = cache.get(key);
  cache.set(key, value);
  void fetch(`/api/prefs/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(value),
  }).then((res) => {
    // Refused (for example, adding a source before accepting the agreement): undo.
    if (!res.ok && res.status !== 413) {
      if (previous === undefined) cache.delete(key);
      else cache.set(key, previous);
      listeners.forEach((fn) => fn());
    }
  }, () => undefined);
}

export function save<T>(key: string, value: T): void {
  persist(key, value);
  listeners.forEach((fn) => fn());
}

/** Saves without re-rendering anything, for data that changes often and isn't shown. */
export function saveQuietly<T>(key: string, value: T): void {
  persist(key, value);
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The server's error text: plain text from the local relay, JSON from the website. */
export function errorText(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // Not JSON.
  }
  // A web server's error page: show its title, not the HTML.
  if (/^\s*</.test(text)) {
    const title = text.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim();
    return status === 403
      ? `The server refused the connection (${title || 'HTTP 403'}). Some services block connections that don't come from a home internet connection.`
      : `The server refused the request (${title || `HTTP ${status}`}).`;
  }
  return text || `The server refused the request (HTTP ${status})`;
}

/**
 * Fetches a remote URL through the local server, which avoids browser CORS limits.
 * A Kodi-style `url|User-Agent=…&Referer=…` suffix is sent as request headers.
 */
export async function fetchRemote(input: string, timeoutMs = 15000): Promise<string> {
  const [url, kodi] = input.trim().split('|');
  const headers = kodi ? Object.fromEntries(new URLSearchParams(kodi)) : null;
  const query = `url=${encodeURIComponent(url)}` + (headers ? `&h=${encodeURIComponent(JSON.stringify(headers))}` : '');
  const res = await fetch(`/api/fetch?${query}`, { signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new Error(errorText(text, res.status));
  return text;
}
