import type { League, Sport } from './types';

// Front-page order: pro football, basketball, baseball, then college, then everything else.
export const LEAGUES: League[] = [
  { key: 'nfl', name: 'NFL', sport: 'football', path: 'football/nfl', color: '#013369' },
  { key: 'nba', name: 'NBA', sport: 'basketball', path: 'basketball/nba', color: '#1D428A' },
  { key: 'wnba', name: 'WNBA', sport: 'basketball', path: 'basketball/wnba', color: '#C2410C' },
  { key: 'mlb', name: 'MLB', sport: 'baseball', path: 'baseball/mlb', color: '#041E42' },
  { key: 'ncaaf', name: 'College Football', sport: 'football', path: 'football/college-football', params: 'groups=80&limit=300', color: '#2A3B4D' },
  { key: 'ncaam', name: "Men's College Basketball", sport: 'basketball', path: 'basketball/mens-college-basketball', params: 'groups=50&limit=400', color: '#2A3B4D' },
  { key: 'ncaaw', name: "Women's College Basketball", sport: 'basketball', path: 'basketball/womens-college-basketball', params: 'groups=50&limit=400', color: '#2A3B4D' },
  { key: 'nhl', name: 'NHL', sport: 'hockey', path: 'hockey/nhl', color: '#1A1A1A' },
  { key: 'ufc', name: 'UFC', sport: 'fighting', path: 'mma/ufc', color: '#B30A0A' },
  { key: 'pfl', name: 'PFL', sport: 'fighting', path: 'mma/pfl', color: '#26262B' },
  { key: 'worldcup', name: 'FIFA World Cup', sport: 'soccer', path: 'soccer/fifa.world', color: '#326295' },
  { key: 'fiba', name: 'FIBA Basketball', sport: 'basketball', path: 'basketball/fiba', color: '#002B5C' },
  { key: 'friendly', name: 'International Friendlies', sport: 'soccer', path: 'soccer/fifa.friendly', color: '#1E4D3A' },
  { key: 'ucl', name: 'Champions League', sport: 'soccer', path: 'soccer/uefa.champions', color: '#0E1E5B' },
];

export const LEAGUE_BY_KEY = new Map(LEAGUES.map((l) => [l.key, l]));

export const SPORT_FILTERS: { key: Sport | 'all'; label: string }[] = [
  { key: 'all', label: 'All sports' },
  { key: 'football', label: 'Football' },
  { key: 'basketball', label: 'Basketball' },
  { key: 'baseball', label: 'Baseball' },
  { key: 'hockey', label: 'Hockey' },
  { key: 'fighting', label: 'Fighting' },
  { key: 'soccer', label: 'Soccer' },
];
