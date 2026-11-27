import { useEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import type { StreamHeaders } from '../player/relay';
import { SkipButtons } from './SkipButtons';

/** Safari exposes AirPlay to web video; Chrome and Electron (Chromium) don't. */
export const AIRPLAY_NATIVE = typeof window !== 'undefined' && 'WebKitPlaybackTargetAvailabilityEvent' in window;
const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent);

export const RELAY_REASON = "This stream only plays through Fieldhouse's local relay, which an Apple TV can't reach from Safari. Use the Fieldhouse Mac app to AirPlay it.";

interface DesktopAirPlay {
  status(): Promise<Partial<DesktopState>>;
  open(opts: { url: string; headers?: StreamHeaders; relay?: boolean; time?: number; picker?: boolean }): Promise<void>;
  control(cmd: 'play' | 'pause' | 'live' | 'stop' | 'skip', seconds?: number): Promise<void>;
  onEvent(callback: (event: { event: string; [key: string]: unknown }) => void): () => void;
}

declare global {
  interface Window {
    /** Provided by the Electron preload script. */
    fieldhouse?: { airplay?: DesktopAirPlay };
  }
}

// --- Mac app: AirPlay through the native helper --------------------------------

interface DesktopState {
  supported: boolean;
  available: boolean;
  active: boolean;
  playing: boolean;
  error: { message: string; at: number } | null;
}

const desktop = typeof window !== 'undefined' ? window.fieldhouse?.airplay : undefined;
let desktopState: DesktopState = { supported: false, available: false, active: false, playing: false, error: null };
const desktopListeners = new Set<() => void>();

function setDesktopState(patch: Partial<DesktopState>) {
  desktopState = { ...desktopState, ...patch };
  desktopListeners.forEach((fn) => fn());
}

if (desktop) {
  desktop.status().then((s) => setDesktopState({ supported: !!s.supported, available: !!s.available, active: !!s.active, playing: !!s.playing }));
  desktop.onEvent((e) => {
    if (e.event === 'routes') setDesktopState({ available: !!e.available });
    if (e.event === 'external') setDesktopState({ active: !!e.active });
    if (e.event === 'state') setDesktopState({ playing: !!e.playing });
    if (e.event === 'error') setDesktopState({ error: { message: String(e.message), at: Date.now() } });
  });
}

/** True while the Mac app is AirPlaying, when the Apple TV is the one playing the stream. */
export function useAppleTVActive(): boolean {
  return useSyncExternalStore(
    (fn) => {
      desktopListeners.add(fn);
      return () => desktopListeners.delete(fn);
    },
    () => desktopState.active,
  );
}

/** Skips on the Apple TV if the Mac app is AirPlaying; returns false otherwise. */
export function skipOnAppleTV(seconds: number): boolean {
  if (!desktop || !desktopState.active) return false;
  void desktop.control('skip', seconds);
  return true;
}

function useDesktopAirPlay(): DesktopState {
  return useSyncExternalStore(
    (fn) => {
      desktopListeners.add(fn);
      return () => desktopListeners.delete(fn);
    },
    () => desktopState,
  );
}

// --- Chrome on a Mac: hand off to Safari -------------------------------------------

/** A page that plays just this stream, for handing off to Safari. */
export function castUrl(src: string, title?: string): string {
  return `${location.origin}/#/cast?${new URLSearchParams({ src, title: title ?? '' })}`;
}

function Icon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1" />
      <path d="M12 15l5 6H7z" fill="currentColor" />
    </svg>
  );
}

interface Props {
  videoRef: RefObject<HTMLVideoElement>;
  src: string;
  title?: string;
  headers?: StreamHeaders;
  /** The stream plays through the relay (blocked cross-origin, needs headers, or not web-ready). */
  needsRelay: boolean;
  /** Set when the format can't be AirPlayed at all (DASH, MPEG-TS). */
  formatBlocked?: string;
}

