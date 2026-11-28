import { useEffect, useState } from 'react';
import { Player } from '../components/Player';
import { EulaGate } from '../components/Eula';
import { GameTabs } from '../components/GameTabs';
import { Star } from '../components/FavoritesPicker';
import { favoriteFrom, toggleFavorite, useFavorites } from '../favorites';
import { WEB } from '../web';
import { Thumb } from '../components/Thumb';
import { startTime, statusLine } from '../format';
import { addToMultiview, inMultiview, lastStream, MULTIVIEW_MAX, rememberStream, setAutoSelect, setSwitchWhenBuffering, useMultiview, useScoresShown, useStreamPrefs } from '../prefs';
import { QUICK_START_MS, useStreamChoice } from '../sources/useStreamChoice';
import { useStoreVersion } from '../router';
import { eventKey, findEvent, liveEvents } from '../schedule';
import { findStreams, fromChannel, fromPastedLink, type PlayableStream, type SourceGroup } from '../sources';
import { channelsOf, listPlaylists, searchChannels, type Channel } from '../sources/playlists';
import { subscribe } from '../sources/store';
import type { SportEvent } from '../types';

function ChannelSearch({ onPlay }: { onPlay: (s: PlayableStream) => void }) {
  const [query, setQuery] = useState('');
  const [channels, setChannels] = useState<Channel[]>([]);
  const playlists = listPlaylists().filter((p) => p.enabled);

  useEffect(() => {
    Promise.allSettled(playlists.map(channelsOf)).then((rs) =>
      setChannels(rs.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlists.map((p) => p.id).join()]);

  if (!playlists.length) return null;
  const results = searchChannels(channels, query);
  return (
    <div className="stack-sm">
      <label className="field-label" htmlFor="channel-search">Search your channels</label>
      <input id="channel-search" className="input" placeholder={`${channels.length} channels`} value={query} onChange={(e) => setQuery(e.target.value)} />
      {results.map((ch, i) => (
        <button key={i} className="source" onClick={() => onPlay(fromChannel(ch))}>
          <span className="source-text"><span className="source-name">{ch.name}</span><span className="muted small">{ch.playlist}</span></span>
        </button>
      ))}
    </div>
  );
}

export function Watch({ leagueKey, id }: { leagueKey: string; id: string }) {
  const [ev, setEv] = useState<SportEvent | null | undefined>(undefined);
  const [groups, setGroups] = useState<SourceGroup[]>([]);
  const [manual, setManual] = useState('');
  const sourcesVersion = useStoreVersion(subscribe);
  const scores = useScoresShown();
  const favs = useFavorites();
  const mv = useMultiview();
  const { autoSelect, switchWhenBuffering } = useStreamPrefs();
  const key = `${leagueKey}:${id}`;
  const choice = useStreamChoice({
    // Pick up where you left off on this game.
    initial: lastStream(key),
    candidates: groups.flatMap((g) => g.streams.filter((s) => s.url)),
    searching: groups.length === 0 || groups.some((g) => g.status === 'loading'),
    autoSelect,
    switchWhenBuffering,
    onKeep: (s) => rememberStream(key, s),
  });
  const current = choice.current;

  // The page is keyed by game, so this runs once per game.
  useEffect(() => {
    findEvent(leagueKey, id).then((e) => setEv(e ?? null));
  }, [leagueKey, id]);

  useEffect(() => (ev ? findStreams(ev, setGroups) : undefined), [ev, sourcesVersion]);

  if (ev === undefined) return <main className="page"><p className="muted">Loading…</p></main>;
  if (ev === null) return <main className="page"><p className="notice">That event isn't on the schedule for the next few days. <a href="#/">Back to schedule</a></p></main>;

  const play = (s: PlayableStream) => {
    if (s.url) choice.choose(s);
    else if (s.externalUrl) window.open(s.externalUrl, '_blank', 'noopener');
  };
  const others = liveEvents().filter((e) => eventKey(e) !== eventKey(ev)).slice(0, 6);
  const total = groups.reduce((n, g) => n + g.streams.length, 0);

  return (
    <main className="page">
      <div className="watch-head">
        <a href="#/" className="square" aria-label="Back to schedule">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </a>
        <div className="stack-xs">
          <h1 className="watch-title">{ev.title}</h1>
          {!WEB && ev.away && ev.home && (
            <span className="row-tight fav-row">
              {[ev.away, ev.home].map((t) => {
                const fav = favoriteFrom(ev.league, t);
                const on = favs.some((f) => f.key === fav.key);
                return (
                  <button key={t.id} className={on ? 'fav-toggle on' : 'fav-toggle'} aria-pressed={on} onClick={() => toggleFavorite(fav)} title={on ? `Remove ${t.shortName} from My teams` : `Add ${t.shortName} to My teams`}>
                    <Star on={on} size={16} />{t.shortName}
                  </button>
                );
              })}
            </span>
          )}
          <span className="muted">
            {ev.league.name} · {ev.state === 'pre' ? `${new Date(ev.start).toLocaleDateString([], { weekday: 'short' })} ${startTime(ev.start)}` : statusLine(ev, scores)}
            {ev.broadcasts.length > 0 && ` · ${ev.broadcasts.join(', ')}`}
          </span>
        </div>
      </div>

      <div className="watch">
        <div className="watch-main">
          <Player src={current?.url} title={ev.title} headers={current?.headers} forceRelay={current?.forceRelay} onEvent={choice.onEvent} startTimeoutMs={choice.startTimeoutMs} />
          <div className="row-tight between">
            {current ? <span className="muted small">Now playing: {current.label}{choice.note && ` · ${choice.note}`}</span> : <span className="muted small">{choice.note}</span>}
            {inMultiview(eventKey(ev)) ? (
              <a className="btn-outline mv-add" href="#/multiview">In multi-view · Open</a>
            ) : (
              <button
                className="btn-outline mv-add"
                disabled={mv.tiles.length >= MULTIVIEW_MAX}
                title={mv.tiles.length >= MULTIVIEW_MAX ? `Multi-view is full (${MULTIVIEW_MAX} games)` : undefined}
                onClick={() => addToMultiview({ title: ev.title, event: eventKey(ev), stream: current ?? undefined })}
              >
                Add to multi-view
              </button>
            )}
          </div>
        </div>

        <aside className="watch-side">
          <GameTabs ev={ev} scores={scores} sources={<div className="watch-side">
          <div className="auto-options">
            <label className="auto-option">
              <input type="checkbox" role="switch" checked={autoSelect} onChange={(e) => setAutoSelect(e.target.checked)} />
              <span className="stack-xs"><span className="source-name">Auto-select stream</span><span className="muted small">Tries the streams found one at a time and keeps the first that starts within {QUICK_START_MS / 1000} seconds</span></span>
            </label>
            <label className="auto-option">
              <input type="checkbox" role="switch" checked={switchWhenBuffering} onChange={(e) => setSwitchWhenBuffering(e.target.checked)} />
              <span className="stack-xs"><span className="source-name">Switch streams when buffering</span><span className="muted small">Moves to another stream if this one keeps stopping to buffer</span></span>
            </label>
          </div>
          {groups.length === 0 && (
            <p className="muted small">No sources set up yet. <a href="#/sources">Add an add-on or playlist</a> to find streams.</p>
          )}
          {groups.map((g) => (
            <div key={g.key} className="stack-sm">
              <span className="field-label">{g.name}</span>
              {g.status === 'loading' && <span className="muted small">Looking for streams…</span>}
              {g.status === 'error' && <span className="error-text small">{g.error}</span>}
              {g.status === 'done' && g.streams.length === 0 && <span className="muted small">Nothing for this event</span>}
              {g.streams.map((s, i) => (
                <button key={i} className={s.url && current?.url === s.url ? 'source on' : 'source'} onClick={() => play(s)}>
                  <span className="source-text">
                    <span className="source-name">{s.label}</span>
                    {s.detail && <span className="muted small">{s.detail}</span>}
                  </span>
                  {!s.url && s.externalUrl && <span className="muted small">Opens outside</span>}
                </button>
              ))}
            </div>
          ))}
          {groups.length > 0 && groups.every((g) => g.status !== 'loading') && total === 0 && (
            <p className="muted small">None of your sources have this event.</p>
          )}

          <EulaGate>
          <form className="stack-sm" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) play(fromPastedLink(manual)); }}>
            <label className="field-label" htmlFor="manual-url">Play a stream link</label>
            <div className="row">
              <input id="manual-url" className="input" placeholder="https://…/stream.m3u8" value={manual} onChange={(e) => setManual(e.target.value)} />
              <button className="btn" type="submit">Play</button>
            </div>
          </form>
          </EulaGate>

          <ChannelSearch onPlay={play} />
          </div>} />

          {others.length > 0 && (
            <>
              <h2 className="side-title">Also on now</h2>
              {others.map((o) => (
                <a key={eventKey(o)} className="mini" href={`#/watch/${o.league.key}/${o.id}`}>
                  <div className="mini-thumb"><Thumb ev={o} /></div>
                  <span className="stack-xs"><span className="source-name">{o.title}</span><span className="muted small">{o.league.name} · {statusLine(o, scores)}</span></span>
                </a>
              ))}
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
