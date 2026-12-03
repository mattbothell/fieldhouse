// Favorite teams: games with them are listed first on the schedule.
// A college favorite covers the school in every college sport (ESPN uses the same
// team id for a school's football and basketball teams).
import { LEAGUES } from './leagues';
import { useStoreVersion } from './router';
import { ESPN } from './schedule';
import { fetchRemote, load, save, subscribe } from './sources/store';
import type { League, SportEvent, Team } from './types';

export interface FavoriteTeam {
  /** "<group>:<ESPN team id>", e.g. "nba:2" or "college:61" */
  key: string;
  name: string;
  abbr: string;
  color: string;
  /** Group label shown with the team, e.g. "NBA" or "College" */
  group: string;
}

/** The picker's league buttons. Leagues without teams (UFC, PFL) aren't here. */
export const TEAM_GROUPS: { key: string; label: string; leagues: string[] }[] = [
  { key: 'nba', label: 'NBA', leagues: ['nba'] },
  { key: 'nfl', label: 'NFL', leagues: ['nfl'] },
  { key: 'mlb', label: 'MLB', leagues: ['mlb'] },
  { key: 'nhl', label: 'NHL', leagues: ['nhl'] },
  { key: 'wnba', label: 'WNBA', leagues: ['wnba'] },
  { key: 'college', label: 'College', leagues: ['ncaaf', 'ncaam', 'ncaaw', 'ncaavw', 'ncaavm'] },
  { key: 'soccer', label: 'Soccer', leagues: ['ucl', 'worldcup', 'friendly'] },
  { key: 'fiba', label: 'FIBA', leagues: ['fiba'] },
];

const GROUP_OF_LEAGUE = new Map(TEAM_GROUPS.flatMap((g) => g.leagues.map((l) => [l, g] as const)));
const KEY = 'fh.favorites.v1';

export function teamKey(league: League, teamId: string): string {
  return `${GROUP_OF_LEAGUE.get(league.key)?.key ?? league.key}:${teamId}`;
}

export function favorites(): FavoriteTeam[] {
  return load<FavoriteTeam[]>(KEY, []);
}

export function useFavorites(): FavoriteTeam[] {
  useStoreVersion(subscribe);
  return favorites();
}

export function isFavorite(key: string): boolean {
  return favorites().some((f) => f.key === key);
}

export function toggleFavorite(team: FavoriteTeam): void {
  const list = favorites();
  save(KEY, isFavorite(team.key) ? list.filter((f) => f.key !== team.key) : [...list, team]);
}

/** A schedule team as a favorite entry. */
export function favoriteFrom(league: League, team: Team): FavoriteTeam {
  return {
    key: teamKey(league, team.id),
    name: team.name,
    abbr: team.abbr,
    color: team.accent ?? team.color,
    group: GROUP_OF_LEAGUE.get(league.key)?.label ?? league.name,
  };
}

/** True when either team in the game is a favorite. */
export function involvesFavorite(ev: SportEvent, keys: Set<string>): boolean {
  return [ev.away, ev.home].some((t) => t?.id && keys.has(teamKey(ev.league, t.id)));
}

// --- every team in a group, for the picker ----------------------------------------

const teamCache = new Map<string, Promise<FavoriteTeam[]>>();

async function leagueTeams(leagueKey: string): Promise<FavoriteTeam[]> {
  const league = LEAGUES.find((l) => l.key === leagueKey)!;
  const group = league.params?.match(/groups=\d+/)?.[0];
  // ESPN's team lists don't allow direct browser requests, so they go through the local relay.
  const data = JSON.parse(await fetchRemote(`${ESPN}${league.path}/teams?limit=1000${group ? `&${group}` : ''}`, 20000));
  const teams: any[] = data.sports?.[0]?.leagues?.[0]?.teams ?? [];
  return teams
    .map(({ team: t }) => t)
    .filter((t) => t?.id && t.isActive !== false && !t.isAllStar)
    .map((t) => ({
      key: teamKey(league, String(t.id)),
      name: t.displayName ?? t.name ?? '',
      abbr: t.abbreviation ?? '',
      color: t.color ? `#${t.color}` : '#333A45',
      group: GROUP_OF_LEAGUE.get(league.key)?.label ?? league.name,
    }));
}

/** Every team in a picker group, A to Z, each school once for College. */
export function groupTeams(groupKey: string): Promise<FavoriteTeam[]> {
  let p = teamCache.get(groupKey);
  if (!p) {
    const group = TEAM_GROUPS.find((g) => g.key === groupKey)!;
    p = Promise.allSettled(group.leagues.map(leagueTeams)).then((results) => {
      const byKey = new Map<string, FavoriteTeam>();
      for (const r of results) if (r.status === 'fulfilled') for (const t of r.value) if (!byKey.has(t.key)) byKey.set(t.key, t);
      if (!byKey.size && results.every((r) => r.status === 'rejected')) throw new Error("Couldn't load the team list. Check your internet connection.");
      return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
    });
    p.catch(() => teamCache.delete(groupKey));
    teamCache.set(groupKey, p);
  }
  return p;
}
