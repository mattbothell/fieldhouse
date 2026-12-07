// The two home screens: a grid of apps under a top shelf (like the Apple TV), and a
// carousel with one big card at a time.
import { useEffect, useState } from 'react';
import { bridge, type Game, type Tile } from './bridge';
import { focusEl, onHold, useTvKeys } from './focus';

export const ADD_ID = '__add';
const isFieldhouse = (t?: Tile) => !!t && /fieldhouse/i.test(t.name);

/** What a tile shows: the app's icon on its colour, or its name when there's no icon. */
export function TileArt({ tile, big }: { tile: Tile; big?: boolean }) {
  if (tile.id === ADD_ID) return <span className="tile-plus">+</span>;
  return (
    <>
      {tile.icon ? <img className="tile-icon" src={tile.icon} alt="" draggable={false} /> : <span className={big ? 'tile-name big' : 'tile-name'}>{tile.name}</span>}
      {tile.kind === 'web' && <span className="web-badge">WEB</span>}
    </>
  );
}

export function tileStyle(tile: Tile) {
  if (tile.id === ADD_ID) return undefined;
  return { background: tile.color || '#2A2520' };
}

export function describe(tile?: Tile): string {
  if (!tile) return '';
  if (tile.id === ADD_ID) return 'Installed apps or websites';
  if (tile.kind === 'web') {
    try {
      const u = new URL(tile.url!);
      return /^https?:$/.test(u.protocol) ? `Website · ${u.hostname.replace(/^www\./, '')}` : 'Link';
    } catch {
      return 'Website';
    }
  }
  return 'Windows app';
}

export type HomeProps = {
  tiles: Tile[];
  focusId: string | null;
  moving: string | null;
  setFocusId: (id: string) => void;
  onOpen: (tile: Tile) => void;
  onOptions: (tile: Tile) => void;
};

const ADD_TILE: Tile = { id: ADD_ID, kind: 'app', name: 'Add app' };

/** Fieldhouse's live and upcoming games, refreshed every two minutes while it's on screen. */
function useGames(on: boolean): Game[] | null {
  const [games, setGames] = useState<Game[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const load = () => bridge.games().then((g) => alive && setGames(g));
    load();
    const t = setInterval(load, 120000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [on]);
  return games;
}

function Shelf({ tile }: { tile?: Tile }) {
  const games = useGames(isFieldhouse(tile));
  return (
    <div className="shelf">
      <div className="shelf-head">
        <h1>{tile?.name ?? 'Home'}</h1>
        <span className="muted">{isFieldhouse(tile) && games ? (games.some((g) => g.live) ? `Live now · ${games.filter((g) => g.live).length} games` : 'Coming up') : describe(tile)}</span>
      </div>
      {isFieldhouse(tile) && games?.length ? (
        <div className="shelf-row">
          {games.slice(0, 5).map((g) => (
            <div key={g.id} className="game" style={{ background: `linear-gradient(120deg, ${g.colors[0]} 50%, ${g.colors[1]} 50%)` }}>
              {g.live && <span className="live">LIVE</span>}
              <div className="game-text">
                <div className="game-title">{g.title}</div>
                <div className="game-status">{g.league} · {g.status}</div>
              </div>
            </div>
          ))}
        </div>
      ) : tile && tile.id !== ADD_ID ? (
        <div className="shelf-row">
          <div className="shelf-hero" style={tileStyle(tile)}>
            <TileArt tile={tile} big />
          </div>
          <div className="shelf-hint muted">Press OK to open {tile.name}. Hold OK to move or remove it.</div>
        </div>
      ) : (
        <div className="shelf-row">
          <div className="shelf-hint muted">Add the apps on this PC and your favourite streaming websites to the home screen.</div>
        </div>
      )}
    </div>
  );
}

function TileButton({ tile, focused, moving, props }: { tile: Tile; focused: boolean; moving: boolean; props: HomeProps }) {
  return (
    <div className={`tile-cell${moving ? ' moving' : ''}`}>
      <button
        data-tv=""
        data-id={tile.id}
        className={tile.id === ADD_ID ? 'tile add' : 'tile'}
        style={tileStyle(tile)}
        aria-label={tile.name}
        onFocus={() => props.setFocusId(tile.id)}
        onClick={() => (tile.id === ADD_ID ? props.onOpen(tile) : !props.moving && props.onOpen(tile))}
        {...(tile.id === ADD_ID ? {} : onHold(() => props.onOptions(tile)))}
      >
        <TileArt tile={tile} />
      </button>
      <div className="tile-label" style={{ opacity: focused ? 1 : 0 }}>{tile.name}</div>
    </div>
  );
}

export function GridHome(props: HomeProps) {
  const all = props.moving ? props.tiles : [...props.tiles, ADD_TILE];
  const focused = all.find((t) => t.id === props.focusId) ?? all[0];
  // Coming home: focus the app that was focused last, else the first one.
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`.grid [data-id="${CSS.escape(props.focusId ?? '')}"]`) ?? document.querySelector<HTMLElement>('.grid .tile');
    focusEl(el);
  }, []);
  return (
    <div className="home grid-home">
      <Shelf tile={focused} />
      <div className="grid">
        {all.map((t) => (
          <TileButton key={t.id} tile={t} focused={t.id === focused?.id} moving={t.id === props.moving} props={props} />
        ))}
      </div>
    </div>
  );
}

