import { kindFromUrl, type Kind } from './engines';

export type StreamHeaders = Record<string, string>;

function headerParam(headers?: StreamHeaders): string {
  return headers && Object.keys(headers).length ? `&h=${encodeURIComponent(JSON.stringify(headers))}` : '';
}

/**
 * A URL on the local server that fetches `url` (with any source headers) for the player.
 * `session` tags the request so the relay can cut it off when another stream takes over.
 */
export function relayUrl(url: string, headers?: StreamHeaders, session?: string): string {
  return `/api/hls?url=${encodeURIComponent(url)}${headerParam(headers)}${session ? `&s=${encodeURIComponent(session)}` : ''}`;
}

/** Works out a stream's format from its link, or by reading its first bytes. */
export async function detectKind(url: string, headers?: StreamHeaders): Promise<Kind> {
  const guess = kindFromUrl(url);
  if (guess) return guess;
  try {
    const res = await fetch(`/api/probe?url=${encodeURIComponent(url)}${headerParam(headers)}`, { signal: AbortSignal.timeout(12000) });
    const { kind } = (await res.json()) as { kind: Kind | 'unknown' };
    if (kind !== 'unknown') return kind;
  } catch {
    // Fall through to the most common live format.
  }
  return 'hls';
}
