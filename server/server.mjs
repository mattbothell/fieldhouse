// Serves the built app (dist/) plus the /api routes. Used by `npm start` and by
// the Electron wrapper, which starts it on a random local port.
//
// With `lanKey` set, the server also listens on the home network so an Apple TV
// can play relayed streams over AirPlay. Requests from other devices may only use
// the stream relay, and only with the key; everything else is this computer only.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApiHandler } from './api.mjs';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

async function serveStatic(req, res) {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  let file = normalize(join(DIST, pathname));
  if (!file.startsWith(DIST + sep) && file !== DIST) {
    res.statusCode = 403;
    return res.end();
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(DIST, 'index.html');
  }
  try {
    await stat(file);
  } catch {
    res.statusCode = 404;
    return res.end('Run `npm run build` first.');
  }
  res.setHeader('content-type', TYPES[extname(file)] || 'application/octet-stream');
  createReadStream(file).pipe(res);
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function allowedFromNetwork(req, lanKey) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/api/hls') return false;
  const given = Buffer.from(url.searchParams.get('key') || '');
  const expected = Buffer.from(lanKey);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function startServer({ port = 4747, lanKey } = {}) {
  const api = createApiHandler();
  const server = http.createServer((req, res) => {
    if (!LOOPBACK.has(req.socket.remoteAddress) && !(lanKey && allowedFromNetwork(req, lanKey))) {
      res.statusCode = 403;
      return res.end();
    }
    api(req, res, () => serveStatic(req, res));
  });
  const host = lanKey ? '0.0.0.0' : '127.0.0.1';
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

// argv[1] is missing when macOS launches the packaged app.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await startServer({ port: Number(process.env.PORT) || 4747 });
  console.log(`Fieldhouse running at http://127.0.0.1:${server.address().port}`);
}
