// Full-screen playback, like the Apple TV app: the picture alone until a button is
// pressed; then the title, score and transport bar; Down opens the info panel with
// Swap game, Sources, Stats and Roster.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Player } from '../components/Player';
import { Thumb } from '../components/Thumb';
import { skipVideo } from '../components/SkipButtons';
import { hasScore } from '../format';
import { fetchGameStats, fetchRoster, type GameStats, type RosterGroup } from '../gameinfo';
import { lastStream, rememberStream, useScoresShown, useStreamPrefs } from '../prefs';
import { dayFromToday, eventKey, fetchDay, findEvent } from '../schedule';
import { findStreams, type PlayableStream, type SourceGroup } from '../sources';
import { listPlaylists } from '../sources/playlists';
import { useStreamChoice } from '../sources/useStreamChoice';
import { dropFinished, rememberGame, useSwapGames } from '../swap';
import type { SportEvent, Team } from '../types';
import { useLayerFocus, useTvKeys } from './focus';
import { orderByQuality, QUALITY_OPTIONS, qualityHint, qualityLabel, useQuality } from './quality';
import { Spinner } from './widgets';

const CONTROLS_MS = 5000;
const SCORE_REFRESH_MS = 20000;

interface Panel {
  key: string;
  label: string;
  render: () => ReactNode;
}

interface ViewProps {
  stream: PlayableStream | null;
  title: string;
  /** Games: kept current for the score box. */
  event?: SportEvent;
  /** Shown in the middle while there's no stream to play. */
  waiting?: ReactNode;
  onEvent?: (e: 'playing' | 'failed' | 'struggling') => void;
  startTimeoutMs?: number;
  panels: Panel[];
  onExit: () => void;
  onNextGame?: (step: 1 | -1) => void;
}

function TeamTag({ team }: { team?: Team }) {
  return (
    <span className="tv-team-tag">
      <i style={{ background: team?.accent ?? '#9AA4B2' }} />
      {team?.abbr}
    </span>
  );
}

function ScoreBug({ ev }: { ev: SportEvent }) {
  const scores = useScoresShown();
  if (!scores || !hasScore(ev)) return null;
  return (
    <div className="tv-scorebug">
      <span className="muted">{ev.away!.abbr}</span>
      <b>{ev.away!.score}</b>
      <span className="tv-scorebug-clock">{ev.state === 'post' ? 'Final' : ev.clock}</span>
      <b>{ev.home!.score}</b>
      <span className="muted">{ev.home!.abbr}</span>
    </div>
  );
}

