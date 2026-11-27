// Fieldhouse website (fieldhousetv.app) on Cloudflare Workers.
//
// Every request goes through this worker first. Without a valid session it only
// serves the sign-in and request-an-account pages; the app itself, its data and
// the API are never sent to anyone who isn't signed in to an approved account.
//
// Bindings (wrangler.jsonc): DB (D1), ASSETS (the built app), DATA_KEY (secret:
// base64 AES key that encrypts each account's saved data).
import { EULA } from './eula.js';
import { loginPage } from './login-page.js';
import { handleRelay } from './relay.js';

const SESSION_COOKIE = 'fh_session';
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100_000; // the most Workers allow
const MAX_FAILED_LOGINS = 10;
const FAILED_LOGIN_WINDOW_MS = 15 * 60_000;
// New passwords: at least 9 characters, one of them a symbol (not a letter or number).
const MIN_PASSWORD = 9;
const PASSWORD_RULE = `Use a password of at least ${MIN_PASSWORD} characters, including a symbol such as ! # or $.`;
const weakPassword = (p) => p.length < MIN_PASSWORD || !/[^A-Za-z0-9]/.test(p);
const MAX_DATA_BYTES = 2 * 1024 * 1024;
// Saving these adds video sources, which needs the user agreement first.
const SOURCE_KEYS = new Set(['fh.playlists.v1', 'fh.addons.v1']);

const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

// --- small helpers -------------------------------------------------------------

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const now = () => Date.now();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
}

function withSecurity(response) {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) r.headers.set(k, v);
  return r;
}

function cookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

async function sha256(text) {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(await pbkdf2(password, salt, PBKDF2_ITERATIONS))}`;
}

async function checkPassword(password, stored) {
  const [scheme, iterations, salt, hash] = String(stored).split('$');
  if (scheme !== 'pbkdf2') return false;
  return timingSafeEqual(b64(await pbkdf2(password, unb64(salt), Number(iterations))), hash);
}

async function dataKey(env) {
  if (!env.DATA_KEY) throw new Error('DATA_KEY is not set');
  return crypto.subtle.importKey('raw', unb64(env.DATA_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encrypt(env, text, userId, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // The account and key are bound in, so a row can't be moved to another account.
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${userId}:${key}`) }, await dataKey(env), enc.encode(text));
  return { iv: b64(iv), data: b64(data) };
}

async function decrypt(env, row, userId) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv), additionalData: enc.encode(`${userId}:${row.key}`) }, await dataKey(env), unb64(row.data));
  return new TextDecoder().decode(plain);
}

function clientInfo(request) {
  return {
    ip: request.headers.get('cf-connecting-ip') || '',
    country: request.cf?.country || '',
    userAgent: (request.headers.get('user-agent') || '').slice(0, 300),
  };
}

/** State-changing requests must come from this site's own pages. */
function sameOrigin(request) {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

async function body(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

// --- sessions ------------------------------------------------------------------

async function currentUser(request, env) {
  const token = cookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256(token), now()).first();
  // A session only stays valid while the account is approved.
  return row && row.status === 'approved' ? row : null;
}

async function startSession(env, userId) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, now(), now() + SESSION_DAYS * 86_400_000).run();
  return sessionCookie(token, SESSION_DAYS * 86_400);
}

function publicUser(u) {
  return {
    username: u.username,
    firstName: u.first_name,
    role: u.role,
    mustChangePassword: !!u.must_change_password,
    eula: { version: EULA.version, accepted: u.eula_version >= EULA.version },
  };
}

// --- /auth: sign in, request an account, change password, sign out -------------

