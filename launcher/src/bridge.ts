// The launcher's link to Windows (electron/preload.cjs). In a plain browser, while
// designing, a stand-in with sample apps takes its place.
import type { TvKey } from './focus';

export type Tile = {
  id: string;
  kind: 'app' | 'web';
  name: string;
  appId?: string; // Start-menu app
  url?: string; // website, or another link like steam://open/bigpicture
  icon?: string;
  color?: string | null;
};
export type FoundApp = { name: string; appId: string; icon?: string; color?: string | null };
export type Game = { id: string; league: string; title: string; status: string; live: boolean; colors: string[] };
export type Config = {
  tiles: Tile[];
  view: 'grid' | 'carousel';
  keys: Record<string, TvKey>;
  homeKey: string;
};
export type State = { config: Config; autostart: boolean; homeKeyWorks: boolean; version: string; windows: boolean };

export type Bridge = {
  state(): Promise<State>;
  save(patch: Partial<Config>): Promise<Config>;
  listApps(): Promise<FoundApp[]>;
  launch(tile: Tile): Promise<{ ok: boolean }>;
  websiteIcon(url: string): Promise<{ icon?: string; color?: string | null }>;
  games(): Promise<Game[]>;
  setAutostart(on: boolean): Promise<boolean>;
  pauseHomeKey(): Promise<void>;
  setHomeKey(accel: string): Promise<boolean>;
  power(action: 'sleep' | 'restart' | 'shutdown' | 'quit'): Promise<void>;
  onHome(fn: () => void): () => void;
  onLaunched(fn: () => void): () => void;
  onKey(fn: (key: TvKey) => void): () => void;
};

declare global {
  interface Window {
    launcher?: Bridge;
  }
}

function mock(): Bridge {
  const sample: FoundApp[] = [
    { name: 'Fieldhouse TV', appId: 'fh', color: '#7a4f14' },
    { name: 'Kodi', appId: 'kodi', color: '#0c5f7d' },
    { name: 'Microsoft Edge', appId: 'edge', color: '#16506a' },
    { name: 'Plex', appId: 'plex', color: '#5c4310' },
    { name: 'Spotify', appId: 'spotify', color: '#0f5a2b' },
    { name: 'Steam', appId: 'steam', color: '#14283a' },
    { name: 'VLC media player', appId: 'vlc', color: '#7d3e07' },
    { name: 'Xbox', appId: 'xbox', color: '#0d4d0d' },
  ];
  let config: Config = JSON.parse(localStorage.getItem('launcher-mock') ?? 'null') ?? {
    tiles: [sample[0], sample[3], sample[4], sample[5]].map((a) => ({ id: `app:${a.appId}`, kind: 'app', ...a })),
    view: 'grid',
    keys: {},
    homeKey: 'Ctrl+Shift+H',
  };
  const wait = <T,>(v: T, ms = 300) => new Promise<T>((r) => setTimeout(() => r(v), ms));
  const none = () => () => {};
  return {
    state: () => wait({ config, autostart: true, homeKeyWorks: true, version: 'preview', windows: false }, 0),
    save: (patch) => {
      config = { ...config, ...patch };
      localStorage.setItem('launcher-mock', JSON.stringify(config));
      return wait(config, 0);
    },
    listApps: () => wait(sample, 900),
    launch: () => wait({ ok: true }, 1500),
    websiteIcon: () => wait({}),
    games: () =>
      wait([
        { id: '1', league: 'NFL', title: 'Bills at Chiefs', status: '3rd 7:12', live: true, colors: ['#00338D', '#E31837'] },
        { id: '2', league: 'NBA', title: 'Celtics at Knicks', status: '2nd 4:40', live: true, colors: ['#007A33', '#006BB6'] },
        { id: '3', league: 'NHL', title: 'Oilers at Maple Leafs', status: '1st 12:02', live: true, colors: ['#FF4C00', '#00205B'] },
        { id: '4', league: 'NBA', title: 'Lakers at Warriors', status: '10:00 PM', live: false, colors: ['#552583', '#1D428A'] },
      ]),
    setAutostart: (on) => wait(on, 0),
    pauseHomeKey: () => wait(undefined, 0),
    setHomeKey: () => wait(true, 0),
    power: async () => {},
    onHome: none,
    onLaunched: none,
    onKey: none,
  };
}

export const bridge: Bridge = window.launcher ?? mock();
