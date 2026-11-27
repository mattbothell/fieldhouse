// Built-in source: M3U playlists (IPTV providers, HDHomeRun tuners, your own
// media server). Channels are matched to events by broadcaster or team name.
import type { SportEvent } from '../types';
import { fetchRemote, load, save } from './store';
import { xtreamChannels, type XtreamLogin } from './xtream';

export interface Playlist {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  /** Set for an Xtream Codes login instead of an M3U link (`url` is then the server). */
  xtream?: XtreamLogin;
}

export interface Channel {
  name: string;
  url: string;
  group?: string;
  logo?: string;
  playlist: string;
  /** Request headers the provider requires (User-Agent, Referer…) */
  headers?: Record<string, string>;
}

const VLC_OPTIONS: Record<string, string> = {
  'http-user-agent': 'User-Agent',
  'http-referrer': 'Referer',
  'http-referer': 'Referer',
  'http-origin': 'Origin',
};

const KEY = 'fh.playlists.v1';
const loaded = new Map<string, Promise<Channel[]>>();

export function listPlaylists(): Playlist[] {
  return load<Playlist[]>(KEY, []);
}

export function addPlaylist(name: string, url: string): Playlist {
  const playlist: Playlist = { id: crypto.randomUUID(), name: name.trim() || 'Playlist', url: url.trim(), enabled: true };
  save(KEY, [...listPlaylists(), playlist]);
  return playlist;
}

export function addXtreamLogin(name: string, login: XtreamLogin): Playlist {
  const playlist: Playlist = { id: crypto.randomUUID(), name: name.trim() || 'IPTV', url: login.server, enabled: true, xtream: login };
  save(KEY, [...listPlaylists(), playlist]);
  return playlist;
}

export function removePlaylist(id: string): void {
  loaded.delete(id);
  save(KEY, listPlaylists().filter((p) => p.id !== id));
}

export function setPlaylistEnabled(id: string, enabled: boolean): void {
  save(KEY, listPlaylists().map((p) => (p.id === id ? { ...p, enabled } : p)));
}

/**
 * Parses an M3U playlist, including the header conventions IPTV players share:
 * `#EXTVLCOPT:http-user-agent=…` lines, `#EXTHTTP:{json}` lines and Kodi-style
 * `url|User-Agent=…&Referer=…` suffixes.
 */
export function parseM3U(text: string, playlist: string): Channel[] {
  const channels: Channel[] = [];
  let pending: Omit<Channel, 'url'> | null = null;
  let headers: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF')) {
      const attr = (k: string) => line.match(new RegExp(`${k}="([^"]*)"`))?.[1];
      const comma = line.lastIndexOf(',');
      pending = {
        name: (comma >= 0 ? line.slice(comma + 1) : '').trim() || attr('tvg-name') || 'Channel',
        group: attr('group-title'),
        logo: attr('tvg-logo'),
        playlist,
      };
      headers = {};
    } else if (line.startsWith('#EXTVLCOPT:')) {
      const [key, ...rest] = line.slice('#EXTVLCOPT:'.length).split('=');
      const name = VLC_OPTIONS[key.trim().toLowerCase()];
      if (name) headers[name] = rest.join('=').trim();
    } else if (line.startsWith('#EXTHTTP:')) {
      try {
        Object.assign(headers, JSON.parse(line.slice('#EXTHTTP:'.length)));
      } catch {
        // Ignore a malformed header line.
      }
    } else if (line && !line.startsWith('#') && pending) {
      const [url, kodi] = line.split('|');
      if (kodi) for (const [k, v] of new URLSearchParams(kodi)) headers[k] = v;
      const clean = Object.fromEntries(Object.entries(headers).filter(([, v]) => typeof v === 'string' && v));
      channels.push({ ...pending, url, ...(Object.keys(clean).length ? { headers: clean } : {}) });
      pending = null;
      headers = {};
    }
  }
  return channels;
}

export function channelsOf(playlist: Playlist): Promise<Channel[]> {
  let p = loaded.get(playlist.id);
  if (!p) {
    p = playlist.xtream
      ? xtreamChannels(playlist.xtream, playlist.name)
      : fetchRemote(playlist.url, 60000).then((text) => parseM3U(text, playlist.name));
    p.catch(() => loaded.delete(playlist.id));
    loaded.set(playlist.id, p);
  }
  return p;
}

/** "US | ESPN HD (East)" -> "espn" */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^[a-z]{2,3}\s*[:|]\s*/, '')
    .replace(/\((east|west|pacific)\)/g, '')
    .replace(/\b(hd|fhd|uhd|4k|sd|hevc|east|west|usa?)\b/g, '')
    .replace(/[^a-z0-9+]/g, '');
}

export function matchChannels(channels: Channel[], ev: SportEvent): Channel[] {
  const networks = new Set(ev.broadcasts.map(normalizeName).filter(Boolean));
  const teams = [ev.away?.shortName, ev.home?.shortName].filter(Boolean).map((t) => t!.toLowerCase());
  return channels.filter((ch) => {
    if (networks.has(normalizeName(ch.name))) return true;
    const lower = ch.name.toLowerCase();
    return teams.length === 2 && teams.every((t) => lower.includes(t));
  });
}

export function searchChannels(channels: Channel[], query: string, limit = 40): Channel[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return channels.filter((c) => c.name.toLowerCase().includes(q)).slice(0, limit);
}
