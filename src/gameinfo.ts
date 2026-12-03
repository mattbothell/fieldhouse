// Live stats and team rosters for the game page, from ESPN's public game summary
// and team roster APIs (the same source as the schedule). Each sport's summary has
// the same overall shape; the differences are handled here.
import { ESPN } from './schedule';
import type { SportEvent, Team } from './types';

export interface Athlete {
  name: string;
  jersey?: string;
  position?: string;
  photo?: string;
  /** Injury status such as "Out" or "Questionable" */
  status?: string;
}

export interface LineScore {
  team: Team;
  periods: string[];
  total: string;
}

export interface TeamStat {
  label: string;
  away: string;
  home: string;
  /** Numbers for the comparison bars */
  awayN: number;
  homeN: number;
  lowerBetter: boolean;
}

export interface Leader {
  athlete: Athlete;
  line: string;
}

export interface LeaderRow {
  category: string;
  away?: Leader;
  home?: Leader;
}

export interface BoxCategory {
  name: string;
  labels: string[];
  rows: { athlete: Athlete; stats: string[] }[];
}

export interface GameStats {
  periodLabels: string[];
  lines: LineScore[];
  teamStats: TeamStat[];
  leaders: LeaderRow[];
  /** Full box score by team: away first */
  box: { team: Team; categories: BoxCategory[] }[];
}

export interface RosterGroup {
  name: string;
  athletes: Athlete[];
}

// Team stats worth comparing, by sport, in order. Other stats stay in the box score.
const TEAM_STATS: Record<string, string[]> = {
  football: ['Total Yards', 'Passing', 'Rushing', '1st Downs', '3rd down efficiency', 'Sacks-Yards Lost', 'Turnovers', 'Possession'],
  basketball: ['Field Goal %', 'Three Point %', 'Free Throw %', 'Rebounds', 'Assists', 'Steals', 'Blocks', 'Turnovers'],
  hockey: ['Shots', 'Power Play Goals', 'Power Play Opportunities', 'Faceoff Win Percent', 'Hits', 'Blocked Shots', 'Takeaways', 'Giveaways', 'Penalty Minutes'],
  soccer: ['Possession', 'SHOTS', 'ON GOAL', 'Corner Kicks', 'Saves', 'Pass Completion %', 'Fouls', 'Yellow Cards'],
  baseball: ['Hits', 'Runs', 'Home Runs', 'Strikeouts', 'Walks', 'Errors', 'Left On Base'],
};
const LOWER_IS_BETTER = /turnover|sacks|giveaway|penalt|foul|yellow|red card|error|left on base|interceptions thrown|fumbles lost/i;
const LABEL_NAMES: Record<string, string> = {
  'Sacks-Yards Lost': 'Sacks allowed',
  '3rd down efficiency': '3rd down',
  SHOTS: 'Shots',
  'ON GOAL': 'Shots on goal',
  'Faceoff Win Percent': 'Faceoff %',
};
const GROUP_NAMES: Record<string, string> = {
  offense: 'Offense',
  defense: 'Defense',
  specialTeam: 'Special teams',
  injuredReserveOrOut: 'Injured reserve',
  practiceSquad: 'Practice squad',
  suspended: 'Suspended',
};

