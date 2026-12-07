// The launcher's screens: home (grid or carousel), Add apps, Remote buttons, and the Menu.
import { useEffect, useState } from 'react';
import { AddApps } from './AddApps';
import { bridge, type Config, type State, type Tile } from './bridge';
import { focusEl, pressKey, setCustomKeys, useTvKeys } from './focus';
import { ADD_ID, CarouselHome, GridHome, type HomeProps } from './Home';
import { MainMenu, RemoteSetup } from './Settings';
import { Menu, Spinner } from './widgets';

type Screen = 'home' | 'add' | 'remote';

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [screen, setScreen] = useState<Screen>('home');
  const [menu, setMenu] = useState(false);
  const [options, setOptions] = useState<Tile | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [opening, setOpening] = useState<Tile | null>(null);
  const [pointer, setPointer] = useState(false);

  useEffect(() => {
    bridge.state().then((s) => {
      setCustomKeys(s.config.keys);
      setState(s);
      // A new launcher starts on Add apps.
      if (!s.config.tiles.length) setScreen('add');
    });
    const offs = [
      bridge.onHome(() => {
        setOpening(null);
        setMenu(false);
        setOptions(null);
        setMoving(null);
        setScreen('home');
      }),
      bridge.onLaunched(() => setOpening(null)),
      bridge.onKey((k) => pressKey(k)),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  // With a mouse or keyboard plugged in: an Exit button appears when the mouse moves,
  // and Ctrl+Shift+Q leaves to the desktop from anywhere in the launcher.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const move = () => {
      setPointer(true);
      clearTimeout(t);
      t = setTimeout(() => setPointer(false), 3000);
    };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyQ') bridge.power('quit');
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('keydown', key);
    };
  }, []);

  const config = state?.config;
  const tiles = config?.tiles ?? [];

  async function save(patch: Partial<Config>) {
    const next = await bridge.save(patch);
    setState((s) => (s ? { ...s, config: next } : s));
  }
  const setTiles = (t: Tile[]) => {
    setState((s) => (s ? { ...s, config: { ...s.config, tiles: t } } : s));
    save({ tiles: t });
  };

  async function open(tile: Tile) {
    if (tile.id === ADD_ID) return setScreen('add');
    setOpening(tile);
    const res = await bridge.launch(tile).catch(() => ({ ok: false }));
    if (!res.ok) setOpening(null);
  }

  // Move mode: the arrows carry the tile through the list; OK or Back puts it down.
  const columns = config?.view === 'grid' ? 5 : 1;
  useTvKeys((k) => {
    const i = tiles.findIndex((t) => t.id === moving);
    if (i < 0) return;
    if (k === 'select' || k === 'back' || k === 'menu') {
      setMoving(null);
      return true;
    }
    const step = { left: -1, right: 1, up: -columns, down: columns }[k as string];
    if (step === undefined) return true;
    const j = Math.min(tiles.length - 1, Math.max(0, i + step));
    if (j !== i) {
      const next = [...tiles];
      next.splice(j, 0, next.splice(i, 1)[0]);
      setTiles(next);
    }
    return true;
  }, !!moving);

  // After a move, keep focus on the tile being moved.
  useEffect(() => {
    if (moving) focusEl(document.querySelector<HTMLElement>(`[data-id="${CSS.escape(moving)}"]`) ?? document.querySelector<HTMLElement>('.card.center'));
  }, [tiles, moving]);

  // The Menu button opens the Menu from home.
  useTvKeys((k) => {
    if (k === 'menu' && screen === 'home' && !moving) {
      setMenu(true);
      return true;
    }
  }, screen === 'home' && !menu && !options);

  if (!state || !config) return <Spinner />;

  const focused = tiles.find((t) => t.id === focusId) ?? null;
  const homeProps: HomeProps = { tiles, focusId, moving, setFocusId, onOpen: open, onOptions: setOptions };

  return (
    <div className={pointer ? 'app pointer' : 'app'}>
      <Clock />
      {screen === 'home' && (config.view === 'grid' ? <GridHome {...homeProps} /> : <CarouselHome {...homeProps} />)}
      {screen === 'home' && !moving && (
        <div className="footer-hint muted">
          <span><b>OK</b> Open</span>
          <span><b>Hold OK</b> Move or remove</span>
          <span><b>Menu</b> Switch view · Add apps · Exit</span>
        </div>
      )}
      {moving && <div className="footer-hint muted"><span><b>Arrows</b> Move</span><span><b>OK</b> Done</span></div>}
      {screen === 'add' && <AddApps tiles={tiles} setTiles={setTiles} onClose={() => setScreen('home')} />}
      {screen === 'remote' && (
        <RemoteSetup
          config={config}
          homeKeyWorks={state.homeKeyWorks}
          onKeys={(keys) => {
            setCustomKeys(keys);
            save({ keys });
          }}
          onHomeKey={(homeKey) => setState((s) => (s ? { ...s, homeKeyWorks: true, config: { ...s.config, homeKey } } : s))}
          onClose={() => setScreen('home')}
        />
      )}

      {menu && (
        <MainMenu
          view={config.view}
          autostart={state.autostart}
          onView={(view) => {
            save({ view });
            setMenu(false);
          }}
          onAdd={() => {
            setMenu(false);
            setScreen('add');
          }}
          onRearrange={focused ? () => { setMenu(false); setOptions(focused); } : null}
          onRemote={() => {
            setMenu(false);
            setScreen('remote');
          }}
          onAutostart={async (on) => {
            const now = await bridge.setAutostart(on);
            setState((s) => (s ? { ...s, autostart: now } : s));
          }}
          onClose={() => setMenu(false)}
        />
      )}
      {options && (
        <Menu
          title={options.name}
          onClose={() => setOptions(null)}
          options={[
            { label: 'Move', onSelect: () => setMoving(options.id) },
            { label: 'Remove from home screen', danger: true, onSelect: () => setTiles(tiles.filter((t) => t.id !== options.id)) },
          ]}
        />
      )}
      {opening && (
        <div className="opening">
          <div className="opening-tile" style={{ background: opening.color || '#2A2520' }}>
            {opening.icon ? <img src={opening.icon} alt="" /> : <span>{opening.name}</span>}
          </div>
          <div>Opening {opening.name}…</div>
          <div className="muted small">Press Home on the remote to come back here.</div>
        </div>
      )}
      <button className="exit-button" onClick={() => bridge.power('quit')} tabIndex={-1}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        Exit to desktop
      </button>
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(t);
  }, []);
  return <div className="clock">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>;
}
