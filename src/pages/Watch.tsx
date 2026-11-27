import { useEffect, useState } from 'react';
import { Player } from '../components/Player';
import { Thumb } from '../components/Thumb';
import { startTime, statusLine } from '../format';
import { addToMultiview, inMultiview, MULTIVIEW_MAX, useMultiview, useScoresShown } from '../prefs';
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
  const [current, setCurrent] = useState<PlayableStream | null>(null);
  const [manual, setManual] = useState('');
  const sourcesVersion = useStoreVersion(subscribe);
  const scores = useScoresShown();
  const mv = useMultiview();

  useEffect(() => {
    setEv(undefined);
    setCurrent(null);
    findEvent(leagueKey, id).then((e) => setEv(e ?? null));
  }, [leagueKey, id]);

  useEffect(() => (ev ? findStreams(ev, setGroups) : undefined), [ev, sourcesVersion]);

  if (ev === undefined) return <main className="page"><p className="muted">Loading…</p></main>;
  if (ev === null) return <main className="page"><p className="notice">That event isn't on the schedule for the next few days. <a href="#/">Back to schedule</a></p></main>;

  const play = (s: PlayableStream) => {
    if (s.url) setCurrent(s);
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
          <span className="muted">
            {ev.league.name} · {ev.state === 'pre' ? `${new Date(ev.start).toLocaleDateString([], { weekday: 'short' })} ${startTime(ev.start)}` : statusLine(ev, scores)}
            {ev.broadcasts.length > 0 && ` · ${ev.broadcasts.join(', ')}`}
          </span>
        </div>
      </div>

      <div className="watch">
        <div className="watch-main">
          <Player src={current?.url} title={ev.title} headers={current?.headers} forceRelay={current?.forceRelay} />
          <div className="row-tight between">
            {current ? <span className="muted small">Now playing: {current.label}</span> : <span />}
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
          <h2 className="side-title">Sources</h2>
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

          <form className="stack-sm" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) setCurrent(fromPastedLink(manual)); }}>
            <label className="field-label" htmlFor="manual-url">Play a stream link</label>
            <div className="row">
              <input id="manual-url" className="input" placeholder="https://…/stream.m3u8" value={manual} onChange={(e) => setManual(e.target.value)} />
              <button className="btn" type="submit">Play</button>
            </div>
          </form>

          <ChannelSearch onPlay={play} />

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
