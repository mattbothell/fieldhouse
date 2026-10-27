import type { SportEvent } from '../types';
import { addonStreams, listAddons, type Stream } from './addons';
import { channelsOf, listPlaylists, matchChannels, type Channel } from './playlists';

export interface PlayableStream {
  label: string;
  detail?: string;
  url?: string;
  externalUrl?: string;
  /** Request headers the source requires */
  headers?: Record<string, string>;
  /** Must go through the local relay */
  forceRelay?: boolean;
}

export interface SourceGroup {
  key: string;
  name: string;
  status: 'loading' | 'done' | 'error';
  streams: PlayableStream[];
  error?: string;
}

export function fromAddonStream(s: Stream): PlayableStream {
  const headers = s.behaviorHints?.proxyHeaders?.request;
  return {
    label: s.title?.split('\n')[0] || s.name || 'Stream',
    detail: s.description || (s.title && s.name ? s.name : undefined),
    url: s.url,
    externalUrl: s.externalUrl,
    headers: headers && Object.keys(headers).length ? headers : undefined,
    forceRelay: !!s.behaviorHints?.notWebReady,
  };
}

export function fromChannel(ch: Channel): PlayableStream {
  return { label: ch.name, detail: ch.group || ch.playlist, url: ch.url, headers: ch.headers };
}

/** A pasted link, which may carry headers Kodi-style: `https://…/live.m3u8|User-Agent=…&Referer=…` */
export function fromPastedLink(input: string): PlayableStream {
  const [url, kodi] = input.trim().split('|');
  const headers = kodi ? Object.fromEntries(new URLSearchParams(kodi)) : undefined;
  return { label: 'Pasted link', url, headers: headers && Object.keys(headers).length ? headers : undefined };
}

/**
 * Asks every enabled add-on and playlist for streams. `onUpdate` is called with
 * the full list each time a source answers, so slow sources don't hold up fast ones.
 */
export function findStreams(ev: SportEvent, onUpdate: (groups: SourceGroup[]) => void): () => void {
  let cancelled = false;
  const groups: SourceGroup[] = [];
  const emit = () => !cancelled && onUpdate(groups.map((g) => ({ ...g })));

  const track = (key: string, name: string, work: Promise<PlayableStream[]>) => {
    const group: SourceGroup = { key, name, status: 'loading', streams: [] };
    groups.push(group);
    work.then(
      (streams) => Object.assign(group, { status: 'done', streams }),
      (err: Error) => Object.assign(group, { status: 'error', error: err.message }),
    ).finally(emit);
  };

  for (const addon of listAddons().filter((a) => a.enabled)) {
    track(`addon:${addon.manifest.id}`, addon.manifest.name, addonStreams(addon, ev).then((streams) => streams.map(fromAddonStream)));
  }

  for (const playlist of listPlaylists().filter((p) => p.enabled)) {
    track(`playlist:${playlist.id}`, playlist.name, channelsOf(playlist).then((channels) => matchChannels(channels, ev).map(fromChannel)));
  }

  emit();
  return () => {
    cancelled = true;
  };
}