export function AirPlayButton({ videoRef, src, title, headers, needsRelay, formatBlocked }: Props) {
  const native = useDesktopAirPlay();
  const [safariAvailable, setSafariAvailable] = useState(false);
  const [safariActive, setSafariActive] = useState(false);
  const [note, setNote] = useState<ReactNode>(null);
  const useHelper = !!desktop && native.supported;
  const active = useHelper ? native.active : safariActive;
  const headersKey = JSON.stringify(headers ?? {});

  // Safari: follow its own AirPlay state.
  useEffect(() => {
    const video = videoRef.current as any;
    if (!AIRPLAY_NATIVE || !video) return;
    const onAvailability = (e: any) => setSafariAvailable(e.availability === 'available');
    const onWireless = () => setSafariActive(!!video.webkitCurrentPlaybackTargetIsWireless);
    video.addEventListener('webkitplaybacktargetavailabilitychanged', onAvailability);
    video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onWireless);
    return () => {
      video.removeEventListener('webkitplaybacktargetavailabilitychanged', onAvailability);
      video.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', onWireless);
    };
  }, [videoRef]);

  // Mac app: the Apple TV takes over, so pause here; resume when it lets go.
  useEffect(() => {
    if (!useHelper) return;
    const video = videoRef.current;
    if (native.active) video?.pause();
    else video?.play().catch(() => undefined);
  }, [useHelper, native.active, videoRef]);

  // Mac app: picking another source while AirPlaying sends it straight to the Apple TV.
  useEffect(() => {
    if (useHelper && desktopState.active && !formatBlocked) {
      desktop!.open({ url: src, headers, relay: needsRelay, picker: false }).catch((err: Error) => setNote(err.message));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, headersKey]);

  useEffect(() => setNote(null), [src]);
  useEffect(() => {
    if (native.error && Date.now() - native.error.at < 5000) setNote(native.error.message);
  }, [native.error]);

  if (!useHelper && !AIRPLAY_NATIVE && !IS_MAC) return null;

  const click = async () => {
    if (note) return setNote(null);
    if (useHelper) {
      if (native.active) return void desktop!.control('stop');
      if (formatBlocked) return setNote(formatBlocked);
      const video = videoRef.current;
      const live = !video || !Number.isFinite(video.duration);
      try {
        await desktop!.open({ url: src, headers, relay: needsRelay, time: live ? undefined : video.currentTime });
      } catch (err) {
        setNote((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
      }
      return;
    }
    if (formatBlocked) return setNote(formatBlocked);
    if (AIRPLAY_NATIVE) {
      // The Apple TV fetches the stream itself, so from Safari it can't use the relay on this computer.
      if (needsRelay) return setNote(RELAY_REASON);
      (videoRef.current as any)?.webkitShowPlaybackTargetPicker();
      return;
    }
    const url = castUrl(src, title);
    setNote(
      <>
        AirPlay works in the Fieldhouse Mac app and in Safari. To use Safari, open this link there and press AirPlay.
        <button className="btn-outline" onClick={() => navigator.clipboard.writeText(url).then(() => setNote('Link copied. Paste it into Safari.'))}>
          Copy link
        </button>
      </>,
    );
  };

  const label = active ? 'Stop AirPlay' : 'AirPlay';
  const noDevices = AIRPLAY_NATIVE && !useHelper && !safariAvailable;
  return (
    <div className="airplay">
      <button
        className={active ? 'btn-outline airplay-btn on' : 'btn-outline airplay-btn'}
        onClick={click}
        disabled={noDevices && !needsRelay && !formatBlocked}
        title={noDevices ? 'No AirPlay devices found on your network' : label}
      >
        <Icon />
        <span>{label}</span>
      </button>
      {note && <div className="airplay-note small" role="status">{note}</div>}
    </div>
  );
}

/** Covers the video while the Mac app is AirPlaying, with remote controls. */
export function AirPlayOverlay() {
  const native = useDesktopAirPlay();
  if (!desktop || !native.active) return null;
  return (
    <div className="player-empty interactive airplay-overlay" role="status">
      <Icon />
      <span className="airplay-overlay-title">Playing on Apple TV</span>
      <div className="row wrap">
        <SkipButtons onSkip={(seconds) => skipOnAppleTV(seconds)} />
        <button className="btn-outline" onClick={() => desktop.control(native.playing ? 'pause' : 'play')}>{native.playing ? 'Pause' : 'Play'}</button>
        <button className="btn-outline" onClick={() => desktop.control('live')}>Go to live</button>
        <button className="btn" onClick={() => desktop.control('stop')}>Stop AirPlay</button>
      </div>
    </div>
  );
}
