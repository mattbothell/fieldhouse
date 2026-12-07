// Choosing what's on the home screen: apps installed on this PC, and websites (for
// streaming services with no Windows app), which open full screen in Microsoft Edge.
import { useEffect, useState } from 'react';
import { bridge, type FoundApp, type Tile } from './bridge';
import { useTvKeys } from './focus';
import { Spinner, TvField } from './widgets';

// Streaming sites people add most, so they can be added without typing.
const WEBSITES: { name: string; url: string }[] = [
  { name: 'YouTube', url: 'https://www.youtube.com' },
  { name: 'YouTube TV', url: 'https://tv.youtube.com' },
  { name: 'Netflix', url: 'https://www.netflix.com' },
  { name: 'Max', url: 'https://play.max.com' },
  { name: 'Peacock', url: 'https://www.peacocktv.com' },
  { name: 'Hulu', url: 'https://www.hulu.com' },
  { name: 'Disney+', url: 'https://www.disneyplus.com' },
  { name: 'Prime Video', url: 'https://www.amazon.com/gp/video/storefront' },
  { name: 'Paramount+', url: 'https://www.paramountplus.com' },
  { name: 'ESPN', url: 'https://www.espn.com/watch' },
  { name: 'Pluto TV', url: 'https://pluto.tv' },
  { name: 'Tubi', url: 'https://tubitv.com' },
  { name: 'Twitch', url: 'https://www.twitch.tv' },
  { name: 'Steam Big Picture', url: 'steam://open/bigpicture' },
];

const appTileId = (appId: string) => `app:${appId}`;
const webTileId = (url: string) => `web:${url}`;

export function AddApps({ tiles, setTiles, onClose }: { tiles: Tile[]; setTiles: (t: Tile[]) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'apps' | 'web'>('apps');
  const [apps, setApps] = useState<FoundApp[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    bridge.listApps().then(
      (list) => {
        // The Start menu can list the same app twice.
        const seen = new Set<string>();
        setApps(list.filter((a) => !seen.has(a.appId) && seen.add(a.appId)));
      },
      (e) => setError(String(e?.message ?? e)),
    );
  }, []);

  useTvKeys((k) => {
    if (k === 'back') {
      onClose();
      return true;
    }
  });

  const has = (id: string) => tiles.some((t) => t.id === id);
  const toggle = (tile: Tile) => setTiles(has(tile.id) ? tiles.filter((t) => t.id !== tile.id) : [...tiles, tile]);

  const toggleApp = (a: FoundApp) => toggle({ id: appTileId(a.appId), kind: 'app', name: a.name, appId: a.appId, icon: a.icon, color: a.color });

  async function addWebsite(siteName: string, siteUrl: string) {
    let address = siteUrl.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(address)) address = `https://${address}`;
    const id = webTileId(address);
    if (has(id)) return toggle({ id, kind: 'web', name: siteName, url: address });
    setBusy(siteName);
    const art = await bridge.websiteIcon(address).catch(() => ({}));
    setBusy('');
    setTiles([...tiles, { id, kind: 'web', name: siteName.trim() || address, url: address, ...art }]);
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Add apps</h1>
        <div className="tabs">
          <button data-tv="" data-tv-first="" className={tab === 'apps' ? 'tab on' : 'tab'} onClick={() => setTab('apps')} onFocus={() => setTab('apps')}>Installed on this PC</button>
          <button data-tv="" className={tab === 'web' ? 'tab on' : 'tab'} onClick={() => setTab('web')} onFocus={() => setTab('web')}>Websites</button>
        </div>
      </div>

      {tab === 'apps' ? (
        <div className="page-body list-scroll">
          {error ? (
            <div className="message error">Couldn't list the apps on this PC: {error}</div>
          ) : !apps ? (
            <Spinner label="Looking for apps on this PC…" />
          ) : (
            <>
              <div className="section-title">Found {apps.length} apps · A–Z</div>
              <div className="app-list">
                {apps.map((a) => {
                  const on = has(appTileId(a.appId));
                  return (
                    <button key={a.appId} data-tv="" className="app-row" onClick={() => toggleApp(a)}>
                      <span className="app-row-icon" style={{ background: a.color || '#2A2520' }}>{a.icon && <img src={a.icon} alt="" />}</span>
                      <span className="app-row-name">{a.name}</span>
                      <span className={on ? 'app-row-state on' : 'app-row-state'}>{on ? '✓ On home screen' : 'Add'}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="page-body web-body">
          <div className="web-presets">
            <div className="section-title">Streaming websites</div>
            <div className="preset-grid">
              {WEBSITES.map((w) => {
                const on = has(webTileId(w.url));
                return (
                  <button key={w.url} data-tv="" className={on ? 'preset on' : 'preset'} onClick={() => addWebsite(w.name, w.url)}>
                    <span>{w.name}</span>
                    <span className="preset-state">{busy === w.name ? '…' : on ? '✓' : '+'}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="web-custom">
            <div className="section-title">Another website</div>
            <TvField label="Name" value={name} placeholder="e.g. Fubo" onChange={setName} />
            <TvField label="Address" value={url} placeholder="e.g. fubo.tv" onChange={setUrl} />
            <button
              data-tv=""
              className="primary"
              disabled={!url.trim() || !!busy}
              onClick={async () => {
                await addWebsite(name || url, url);
                setName('');
                setUrl('');
              }}
            >
              {busy && busy === (name || url) ? 'Adding…' : 'Add to home screen'}
            </button>
            <p className="muted small">Websites open full screen in Microsoft Edge with their own sign-ins. Press Home on the remote to come back.</p>
          </div>
        </div>
      )}
      <div className="footer-hint muted">OK Add or remove · Back Done</div>
    </div>
  );
}
