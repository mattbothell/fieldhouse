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
