import { useEffect, useState } from 'react';
import { useMe } from '../account';
import { EulaDialog } from '../components/Eula';
import { errorText } from '../sources/store';

interface Listing {
  version: string;
  published: string;
  files: { key: string; available: boolean; size: number }[];
}

const MONITOR = 'M3 4h18v12H3zM8 20h8M12 16v4';
const APPLE = 'M16 13c0-2 1.6-3 1.7-3.1-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7s-1.6-.7-2.6-.7C7.8 8.3 6.6 9 6 10.2c-1.3 2.3-.3 5.6 1 7.4.6.9 1.3 1.9 2.3 1.9.9 0 1.3-.6 2.4-.6s1.4.6 2.4.6 1.6-.9 2.2-1.8c.7-1 1-2 1-2.1 0 0-2.3-.9-2.3-3.6zM14.2 6.9c.5-.6.9-1.5.8-2.4-.8 0-1.7.5-2.3 1.2-.5.5-.9 1.4-.8 2.3.9.1 1.7-.4 2.3-1.1z';

const PLATFORMS: { key: string; name: string; req: string; icon: string; note: string; button: string }[] = [
  { key: 'windows', name: 'Windows', req: 'Windows 10 or 11 (64-bit)', icon: MONITOR, note: 'Installer. If Windows says it "protected your PC", choose More info › Run anyway.', button: 'Download for Windows' },
  { key: 'mac', name: 'Mac · macOS 13 or later', req: 'Ventura and newer · Apple silicon and Intel', icon: APPLE, note: 'Open the download and drag Fieldhouse to Applications. The first time, macOS will say it can\'t check the app: open System Settings › Privacy & Security and choose Open Anyway. Includes AirPlay to Apple TV.', button: 'Download for Mac' },
  { key: 'mac-legacy', name: 'Mac · older macOS', req: 'macOS 10.15 Catalina to 12 Monterey', icon: APPLE, note: 'The same app on an older engine, for Macs that can\'t update past macOS 12. The first time, right-click it and choose Open.', button: 'Download for older Macs' },
  { key: 'android', name: 'Android', req: 'Android 8 or later · phones and tablets', icon: 'M7 3h10v18H7zM10 18h4', note: 'Download on your phone or tablet and open the file. Allow "install unknown apps" for your browser when it asks.', button: 'Download for Android' },
  { key: 'tvbox', name: 'Windows TV box', req: 'A Windows PC connected to a TV', icon: 'M2 5h20v12H2zM8 21h8M12 17v4M16 3l-4 2-4-2', note: 'The Apple TV-style app, full screen, run with a remote and a USB IR receiver (FLIRC or a Windows Media Center remote). See the setup guide below.', button: 'Download TV box version' },
];

/** StreamTV, our separate Windows streaming-box app: a public download for anyone. */
function StreamTv() {
  const [info, setInfo] = useState<{ version: string; size?: number } | null>(null);
  useEffect(() => {
    fetch('/api/streamtv', { cache: 'no-store' }).then(
      async (res) => setInfo(res.ok ? await res.json() : { version: '' }),
      () => setInfo({ version: '' }),
    );
  }, []);
  const version = info?.version.replace(/^v/, '').replace(/-beta\.(\d+)$/, ' beta $1');
  return (
    <section className="streamtv" aria-labelledby="streamtv-title">
      <h2 id="streamtv-title" className="streamtv-title">Also try our Windows streaming box app: StreamTV</h2>
      <div className="streamtv-card">
        <svg className="streamtv-logo" width="72" height="72" viewBox="0 0 100 100" aria-hidden="true">
          <rect width="100" height="100" rx="23" fill="#6C4DFF" />
          <rect x="18" y="24" width="64" height="44" rx="9" fill="none" stroke="#fff" strokeWidth="6.5" />
          <path d="M44 37 L58 46 L44 55 Z" fill="#fff" />
          <path d="M38 78 H62" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" />
        </svg>
        <div className="stack-sm streamtv-body">
          <p className="streamtv-lead">
            StreamTV turns a Windows PC plugged into your TV into a streaming box, like a Roku or Apple TV: a full-screen home
            screen for your Windows apps and streaming websites, run from the couch with a TV remote. It starts with Windows, and
            Fieldhouse opens from it with one press.
          </p>
          <ul className="streamtv-points">
            <li>Grid or carousel home screen</li>
            <li>Windows apps and streaming websites side by side</li>
            <li>Home and on-screen keyboard buttons for your remote (with a FLIRC USB receiver)</li>
          </ul>
          <span className="muted small">Windows 10 or 11 (64-bit). No account needed. If Windows says it protected your PC, choose More info › Run anyway.</span>
          <div className="row-tight gap streamtv-actions">
            {info?.version ? (
              <a className="btn download-btn streamtv-btn" href="/download/streamtv">
                Download StreamTV{version ? ` · ${version}` : ''}{info.size ? ` · ${size(info.size)}` : ''}
              </a>
            ) : (
              <span className="download-btn off">{info ? 'Coming soon' : 'Download StreamTV'}</span>
            )}
            <a className="streamtv-link" href="https://github.com/mattbothell/streamtv" target="_blank" rel="noreferrer">Source code on GitHub</a>
          </div>
        </div>
      </div>
    </section>
  );
}

