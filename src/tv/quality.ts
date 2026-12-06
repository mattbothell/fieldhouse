// Stream quality, as in the Apple TV app: read from channel names, and the order to
// try a game's sources in for the chosen quality. Also the TV app's own settings.
import { useStoreVersion } from '../router';
import type { PlayableStream } from '../sources';
import { load, save, subscribe } from '../sources/store';

export const QUALITY_OPTIONS: { value: string; label: string }[] = [
  { value: 'auto', label: 'Auto (best without buffering)' },
  { value: '2160', label: '4K' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: 'SD' },
];

const QUALITY_KEY = 'fh.tv.quality.v1';

export function useQuality(): string {
  useStoreVersion(subscribe);
  return load(QUALITY_KEY, 'auto');
}

export function setQuality(value: string): void {
  save(QUALITY_KEY, value);
}

export function qualityLabel(height: number): string {
  return height >= 2000 ? '4K' : height >= 1000 ? '1080p' : height >= 700 ? '720p' : height >= 500 ? '576p' : `${height}p`;
}

/** The picture height a channel name promises ("ESPN FHD" → 1080), if it says. */
export function qualityHint(s: PlayableStream): number | undefined {
  const n = ` ${`${s.label} ${s.detail ?? ''}`.toUpperCase()} `;
  if (/[^A-Z0-9](4K|UHD|2160P?|8K)[^A-Z0-9]/.test(n)) return 2160;
  if (/[^A-Z0-9](FHD|1080[PI]?)[^A-Z0-9]/.test(n)) return 1080;
  if (/[^A-Z0-9](HD|720P?)[^A-Z0-9]/.test(n)) return 720;
  if (/[^A-Z0-9](SD|480P?|576P?)[^A-Z0-9]/.test(n)) return 480;
  return undefined;
}

/** Streams in the order to try them. Auto: best first. A fixed quality: closest at or under it, then the smallest over it. Unlabeled counts as 720p. */
export function orderByQuality(streams: PlayableStream[], preference: string): PlayableStream[] {
  const target = Number(preference) || undefined;
  return streams
    .map((s, i) => ({ s, i, q: qualityHint(s) ?? 720 }))
    .sort((a, b) => {
      if (a.q !== b.q) {
        if (!target) return b.q - a.q;
        const fa = a.q <= target;
        const fb = b.q <= target;
        if (fa !== fb) return fa ? -1 : 1;
        return fa ? b.q - a.q : a.q - b.q;
      }
      return a.i - b.i;
    })
    .map((x) => x.s);
}
