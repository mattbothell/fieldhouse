// App downloads for approved users. The files are assets of the latest GitHub release
// in the (private) repository; the site looks them up with a read-only token and
// sends each download to GitHub's short-lived, signed link for that one file.
//
// Bindings: GH_REPO ("owner/name", in wrangler.jsonc) and GH_TOKEN (secret: a
// fine-grained token with read-only access to the repository's contents).

export const PLATFORMS = [
  { key: 'windows', asset: 'Fieldhouse-Windows-Setup.exe' },
  { key: 'mac', asset: 'Fieldhouse-macOS.dmg' },
  { key: 'mac-legacy', asset: 'Fieldhouse-macOS-Legacy.dmg' },
  { key: 'android', asset: 'Fieldhouse-Android.apk' },
  { key: 'tvbox', asset: 'Fieldhouse-TV-Box-Setup.exe' },
];

const CACHE_MS = 5 * 60_000;
let cached = null;

function github(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${env.GH_REPO}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GH_TOKEN}`,
      'user-agent': 'fieldhousetv.app',
      'x-github-api-version': '2022-11-28',
      accept: 'application/vnd.github+json',
      ...(init.headers ?? {}),
    },
  });
}

/** The latest release and which platform files it has (cached for a few minutes). */
export async function latestRelease(env) {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.release;
  if (!env.GH_TOKEN || !env.GH_REPO) return null;
  const res = await github(env, '/releases/latest');
  if (!res.ok) return null;
  const r = await res.json();
  const release = {
    version: r.tag_name ?? r.name ?? '',
    published: r.published_at ?? '',
    assets: Object.fromEntries((r.assets ?? []).map((a) => [a.name, { id: a.id, size: a.size }])),
  };
  cached = { at: Date.now(), release };
  return release;
}

/** What the download page shows: each platform and whether its file is out yet. */
export async function downloadList(env) {
  const release = await latestRelease(env);
  return {
    version: release?.version ?? '',
    published: release?.published ?? '',
    files: PLATFORMS.map((p) => {
      const a = release?.assets[p.asset];
      return { key: p.key, available: !!a, size: a?.size ?? 0 };
    }),
  };
}

/** A redirect to GitHub's signed link for one platform's file, or null if there isn't one. */
export async function downloadRedirect(env, key) {
  const platform = PLATFORMS.find((p) => p.key === key);
  const release = platform && (await latestRelease(env));
  const asset = release?.assets[platform.asset];
  if (!asset) return null;
  const res = await github(env, `/releases/assets/${asset.id}`, { headers: { accept: 'application/octet-stream' }, redirect: 'manual' });
  const location = res.headers.get('location');
  if (!location) return null;
  return new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } });
}

// --- StreamTV -----------------------------------------------------------------------
// Our separate Windows streaming-box app, open source at github.com/mattbothell/streamtv.
// Its download is public (no account or agreement needed): the newest release there,
// betas included, so a new StreamTV release shows up here without a site update.

const STREAMTV_REPO = 'mattbothell/streamtv';
const STREAMTV_ASSET = 'StreamTV-Setup.exe';
let streamtvCached = null;

async function streamtvReleases(env, withToken) {
  return fetch(`https://api.github.com/repos/${STREAMTV_REPO}/releases?per_page=10`, {
    headers: {
      ...(withToken && env.GH_TOKEN ? { authorization: `Bearer ${env.GH_TOKEN}` } : {}),
      'user-agent': 'fieldhousetv.app',
      'x-github-api-version': '2022-11-28',
      accept: 'application/vnd.github+json',
    },
  });
}

/** The newest StreamTV installer: version, date, size and its public download link. */
export async function streamtvRelease(env) {
  if (streamtvCached && Date.now() - streamtvCached.at < CACHE_MS) return streamtvCached.release;
  // The site's token raises GitHub's rate limit; the repository is public, so it also works without.
  let res = await streamtvReleases(env, true);
  if (!res.ok) res = await streamtvReleases(env, false);
  if (!res.ok) return streamtvCached?.release ?? null;
  const list = await res.json();
  const r = (Array.isArray(list) ? list : []).find((x) => !x.draft && x.assets?.some((a) => a.name === STREAMTV_ASSET));
  const asset = r?.assets.find((a) => a.name === STREAMTV_ASSET);
  const release = asset
    ? { version: r.tag_name ?? '', published: r.published_at ?? '', size: asset.size, url: asset.browser_download_url }
    : null;
  streamtvCached = { at: Date.now(), release };
  return release;
}
