import { LEAGUES, LEAGUE_BY_KEY } from './leagues';
import { fetchRemote } from './sources/store';
import type { EventState, League, LeagueGroup, SportEvent, Team } from './types';

export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const CACHE_MS = 60_000;

export function dayFromToday(offset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** Relative brightness of a "#rrggbb" color, 0 to 1. */
function brightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  if (!Number.isFinite(n)) return 0;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

function accentOf(color: string, alternate?: string): string {
  if (brightness(color) >= 0.18 || !alternate) return color;
  const alt = `#${alternate}`;
  return brightness(alt) > brightness(color) && brightness(alt) < 0.9 ? alt : color;
}

function toTeam(c: any): Team | undefined {
  const t = c?.team;
  if (!t) return undefined;
  // The plain logo matches the approved thumbnails better than ESPN's "scoreboard" variant.
  const logo: string = (t.logo ?? t.logos?.[0]?.href ?? '').replace('/500/scoreboard/', '/500/');
  return {
    id: String(t.id ?? ''),
    abbr: t.abbreviation ?? (t.shortDisplayName ?? '?').slice(0, 3).toUpperCase(),
    name: t.displayName ?? t.name ?? '',
    shortName: t.shortDisplayName ?? t.name ?? t.displayName ?? '',
    color: t.color ? `#${t.color}` : '#333A45',
    accent: accentOf(t.color ? `#${t.color}` : '#333A45', t.alternateColor),
    logo,
    score: c.score,
    national: logo.includes('/countries/'),
  };
}

function broadcastsOf(competitions: any[]): string[] {
  const names = new Set<string>();
  for (const comp of competitions) {
    for (const b of comp.broadcasts ?? []) for (const n of b.names ?? []) names.add(n);
    for (const g of comp.geoBroadcasts ?? []) if (g.media?.shortName) names.add(g.media.shortName);
  }
  return [...names];
}

function toEvent(e: any, league: League, leagueLogo: string): SportEvent {
  const comps: any[] = e.competitions ?? [];
  const main = comps[0] ?? {};
  const competitors: any[] = main.competitors ?? [];
  const away = toTeam(competitors.find((c) => c.homeAway === 'away'));
  const home = toTeam(competitors.find((c) => c.homeAway === 'home'));
  const status = e.status?.type ?? {};
  const hasTeams = !!(away && home);
  const joiner = main.neutralSite || away?.national ? 'vs' : 'at';
  return {
    id: String(e.id),
    league,
    leagueLogo,
    title: hasTeams ? `${away!.shortName} ${joiner} ${home!.shortName}` : e.name ?? e.shortName ?? league.name,
    start: e.date,
    state: (status.state as EventState) ?? 'pre',
    clock: status.shortDetail ?? '',
    away: hasTeams ? away : undefined,
    home: hasTeams ? home : undefined,
    broadcasts: broadcastsOf(comps),
  };
}

const index = new Map<string, SportEvent>();
const dayCache = new Map<string, { at: number; groups: LeagueGroup[] }>();

const STATE_ORDER = { in: 0, pre: 1, post: 2 } as const;

/** Live games first, then upcoming, then finished; by start time within each. */
export function byStatus(a: SportEvent, b: SportEvent): number {
  return STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.start.localeCompare(b.start);
}

export function eventKey(ev: SportEvent): string {
  return `${ev.league.key}:${ev.id}`;
}

// TheSportsDB (free tier) for sports ESPN doesn't carry: darts, snooker, table tennis…
const TSDB = 'https://www.thesportsdb.com/api/v1/json/123/';

function tsdbState(status: string, start: Date): SportEvent['state'] {
  if (/finish|^ft$|aet|ended|final|complete/i.test(status)) return 'post';
  if (/live|progress|^\d+h$|half|session/i.test(status)) return 'in';
  if (start.getTime() > Date.now()) return 'pre';
  // Started but no status: assume it's on for a few hours, then over.
  return Date.now() - start.getTime() < 6 * 3_600_000 ? 'in' : 'post';
}

async function fetchTsdb(league: League, date: string): Promise<SportEvent[]> {
  const day = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
  // Its API doesn't allow direct browser requests, so it goes through the local relay.
  const data = JSON.parse(await fetchRemote(`${TSDB}eventsday.php?d=${day}&s=${encodeURIComponent(league.path)}`, 20000));
  return ((data.events ?? []) as any[]).map((e) => {
    const start = new Date(e.strTimestamp ? `${String(e.strTimestamp).replace(/Z?$/, '')}Z` : `${e.dateEvent}T${e.strTime ?? '00:00:00'}Z`);
    return {
      id: String(e.idEvent),
      league,
      leagueLogo: e.strLeagueBadge ?? '',
      title: e.strEvent ?? league.name,
      start: start.toISOString(),
      state: tsdbState(String(e.strStatus ?? ''), start),
      clock: e.strProgress ?? '',
      broadcasts: e.strTVStation ? [String(e.strTVStation)] : [],
    };
  });
}

async function fetchLeague(league: League, date: string): Promise<SportEvent[]> {
  if (league.source === 'tsdb') return fetchTsdb(league, date);
  const query = `dates=${date}${league.params ? `&${league.params}` : ''}`;
  const res = await fetch(`${ESPN}${league.path}/scoreboard?${query}`);
  if (!res.ok) throw new Error(`${league.name}: ${res.status}`);
  const data = await res.json();
  const logo: string = data.leagues?.[0]?.logos?.[0]?.href ?? '';
  return (data.events ?? []).map((e: any) => toEvent(e, league, logo));
}

/** Every event on a local calendar day, grouped by league in priority order. */
export async function fetchDay(day: Date, { fresh = false } = {}): Promise<LeagueGroup[]> {
  const date = ymd(day);
  const cached = dayCache.get(date);
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.groups;

  const results = await Promise.allSettled(LEAGUES.map((l) => fetchLeague(l, date)));
  const groups: LeagueGroup[] = [];
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled' || !r.value.length) return;
    const events = r.value.sort(byStatus);
    events.forEach((ev) => index.set(eventKey(ev), ev));
    groups.push({ league: LEAGUES[i], events });
  });
  if (!groups.length && results.every((r) => r.status === 'rejected')) {
    throw new Error('Could not load the schedule. Check your internet connection.');
  }
  dayCache.set(date, { at: Date.now(), groups });
  return groups;
}

/** Looks up an event from the loaded schedule, loading today through +2 days if needed. */
export async function findEvent(leagueKey: string, id: string): Promise<SportEvent | undefined> {
  const key = `${leagueKey}:${id}`;
  if (index.has(key)) return index.get(key);
  if (!LEAGUE_BY_KEY.has(leagueKey)) return undefined;
  for (let offset = 0; offset < 3 && !index.has(key); offset++) {
    await fetchDay(dayFromToday(offset)).catch(() => undefined);
  }
  return index.get(key);
}

export function liveEvents(): SportEvent[] {
  return [...index.values()].filter((e) => e.state === 'in');
}
