export type Sport = 'football' | 'basketball' | 'baseball' | 'hockey' | 'fighting' | 'soccer';

export interface League {
  key: string;
  name: string;
  sport: Sport;
  /** ESPN path, e.g. "football/nfl" */
  path: string;
  /** Extra scoreboard query, e.g. all FBS games instead of the Top 25 */
  params?: string;
  /** Background for thumbnails of events without teams */
  color: string;
}

export interface Team {
  /** ESPN team id */
  id: string;
  abbr: string;
  name: string;
  shortName: string;
  color: string;
  /** A color that stays visible on the dark background (bars, dots): the main color, or the alternate when the main one is too dark. */
  accent: string;
  logo: string;
  score?: string;
  /** National teams use country flags as their logo */
  national: boolean;
}

export type EventState = 'pre' | 'in' | 'post';

export interface SportEvent {
  /** ESPN event id */
  id: string;
  league: League;
  leagueLogo: string;
  title: string;
  start: string;
  state: EventState;
  /** Clock or period while live, e.g. "Q3 5:12" */
  clock: string;
  away?: Team;
  home?: Team;
  broadcasts: string[];
}

export interface LeagueGroup {
  league: League;
  events: SportEvent[];
}
