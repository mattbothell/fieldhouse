// Settings, laid out like the Apple TV app's, plus the TV box's own options.
import { useEffect, useState } from 'react';
import { toggleFavorite, useFavorites } from '../favorites';
import { setAutoSelect, setScoresShown, setSwitchWhenBuffering, useScoresShown, useStreamPrefs } from '../prefs';
import { useStoreVersion } from '../router';
import { addXtreamLogin, listPlaylists, removePlaylist } from '../sources/playlists';
import { subscribe } from '../sources/store';
import { parseServer, verifyLogin } from '../sources/xtream';
import { QUALITY_OPTIONS, setQuality, useQuality } from './quality';
import { Overlay, TvField, TvPicker, TvToggle } from './widgets';

interface TvBridge {
  getAutostart(): Promise<boolean>;
  setAutostart(on: boolean): Promise<void>;
  quit(): void;
}

export const bridge: TvBridge | undefined = (window as any).fieldhouse?.tv;

function Section({ title, footer, children }: { title: string; footer?: string; children: React.ReactNode }) {
  return (
    <section className="tv-section">
      <h2 className="tv-section-title">{title}</h2>
      <div className="tv-list">{children}</div>
      {footer && <p className="tv-section-footer">{footer}</p>}
    </section>
  );
}

const REMOTE_KEYS: [string, string][] = [
  ['Arrows', 'Move around'],
  ['OK / Enter', 'Select. Hold it on a game to add a team to My teams'],
  ['Back / Esc', 'Go back. In a game: hide the controls, then leave'],
  ['Play/Pause / Space', 'Play or pause'],
  ['Down (in a game)', 'Open Swap game, Sources, Stats and Roster'],
  ['Left / Right (in a game)', 'Skip back or ahead 10 seconds'],
  ['Next / Previous, Ch+ / Ch−', 'Swap to the next or previous recent game'],
];

function RemoteHelp({ onClose }: { onClose: () => void }) {
  return (
    <Overlay onClose={onClose} className="tv-menu-overlay">
      <div className="tv-help">
        <h2 className="tv-section-title">Remote control</h2>
        <p className="muted">Any remote that types keys works: a Windows Media Center remote, or a TV or universal remote through a USB IR receiver such as a FLIRC. Teach the receiver these keys:</p>
        <table className="tv-keys-table">
          <tbody>
            {REMOTE_KEYS.map(([k, v]) => (
              <tr key={k}><td>{k}</td><td>{v}</td></tr>
            ))}
          </tbody>
        </table>
        <button data-tv="" className="tv-menu-item" onClick={onClose}>Done</button>
      </div>
    </Overlay>
  );
}

export function TvSettings() {
  useStoreVersion(subscribe);
  const scores = useScoresShown();
  const { autoSelect, switchWhenBuffering } = useStreamPrefs();
  const quality = useQuality();
  const favs = useFavorites();
  const login = listPlaylists().find((p) => p.xtream)?.xtream;

  const [server, setServer] = useState(login?.server ?? '');
  const [username, setUsername] = useState(login?.username ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [autostart, setAutostartState] = useState<boolean | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    bridge?.getAutostart().then(setAutostartState, () => undefined);
  }, []);

  const signIn = async () => {
    const parsed = parseServer(server);
    const next = { server: parsed.server, username: username.trim() || parsed.username || '', password: password || parsed.password || '' };
    if (!next.server || !next.username || !next.password) return;
    setBusy(true);
    setMessage(null);
    try {
      const account = await verifyLogin(next);
      // One IPTV login, like the Apple TV app: signing in replaces the last one.
      listPlaylists().filter((p) => p.xtream).forEach((p) => removePlaylist(p.id));
      addXtreamLogin('IPTV', next);
      setServer(next.server);
      setUsername(next.username);
      setPassword('');
      const max = account.maxConnections;
      setMessage({ ok: true, text: `Signed in.${max ? ` The account allows ${max} connection${max === 1 ? '' : 's'} at a time.` : ''}` });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    listPlaylists().filter((p) => p.xtream).forEach((p) => removePlaylist(p.id));
    setPassword('');
    setMessage(null);
  };

  return (
    <div className="tv-page tv-narrow">
      <h1 className="tv-big-title">Settings</h1>

      <Section title="Viewing" footer="With scores off, nothing that gives away a result is shown. Auto-select plays the first stream that starts within 12 seconds. Stream quality picks among a game's sources by the quality in their names; Auto starts with the best.">
        <TvToggle label="Live scores" on={scores} onChange={setScoresShown} />
        <TvToggle label="Auto-select stream" on={autoSelect} onChange={setAutoSelect} />
        <TvToggle label="Switch streams when buffering" on={switchWhenBuffering} onChange={setSwitchWhenBuffering} />
        <TvPicker label="Stream quality" value={quality} options={QUALITY_OPTIONS} onChange={setQuality} />
      </Section>

      <Section title="My teams">
        {favs.length === 0 && <p className="tv-row static muted">None yet. On the schedule, hold OK on a game to add either team.</p>}
        {[...favs].sort((a, b) => a.name.localeCompare(b.name)).map((f) => (
          <button key={f.key} data-tv="" className="tv-row" onClick={() => toggleFavorite(f)}>
            <span><span className="tv-star">★</span>{f.name}</span>
            <span className="tv-row-value muted">Remove</span>
          </button>
        ))}
      </Section>

      <Section
        title="IPTV login (Xtream Codes)"
        footer={login ? `Signed in as ${login.username} on ${login.server}. The login is saved on this PC.` : 'A keyboard plugged into the PC can type into these boxes too.'}
      >
        <TvField label="Server" placeholder="http://example.com:8080" value={server} onChange={setServer} />
        <TvField label="Username" value={username} onChange={setUsername} />
        <TvField label="Password" secret value={password} onChange={setPassword} />
        <button data-tv="" className="tv-row action" disabled={busy || !server || !username || !password} onClick={() => void signIn()}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        {login && <button data-tv="" className="tv-row action danger" onClick={signOut}>Sign out of {login.username}</button>}
        {message && <p className={message.ok ? 'tv-row static ok' : 'tv-row static error'}>{message.text}</p>}
      </Section>

      <Section title="TV box">
        {bridge && autostart !== null && (
          <TvToggle label="Open Fieldhouse when Windows starts" on={autostart} onChange={(on) => { setAutostartState(on); void bridge.setAutostart(on); }} />
        )}
        <button data-tv="" className="tv-row" onClick={() => setHelp(true)}>
          <span>Remote control buttons</span>
          <span className="tv-row-value">›</span>
        </button>
        {bridge && <button data-tv="" className="tv-row action danger" onClick={() => bridge.quit()}>Quit Fieldhouse</button>}
      </Section>
      {help && <RemoteHelp onClose={() => setHelp(false)} />}
    </div>
  );
}
