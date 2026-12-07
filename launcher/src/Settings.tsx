// The Menu (opened with the remote's Menu button) and Remote setup, where the remote's
// buttons are learned. A FLIRC receiver turns each remote button into a keyboard key.
import { useEffect, useState } from 'react';
import { bridge, type Config } from './bridge';
import { setKeyCapture, useTvKeys, type TvKey } from './focus';
import { Overlay } from './widgets';

type MenuProps = {
  view: Config['view'];
  autostart: boolean;
  onView: (v: Config['view']) => void;
  onAdd: () => void;
  onRearrange: (() => void) | null;
  onRemote: () => void;
  onAutostart: (on: boolean) => void;
  onClose: () => void;
};

export function MainMenu(p: MenuProps) {
  const [power, setPower] = useState(false);
  const item = (label: string, value: string, onClick: () => void, cls = '') => (
    <button data-tv="" className={`menu-item ${cls}`} onClick={onClick}>
      <span>{label}</span>
      {value && <span className="menu-value">{value}</span>}
    </button>
  );
  return (
    <Overlay onClose={power ? () => setPower(false) : p.onClose}>
      {power ? (
        <div className="menu" key="power">
          <div className="menu-title">Power</div>
          {item('Sleep', '', () => bridge.power('sleep'))}
          {item('Restart', '', () => bridge.power('restart'))}
          {item('Shut down', '', () => bridge.power('shutdown'))}
          {item('Back', '', () => setPower(false), 'cancel')}
        </div>
      ) : (
        <div className="menu" key="main">
          <div className="menu-title">Menu</div>
          {item('View', p.view === 'grid' ? 'Grid  ·  switch to Carousel' : 'Carousel  ·  switch to Grid', () => p.onView(p.view === 'grid' ? 'carousel' : 'grid'))}
          {item('Add apps or websites', '', p.onAdd)}
          {p.onRearrange && item('Move or remove this app', '', p.onRearrange)}
          {item('Remote buttons', '', p.onRemote)}
          {item('Start with Windows', p.autostart ? 'On' : 'Off', () => p.onAutostart(!p.autostart))}
          {item('Sleep, restart or shut down', '', () => setPower(true))}
          {item('Exit to Windows desktop', '', () => bridge.power('quit'), 'danger')}
        </div>
      )}
    </Overlay>
  );
}

const ACTIONS: { action: TvKey; label: string; defaults: string }[] = [
  { action: 'up', label: 'Up', defaults: '↑' },
  { action: 'down', label: 'Down', defaults: '↓' },
  { action: 'left', label: 'Left', defaults: '←' },
  { action: 'right', label: 'Right', defaults: '→' },
  { action: 'select', label: 'OK', defaults: 'Enter' },
  { action: 'back', label: 'Back', defaults: 'Esc, Backspace' },
  { action: 'menu', label: 'Menu', defaults: 'Menu key, F10' },
];

const keyName = (k: string) => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k);

// Windows-wide shortcut names (Electron accelerators) for a key press.
const ACCEL_KEYS: Record<string, string> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc', ' ': 'Space',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete',
  MediaPlayPause: 'MediaPlayPause', MediaStop: 'MediaStop', MediaTrackNext: 'MediaNextTrack', MediaTrackPrevious: 'MediaPreviousTrack',
};
function accelerator(e: KeyboardEvent): string | null {
  let key = ACCEL_KEYS[e.key] ?? (/^F([1-9]|1\d|2[0-4])$/.test(e.key) ? e.key : null);
  if (!key && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  if (!key && /^Digit\d$/.test(e.code)) key = e.code.slice(5);
  if (!key) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean) as string[];
  // A plain letter or number would stop it typing anywhere in Windows.
  if (!mods.length && /^[A-Z0-9]$|^Space$|^Up$|^Down$|^Left$|^Right$|^Esc$/.test(key)) return null;
  return [...mods, key].join('+');
}