export function CarouselHome(props: HomeProps) {
  const all = props.moving ? props.tiles : [...props.tiles, ADD_TILE];
  const n = all.length;
  const index = Math.max(0, all.findIndex((t) => t.id === props.focusId));
  const go = (i: number) => props.setFocusId(all[(i + n) % n].id);
  // The carousel moves itself; only the middle card takes focus.
  useTvKeys((k) => {
    // Not while the Menu or another overlay is open over it.
    if (props.moving || document.querySelector('[data-tv-layer]')) return;
    if (k === 'left') go(index - 1);
    else if (k === 'right') go(index + 1);
    else if (k === 'up' || k === 'down') return true;
    else return;
    return true;
  });
  useEffect(() => {
    focusEl(document.querySelector<HTMLElement>('.carousel .card.center'));
  }, [index, n]);
  const cur = all[index];
  const offsets = n >= 5 ? [-2, -1, 0, 1, 2] : n >= 3 ? [-1, 0, 1] : [0];
  return (
    <div className="home carousel-home">
      <div className="carousel-glow" style={{ background: cur?.color || '#2A2520' }} />
      <div className="carousel">
        {offsets.map((off) => {
          const t = all[(index + off + n) % n];
          const center = off === 0;
          return (
            <button
              key={`${off}`}
              data-tv={center ? '' : undefined}
              tabIndex={center ? 0 : -1}
              className={`card d${Math.abs(off)}${center ? ' center' : ''}${center && props.moving ? ' moving' : ''}${t.id === ADD_ID ? ' add' : ''}`}
              style={tileStyle(t)}
              aria-label={t.name}
              onClick={() => (center ? !props.moving && props.onOpen(t) : go(index + off))}
              {...(center && t.id !== ADD_ID ? onHold(() => props.onOptions(t)) : {})}
            >
              <TileArt tile={t} big={center} />
            </button>
          );
        })}
      </div>
      <div className="carousel-text">
        <div className="carousel-name">{cur?.name}</div>
        <div className="muted">{describe(cur)}</div>
        <div className="carousel-ok">{props.moving ? '◀ ▶ Move · OK Done' : '▶ Press OK to open'}</div>
      </div>
      <div className="dots">
        {all.map((t, i) => (
          <span key={t.id} className={i === index ? 'dot on' : 'dot'} />
        ))}
      </div>
    </div>
  );
}
