// Local API used by the app: fetches add-on and playlist data without browser
// CORS limits, relays streams that block cross-origin playback (optionally with
// the request headers a source requires), and sniffs a stream's format.
// Only ever bound to 127.0.0.1.
import { Readable } from 'node:stream';

const MAX_TEXT_BYTES = 30 * 1024 * 1024;
// IPTV services commonly turn away players they don't recognize, so identify as VLC.
// A source can still set its own User-Agent.
const USER_AGENT = 'VLC/3.0.21 LibVLC/3.0.21';
const CONNECT_TIMEOUT_MS = 20000;
// Headers a source may not override.
const BLOCKED_HEADERS = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'upgrade', 'keep-alive', 'te', 'trailer']);

// Open upstream requests by player session (the relay URL's "s" parameter), so a
// stream can be cut off at the source when the app moves on to another one. Many
// IPTV accounts allow a single connection, and a leftover one blocks the next stream.
const sessions = new Map();

function track(session, controller) {
  if (!session) return () => undefined;
  if (!sessions.has(session)) sessions.set(session, new Set());
  sessions.get(session).add(controller);
  return () => {
    const set = sessions.get(session);
    set?.delete(controller);
    if (set && !set.size) sessions.delete(session);
  };
}

function fail(res, status, message) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end(message);
}

function params(req) {
  return new URL(req.url, 'http://localhost').searchParams;
}

function targetFrom(req) {
  const raw = params(req).get('url');
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Extra request headers for the source, passed as ?h=<JSON object>. */
function sourceHeaders(req) {
  const raw = params(req).get('h');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    const out = {};
    for (const [name, value] of Object.entries(parsed ?? {}).slice(0, 20)) {
      if (!/^[A-Za-z0-9-]+$/.test(name) || BLOCKED_HEADERS.has(name.toLowerCase())) continue;
      if (typeof value !== 'string' || /[\r\n]/.test(value)) continue;
      out[name] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Fetches a URL. The timeout covers connecting and receiving headers only
 * (or the whole request when `wholeTimeoutMs` is set), so long live streams
 * aren't cut off. The upstream request stops when the client goes away.
 */
async function upstream(url, req, res, { wholeTimeoutMs } = {}) {
  const headers = new Headers({ 'user-agent': USER_AGENT });
  for (const [name, value] of Object.entries(sourceHeaders(req))) headers.set(name, value);
  if (req.headers.range) headers.set('range', req.headers.range);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timed out')), wholeTimeoutMs ?? CONNECT_TIMEOUT_MS);
  const untrack = track(params(req).get('s'), controller);
  res.on('close', () => {
    untrack();
    controller.abort(new Error('client closed'));
  });
  try {
    const response = await fetch(url, { headers, redirect: 'follow', signal: controller.signal });
    if (!wholeTimeoutMs) clearTimeout(timer);
    return { response, done: () => clearTimeout(timer) };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function readText(response) {
  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_TEXT_BYTES) throw new Error('Response too large');
  const text = await response.text();
  if (text.length > MAX_TEXT_BYTES) throw new Error('Response too large');
  return text;
}

function isPlaylist(url, response) {
  const type = (response.headers.get('content-type') || '').toLowerCase();
  return type.includes('mpegurl') || /\.m3u8?$/i.test(url.pathname);
}

/**
 * Points every URI in an HLS playlist back at the relay, carrying along the source's
 * headers and, for requests from the home network (an Apple TV), the access key.
 */
export function rewritePlaylist(text, base, headerParam = '', key = '', session = '') {
  const suffix = (headerParam ? `&h=${encodeURIComponent(headerParam)}` : '') + (key ? `&key=${encodeURIComponent(key)}` : '') + (session ? `&s=${encodeURIComponent(session)}` : '');
  const relay = (uri) => '/api/hls?url=' + encodeURIComponent(new URL(uri, base).href) + suffix;
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_, uri) => `URI="${relay(uri)}"`);
      return relay(trimmed);
    })
    .join('\n');
}

