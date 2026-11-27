import { useState } from 'react';
import { EulaGate } from '../components/Eula';
import { WEB } from '../web';
import { useStoreVersion } from '../router';
import { installAddon, listAddons, removeAddon, setAddonEnabled } from '../sources/addons';
import { addPlaylist, addXtreamLogin, channelsOf, listPlaylists, removePlaylist, setPlaylistEnabled } from '../sources/playlists';
import { parseServer, verifyLogin } from '../sources/xtream';
import { subscribe } from '../sources/store';

function AddonsPanel() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const addons = listAddons();

  const install = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const a = await installAddon(url);
      setMessage({ ok: true, text: `Installed ${a.manifest.name}.` });
      setUrl('');
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <div className="stack-xs">
        <h2 className="side-title">Add-ons</h2>
        <p className="muted small">An add-on is a small web service that answers "which streams are there for this event?" Paste its address (the URL that ends in manifest.json).</p>
      </div>
      <form className="row" onSubmit={install}>
        <input className="input" aria-label="Add-on URL" placeholder={WEB ? 'https://…/manifest.json' : 'http://127.0.0.1:7001/manifest.json'} value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Installing…' : 'Install'}</button>
      </form>
      {message && <p className={message.ok ? 'ok-text small' : 'error-text small'}>{message.text}</p>}
      {addons.length === 0 && <p className="muted small">No add-ons installed.</p>}
      {addons.map((a) => (
        <div key={a.manifest.id} className="item">
          <div className="stack-xs">
            <span className="source-name">{a.manifest.name} <span className="muted small">v{a.manifest.version}</span></span>
            {a.manifest.description && <span className="muted small">{a.manifest.description}</span>}
            <span className="muted small mono">{a.base}</span>
          </div>
          <div className="row-tight">
            <label className="toggle"><input type="checkbox" checked={a.enabled} onChange={(e) => setAddonEnabled(a.manifest.id, e.target.checked)} /> On</label>
            <button className="btn-outline" onClick={() => removeAddon(a.manifest.id)}>Remove</button>
          </div>
        </div>
      ))}
    </section>
  );
}

function PlaylistCount({ id }: { id: string }) {
  const [text, setText] = useState('');
  const playlist = listPlaylists().find((p) => p.id === id);
  if (!playlist) return null;
  return text ? (
    <span className="muted small">{text}</span>
  ) : (
    <button className="link small" onClick={() => {
      setText('Loading…');
      channelsOf(playlist).then((c) => setText(`${c.length} channels`), (err: Error) => setText(err.message));
    }}>Check channels</button>
  );
}

function XtreamPanel() {
  const [name, setName] = useState('');
  const [server, setServer] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // A pasted get.php or player_api.php link also fills in the username and password.
  const changeServer = (value: string) => {
    setServer(value);
    const parsed = parseServer(value);
    if (parsed.username) setUsername(parsed.username);
    if (parsed.password) setPassword(parsed.password);
  };

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!server.trim() || !username.trim()) return;
    const login = { server: parseServer(server).server, username: username.trim(), password };
    setBusy(true);
    setMessage(null);
    try {
      const account = await verifyLogin(login);
      addXtreamLogin(name, login);
      const details = [
        account.expires ? `expires ${new Date(account.expires * 1000).toLocaleDateString()}` : null,
        account.maxConnections ? `${account.maxConnections} connection${account.maxConnections === 1 ? '' : 's'} allowed` : null,
      ].filter(Boolean);
      setMessage({ ok: true, text: `Signed in.${details.length ? ` Account ${details.join(', ')}.` : ''}` });
      setName('');
      setServer('');
      setUsername('');
      setPassword('');
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <div className="stack-xs">
        <h2 className="side-title">IPTV login</h2>
        <p className="muted small">For services that give you a server address, username and password (Xtream Codes). The login is checked before it's saved, and {WEB ? 'is stored encrypted in your account.' : 'stays on this computer.'}</p>
      </div>
      <form className="stack-xs" onSubmit={signIn}>
        <div className="row wrap">
          <input className="input narrow" aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" aria-label="Server" placeholder="http://server.example.com:8080" value={server} onChange={(e) => changeServer(e.target.value)} />
        </div>
        <div className="row wrap">
          <input className="input" aria-label="Username" placeholder="Username" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
          <input className="input" aria-label="Password" placeholder="Password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </form>
      {message && <p className={message.ok ? 'ok-text small' : 'error-text small'}>{message.text}</p>}
    </section>
  );
}

function PlaylistsPanel() {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const playlists = listPlaylists();

  return (
    <section className="panel">
      <div className="stack-xs">
        <h2 className="side-title">Playlists</h2>
        <p className="muted small">M3U playlists from an IPTV service, an HDHomeRun antenna tuner (http://&lt;tuner-ip&gt;/lineup.m3u) or your own media server. Channels are matched to games by network or team name.</p>
      </div>
      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (url.trim()) { addPlaylist(name, url); setName(''); setUrl(''); } }}>
        <input className="input narrow" aria-label="Playlist name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" aria-label="Playlist URL" placeholder="https://…/playlist.m3u" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn" type="submit">Add</button>
      </form>
      {playlists.length === 0 && <p className="muted small">No playlists added.</p>}
      {playlists.map((p) => (
        <div key={p.id} className="item">
          <div className="stack-xs">
            <span className="source-name">{p.name}</span>
            <span className="muted small mono truncate">{p.xtream ? `${p.xtream.server} · ${p.xtream.username}` : p.url}</span>
            <PlaylistCount id={p.id} />
          </div>
          <div className="row-tight">
            <label className="toggle"><input type="checkbox" checked={p.enabled} onChange={(e) => setPlaylistEnabled(p.id, e.target.checked)} /> On</label>
            <button className="btn-outline" onClick={() => removePlaylist(p.id)}>Remove</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function Sources() {
  useStoreVersion(subscribe);
  return (
    <main className="page">
      <h1 className="day-title">Sources</h1>
      <EulaGate autoOpen>
        <div className="panels">
          <AddonsPanel />
          <XtreamPanel />
          <PlaylistsPanel />
        </div>
      </EulaGate>
    </main>
  );
}
