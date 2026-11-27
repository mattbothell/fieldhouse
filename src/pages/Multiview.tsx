import { useEffect, useRef, useState } from 'react';
import { ScoreBar } from '../components/EventCard';
import { Player } from '../components/Player';
import { Thumb } from '../components/Thumb';
import { hasScore, statusLine } from '../format';
import {
  addToMultiview,
  inMultiview,
  removeFromMultiview,
  setMultiviewAudio,
  setMultiviewLayout,
  updateMultiviewTile,
  useMultiview,
  useScoresShown,
  useStreamPrefs,
  type MultiviewLayout,
  type MultiviewTile,
} from '../prefs';
import { dayFromToday, eventKey, fetchDay, findEvent } from '../schedule';
import { findStreams, fromChannel, type PlayableStream, type SourceGroup } from '../sources';
import { channelsOf, listPlaylists, searchChannels, type Channel } from '../sources/playlists';
import { useStreamChoice } from '../sources/useStreamChoice';
import type { SportEvent } from '../types';

const LAYOUTS: { key: MultiviewLayout; label: string; slots: number; cells: [number, number, number, number][] }[] = [
  { key: 'one', label: 'One game', slots: 1, cells: [[0, 0, 26, 18]] },
  { key: 'two', label: 'Two side by side', slots: 2, cells: [[0, 0, 12, 18], [14, 0, 12, 18]] },
  { key: 'grid', label: 'Four in a grid', slots: 4, cells: [[0, 0, 12, 8], [14, 0, 12, 8], [0, 10, 12, 8], [14, 10, 12, 8]] },
  { key: 'focus', label: 'One large, three small', slots: 4, cells: [[0, 0, 18, 18], [20, 0, 6, 5], [20, 6.5, 6, 5], [20, 13, 6, 5]] },
];

const REFRESH_MS = 60_000;

function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** One playing game. For schedule events it finds streams itself and starts the first one. */
function Tile({ tile, audio, refresh }: { tile: MultiviewTile; audio: boolean; refresh: number }) {
  const scores = useScoresShown();
  const box = useRef<HTMLDivElement>(null);
  const [ev, setEv] = useState<SportEvent | null>(null);
  const [groups, setGroups] = useState<SourceGroup[]>([]);

  useEffect(() => {
    if (!tile.event) return;
    const [league, id] = tile.event.split(':');
    let alive = true;
    findEvent(league, id).then((e) => alive && setEv(e ?? null));
    return () => {
      alive = false;
    };
  }, [tile.event, refresh]);

  // Look for streams once per event, not on every score refresh.
  const evKey = ev ? eventKey(ev) : '';
  useEffect(() => (ev ? findStreams(ev, setGroups) : undefined), [evKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const streams = groups.flatMap((g) => g.streams.filter((s) => s.url));
  const searching = !!tile.event && (!ev || groups.length === 0 || groups.some((g) => g.status === 'loading'));
  const { switchWhenBuffering } = useStreamPrefs();
  // Games always pick their own stream here; a channel added directly has just the one.
  const choice = useStreamChoice({
    initial: tile.stream,
    candidates: streams,
    searching,
    autoSelect: !!tile.event,
    switchWhenBuffering,
    onKeep: (stream) => stream.url !== tile.stream?.url && updateMultiviewTile(tile.id, { stream }),
  });
  const playing = choice.current;

  const pick = (url: string) => {
    const stream = streams.find((s) => s.url === url);
    if (stream) choice.choose(stream);
  };
  // Keep the playing stream in the menu even if the source no longer lists it.
  const options: PlayableStream[] = playing && !streams.some((s) => s.url === playing.url) ? [playing, ...streams] : streams;

  return (
    <div ref={box} className={audio ? 'mv-tile listening' : 'mv-tile'}>
      {playing?.url ? (
        <Player src={playing.url} title={tile.title} headers={playing.headers} forceRelay={playing.forceRelay} muted={!audio} compact onEvent={choice.onEvent} startTimeoutMs={choice.startTimeoutMs} />
      ) : (
        <div className="mv-waiting">
          {ev && <div className="mv-waiting-thumb"><Thumb ev={ev} /></div>}
          <span className="muted">
            {choice.note || (searching ? 'Looking for a stream…' : 'No stream found for this game. Add a source that carries it.')}
          </span>
        </div>
      )}

      <div className="mv-top">
        <span className="mv-title">
          {ev?.state === 'in' && <span className="live-badge static">LIVE</span>}
          <span className="truncate">{tile.title}</span>
        </span>
        <span className="row-tight">
          <button className="mv-icon" aria-label="Full screen" title="Full screen" onClick={() => box.current?.requestFullscreen?.()}>
            <Icon d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </button>
          <button className="mv-icon" aria-label="Remove from multi-view" title="Remove" onClick={() => removeFromMultiview(tile.id)}>
            <Icon d="M6 6l12 12M18 6L6 18" />
          </button>
        </span>
      </div>

      <div className="mv-bottom">
        <span className="row-tight">
          <button className={audio ? 'mv-sound on' : 'mv-sound'} aria-pressed={audio} onClick={() => setMultiviewAudio(tile.id)}>
            <Icon d={audio ? 'M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12' : 'M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6'} />
            {audio ? 'Sound on' : 'Muted'}
          </button>
          {options.length > 1 && (
            <select className="select mv-select" aria-label="Stream" value={playing?.url ?? ''} onChange={(e) => pick(e.target.value)}>
              {options.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
            </select>
          )}
        </span>
        {ev && ev.state !== 'pre' && (scores && hasScore(ev) ? <ScoreBar ev={ev} /> : <span className="mv-status">{statusLine(ev, scores)}</span>)}
      </div>
    </div>
  );
}

/** An empty slot: pick one of today's games or one of your channels. */
function AddTile() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);

  useEffect(() => {
    if (!open) return;
    fetchDay(dayFromToday(0)).then(
      (groups) => setEvents(groups.flatMap((g) => g.events).filter((e) => e.state !== 'post').sort((a, b) => Number(b.state === 'in') - Number(a.state === 'in'))),
      () => setEvents([]),
    );
    Promise.allSettled(listPlaylists().filter((p) => p.enabled).map(channelsOf)).then((rs) =>
      setChannels(rs.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))),
    );
  }, [open]);

  if (!open) {
    return (
      <button className="mv-tile mv-empty" onClick={() => setOpen(true)}>
        <span className="mv-plus"><Icon d="M12 5v14M5 12h14" size={22} /></span>
        <span className="source-name">Add a game</span>
        <span className="muted small">Pick from today's games or your channels</span>
      </button>
    );
  }

  const q = query.trim().toLowerCase();
  const games = events.filter((e) => !inMultiview(eventKey(e))).filter((e) => !q ||e.title.toLowerCase().includes(q) || e.league.name.toLowerCase().includes(q)).slice(0, 30);
  const chans = q ? searchChannels(channels, q, 20) : [];

  return (
    <div className="mv-tile mv-picker">
      <div className="row">
        <input className="input" autoFocus placeholder="Search games and channels" aria-label="Search games and channels" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn-outline" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <div className="mv-picker-list">
        {games.map((e) => (
          <button key={eventKey(e)} className="mini" onClick={() => addToMultiview({ title: e.title, event: eventKey(e) })}>
            <span className="mini-thumb"><Thumb ev={e} /></span>
            <span className="stack-xs"><span className="source-name">{e.title}</span><span className="muted small">{e.league.name} · {e.state === 'in' ? 'Live' : statusLine(e)}</span></span>
          </button>
        ))}
        {chans.map((c, i) => (
          <button key={`ch${i}`} className="source" onClick={() => addToMultiview({ title: c.name, stream: fromChannel(c) })}>
            <span className="source-text"><span className="source-name">{c.name}</span><span className="muted small">Channel · {c.group || c.playlist}</span></span>
          </button>
        ))}
        {games.length === 0 && chans.length === 0 && <p className="muted small">{q ? 'Nothing matches.' : 'Loading today’s games…'}</p>}
        {!q && channels.length > 0 && <p className="muted small">Type to search your {channels.length} channels too.</p>}
      </div>
    </div>
  );
}

