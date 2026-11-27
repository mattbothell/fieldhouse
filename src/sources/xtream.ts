// Xtream Codes logins: the server address, username and password most IPTV
// services hand out. The server's player API lists the live channels, and each
// channel plays from {server}/live/{username}/{password}/{stream_id}.{ext}.
import type { Channel } from './playlists';
import { fetchRemote } from './store';

export interface XtreamLogin {
  server: string;
  username: string;
  password: string;
}

export interface XtreamAccount {
  status: string;
  /** Unix seconds, or null when the account doesn't expire. */
  expires: number | null;
  maxConnections: number | null;
  activeConnections: number | null;
  /** Stream formats the account may use, e.g. ["m3u8", "ts"]. */
  formats: string[];
}

interface UserInfo {
  auth?: number | string;
  status?: string;
  exp_date?: string | number | null;
  max_connections?: string | number;
  active_cons?: string | number;
  allowed_output_formats?: string[];
}

interface LiveStream {
  name?: string;
  stream_id?: number | string;
  stream_icon?: string;
  category_id?: string | number;
}

interface Category {
  category_id?: string | number;
  category_name?: string;
}

/**
 * Accepts what people paste for the server: "host:port", "http://host:port/", or a
 * full get.php / player_api.php link, which also fills in the username and password.
 */
export function parseServer(input: string): Partial<XtreamLogin> & { server: string } {
  let text = input.trim();
  if (!/^https?:\/\//i.test(text)) text = `http://${text}`;
  try {
    const url = new URL(text);
    const username = url.searchParams.get('username') ?? undefined;
    const password = url.searchParams.get('password') ?? undefined;
    return { server: url.origin, username, password };
  } catch {
    return { server: input.trim() };
  }
}

function api(login: XtreamLogin, action?: string): string {
  const q = new URLSearchParams({ username: login.username, password: login.password });
  if (action) q.set('action', action);
  return `${login.server}/player_api.php?${q}`;
}

function num(value: unknown): number | null {
  const n = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(n) ? null : n;
}

/** Signs in and returns the account details, or throws with a readable reason. */
export async function verifyLogin(login: XtreamLogin): Promise<XtreamAccount> {
  let data: { user_info?: UserInfo };
  try {
    data = JSON.parse(await fetchRemote(api(login), 20000));
  } catch (err) {
    if (err instanceof SyntaxError) throw new Error("That server didn't answer like an Xtream Codes server. Check the address and port.");
    throw err;
  }
  const info = data?.user_info;
  if (!info || Number(info.auth) !== 1) throw new Error('The server rejected that username or password.');
  if (info.status && info.status.toLowerCase() !== 'active') throw new Error(`The account isn't active (status: ${info.status}).`);
  const expires = num(info.exp_date);
  return {
    status: info.status ?? 'Active',
    expires: expires && expires > 0 ? expires : null,
    maxConnections: num(info.max_connections),
    activeConnections: num(info.active_cons),
    formats: Array.isArray(info.allowed_output_formats) ? info.allowed_output_formats : [],
  };
}

/** Every live channel on the account, named and grouped by the server's categories. */
export async function xtreamChannels(login: XtreamLogin, playlist: string): Promise<Channel[]> {
  const account = await verifyLogin(login);
  // HLS plays everywhere (and can go to an Apple TV); fall back to MPEG-TS.
  const ext = account.formats.length === 0 || account.formats.includes('m3u8') ? 'm3u8' : 'ts';
  const [streams, categories] = await Promise.all([
    fetchRemote(api(login, 'get_live_streams'), 60000).then((t) => JSON.parse(t) as LiveStream[]),
    fetchRemote(api(login, 'get_live_categories'), 20000).then((t) => JSON.parse(t) as Category[]).catch(() => []),
  ]);
  const groups = new Map((Array.isArray(categories) ? categories : []).map((c) => [String(c.category_id), c.category_name]));
  const base = `${login.server}/live/${encodeURIComponent(login.username)}/${encodeURIComponent(login.password)}`;
  return (Array.isArray(streams) ? streams : [])
    .filter((s) => s.stream_id !== undefined && s.stream_id !== null)
    .map((s) => ({
      name: s.name?.trim() || `Channel ${s.stream_id}`,
      url: `${base}/${s.stream_id}.${ext}`,
      group: groups.get(String(s.category_id)) || undefined,
      logo: s.stream_icon || undefined,
      playlist,
    }));
}
