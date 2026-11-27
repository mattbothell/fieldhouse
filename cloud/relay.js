// The website's stream relay, the same job as server/api.mjs does for the Mac app:
// fetch add-on data and playlists without browser CORS limits, pass streams
// through (most IPTV services use plain http, which an https page can't load
// itself), and sniff a stream's format. Only reachable by signed-in users.

const USER_AGENT = 'VLC/3.0.21 LibVLC/3.0.21';
const MAX_TEXT_BYTES = 30 * 1024 * 1024;
const BLOCKED_HEADERS = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'upgrade', 'keep-alive', 'te', 'trailer', 'cookie']);

function fail(status, message) {
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

function target(url) {
  const raw = url.searchParams.get('url');
  if (!raw) return null;
  try {
    const t = new URL(raw);
    if (t.protocol !== 'http:' && t.protocol !== 'https:') return null;
    // Nothing on this machine or the site itself.
    if (/^(localhost|127\.|0\.|\[::1\])/i.test(t.hostname) || t.hostname === url.hostname) return null;
    return t;
  } catch {
    return null;
  }
}

function sourceHeaders(url) {
  const raw = url.searchParams.get('h');
  if (!raw) return {};
  try {
    const out = {};
    for (const [name, value] of Object.entries(JSON.parse(raw) ?? {}).slice(0, 20)) {
      if (!/^[A-Za-z0-9-]+$/.test(name) || BLOCKED_HEADERS.has(name.toLowerCase())) continue;
      if (typeof value !== 'string' || /[\r\n]/.test(value)) continue;
      out[name] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function upstream(request, url, t) {
  const headers = new Headers({ 'user-agent': USER_AGENT });
  for (const [k, v] of Object.entries(sourceHeaders(url))) headers.set(k, v);
  const range = request.headers.get('range');
  if (range) headers.set('range', range);
  return fetch(t.toString(), { headers, redirect: 'follow', signal: request.signal });
}

function isPlaylist(t, response) {
  const type = (response.headers.get('content-type') || '').toLowerCase();
  return type.includes('mpegurl') || /\.m3u8?$/i.test(t.pathname);
}

/** Points every URI in an HLS playlist back at the relay, keeping the source's headers. */
export function rewritePlaylist(text, base, headerParam = '') {
  const suffix = headerParam ? `&h=${encodeURIComponent(headerParam)}` : '';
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

function sniff(contentType, head) {
  const type = contentType.toLowerCase();
  const text = new TextDecoder('latin1').decode(head.subarray(0, 512));
  if (type.includes('mpegurl') || text.trimStart().startsWith('#EXTM3U')) return 'hls';
  if (type.includes('dash+xml') || text.includes('<MPD')) return 'dash';
  if (text.startsWith('FLV') || type.includes('x-flv')) return 'flv';
  if (type.includes('mp2t') || (head[0] === 0x47 && (head.length <= 188 || head[188] === 0x47))) return 'mpegts';
  if (text.slice(4, 8) === 'ftyp' || type.startsWith('video/mp4') || type.startsWith('video/webm')) return 'native';
  return 'unknown';
}

export async function handleRelay(request, path) {
  const url = new URL(request.url);
  // The Mac app cuts off replaced streams at its local relay; here each stream
  // ends when the browser stops asking for it.
  if (path === '/api/hls/stop') return new Response('{"stopped":0}', { headers: { 'content-type': 'application/json' } });

  const t = target(url);
  if (!t) return fail(400, 'Missing or invalid url');

  let response;
  try {
    response = await upstream(request, url, t);
  } catch (err) {
    return fail(502, `Could not reach ${t.host}: ${err.message}`);
  }

  if (path === '/api/fetch') {
    const length = Number(response.headers.get('content-length') || 0);
    if (length > MAX_TEXT_BYTES) return fail(413, 'Response too large');
    const text = await response.text();
    if (text.length > MAX_TEXT_BYTES) return fail(413, 'Response too large');
    return new Response(text, { status: response.status, headers: { 'content-type': response.headers.get('content-type') || 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }

  if (path === '/api/probe') {
    let kind = 'unknown';
    if (response.ok && response.body) {
      const reader = response.body.getReader();
      let head = new Uint8Array(0);
      try {
        while (head.length < 1024) {
          const { value, done } = await reader.read();
          if (done) break;
          const next = new Uint8Array(head.length + value.length);
          next.set(head);
          next.set(value, head.length);
          head = next;
        }
      } finally {
        reader.cancel().catch(() => undefined);
      }
      kind = sniff(response.headers.get('content-type') || '', head);
    }
    return new Response(JSON.stringify({ kind, status: response.status }), { headers: { 'content-type': 'application/json' } });
  }

  // /api/hls
  if (isPlaylist(t, response)) {
    const text = await response.text();
    return new Response(rewritePlaylist(text, response.url || t.href, url.searchParams.get('h') || ''), {
      status: response.status,
      headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' },
    });
  }
  const headers = new Headers({ 'cache-control': 'no-store' });
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers });
}
