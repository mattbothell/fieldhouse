import { useEffect, useRef, useState } from 'react';
import { createEngine, type Engine, type Kind } from '../player/engines';
import { detectKind, relayUrl, type StreamHeaders } from '../player/relay';
import { AirPlayButton, AirPlayOverlay, AIRPLAY_NATIVE, skipOnAppleTV } from './AirPlay';
import { SkipButtons, skipVideo } from './SkipButtons';
import { TrackMenu } from './TrackMenu';

const FORMAT_NAMES: Partial<Record<Kind, string>> = { dash: 'DASH', mpegts: 'MPEG-TS', flv: 'FLV' };

const MAX_RECONNECTS = 8;
const STALL_MS = 20000;

type Status = 'loading' | 'playing' | 'reconnecting' | 'error';

interface Props {
  src?: string;
  title?: string;
  /** Request headers the source requires; these streams always go through the relay. */
  headers?: StreamHeaders;
  /** Skip direct playback and use the relay from the start. */
  forceRelay?: boolean;
  /** Start and stay muted (multi-view tiles other than the one being listened to). */
  muted?: boolean;
  /** Just the picture: no controls bar, for multi-view tiles. */
  compact?: boolean;
}

/**
 * Plays HLS, DASH, MPEG-TS/FLV and video files. A stream that refuses direct playback
 * is retried through the local relay; a live stream that drops or freezes reconnects
 * automatically with increasing waits.
 *
 * In Safari, HLS plays natively instead of through hls.js, because only native
 * playback can be sent to an Apple TV with AirPlay.
 */
export function Player({ src, title, headers, forceRelay, muted, compact }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');
  const [viaRelay, setViaRelay] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [, setTracksVersion] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const headersKey = JSON.stringify(headers ?? {});

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = !!muted;
  }, [muted]);

  useEffect(() => {
    const video = videoRef.current;
    setEngine(null);
    setKind(null);
    setMessage('');
    setStatus('loading');
    if (!video || !src) return;

    const sourceHeaders: StreamHeaders | undefined = headers && Object.keys(headers).length ? headers : undefined;
    let cancelled = false;
    let current: Engine | null = null;
    let relayed = !!sourceHeaders || !!forceRelay;
    let attempts = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let lastProgress = Date.now();
    const kindPromise = detectKind(src, sourceHeaders);

    const teardown = () => {
      current?.destroy();
      current = null;
      setEngine(null);
    };

    const start = async () => {
      teardown();
      let kind = await kindPromise;
      if (cancelled) return;
      setKind(kind);
      if (kind === 'hls' && AIRPLAY_NATIVE && !relayed) kind = 'native';
      setViaRelay(relayed);
      lastProgress = Date.now();
      const engine = await createEngine(kind, video, {
        url: src,
        relayed,
        relay: (u) => relayUrl(u, sourceHeaders),
        onFatal: (reason) => current === engine && fail(reason),
        onTracks: () => setTracksVersion((v) => v + 1),
      });
      if (cancelled) return engine.destroy();
      current = engine;
      setEngine(engine);
      video.play().catch(() => undefined);
    };

    const fail = (reason: string) => {
      if (cancelled) return;
      // First failure on a direct stream: it may just block cross-origin playback.
      if (!relayed) {
        relayed = true;
        void start();
        return;
      }
      attempts += 1;
      if (attempts > MAX_RECONNECTS) {
        teardown();
        setStatus('error');
        setMessage(`This stream stopped working (${reason}). Try again or pick another source.`);
        return;
      }
      const delay = Math.min(30000, 1000 * 2 ** (attempts - 1));
      teardown();
      setStatus('reconnecting');
      setMessage(`Connection lost. Reconnecting${attempts > 1 ? ` (try ${attempts} of ${MAX_RECONNECTS})` : ''}…`);
      retryTimer = setTimeout(() => void start(), delay);
    };

    const onPlaying = () => {
      attempts = 0;
      lastProgress = Date.now();
      setStatus('playing');
      setMessage('');
    };
    const onProgress = () => {
      lastProgress = Date.now();
    };
    // Live streams sometimes freeze without reporting an error.
    const watchdog = setInterval(() => {
      if (current && !video.paused && video.readyState < 3 && Date.now() - lastProgress > STALL_MS) {
        fail('stalled');
      }
    }, 5000);

    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onProgress);
    void start();

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onProgress);
      current?.destroy();
      current = null;
    };
    // headersKey stands in for headers, which is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, headersKey, forceRelay, retryKey]);

  const format = kind ? FORMAT_NAMES[kind] : undefined;
  const formatBlocked = format ? `Apple TV can only play HLS streams and video files over AirPlay. This one is ${format}.` : undefined;
  const needsRelay = viaRelay || !!forceRelay || !!(headers && Object.keys(headers).length);
  const statusText = status === 'reconnecting' ? 'Reconnecting…' : viaRelay ? 'Playing through local relay' : 'Direct stream';

  return (
    <div className={compact ? "player compact" : "player"}>
      <div className="player-frame">
        <video ref={videoRef} controls={!compact} muted={muted} playsInline x-webkit-airplay="allow" />
        {!src && (
          <div className="player-empty">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            <span>Pick a source to start watching</span>
          </div>
        )}
        {src && message && (
          <div className={status === 'error' ? 'player-empty error interactive' : 'player-empty interactive'} role="status">
            <span>{message}</span>
            {status === 'error' && <button className="btn" onClick={() => setRetryKey((k) => k + 1)}>Try again</button>}
          </div>
        )}
        {src && <AirPlayOverlay />}
      </div>
      {src && !compact && (
        <div className="player-bar">
          <SkipButtons
            disabled={!engine}
            onSkip={(seconds) => {
              // While AirPlaying from the Mac app, the Apple TV is the one playing.
              if (!skipOnAppleTV(seconds) && videoRef.current) skipVideo(videoRef.current, seconds);
            }}
          />
          <button className="btn-outline live" onClick={() => engine?.goLive()} disabled={!engine}>Go to live</button>
          <span className="muted small truncate grow">{statusText}</span>
          <TrackMenu engine={engine} onChange={() => setTracksVersion((v) => v + 1)} />
          <AirPlayButton videoRef={videoRef} src={src} title={title} headers={headers} needsRelay={needsRelay} formatBlocked={formatBlocked} />
        </div>
      )}
    </div>
  );
}