async function handleAuth(request, env, path) {
  if (request.method !== 'POST' || !sameOrigin(request)) return json({ error: 'Not allowed' }, 405);
  const info = clientInfo(request);
  const input = await body(request);

  if (path === '/auth/login') {
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM failed_logins WHERE ip = ? AND at > ?')
      .bind(info.ip, now() - FAILED_LOGIN_WINDOW_MS).first();
    if (recent.n >= MAX_FAILED_LOGINS) return json({ error: 'Too many sign-in attempts. Wait 15 minutes and try again.' }, 429);
    const user = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(clean(input.username, 64)).first();
    if (!user || !(await checkPassword(String(input.password ?? ''), user.password_hash))) {
      await env.DB.prepare('INSERT INTO failed_logins (ip, at) VALUES (?, ?)').bind(info.ip, now()).run();
      return json({ error: 'That username and password don\'t match an account.' }, 401);
    }
    if (user.status === 'pending') return json({ error: 'Your account request is still waiting for approval.' }, 403);
    if (user.status !== 'approved') return json({ error: 'This account doesn\'t have access.' }, 403);
    await env.DB.prepare('DELETE FROM failed_logins WHERE ip = ?').bind(info.ip).run();
    return json(publicUser(user), 200, { 'set-cookie': await startSession(env, user.id) });
  }

  if (path === '/auth/request') {
    const first = clean(input.firstName, 60);
    const last = clean(input.lastName, 60);
    const email = clean(input.email, 120);
    const username = clean(input.username, 32);
    const password = String(input.password ?? '');
    if (!first || !last) return json({ error: 'Enter your first and last name.' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
    if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) return json({ error: 'Usernames are 3–32 letters, numbers, dots, dashes or underscores.' }, 400);
    if (weakPassword(password)) return json({ error: PASSWORD_RULE }, 400);
    const taken = await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
    if (taken || username.toLowerCase() === 'admin') return json({ error: 'That username is taken. Pick another.' }, 409);
    await env.DB.prepare(
      `INSERT INTO users (username, first_name, last_name, email, note, password_hash, status, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 'user', ?)`,
    ).bind(username, first, last, email, clean(input.note, 500), await hashPassword(password), now()).run();
    return json({ ok: true });
  }

  const user = await currentUser(request, env);
  if (path === '/auth/logout') {
    if (user) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.token_hash).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }

  if (path === '/auth/change-password') {
    if (!user) return json({ error: 'Sign in first.' }, 401);
    const next = String(input.newPassword ?? '');
    // Right after signing in with a temporary password, it doesn't need typing again.
    if (!user.must_change_password && !(await checkPassword(String(input.currentPassword ?? ''), user.password_hash))) {
      return json({ error: 'Your current password is wrong.' }, 403);
    }
    if (weakPassword(next)) return json({ error: PASSWORD_RULE }, 400);
    if (await checkPassword(next, user.password_hash)) return json({ error: 'Choose a password different from the current one.' }, 400);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').bind(await hashPassword(next), user.id),
      // Sign out everywhere else.
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, user.token_hash),
    ]);
    return json({ ok: true });
  }

  return json({ error: 'Not found' }, 404);
}

// --- /api: the signed-in app ------------------------------------------------------

async function handleApi(request, env, path, user) {
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD' && !sameOrigin(request)) return json({ error: 'Not allowed' }, 403);

  if (path === '/api/me') {
    const me = publicUser(user);
    if (user.role === 'admin') {
      me.pendingRequests = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'").first()).n;
    }
    return json(me);
  }

  if (path === '/api/eula') {
    if (method === 'GET') return json({ ...EULA, accepted: user.eula_version >= EULA.version });
    if (method === 'POST') {
      const info = clientInfo(request);
      await env.DB.batch([
        env.DB.prepare('INSERT INTO eula_acceptances (user_id, username, version, accepted_at, ip, country, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(user.id, user.username, EULA.version, now(), info.ip, info.country, info.userAgent),
        env.DB.prepare('UPDATE users SET eula_version = ? WHERE id = ?').bind(EULA.version, user.id),
      ]);
      return json({ ok: true });
    }
  }

  if (path === '/api/prefs' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT key, iv, data FROM user_data WHERE user_id = ?').bind(user.id).all();
    const out = {};
    for (const row of rows.results) {
      try {
        out[row.key] = JSON.parse(await decrypt(env, row, user.id));
      } catch {
        // Unreadable row: leave it out rather than fail the whole app.
      }
    }
    return json(out);
  }

  if (path.startsWith('/api/prefs/') && method === 'PUT') {
    const key = decodeURIComponent(path.slice('/api/prefs/'.length));
    if (!/^fh\.[A-Za-z]+\.v\d+$/.test(key)) return json({ error: 'Unknown setting' }, 400);
    const text = await request.text();
    if (text.length > MAX_DATA_BYTES) return json({ error: 'Too much data' }, 413);
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      return json({ error: 'Invalid data' }, 400);
    }
    const addsSources = SOURCE_KEYS.has(key) && Array.isArray(value) && value.length > 0;
    if (addsSources && user.eula_version < EULA.version) return json({ error: 'Accept the user agreement before adding sources.', eula: true }, 403);
    const sealed = await encrypt(env, text, user.id, key);
    await env.DB.prepare(
      `INSERT INTO user_data (user_id, key, iv, data, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, key) DO UPDATE SET iv = excluded.iv, data = excluded.data, updated_at = excluded.updated_at`,
    ).bind(user.id, key, sealed.iv, sealed.data, now()).run();
    return json({ ok: true });
  }

  if (path.startsWith('/api/admin/')) {
    if (user.role !== 'admin') return json({ error: 'Admins only' }, 403);
    return handleAdmin(request, env, path);
  }

  // Stream and add-on relay. Playing video from sources needs the agreement too.
  if (path === '/api/fetch' || path === '/api/hls' || path === '/api/probe' || path === '/api/hls/stop') {
    if (user.eula_version < EULA.version) return json({ error: 'Accept the user agreement to use sources.', eula: true }, 403);
    return handleRelay(request, path);
  }

  return json({ error: 'Not found' }, 404);
}