// GET /api/fetch?url=… — returns the remote text body (add-on JSON, M3U playlists).
async function handleFetch(req, res) {
  const url = targetFrom(req);
  if (!url) return fail(res, 400, 'Missing or invalid url');
  try {
    const { response, done } = await upstream(url, req, res, { wholeTimeoutMs: 60000 });
    const body = await readText(response).finally(done);
    res.statusCode = response.status;
    res.setHeader('content-type', response.headers.get('content-type') || 'text/plain; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(body);
  } catch (err) {
    fail(res, 502, `Could not reach ${url.host}: ${err.message}`);
  }
}

// GET /api/hls?url=…[&h=…] — relays playlists (rewriting their URIs) and media bytes,
// including continuous streams such as MPEG-TS.
async function handleHls(req, res) {
  const url = targetFrom(req);
  if (!url) return fail(res, 400, 'Missing or invalid url');
  try {
    const { response } = await upstream(url, req, res);
    if (isPlaylist(url, response)) {
      const text = await readText(response);
      res.statusCode = response.status;
      res.setHeader('content-type', 'application/vnd.apple.mpegurl');
      res.setHeader('cache-control', 'no-store');
      return res.end(rewritePlaylist(text, response.url || url.href, params(req).get('h') || '', params(req).get('key') || '', params(req).get('s') || ''));
    }
    res.statusCode = response.status;
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = response.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    res.setHeader('cache-control', 'no-store');
    if (!response.body) return res.end();
    const body = Readable.fromWeb(response.body);
    body.on('error', () => res.destroy());
    res.on('close', () => body.destroy());
    body.pipe(res);
  } catch (err) {
    if (!res.headersSent) fail(res, 502, `Could not reach ${url.host}: ${err.message}`);
    else res.destroy();
  }
}

function sniff(contentType, head) {
  const type = contentType.toLowerCase();
  const text = head.subarray(0, 512).toString('latin1');
  if (type.includes('mpegurl') || text.trimStart().startsWith('#EXTM3U')) return 'hls';
  if (type.includes('dash+xml') || text.includes('<MPD')) return 'dash';
  if (text.startsWith('FLV') || type.includes('x-flv')) return 'flv';
  if (type.includes('mp2t') || (head[0] === 0x47 && (head.length <= 188 || head[188] === 0x47))) return 'mpegts';
  if (text.slice(4, 8) === 'ftyp' || type.startsWith('video/mp4') || type.startsWith('video/webm')) return 'native';
  return 'unknown';
}

// GET /api/probe?url=…[&h=…] — reads the first bytes of a stream to tell its format.
async function handleProbe(req, res) {
  const url = targetFrom(req);
  if (!url) return fail(res, 400, 'Missing or invalid url');
  let kind = 'unknown';
  let status = 0;
  try {
    const { response, done } = await upstream(url, req, res, { wholeTimeoutMs: 10000 });
    status = response.status;
    let head = Buffer.alloc(0);
    const reader = response.body?.getReader();
    try {
      while (reader && head.length < 1024) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        head = Buffer.concat([head, Buffer.from(value)]);
      }
    } finally {
      reader?.cancel().catch(() => undefined);
      done();
    }
    if (response.ok) kind = sniff(response.headers.get('content-type') || '', head);
  } catch {
    // Unreachable: report unknown and let the player try anyway.
  }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ kind, status }));
}

// GET /api/hls/stop?keep=a,b — cuts every relayed stream except those sessions.
function handleStop(req, res) {
  const keep = new Set((params(req).get('keep') || '').split(',').filter(Boolean));
  let stopped = 0;
  for (const [session, controllers] of sessions) {
    if (keep.has(session)) continue;
    for (const c of controllers) {
      c.abort(new Error('stream replaced'));
      stopped += 1;
    }
    sessions.delete(session);
  }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ stopped }));
}

export function createApiHandler() {
  return (req, res, next) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (path === '/api/fetch') return void handleFetch(req, res);
    if (path === '/api/hls') return void handleHls(req, res);
    if (path === '/api/probe') return void handleProbe(req, res);
    if (path === '/api/hls/stop') return void handleStop(req, res);
    next();
  };
}