/** The info panel: a row of tabs over a dark, see-through card. Moving onto a tab opens it. */
function InfoPanel({ panels, onClose }: { panels: Panel[]; onClose: () => void }) {
  const ref = useLayerFocus<HTMLDivElement>();
  const [tab, setTab] = useState(panels.find((p) => p.key === 'sources') ? 'sources' : panels[0]?.key);
  useTvKeys((k) => {
    if (k === 'back') {
      onClose();
      return true;
    }
    // Up from the tabs closes the panel, like swiping up on the Apple TV.
    if (k === 'up' && (document.activeElement as HTMLElement | null)?.classList.contains('tv-panel-tab')) {
      onClose();
      return true;
    }
  });
  const current = panels.find((p) => p.key === tab) ?? panels[0];
  return (
    <div ref={ref} className="tv-panel" data-tv-layer="">
      <div className="tv-panel-tabs">
        {panels.map((p) => (
          <button key={p.key} data-tv="" {...(p.key === tab ? { 'data-tv-first': '' } : {})} className={p.key === tab ? 'tv-panel-tab on' : 'tv-panel-tab'} onFocus={() => setTab(p.key)} onClick={() => setTab(p.key)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="tv-panel-card">{current?.render()}</div>
    </div>
  );
}

function PlayerView({ stream, title, event, waiting, onEvent, startTimeoutMs, panels, onExit, onNextGame }: ViewProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [controls, setControls] = useState(true);
  const [panel, setPanel] = useState(false);
  const [paused, setPaused] = useState(false);
  const [time, setTime] = useState({ now: 0, end: 0, live: true });
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();

  const video = () => boxRef.current?.querySelector('video') ?? null;
  const show = () => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), CONTROLS_MS);
  };
  useEffect(() => {
    show();
    return () => clearTimeout(hideTimer.current);
  }, []);
  // Controls stay up while paused or while the panel is open.
  useEffect(() => {
    if (paused || panel) clearTimeout(hideTimer.current);
    else if (controls) show();
  }, [paused, panel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const timer = setInterval(() => {
      const v = video();
      if (!v) return;
      setPaused(v.paused);
      const live = !Number.isFinite(v.duration);
      setTime({ now: v.currentTime, end: live ? 0 : v.duration, live });
    }, 500);
    return () => clearInterval(timer);
  }, []);

  const toggle = () => {
    const v = video();
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
    show();
  };

  useTvKeys((k) => {
    if (panel) {
      if (k === 'playpause') toggle();
      return k === 'playpause';
    }
    switch (k) {
      case 'back':
        if (controls) setControls(false);
        else onExit();
        break;
      case 'stop':
        onExit();
        break;
      case 'down':
        if (panels.length) setPanel(true);
        break;
      case 'select':
        if (controls) toggle();
        else show();
        break;
      case 'up':
        show();
        break;
      case 'left':
      case 'right': {
        const v = video();
        if (v) skipVideo(v, k === 'left' ? -10 : 10);
        show();
        break;
      }
      case 'playpause':
        toggle();
        break;
      case 'play':
        void video()?.play().catch(() => undefined);
        show();
        break;
      case 'pause':
        video()?.pause();
        show();
        break;
      case 'next':
      case 'prev':
        onNextGame?.(k === 'next' ? 1 : -1);
        break;
      default:
        return false;
    }
    return true;
  });

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const up = controls || panel || paused;

  return (
    <div ref={boxRef} className={up ? 'tv-player up' : 'tv-player'} onMouseMove={show}>
      {stream?.url ? (
        <Player compact exclusive src={stream.url} title={title} headers={stream.headers} forceRelay={stream.forceRelay} onEvent={onEvent} startTimeoutMs={startTimeoutMs} />
      ) : (
        <div className="tv-player-waiting">{waiting}</div>
      )}
      {!panel && <div className="tv-player-top">{event && <ScoreBug ev={event} />}</div>}
      {!panel && (
        <div className="tv-player-bottom">
          <div className="tv-player-title">{title}</div>
          <div className="tv-transport">
            <span className="tv-transport-icon">{paused ? '❚❚' : '▶'}</span>
            {time.live ? (
              <span className="tv-live-pill">LIVE</span>
            ) : (
              <>
                <span>{fmt(time.now)}</span>
                <div className="tv-progress"><i style={{ width: `${time.end ? (time.now / time.end) * 100 : 0}%` }} /></div>
                <span>{fmt(time.end)}</span>
              </>
            )}
          </div>
          {panels.length > 0 && <div className="tv-player-hint">▾ {panels.map((p) => p.label).join(' · ')}</div>}
        </div>
      )}
      {panel && <InfoPanel panels={panels} onClose={() => { setPanel(false); show(); }} />}
    </div>
  );
}

// --- info panel tabs ------------------------------------------------------------

function SourcesTab({ streams, current, note, onChoose }: { streams: PlayableStream[]; current: PlayableStream | null; note: string; onChoose: (s: PlayableStream) => void }) {
  const quality = useQuality();
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setHeight(document.querySelector<HTMLVideoElement>('.tv-player video')?.videoHeight ?? 0), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="tv-tab">
      <div className="tv-tab-line">
        {height > 0 && <b>Playing in {qualityLabel(height)}</b>}
        <span className="muted">Quality: {QUALITY_OPTIONS.find((o) => o.value === quality)?.label ?? 'Auto'} · change it in Settings</span>
      </div>
      {note && <div className="tv-tab-line">{note}</div>}
      <div className="tv-tab-shelf">
        {streams.map((s, i) => {
          const on = s.url === current?.url;
          const q = qualityHint(s);
          return (
            <button key={`${s.url}${i}`} data-tv="" className="tv-source" onClick={() => onChoose(s)}>
              <span className={on ? 'tv-source-kicker on' : 'tv-source-kicker'}>{on ? '● NOW PLAYING' : `SOURCE ${i + 1}`}</span>
              <span className="tv-source-name">{s.label}</span>
              <span className="muted small">{[q && qualityLabel(q), s.detail].filter(Boolean).join(' · ')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StatsTab({ ev }: { ev: SportEvent }) {
  const scores = useScoresShown();
  const [revealed, setRevealed] = useState(false);
  const [stats, setStats] = useState<GameStats | null | undefined>(undefined);
  useEffect(() => {
    fetchGameStats(ev).then(setStats, () => setStats(null));
  }, [ev]);
  if (!scores && !revealed) {
    return (
      <div className="tv-tab">
        <div className="tv-tab-line">Stats are hidden because scores are off.</div>
        <button data-tv="" className="tv-pill" onClick={() => setRevealed(true)}>Show stats for this game</button>
      </div>
    );
  }
  if (stats === undefined) return <Spinner />;
  if (!stats || (!stats.lines.length && !stats.teamStats.length)) return <div className="tv-tab muted">No stats for this game yet.</div>;
  return (
    <div className="tv-tab-shelf top">
      {stats.lines.length > 0 && (
        <div data-tv="" tabIndex={0} className="tv-stat-block">
          <table className="tv-table">
            <thead><tr><th />{stats.periodLabels.map((p) => <th key={p}>{p}</th>)}<th>T</th></tr></thead>
            <tbody>
              {stats.lines.map((l) => (
                <tr key={l.team.id}><td><TeamTag team={l.team} /></td>{l.periods.map((p, i) => <td key={i}>{p}</td>)}<td><b>{l.total}</b></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {stats.teamStats.length > 0 && (
        <div data-tv="" tabIndex={0} className="tv-stat-block">
          <table className="tv-table compare">
            <thead><tr><th><TeamTag team={ev.away} /></th><th className="muted">Team stats</th><th><TeamTag team={ev.home} /></th></tr></thead>
            <tbody>
              {stats.teamStats.map((s) => (
                <tr key={s.label}><td><b>{s.away}</b></td><td className="muted">{s.label}</td><td><b>{s.home}</b></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {stats.leaders.length > 0 && (
        <div data-tv="" tabIndex={0} className="tv-stat-block leaders">
          {stats.leaders.slice(0, 4).map((l) => (
            <div key={l.category} className="tv-leader">
              <span className="muted small">{l.category}</span>
              <span><TeamTag team={ev.away} /> {l.away ? `${l.away.athlete.name} · ${l.away.line}` : '—'}</span>
              <span><TeamTag team={ev.home} /> {l.home ? `${l.home.athlete.name} · ${l.home.line}` : '—'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RosterTab({ ev }: { ev: SportEvent }) {
  const [side, setSide] = useState<'away' | 'home'>('away');
  const [groups, setGroups] = useState<RosterGroup[] | null | undefined>(undefined);
  const team = ev[side];
  useEffect(() => {
    if (!team) return;
    setGroups(undefined);
    fetchRoster(ev, team).then(setGroups, () => setGroups(null));
  }, [ev, team]);
  return (
    <div className="tv-tab">
      <div className="tv-tab-line">
        {(['away', 'home'] as const).map((s) => (
          <button key={s} data-tv="" className={s === side ? 'tv-pill on' : 'tv-pill'} onClick={() => setSide(s)}>{ev[s]?.shortName}</button>
        ))}
      </div>
      {groups === undefined ? <Spinner /> : !groups?.length ? <div className="muted">No roster available.</div> : (
        <div className="tv-tab-shelf top">
          {groups.map((g) => (
            <div key={g.name} data-tv="" tabIndex={0} className="tv-roster-group">
              <div className="muted small bold">{g.name}</div>
              {g.athletes.slice(0, 8).map((a, i) => (
                <div key={i} className="tv-roster-row">
                  <span className="muted tv-jersey">{a.jersey ? `#${a.jersey}` : ''}</span>
                  <span>{a.name}</span>
                  <span className="muted">{a.position}</span>
                  {a.status && <span className={/out/i.test(a.status) ? 'live-text' : 'fav-text'}>{a.status}</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SwapTab({ current, onSwap }: { current: SportEvent; onSwap: (ev: SportEvent) => void }) {
  const games = useSwapGames();
  useEffect(() => {
    void dropFinished();
  }, []);
  return (
    <div className="tv-tab">
      <div className="tv-tab-line">
        {games.length < 2 ? 'Open another game and it will show up here, so you can jump between up to 3 games.' : 'Recent games · picks up on the stream you were watching'}
      </div>
      <div className="tv-tab-shelf">
        {games.map((g) => {
          const watching = eventKey(g) === eventKey(current);
          return (
            <div key={eventKey(g)} className="tv-swap">
              <button data-tv="" className="tv-card" onClick={() => !watching && onSwap(g)}>
                <Thumb ev={g} />
                {watching && <span className="tv-watching">WATCHING</span>}
              </button>
              <div className="tv-game-title">{g.title}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- games and channels ---------------------------------------------------------

/** A game: finds its streams on the IPTV account, then plays the best one. */
export function TvGame({ ev: initialEv, onExit, onSwap }: { ev: SportEvent; onExit: () => void; onSwap: (ev: SportEvent) => void }) {
  const [ev, setEv] = useState(initialEv);
  const [groups, setGroups] = useState<SourceGroup[]>([]);
  const quality = useQuality();
  const { autoSelect, switchWhenBuffering } = useStreamPrefs();
  const games = useSwapGames();
  const key = eventKey(initialEv);
  const hasSources = listPlaylists().some((p) => p.enabled);

  useEffect(() => {
    rememberGame(initialEv);
    return findStreams(initialEv, setGroups);
  }, [initialEv]);

  // Keep the score box current.
  useEffect(() => {
    const timer = setInterval(async () => {
      await fetchDay(dayFromToday(0), { fresh: true }).catch(() => undefined);
      const fresh = await findEvent(initialEv.league.key, initialEv.id);
      if (fresh) setEv(fresh);
    }, SCORE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [initialEv]);

  const searching = groups.length === 0 || groups.some((g) => g.status === 'loading');
  const candidates = orderByQuality(groups.flatMap((g) => g.streams.filter((s) => s.url)), quality);
  const choice = useStreamChoice({
    initial: lastStream(key),
    candidates,
    searching,
    autoSelect,
    // On Auto quality, a source that keeps buffering steps down to the next one.
    switchWhenBuffering: switchWhenBuffering || quality === 'auto',
    onKeep: (s) => rememberStream(key, s),
  });
  // Without auto-select, the first (best) source plays.
  const first = candidates[0];
  useEffect(() => {
    if (!autoSelect && !choice.current && first) choice.choose(first);
  }, [autoSelect, first?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = !hasSources ? (
    <div className="tv-player-message">
      <h2>{ev.title}</h2>
      <p>Sign in to your IPTV service in Settings, and its channels showing this game will play here.</p>
    </div>
  ) : searching ? (
    <Spinner label="Looking for streams…" />
  ) : candidates.length === 0 ? (
    <div className="tv-player-message">
      <h2>{ev.title}</h2>
      <p>None of your channels list this game{ev.broadcasts.length ? ` (it's on ${ev.broadcasts.join(', ')})` : ''}. Try the Channels tab.</p>
    </div>
  ) : (
    <Spinner label={choice.note || 'Starting…'} />
  );

  const panels: Panel[] = [
    { key: 'swap', label: 'Swap game', render: () => <SwapTab current={ev} onSwap={onSwap} /> },
    { key: 'sources', label: 'Sources', render: () => <SourcesTab streams={candidates} current={choice.current} note={choice.note} onChoose={choice.choose} /> },
    ...(ev.away?.id && ev.home?.id
      ? [
          { key: 'stats', label: 'Stats', render: () => <StatsTab ev={ev} /> },
          { key: 'roster', label: 'Roster', render: () => <RosterTab ev={ev} /> },
        ]
      : []),
  ];

  const nextGame = (step: 1 | -1) => {
    if (games.length < 2) return;
    const i = games.findIndex((g) => eventKey(g) === key);
    onSwap(games[(i + step + games.length) % games.length]);
  };

  return (
    <PlayerView
      stream={choice.current}
      title={ev.title}
      event={ev}
      waiting={waiting}
      onEvent={choice.onEvent}
      startTimeoutMs={choice.startTimeoutMs}
      panels={panels}
      onExit={onExit}
      onNextGame={nextGame}
    />
  );
}

/** One channel from the Channels tab. */
export function TvChannel({ stream, onExit }: { stream: PlayableStream; onExit: () => void }) {
  const panels: Panel[] = [{ key: 'sources', label: 'Sources', render: () => <SourcesTab streams={[stream]} current={stream} note="" onChoose={() => undefined} /> }];
  return <PlayerView stream={stream} title={stream.label} panels={panels} onExit={onExit} />;
}