async function handleAdmin(request, env, path) {
  if (path === '/api/admin/users' && request.method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT id, username, first_name, last_name, email, note, status, role, eula_version, created_at, decided_at
       FROM users ORDER BY created_at DESC`,
    ).all();
    return json(rows.results);
  }
  const match = path.match(/^\/api\/admin\/users\/(\d+)$/);
  if (match && request.method === 'POST') {
    const { action } = await body(request);
    const status = { approve: 'approved', deny: 'denied', remove: 'denied' }[action];
    if (!status) return json({ error: 'Unknown action' }, 400);
    const target = await env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(Number(match[1])).first();
    if (!target) return json({ error: 'No such user' }, 404);
    if (target.role === 'admin') return json({ error: 'The admin account can\'t be changed here.' }, 400);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET status = ?, decided_at = ? WHERE id = ?').bind(status, now(), Number(match[1])),
      // Removing access signs them out immediately.
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(Number(match[1])),
    ]);
    return json({ ok: true });
  }
  if ((path === '/api/admin/eula' || path === '/api/admin/eula.csv') && request.method === 'GET') {
    const rows = (await env.DB.prepare('SELECT username, version, accepted_at, ip, country, user_agent FROM eula_acceptances ORDER BY accepted_at DESC').all()).results;
    if (path.endsWith('.csv')) {
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['username', 'agreement_version', 'accepted_at_utc', 'ip', 'country', 'user_agent'].join(',')]
        .concat(rows.map((r) => [r.username, r.version, new Date(r.accepted_at).toISOString(), r.ip, r.country, r.user_agent].map(cell).join(',')));
      return new Response(lines.join('\n'), { headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="fieldhouse-agreement-log.csv"', 'cache-control': 'no-store' } });
    }
    return json(rows);
  }
  return json({ error: 'Not found' }, 404);
}

// --- entry point -----------------------------------------------------------------

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  // One address for the site, always over https. FORCE_HTTPS is off in .dev.vars,
  // since local testing is plain http (under the live hostname).
  const toHttps = env.FORCE_HTTPS === 'true' && url.protocol === 'http:';
  if (url.hostname.startsWith('www.') || toHttps) {
    url.hostname = url.hostname.replace(/^www\./, '');
    if (toHttps) url.protocol = 'https:';
    return Response.redirect(url.toString(), 301);
  }

  if (path.startsWith('/auth/')) return handleAuth(request, env, path);

  const user = await currentUser(request, env);
  const isApi = path.startsWith('/api/');

  if (path === '/login' || path === '/request') {
    if (user && !user.must_change_password) return Response.redirect(`${url.origin}/`, 302);
    return new Response(loginPage(user ? 'change' : path === '/request' ? 'request' : 'login', user), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  if (!user) {
    if (isApi) return json({ error: 'Sign in first.' }, 401);
    return Response.redirect(`${url.origin}/login`, 302);
  }
  // A temporary password must be replaced before anything else.
  if (user.must_change_password) {
    if (isApi && path !== '/api/me') return json({ error: 'Change your password first.' }, 403);
    if (!isApi) return Response.redirect(`${url.origin}/login`, 302);
  }

  if (isApi) return handleApi(request, env, path, user);

  // The app itself, only for signed-in users, and never cached by shared caches.
  // Built files have content hashes in their names, so the browser may keep them.
  const asset = await env.ASSETS.fetch(request);
  const r = new Response(asset.body, asset);
  r.headers.set('cache-control', path.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'private, no-store');
  return r;
}

export default {
  async fetch(request, env) {
    try {
      return withSecurity(await route(request, env));
    } catch (err) {
      console.error(err);
      return withSecurity(json({ error: 'Something went wrong on the server.' }, 500));
    }
  },
};