export function RemoteSetup({ config, homeKeyWorks, onKeys, onHomeKey, onClose }: {
  config: Config;
  homeKeyWorks: boolean;
  onKeys: (keys: Config['keys']) => void;
  onHomeKey: (accel: string) => void;
  onClose: () => void;
}) {
  const [learning, setLearning] = useState<TvKey | 'home' | null>(null);
  const [note, setNote] = useState('');

  useTvKeys((k) => {
    if (k === 'back' && !learning) {
      onClose();
      return true;
    }
  });
  useEffect(() => () => setKeyCapture(null), []);

  function learn(action: TvKey | 'home') {
    setNote('');
    setLearning(action);
    if (action === 'home') bridge.pauseHomeKey();
    // Wait for this OK press to finish, then take the next key.
    setTimeout(() => {
      setKeyCapture(async (e) => {
        setLearning(null);
        if (action === 'home') {
          const accel = accelerator(e);
          if (!accel) {
            await bridge.setHomeKey(config.homeKey);
            setNote("That button can't be the Home button, because it would stop that key working in other apps. In FLIRC, set Home to Ctrl+Shift+H.");
            return;
          }
          const ok = await bridge.setHomeKey(accel);
          if (ok) onHomeKey(accel);
          setNote(ok ? `Home is now ${accel}.` : `Windows wouldn't let the launcher use ${accel} (another app may have it). Try another button.`);
          return;
        }
        const keys = Object.fromEntries(Object.entries(config.keys).filter(([k]) => k !== e.key));
        onKeys({ ...keys, [e.key]: action });
        setNote(`${ACTIONS.find((a) => a.action === action)?.label} is now also ${keyName(e.key)}.`);
      });
    }, 300);
  }

  const learned = (action: TvKey) => Object.entries(config.keys).filter(([, a]) => a === action).map(([k]) => keyName(k));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Remote buttons</h1>
      </div>
      <div className="page-body remote-body">
        <div className="remote-list list-scroll">
          {ACTIONS.map((a, i) => (
            <button key={a.action} data-tv="" {...(i === 0 ? { 'data-tv-first': '' } : {})} className="row" onClick={() => learn(a.action)}>
              <span>{a.label}</span>
              <span className="row-value">{[a.defaults, ...learned(a.action)].join(', ')}</span>
            </button>
          ))}
          <button data-tv="" className="row" onClick={() => learn('home')}>
            <span>Home <span className="muted small">works in every app</span></span>
            <span className="row-value">{config.homeKey}{homeKeyWorks ? '' : ' · not working'}</span>
          </button>
          <button data-tv="" className="row action" onClick={() => { onKeys({}); setNote('Learned buttons cleared.'); }}>Forget learned buttons</button>
          {note && <div className="message">{note}</div>}
        </div>
        <div className="remote-help">
          <h2>Setting up a FLIRC receiver</h2>
          <p className="muted">FLIRC turns your remote's buttons into keyboard keys. In the FLIRC app on any computer, choose the <b>Full keyboard</b> controller and teach it these:</p>
          <table>
            <tbody>
              <tr><td>Arrows</td><td>↑ ↓ ← →</td></tr>
              <tr><td>OK</td><td>Enter</td></tr>
              <tr><td>Back</td><td>Esc</td></tr>
              <tr><td>Menu</td><td>F10</td></tr>
              <tr><td>Home</td><td>{config.homeKey}</td></tr>
              <tr><td>Play / Pause</td><td>Space</td></tr>
            </tbody>
          </table>
          <p className="muted">Already set up differently? Select a button on the left and press it on the remote to teach the launcher instead.</p>
        </div>
      </div>
      {learning && (
        <Overlay onClose={() => {}}>
          <div className="learn">
            <div className="learn-title">Press the {learning === 'home' ? 'Home' : ACTIONS.find((a) => a.action === learning)?.label} button on your remote</div>
            <div className="muted">Or a key on the keyboard.</div>
            <button
              className="menu-item cancel"
              onClick={() => {
                setKeyCapture(null);
                if (learning === 'home') bridge.setHomeKey(config.homeKey);
                setLearning(null);
              }}
            >
              Cancel
            </button>
          </div>
        </Overlay>
      )}
      <div className="footer-hint muted">OK Teach a button · Back Done</div>
    </div>
  );
}
