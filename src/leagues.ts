import type { Category, League, Sport } from './types';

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

  // More sports. The Olympics and X Games have no free schedule source yet.
  { key: 'pga', name: 'Golf · PGA Tour', sport: 'golf', path: 'golf/pga', color: '#0A2240', category: 'more' },
  { key: 'lpga', name: 'Golf · LPGA', sport: 'golf', path: 'golf/lpga', color: '#1F3B73', category: 'more' },
  { key: 'liv', name: 'Golf · LIV Golf', sport: 'golf', path: 'golf/liv', color: '#111111', category: 'more' },
  { key: 'dpwt', name: 'Golf · DP World Tour', sport: 'golf', path: 'golf/eur', color: '#0B2E4F', category: 'more' },
  { key: 'f1', name: 'Formula 1', sport: 'racing', path: 'racing/f1', color: '#C8102E', category: 'more' },
  { key: 'indycar', name: 'IndyCar', sport: 'racing', path: 'racing/irl', color: '#1E2A5A', category: 'more' },
  { key: 'nascar', name: 'NASCAR Cup Series', sport: 'racing', path: 'racing/nascar-premier', color: '#E4002B', category: 'more' },
  { key: 'nascar2', name: "NASCAR O'Reilly Series", sport: 'racing', path: 'racing/nascar-secondary', color: '#00548F', category: 'more' },
  { key: 'nascar3', name: 'NASCAR Truck Series', sport: 'racing', path: 'racing/nascar-truck', color: '#3A3A3A', category: 'more' },
  { key: 'atp', name: 'Tennis · ATP', sport: 'tennis', path: 'tennis/atp', color: '#1B3D6D', category: 'more' },
  { key: 'wta', name: 'Tennis · WTA', sport: 'tennis', path: 'tennis/wta', color: '#5B2C83', category: 'more' },
  { key: 'ncaavw', name: "Women's College Volleyball", sport: 'volleyball', path: 'volleyball/womens-college-volleyball', color: '#2A3B4D', category: 'more' },
  { key: 'ncaavm', name: "Men's College Volleyball", sport: 'volleyball', path: 'volleyball/mens-college-volleyball', color: '#2A3B4D', category: 'more' },

  // The Ocho
  { key: 'darts', name: 'Darts', sport: 'darts', path: 'Darts', source: 'tsdb', color: '#1A1A1A', category: 'ocho' },
  { key: 'snooker', name: 'Snooker', sport: 'snooker', path: 'Snooker', source: 'tsdb', color: '#0D5C2E', category: 'ocho' },
  { key: 'tabletennis', name: 'Table Tennis', sport: 'table-tennis', path: 'Table Tennis', source: 'tsdb', color: '#0057B8', category: 'ocho' },
  { key: 'handball', name: 'Handball', sport: 'handball', path: 'Handball', source: 'tsdb', color: '#004B87', category: 'ocho' },
  { key: 'cricket', name: 'Cricket', sport: 'cricket', path: 'Cricket', source: 'tsdb', color: '#1F5F3B', category: 'ocho' },
  { key: 'afl', name: 'Aussie Rules · AFL', sport: 'aussie-rules', path: 'australian-football/afl', color: '#002B5C', category: 'ocho' },
  { key: 'pll', name: 'Lacrosse · PLL', sport: 'lacrosse', path: 'lacrosse/pll', color: '#0F1E3D', category: 'ocho' },
  { key: 'nll', name: 'Lacrosse · NLL', sport: 'lacrosse', path: 'lacrosse/nll', color: '#1C2B4A', category: 'ocho' },
  { key: 'rugbytests', name: 'Rugby · Internationals', sport: 'rugby', path: 'rugby/289234', color: '#14452F', category: 'ocho' },
  { key: 'sixnations', name: 'Rugby · Six Nations', sport: 'rugby', path: 'rugby/180659', color: '#1B3F6E', category: 'ocho' },
  { key: 'rugbychamp', name: 'Rugby · The Rugby Championship', sport: 'rugby', path: 'rugby/244293', color: '#1A1A1A', category: 'ocho' },
  { key: 'rwc', name: 'Rugby World Cup', sport: 'rugby', path: 'rugby/164205', color: '#0B3D2E', category: 'ocho' },
];

export const LEAGUE_BY_KEY = new Map(LEAGUES.map((l) => [l.key, l]));

/** Main sports filter by sport; "More sports" and "The Ocho" by category. */
export type SportFilter = Sport | Category | 'all';

export function matchesFilter(league: League, filter: SportFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'more' || filter === 'ocho') return league.category === filter;
  return !league.category && league.sport === filter;
}

export const SPORT_FILTERS: { key: SportFilter; label: string }[] = [
  { key: 'all', label: 'All sports' },
  { key: 'football', label: 'Football' },
  { key: 'basketball', label: 'Basketball' },
  { key: 'baseball', label: 'Baseball' },
  { key: 'hockey', label: 'Hockey' },
  { key: 'fighting', label: 'Fighting' },
  { key: 'soccer', label: 'Soccer' },
  { key: 'more', label: 'More sports' },
  { key: 'ocho', label: 'The Ocho' },
];