/** "7-14" on a rate stat is 50%; "4-33" (sacks-yards) is 4; "29:27" is minutes. */
function toNumber(label: string, value: string): number {
  if (/^\d+:\d+$/.test(value)) {
    const [m, s] = value.split(':').map(Number);
    return m + s / 60;
  }
  const pair = value.match(/^(\d+)\s*-\s*(\d+)$/);
  if (pair) return /efficiency/i.test(label) ? Number(pair[1]) / (Number(pair[2]) || 1) : Number(pair[1]);
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

function athlete(a: any): Athlete {
  return {
    name: a?.displayName ?? a?.fullName ?? '',
    jersey: a?.jersey ?? undefined,
    position: a?.position?.abbreviation ?? undefined,
    photo: a?.headshot?.href ?? undefined,
    status: a?.injuries?.[0]?.status ?? undefined,
  };
}

function periodLabels(ev: SportEvent, count: number): string[] {
  const sport = ev.league.sport;
  // Innings and volleyball sets are just numbered, however many there are.
  if (sport === 'baseball' || sport === 'volleyball') return Array.from({ length: count }, (_, i) => String(i + 1));
  const regulation = sport === 'hockey' ? 3 : sport === 'soccer' || ev.league.key === 'ncaam' ? 2 : 4;
  return Array.from({ length: count }, (_, i) => {
    if (i < regulation) return String(i + 1);
    const extra = i - regulation + 1;
    if (sport === 'hockey' && i === count - 1 && count > regulation + 1) return 'SO';
    return extra === 1 ? 'OT' : `${extra}OT`;
  });
}

const summaryUrl = (ev: SportEvent) => `${ESPN}${ev.league.path}/summary?event=${ev.id}`;

/** Score by period, team comparison, leaders and box score for one game. */
export async function fetchGameStats(ev: SportEvent): Promise<GameStats> {
  const res = await fetch(summaryUrl(ev));
  if (!res.ok) throw new Error(`Stats aren't available for this game (${res.status}).`);
  const s = await res.json();
  const away = ev.away!;
  const home = ev.home!;
  const side = (teamId: unknown): 'away' | 'home' | null =>
    String(teamId) === away.id ? 'away' : String(teamId) === home.id ? 'home' : null;

  const competitors: any[] = s.header?.competitions?.[0]?.competitors ?? [];
  const line = (team: Team, homeAway: string): LineScore => {
    const c = competitors.find((x) => x.homeAway === homeAway) ?? {};
    return { team, periods: (c.linescores ?? []).map((l: any) => l.displayValue ?? String(l.value ?? '')), total: c.score ?? team.score ?? '' };
  };
  const lines = [line(away, 'away'), line(home, 'home')];
  const periods = Math.max(lines[0].periods.length, lines[1].periods.length);

  const statsBySide: Record<'away' | 'home', Map<string, string>> = { away: new Map(), home: new Map() };
  for (const t of s.boxscore?.teams ?? []) {
    const which = side(t.team?.id);
    if (!which) continue;
    for (const st of t.statistics ?? []) statsBySide[which].set(st.label ?? st.name, st.displayValue);
  }
  const wanted = TEAM_STATS[ev.league.sport] ?? [];
  let labels = wanted.filter((l) => statsBySide.away.has(l) && statsBySide.home.has(l));
  if (labels.length < 4) labels = [...statsBySide.away.keys()].filter((l) => statsBySide.home.has(l)).slice(0, 8);
  const teamStats: TeamStat[] = labels.map((label) => {
    // Some percentages come as fractions ("0.9"); show them as "90%".
    const pct = (v: string) => (/%/.test(label) && /^0?\.\d+$|^1(\.0+)?$/.test(v) ? `${Math.round(parseFloat(v) * 100)}%` : v);
    const a = pct(statsBySide.away.get(label)!);
    const h = pct(statsBySide.home.get(label)!);
    return { label: LABEL_NAMES[label] ?? label, away: a, home: h, awayN: toNumber(label, a), homeN: toNumber(label, h), lowerBetter: LOWER_IS_BETTER.test(label) };
  });

  const leaderRows = new Map<string, LeaderRow>();
  for (const t of s.leaders ?? []) {
    const which = side(t.team?.id);
    if (!which) continue;
    for (const cat of t.leaders ?? []) {
      const top = cat.leaders?.[0];
      if (!top?.athlete) continue;
      const row: LeaderRow = leaderRows.get(cat.displayName) ?? { category: cat.displayName };
      row[which] = { athlete: athlete(top.athlete), line: top.displayValue ?? '' };
      leaderRows.set(cat.displayName, row);
    }
  }

  const box = [away, home].map((team) => {
    const entry = (s.boxscore?.players ?? []).find((p: any) => String(p.team?.id) === team.id);
    const categories: BoxCategory[] = (entry?.statistics ?? [])
      .filter((c: any) => (c.athletes ?? []).length)
      .map((c: any) => ({
        name: c.text ?? c.name ?? 'Players',
        labels: c.labels ?? [],
        rows: c.athletes.map((a: any) => ({ athlete: athlete(a.athlete), stats: a.stats ?? [] })),
      }));
    return { team, categories };
  });

  return { periodLabels: periodLabels(ev, periods), lines, teamStats, leaders: [...leaderRows.values()], box };
}

const rosterCache = new Map<string, { at: number; groups: RosterGroup[] }>();
const ROSTER_CACHE_MS = 30 * 60_000;

/** A team's roster in the groups ESPN uses for the sport, plus everyone with an injury. */
export async function fetchRoster(ev: SportEvent, team: Team): Promise<RosterGroup[]> {
  const key = `${ev.league.key}:${team.id}`;
  const cached = rosterCache.get(key);
  if (cached && Date.now() - cached.at < ROSTER_CACHE_MS) return cached.groups;
  const res = await fetch(`${ESPN}${ev.league.path}/teams/${team.id}/roster`);
  if (!res.ok) throw new Error(`The ${team.shortName} roster isn't available (${res.status}).`);
  const data = await res.json();
  const list: any[] = data.athletes ?? [];
  let groups: RosterGroup[] = list[0]?.items
    ? list.map((g) => ({ name: GROUP_NAMES[g.position] ?? g.position ?? 'Players', athletes: (g.items ?? []).map(athlete) }))
    : [{ name: 'Players', athletes: list.map(athlete) }];
  groups = groups.filter((g) => g.athletes.length);
  const hurt = groups.flatMap((g) => g.athletes).filter((a) => a.status);
  if (hurt.length) groups.push({ name: 'Injuries', athletes: hurt });
  rosterCache.set(key, { at: Date.now(), groups });
  return groups;
}