export function Multiview() {
  const mv = useMultiview();
  const [refresh, setRefresh] = useState(0);
  const layout = LAYOUTS.find((l) => l.key === mv.layout) ?? LAYOUTS[2];
  const shown = mv.tiles.slice(0, layout.slots);
  const hidden = mv.tiles.length - shown.length;
  const audio = mv.audio ?? mv.tiles[0]?.id;

  // Keep scores and live badges current.
  useEffect(() => {
    const timer = setInterval(() => fetchDay(dayFromToday(0), { fresh: true }).then(() => setRefresh((r) => r + 1), () => undefined), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <main className="mv-page">
      <div className="mv-head">
        <div className="row-tight gap">
          <a href="#/" className="square" aria-label="Back to schedule">
            <Icon d="M15 5l-7 7 7 7" size={20} />
          </a>
          <h1 className="watch-title">Multi-view</h1>
          <span className="muted small">
            {mv.tiles.length === 0 ? 'Add games with the + on any game, or below' : `${shown.length} of ${layout.slots} · sound follows the outlined game`}
            {hidden > 0 && ` · ${hidden} more hidden by this layout`}
          </span>
        </div>
        <div className="row-tight">
          <span className="muted small">Layout</span>
          {LAYOUTS.map((l) => (
            <button key={l.key} className={l.key === layout.key ? 'mv-layout on' : 'mv-layout'} aria-label={l.label} title={l.label} aria-pressed={l.key === layout.key} onClick={() => setMultiviewLayout(l.key)}>
              <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden="true">
                {l.cells.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="1.5" fill="currentColor" />)}
              </svg>
            </button>
          ))}
        </div>
      </div>

      <div className={`mv-grid ${layout.key}`}>
        {Array.from({ length: layout.slots }, (_, i) =>
          shown[i] ? <Tile key={shown[i].id} tile={shown[i]} audio={shown[i].id === audio} refresh={refresh} /> : <AddTile key={`add${i}`} />,
        )}
      </div>
    </main>
  );
}
