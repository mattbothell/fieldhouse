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

/** Fetches a remote URL through the local server, which avoids browser CORS limits. */
export async function fetchRemote(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(`/api/fetch?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new Error(text || `HTTP ${res.status}`);
  return text;
}
