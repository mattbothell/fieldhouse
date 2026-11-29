import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createEngine, UNAVAILABLE, type Engine, type Kind } from '../player/engines';
import { claimStream, newSession } from '../player/active';
import { WEB } from '../web';
import { detectKind, relayUrl, type StreamHeaders } from '../player/relay';
import { AirPlayButton, AirPlayOverlay, AIRPLAY_NATIVE, skipOnAppleTV, useAppleTVActive } from './AirPlay';
import { SkipButtons, skipVideo } from './SkipButtons';
import { TrackMenu } from './TrackMenu';

const FORMAT_NAMES: Partial<Record<Kind, string>> = { dash: 'DASH', mpegts: 'MPEG-TS', flv: 'FLV' };

const MAX_RECONNECTS = 8;
const STALL_MS = 20000;
const UNAVAILABLE_RETRY_MS = 4000;
// Buffering this much within BUFFER_WINDOW_MS counts as a struggling stream.
const BUFFER_WINDOW_MS = 60000;
const BUFFER_EVENTS = 4;
const BUFFER_TOTAL_MS = 12000;
const UNAVAILABLE_TEXT = "This channel isn't available right now. IPTV services send a blank picture instead when a channel is off the air, or when your account's connections are already in use (on another device, another Fieldhouse window or another multi-view game).";

/**
 * What the player reports to the page: it started playing, it can't get a picture
 * (failed to start in time, the source sent its "not available" placeholder, or it gave up),
 * or it keeps stopping to buffer.
 */
export type PlayerEvent = 'playing' | 'failed' | 'struggling';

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
  onEvent?: (event: PlayerEvent) => void;
  /** Extra controls for the player bar, such as Swap game. */
  barExtra?: ReactNode;
  /** Report "failed" if nothing is playing this long after a stream starts loading. */
  startTimeoutMs?: number;
}

/**
 * Plays HLS, DASH, MPEG-TS/FLV and video files. A stream that refuses direct playback
 * is retried through the local relay; a live stream that drops or freezes reconnects
 * automatically with increasing waits.
 *
 * In Safari, HLS plays natively instead of through hls.js, because only native
 * playback can be sent to an Apple TV with AirPlay.
 */
export function Player({ src, title, headers, forceRelay, muted, compact, onEvent, startTimeoutMs, barExtra }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');
  const [viaRelay, setViaRelay] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [, setTracksVersion] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const headersKey = JSON.stringify(headers ?? {});
  // While the Apple TV plays the stream, stop here: many IPTV accounts allow one connection.
  const onAppleTV = useAppleTVActive();
  const emitRef = useRef(onEvent);
  emitRef.current = onEvent;

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = !!muted;
  }, [muted]);

  useEffect(() => {
    const video = videoRef.current;
    setEngine(null);
    setKind(null);
    setMessage('');
    setStatus('loading');
    if (!video || !src || onAppleTV) return;
    const emit = (e: PlayerEvent) => emitRef.current?.(e);

    const sourceHeaders: StreamHeaders | undefined = headers && Object.keys(headers).length ? headers : undefined;
    let cancelled = false;
    let current: Engine | null = null;
    // The website is https; a plain-http stream can only reach it through the relay.
    let relayed = !!sourceHeaders || !!forceRelay || (WEB && src.startsWith('http:'));
    let attempts = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let lastProgress = Date.now();
    let started = false;
    let reportedFailure = false;
    let waitingSince = 0;
    let stalls: { at: number; ms: number }[] = [];
    const failed = () => {
      if (!reportedFailure) emit('failed');
      reportedFailure = true;
    };
    const session = newSession();
    const startTimer = startTimeoutMs ? setTimeout(() => !started && failed(), startTimeoutMs) : undefined;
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
        relay: (u) => relayUrl(u, sourceHeaders, session),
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
      if (reason === UNAVAILABLE) {
        // Not a playback problem: the source said no. The relay wouldn't change that.
        failed();
        attempts += 1;
        teardown();
        if (attempts > MAX_RECONNECTS) {
          setStatus('error');
          setMessage(UNAVAILABLE_TEXT);
          return;
        }
        setStatus('reconnecting');
        setMessage(`${UNAVAILABLE_TEXT} Trying again…`);
        retryTimer = setTimeout(() => void start(), UNAVAILABLE_RETRY_MS * attempts);
        return;
      }
      // First failure on a direct stream: it may just block cross-origin playback.
      if (!relayed) {
        relayed = true;
        void start();
        return;
      }
      attempts += 1;
      if (attempts > MAX_RECONNECTS) {
        teardown();
        failed();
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
      if (!started) emit('playing');
      started = true;
      reportedFailure = false;
      if (waitingSince) noteStall(Date.now() - waitingSince);
      waitingSince = 0;
      attempts = 0;
      lastProgress = Date.now();
      setStatus('playing');
      setMessage('');
    };
    const onProgress = () => {
      lastProgress = Date.now();
    };
    // Count buffering pauses after playback has started.
    const noteStall = (ms: number) => {
      const now = Date.now();
      stalls = [...stalls.filter((s) => now - s.at < BUFFER_WINDOW_MS), { at: now, ms }];
      if (stalls.length >= BUFFER_EVENTS || stalls.reduce((n, s) => n + s.ms, 0) >= BUFFER_TOTAL_MS) {
        stalls = [];
        emit('struggling');
      }
    };
    const onWaiting = () => {
      if (started && !waitingSince) waitingSince = Date.now();
    };
    // A live channel never ends; when one does, the source has dropped it.
    const onEnded = () => void kindPromise.then((k) => k !== 'native' && fail('ended'));
    // Live streams sometimes freeze without reporting an error.
    const watchdog = setInterval(() => {
      // A long buffering pause counts as it goes, not only once it ends.
      if (waitingSince && Date.now() - waitingSince >= BUFFER_TOTAL_MS) {
        noteStall(Date.now() - waitingSince);
        waitingSince = Date.now();
      }
      if (current && !video.paused && video.readyState < 3 && Date.now() - lastProgress > STALL_MS) {
        fail('stalled');
      }
    }, 5000);

    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onProgress);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('ended', onEnded);
    // Shut down whatever this stream replaces before it opens a connection.
    const release = claimStream(session, !compact, () => {
      cancelled = true;
      clearTimeout(retryTimer);
      clearTimeout(startTimer);
      teardown();
      setStatus('error');
      setMessage('Stopped so another stream could play.');
    });
    void start();

    return () => {
      release();
      cancelled = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      clearTimeout(startTimer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onProgress);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('ended', onEnded);
      current?.destroy();
      current = null;
    };
    // headersKey stands in for headers, which is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, headersKey, forceRelay, retryKey, onAppleTV, startTimeoutMs, compact]);

  const format = kind ? FORMAT_NAMES[kind] : undefined;
  const formatBlocked = format ? `Apple TV can only play HLS streams and video files over AirPlay. This one is ${format}.` : undefined;
  const needsRelay = viaRelay || !!forceRelay || (WEB && !!src?.startsWith('http:')) || !!(headers && Object.keys(headers).length);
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
          {barExtra}
          <TrackMenu engine={engine} onChange={() => setTracksVersion((v) => v + 1)} />
          <AirPlayButton videoRef={videoRef} src={src} title={title} headers={headers} needsRelay={needsRelay} formatBlocked={formatBlocked} />
        </div>
      )}
    </div>
  );
}
