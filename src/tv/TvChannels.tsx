// Every channel on the IPTV account, with search.
import { useEffect, useState } from 'react';
import { useStoreVersion } from '../router';
import { channelsOf, listPlaylists, type Channel } from '../sources/playlists';
import { subscribe } from '../sources/store';
import { Spinner, TvField } from './widgets';

const SHOWN = 300;

export function TvChannels({ onPlay }: { onPlay: (ch: Channel) => void }) {
  useStoreVersion(subscribe);
  const playlists = listPlaylists().filter((p) => p.enabled);
  const ids = playlists.map((p) => p.id).join();
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!ids) return;
    let alive = true;
    setChannels(null);
    setError('');
    Promise.allSettled(listPlaylists().filter((p) => p.enabled).map(channelsOf)).then((rs) => {
      if (!alive) return;
      const all = rs.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const failed = rs.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (!all.length && failed) setError((failed.reason as Error).message);
      setChannels(all);
    });
    return () => {
      alive = false;
    };
  }, [ids]);

  const q = query.trim().toLowerCase();
  const shown = (channels ?? []).filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, SHOWN);

  return (
    <div className="tv-page tv-narrow">
      <h1 className="tv-big-title">Channels</h1>
      {!ids ? (
        <p className="tv-message">Sign in to your IPTV service in Settings to see its channels.</p>
      ) : error ? (
        <p className="tv-message error">{error}</p>
      ) : !channels ? (
        <Spinner label="Loading channels…" />
      ) : (
        <div className="tv-list">
          <TvField label="Search" placeholder={`${channels.length} channels`} value={query} onChange={setQuery} />
          {shown.map((ch, i) => (
            <button key={`${ch.url}${i}`} data-tv="" className="tv-row tv-channel" onClick={() => onPlay(ch)}>
              <span className="tv-channel-logo">{ch.logo && <img src={ch.logo} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />}</span>
              <span className="tv-channel-text">
                <span>{ch.name}</span>
                {ch.group && <span className="muted small">{ch.group}</span>}
              </span>
            </button>
          ))}
          {shown.length === 0 && <p className="tv-message">No channels match “{query}”.</p>}
        </div>
      )}
    </div>
  );
}
