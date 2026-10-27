// Add-ons are small web services, modeled on Stremio's add-on protocol.
// Fieldhouse asks each one for streams for an event, and can browse their
// channel catalogs; see ADDONS.md.
import type { SportEvent } from '../types';
import { fetchRemote, load, save } from './store';

export interface ResourceSpec {
  name: string;
  types?: string[];
  idPrefixes?: string[];
}

export interface CatalogSpec {
  type: string;
  id: string;
  name?: string;
}

export interface Manifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  logo?: string;
  resources: (string | ResourceSpec)[];
  types: string[];
  idPrefixes?: string[];
  catalogs?: CatalogSpec[];
}

export interface Stream {
  url?: string;
  externalUrl?: string;
  name?: string;
  title?: string;
  description?: string;
  behaviorHints?: {
    /** The stream can't play directly in a browser; use the relay. */
    notWebReady?: boolean;
    /** Request headers the source requires (Stremio's format). */
    proxyHeaders?: { request?: Record<string, string> };
  };
}

/** A channel (or any item) listed in an add-on catalog. */
export interface Meta {
  id: string;
  type: string;
  name: string;
  logo?: string;
  poster?: string;
  description?: string;
}

export interface InstalledAddon {
  base: string;
  manifest: Manifest;
  enabled: boolean;
}

export const EVENT_TYPE = 'event';
/** Catalog types shown on the Channels page. */
export const CHANNEL_TYPES = ['tv', 'channel'];
const KEY = 'fh.addons.v1';

export function listAddons(): InstalledAddon[] {
  return load<InstalledAddon[]>(KEY, []);
}

function baseFrom(input: string): string {
  let url = input.trim().replace(/^stremio:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url.replace(/\/manifest\.json(\?.*)?$/i, '').replace(/\/+$/, '');
}

function validManifest(m: any): m is Manifest {
  return m && typeof m.id === 'string' && typeof m.name === 'string' && Array.isArray(m.resources) && Array.isArray(m.types);
}

export async function installAddon(input: string): Promise<InstalledAddon> {
  const base = baseFrom(input);
  let manifest: unknown;
  try {
    manifest = JSON.parse(await fetchRemote(`${base}/manifest.json`));
  } catch (err) {
    throw new Error(`Couldn't read ${base}/manifest.json (${(err as Error).message})`);
  }
  if (!validManifest(manifest)) throw new Error("That URL didn't return an add-on manifest.");
  if (!supports(manifest, 'stream', EVENT_TYPE, 'espn:') && !channelCatalogs(manifest).length) {
    throw new Error(`"${manifest.name}" doesn't provide sports events or channels.`);
  }
  const addon: InstalledAddon = { base, manifest, enabled: true };
  save(KEY, [...listAddons().filter((a) => a.manifest.id !== manifest.id), addon]);
  return addon;
}

export function removeAddon(id: string): void {
  save(KEY, listAddons().filter((a) => a.manifest.id !== id));
}

export function setAddonEnabled(id: string, enabled: boolean): void {
  save(KEY, listAddons().map((a) => (a.manifest.id === id ? { ...a, enabled } : a)));
}

function supports(m: Manifest, resource: string, type: string, id?: string): boolean {
  return m.resources.some((r) => {
    const spec: ResourceSpec = typeof r === 'string' ? { name: r } : r;
    if (spec.name !== resource) return false;
    const types = spec.types ?? m.types;
    const prefixes = spec.idPrefixes ?? m.idPrefixes;
    return types.includes(type) && (!id || !prefixes?.length || prefixes.some((p) => id.startsWith(p)));
  });
}

export function channelCatalogs(m: Manifest): CatalogSpec[] {
  return (m.catalogs ?? []).filter((c) => CHANNEL_TYPES.includes(c.type) && supports(m, 'catalog', c.type));
}

export function addonEventId(ev: SportEvent): string {
  return `espn:${ev.league.key}:${ev.id}`;
}

/** Event details passed to add-ons so they can match without looking anything up. */
function extraFor(ev: SportEvent): string {
  const extra: Record<string, string> = {
    league: ev.league.key,
    sport: ev.league.sport,
    title: ev.title,
    start: ev.start,
  };
  if (ev.home) Object.assign(extra, { home: ev.home.abbr, homeName: ev.home.name });
  if (ev.away) Object.assign(extra, { away: ev.away.abbr, awayName: ev.away.name });
  if (ev.broadcasts.length) extra.broadcasts = ev.broadcasts.join(',');
  return new URLSearchParams(extra).toString();
}

async function getStreams(addon: InstalledAddon, type: string, id: string, extra = ''): Promise<Stream[]> {
  if (!supports(addon.manifest, 'stream', type, id)) return [];
  const path = `${addon.base}/stream/${type}/${encodeURIComponent(id)}${extra ? `/${extra}` : ''}.json`;
  const data = JSON.parse(await fetchRemote(path, 20000));
  const streams: Stream[] = Array.isArray(data?.streams) ? data.streams : [];
  return streams.filter((s) => typeof s.url === 'string' || typeof s.externalUrl === 'string');
}

export function addonStreams(addon: InstalledAddon, ev: SportEvent): Promise<Stream[]> {
  return getStreams(addon, EVENT_TYPE, addonEventId(ev), extraFor(ev));
}

export function channelStreams(addon: InstalledAddon, meta: Meta): Promise<Stream[]> {
  return getStreams(addon, meta.type, meta.id);
}

export async function fetchCatalog(addon: InstalledAddon, catalog: CatalogSpec): Promise<Meta[]> {
  const data = JSON.parse(await fetchRemote(`${addon.base}/catalog/${catalog.type}/${encodeURIComponent(catalog.id)}.json`, 20000));
  const metas: Meta[] = Array.isArray(data?.metas) ? data.metas : [];
  return metas.filter((m) => typeof m.id === 'string' && typeof m.name === 'string').map((m) => ({ ...m, type: m.type || catalog.type }));
}
