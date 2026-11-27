import { useEffect, useMemo, useState } from 'react';
import { Player } from '../components/Player';
import { lastStream, rememberStream } from '../prefs';
import { useStoreVersion } from '../router';
import { fromAddonStream, fromChannel, type PlayableStream } from '../sources';
import { channelCatalogs, channelStreams, fetchCatalog, listAddons } from '../sources/addons';
import { channelsOf, listPlaylists } from '../sources/playlists';
import { subscribe } from '../sources/store';

const SHOWN = 200;
const LAST_KEY = 'channels';
const LAST_ENTRY_KEY = 'fh.lastChannel.v1';

interface Entry {
  key: string;
  name: string;
  logo?: string;
  /** Which catalog or playlist it came from */
  source: string;
  streams: () => Promise<PlayableStream[]>;
}

interface SourceStatus {
  name: string;
  error?: string;
}

/** 24/7 channels from add-on catalogs and playlists. */
export function Channels() {
  const version = useStoreVersion(subscribe);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [statuses, setStatuses] = useState<SourceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('all');
  const [selected, setSelected] = useState<Entry | null>(null);
  const [options, setOptions] = useState<PlayableStream[]>([]);
  // Resume the channel you were last watching here.
  const [current, setCurrent] = useState<PlayableStream | null>(() => lastStream(LAST_KEY) ?? null);
  const [pickError, setPickError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const jobs: Promise<{ name: string; entries: Entry[] }>[] = [];

    for (const addon of listAddons().filter((a) => a.enabled)) {
      for (const catalog of channelCatalogs(addon.manifest)) {
        const name = catalog.name ? `${addon.manifest.name}: ${catalog.name}` : addon.manifest.name;
        jobs.push(fetchCatalog(addon, catalog).then((metas) => ({
          name,
          entries: metas.map((m) => ({
            key: `${addon.manifest.id}:${m.id}`,
            name: m.name,
            logo: m.logo || m.poster,
            source: name,
            streams: () => channelStreams(addon, m).then((s) => s.map(fromAddonStream)),
          })),
        })));
      }
    }
    for (const playlist of listPlaylists().filter((p) => p.enabled)) {
      jobs.push(channelsOf(playlist).then((channels) => ({
        name: playlist.name,
        entries: channels.map((ch, i) => ({
          key: `${playlist.id}:${i}`,
          name: ch.name,
          logo: ch.logo,
          source: playlist.name,
          streams: async () => [fromChannel(ch)],
        })),
      })));
    }

    Promise.allSettled(jobs).then((results) => {
      if (!alive) return;
      const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.entries : []));
      setEntries(all);
      setStatuses(results.map((r) => (r.status === 'fulfilled' ? { name: r.value.name } : { name: 'A source', error: (r.reason as Error).message })));
      setLoading(false);
      const lastKey = localStorage.getItem(LAST_ENTRY_KEY);
      setSelected((sel) => sel ?? all.find((e) => e.key === lastKey) ?? null);
    });
    return () => {
      alive = false;
    };
  }, [version]);

  const sources = useMemo(() => [...new Set(entries.map((e) => e.source))], [entries]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => (source === 'all' || e.source === source) && (!q || e.name.toLowerCase().includes(q)));
  }, [entries, query, source]);

  const pick = async (entry: Entry) => {
    setSelected(entry);
    setPickError('');
    setOptions([]);
    try {
      const streams = await entry.streams();
      setOptions(streams);
      const playable = streams.find((s) => s.url);
      if (playable) {
        setCurrent(playable);
        rememberStream(LAST_KEY, playable);
        try {
          localStorage.setItem(LAST_ENTRY_KEY, entry.key);
        } catch {
          // Storage blocked: just don't remember.
        }
      }
      else if (streams[0]?.externalUrl) window.open(streams[0].externalUrl, '_blank', 'noopener');
      else setPickError('No streams for this channel right now.');
    } catch (err) {
      setPickError((err as Error).message);
    }
  };

  return (
    <main className="page">
      <h1 className="day-title">Channels</h1>
      <div className="watch">
        <div className="watch-main">
          <Player src={current?.url} title={selected?.name} headers={current?.headers} forceRelay={current?.forceRelay} />
          {selected && <p className="muted small">Now playing: {selected.name} · {selected.source}</p>}
          {pickError && <p className="error-text small">{pickError}</p>}
          {options.length > 1 && (
            <div className="stack-sm">
              <span className="field-label">Other streams for {selected?.name}</span>
              {options.map((s, i) => (
                <button key={i} className={s.url && s.url === current?.url ? 'source on' : 'source'} onClick={() => s.url ? (setCurrent(s), rememberStream(LAST_KEY, s)) : s.externalUrl && window.open(s.externalUrl, '_blank', 'noopener')}>
                  <span className="source-text"><span className="source-name">{s.label}</span>{s.detail && <span className="muted small">{s.detail}</span>}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <aside className="watch-side">
          <div className="row wrap">
            <input className="input" aria-label="Search channels" placeholder={`Search ${entries.length} channels`} value={query} onChange={(e) => setQuery(e.target.value)} />
            {sources.length > 1 && (
              <select className="select" aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="all">All sources</option>
                {sources.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </div>
          {loading && <p className="muted small">Loading channels…</p>}
          {!loading && statuses.length === 0 && (
            <p className="muted small">No channel sources yet. <a href="#/sources">Add a playlist or an add-on with channels.</a></p>
          )}
          {statuses.filter((s) => s.error).map((s, i) => <p key={i} className="error-text small">{s.name}: {s.error}</p>)}
          {!loading && statuses.length > 0 && visible.length === 0 && <p className="muted small">No channels match.</p>}
          <div className="stack-sm">
            {visible.slice(0, SHOWN).map((e) => (
              <button key={e.key} className={selected?.key === e.key ? 'source on channel' : 'source channel'} onClick={() => void pick(e)}>
                <span className="channel-logo">{e.logo ? <img src={e.logo} alt="" loading="lazy" /> : e.name.slice(0, 2).toUpperCase()}</span>
                <span className="source-text grow"><span className="source-name">{e.name}</span><span className="muted small">{e.source}</span></span>
              </button>
            ))}
            {visible.length > SHOWN && <p className="muted small">Showing {SHOWN} of {visible.length}. Search to narrow it down.</p>}
          </div>
        </aside>
      </div>
    </main>
  );
}
