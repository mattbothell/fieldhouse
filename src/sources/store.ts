// Small localStorage wrapper with change notifications so pages re-render.
const listeners = new Set<() => void>();

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: keep running with in-memory state.
  }
  listeners.forEach((fn) => fn());
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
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
  if (!res.ok) throw new Error(text || `The server refused the request (HTTP ${res.status})`);
  return text;
}
