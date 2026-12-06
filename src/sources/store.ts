// Saved app data (sources, playlists, settings) in this browser's localStorage,
// with change notifications so pages re-render.

const listeners = new Set<() => void>();

/** Kept for the startup sequence; nothing to load ahead of time. */
export async function hydrate(): Promise<void> {}

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function persist<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: keep running with in-memory state.
  }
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