function size(bytes: number): string {
  return bytes ? `${Math.round(bytes / 1_000_000)} MB` : '';
}

/** The app downloads: approved, signed-in members who have accepted the user agreement. */
export function Downloads() {
  const me = useMe();
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState('');
  const [eulaOpen, setEulaOpen] = useState(false);
  const accepted = me.signedIn && me.eula.accepted;

  useEffect(() => {
    if (!accepted) return;
    fetch('/api/downloads', { cache: 'no-store' }).then(
      async (res) => (res.ok ? setListing((await res.json()) as Listing) : setError(errorText(await res.text(), res.status))),
      () => setError("Couldn't reach Fieldhouse. Check your connection."),
    );
  }, [accepted]);

  if (!me.signedIn) {
    return (
      <main className="page downloads">
        <h1 className="day-title">Download Fieldhouse</h1>
        <div className="notice-row">
          <span>The Fieldhouse apps are for approved members. Log in to download them, or request an account.</span>
          <a className="btn" href="/login">Login to download</a>
        </div>
        <StreamTv />
      </main>
    );
  }

  const files = new Map((listing?.files ?? []).map((f) => [f.key, f]));
  return (
    <main className="page downloads">
      <div className="stack-xs">
        <h1 className="day-title">Download Fieldhouse</h1>
        <span className="muted">
          {listing?.version ? `Version ${listing.version.replace(/^v/, '')}` : 'Fieldhouse apps'}
          {listing?.published && ` · ${new Date(listing.published).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}`}
          . Add your own TV sources inside the app after installing.
        </span>
      </div>

      {!accepted && (
        <div className="eula-notice">
          <span>Accept the user agreement to download. Your acceptance is recorded.</span>
          <button className="btn" onClick={() => setEulaOpen(true)}>Read and accept</button>
        </div>
      )}
      {error && <p className="error-text">{error}</p>}

      <div className="download-grid">
        {PLATFORMS.map((p) => {
          const f = files.get(p.key);
          const ready = accepted && !!f?.available;
          return (
            <div key={p.key} className={p.key === 'tvbox' ? 'download-card tv' : 'download-card'}>
              <div className="row-tight gap">
                <span className="download-icon">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={p.icon} /></svg>
                </span>
                <span className="stack-xs">
                  <span className="source-name download-name">{p.name}</span>
                  <span className="muted small">{p.req}</span>
                </span>
              </div>
              <span className="small download-note">{p.note}</span>
              {ready ? (
                <a className="btn download-btn" href={`/download/${p.key}`}>{p.button}{f?.size ? ` · ${size(f.size)}` : ''}</a>
              ) : (
                <span className="download-btn off">{accepted && listing ? 'Coming soon' : p.button}</span>
              )}
            </div>
          );
        })}
      </div>
      <section className="tv-guide" id="tv-box-setup">
        <h2 className="side-title">Setting up the Windows TV box</h2>
        <ol className="stack-sm">
          <li><b>The PC.</b> Any Windows 10 or 11 PC or mini PC connected to the TV by HDMI. Set the TV as its display and turn off sleep (Settings › System › Power).</li>
          <li><b>Install.</b> Run Fieldhouse-TV-Box-Setup.exe. If Windows says it protected your PC, choose More info › Run anyway. Fieldhouse TV opens full screen.</li>
          <li><b>The remote.</b> Fieldhouse TV is driven by key presses, so any of these works:
            <ul>
              <li>A <b>Windows Media Center remote</b> with its USB receiver: plug it in and it works as is.</li>
              <li>A <b>TV or universal remote</b> through a <b>FLIRC USB</b> IR receiver: in the FLIRC app, choose the Full Keyboard controller and teach it, one button at a time, the arrow keys, Enter (OK), Escape (Back) and Space (Play/Pause). Add Page Up and Page Down to swap between recent games.</li>
              <li>A <b>wireless keyboard</b> or air mouse with arrow keys.</li>
            </ul>
          </li>
          <li><b>Sign in.</b> Go to Settings in the app and enter your IPTV login. The on-screen keyboard works with the remote; a plugged-in keyboard types too.</li>
          <li><b>Open at startup.</b> In Settings › TV box, turn on Open Fieldhouse when Windows starts, so the TV box comes up ready to watch.</li>
        </ol>
        <p className="muted small">Using it: arrows move, OK selects, hold OK on a game to add a team to My teams, Back goes back. While watching, press Down for Swap game, Sources, Stats and Roster.</p>
      </section>
      <StreamTv />
      {eulaOpen && <EulaDialog onClose={() => setEulaOpen(false)} />}
    </main>
  );
}
