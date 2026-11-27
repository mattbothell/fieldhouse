// Playback engines behind one interface, so the player can handle HLS, DASH,
// MPEG-TS/FLV and plain video files the same way. Libraries load on demand.

export type Kind = 'hls' | 'dash' | 'mpegts' | 'flv' | 'native';

export interface TrackOption {
  id: number;
  label: string;
}

export interface Tracks {
  qualities: TrackOption[];
  /** -1 = automatic */
  quality: number;
  audio: TrackOption[];
  audioTrack: number;
  subs: TrackOption[];
  /** -1 = off */
  sub: number;
}

export interface Engine {
  tracks(): Tracks;
  setQuality(id: number): void;
  setAudio(id: number): void;
  setSub(id: number): void;
  goLive(): void;
  destroy(): void;
}

export interface EngineOptions {
  url: string;
  /** Load everything through the local relay */
  relayed: boolean;
  relay: (url: string) => string;
  onFatal: (reason: string) => void;
  onTracks: () => void;
}

/** Reason given to onFatal when the source sent its "not available" placeholder. */
export const UNAVAILABLE = 'unavailable';
const PLACEHOLDER_MAX_SECONDS = 60;

const NO_TRACKS: Tracks = { qualities: [], quality: -1, audio: [], audioTrack: 0, subs: [], sub: -1 };

function seekToEnd(video: HTMLVideoElement, ranges: TimeRanges) {
  if (ranges.length) video.currentTime = Math.max(0, ranges.end(ranges.length - 1) - 1);
}

function qualityLabel(height: number | undefined, bitrate: number | undefined): string {
  if (height) return `${height}p`;
  return bitrate ? `${Math.round(bitrate / 1000)} kbps` : 'Unknown';
}

/** "1080p" twice becomes "1080p · 7.8 Mbps" and "1080p · 5.1 Mbps". */
function qualityOptions(list: { id: number; height?: number; bitrate?: number }[]): TrackOption[] {
  const labels = list.map((q) => qualityLabel(q.height, q.bitrate));
  return list.map((q, i) => ({
    id: q.id,
    label: q.bitrate && labels.filter((l) => l === labels[i]).length > 1 ? `${labels[i]} · ${(q.bitrate / 1e6).toFixed(1)} Mbps` : labels[i],
  }));
}

async function hlsEngine(video: HTMLVideoElement, o: EngineOptions): Promise<Engine> {
  const { default: Hls } = await import('hls.js');
  if (!Hls.isSupported()) return nativeEngine(video, o);
  const hls = new Hls({ liveDurationInfinity: true, fragLoadingMaxRetry: 6, levelLoadingMaxRetry: 4, manifestLoadingMaxRetry: 2 });
  // IPTV services answer a channel that is off the air, or an account whose connections
  // are all in use, with a short finished "recording" of a blank picture instead of an
  // error. A live channel never ends, so treat that as the stream being unavailable.
  hls.on(Hls.Events.LEVEL_LOADED, (_, data) => {
    const d = data.details;
    if (!d.live && d.totalduration < PLACEHOLDER_MAX_SECONDS && d.fragments.length <= 3) o.onFatal(UNAVAILABLE);
  });
  hls.on(Hls.Events.ERROR, (_, data) => {
    if (!data.fatal) return;
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
    else o.onFatal(data.details);
  });
  for (const ev of [Hls.Events.MANIFEST_PARSED, Hls.Events.LEVEL_SWITCHED, Hls.Events.AUDIO_TRACKS_UPDATED, Hls.Events.AUDIO_TRACK_SWITCHED, Hls.Events.SUBTITLE_TRACKS_UPDATED, Hls.Events.SUBTITLE_TRACK_SWITCH]) {
    hls.on(ev, o.onTracks);
  }
  hls.loadSource(o.relayed ? o.relay(o.url) : o.url);
  hls.attachMedia(video);
  return {
    tracks: () => ({
      qualities: qualityOptions(hls.levels.map((l, i) => ({ id: i, height: l.height, bitrate: l.bitrate }))),
      quality: hls.autoLevelEnabled ? -1 : hls.currentLevel,
      audio: hls.audioTracks.map((t, i) => ({ id: i, label: t.name || t.lang || `Track ${i + 1}` })),
      audioTrack: hls.audioTrack,
      subs: hls.subtitleTracks.map((t, i) => ({ id: i, label: t.name || t.lang || `Subtitles ${i + 1}` })),
      sub: hls.subtitleDisplay ? hls.subtitleTrack : -1,
    }),
    setQuality: (id) => { hls.currentLevel = id; },
    setAudio: (id) => { hls.audioTrack = id; },
    setSub: (id) => {
      hls.subtitleTrack = id;
      hls.subtitleDisplay = id >= 0;
    },
    goLive: () => {
      if (hls.liveSyncPosition != null) video.currentTime = hls.liveSyncPosition;
    },
    destroy: () => hls.destroy(),
  };
}

async function dashEngine(video: HTMLVideoElement, o: EngineOptions): Promise<Engine> {
  const mod: any = await import('dashjs');
  const dashjs = mod.default ?? mod;
  const player = dashjs.MediaPlayer().create();
  // DASH manifests use relative URLs, so instead of rewriting the manifest,
  // every request dash.js makes is routed through the relay.
  if (o.relayed) {
    player.extend('RequestModifier', () => ({ modifyRequestHeader: (xhr: unknown) => xhr, modifyRequestURL: o.relay }), true);
  }
  const events = dashjs.MediaPlayer.events;
  player.on(events.ERROR, (e: any) => o.onFatal(e?.error?.message ?? 'DASH error'));
  for (const ev of [events.STREAM_INITIALIZED, events.QUALITY_CHANGE_RENDERED, events.TRACK_CHANGE_RENDERED, events.TEXT_TRACKS_ADDED]) {
    player.on(ev, o.onTracks);
  }
  player.initialize(video, o.url, true);

  const auto = () => player.getSettings().streaming.abr.autoSwitchBitrate.video !== false;
  const setAuto = (on: boolean) => player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: on } } } });
  return {
    tracks: () => {
      const qualities = (player.getBitrateInfoListFor('video') ?? []) as any[];
      const audio = (player.getTracksFor('audio') ?? []) as any[];
      const text = (player.getTracksFor('text') ?? []) as any[];
      const currentAudio = player.getCurrentTrackFor('audio');
      return {
        qualities: qualityOptions(qualities.map((q) => ({ id: q.qualityIndex, height: q.height, bitrate: q.bitrate }))),
        quality: auto() ? -1 : player.getQualityFor('video'),
        audio: audio.map((t, i) => ({ id: i, label: t.labels?.[0]?.text || t.lang || `Track ${i + 1}` })),
        audioTrack: Math.max(0, audio.indexOf(currentAudio)),
        subs: text.map((t, i) => ({ id: i, label: t.labels?.[0]?.text || t.lang || `Subtitles ${i + 1}` })),
        sub: typeof player.getCurrentTextTrackIndex === 'function' ? player.getCurrentTextTrackIndex() : -1,
      };
    },
    setQuality: (id) => {
      setAuto(id < 0);
      if (id >= 0) player.setQualityFor('video', id, true);
    },
    setAudio: (id) => {
      const track = (player.getTracksFor('audio') ?? [])[id];
      if (track) player.setCurrentTrack(track);
    },
    setSub: (id) => player.setTextTrack(id),
    goLive: () => {
      if (player.isDynamic()) player.seek(player.duration());
    },
    destroy: () => player.reset(),
  };
}

async function mpegtsEngine(video: HTMLVideoElement, o: EngineOptions, type: 'mpegts' | 'flv'): Promise<Engine> {
  const mod: any = await import('mpegts.js');
  const mpegts = mod.default ?? mod;
  if (!mpegts.getFeatureList().mseLivePlayback) {
    setTimeout(() => o.onFatal('This browser cannot play MPEG-TS streams'));
    return { ...staticEngine(video), destroy: () => undefined };
  }
  const player = mpegts.createPlayer(
    { type, isLive: true, url: o.relayed ? o.relay(o.url) : o.url },
    { enableStashBuffer: false, liveBufferLatencyChasing: true, lazyLoad: false, autoCleanupSourceBuffer: true },
  );
  player.on(mpegts.Events.ERROR, (kind: string, detail: string) => o.onFatal(`${kind}: ${detail}`));
  player.attachMediaElement(video);
  player.load();
  return {
    ...staticEngine(video),
    goLive: () => seekToEnd(video, video.buffered),
    destroy: () => {
      player.pause();
      player.unload();
      player.detachMediaElement();
      player.destroy();
    },
  };
}

/** Track handling for anything the browser plays on its own (Safari HLS, MP4). */
function staticEngine(video: HTMLVideoElement): Engine {
  const audioList = () => Array.from(((video as any).audioTracks ?? []) as ArrayLike<any>);
  const subList = () => Array.from(video.textTracks).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
  return {
    tracks: () => {
      const audio = audioList();
      const subs = subList();
      return {
        ...NO_TRACKS,
        audio: audio.map((t, i) => ({ id: i, label: t.label || t.language || `Track ${i + 1}` })),
        audioTrack: Math.max(0, audio.findIndex((t) => t.enabled)),
        subs: subs.map((t, i) => ({ id: i, label: t.label || t.language || `Subtitles ${i + 1}` })),
        sub: subs.findIndex((t) => t.mode === 'showing'),
      };
    },
    setQuality: () => undefined,
    setAudio: (id) => audioList().forEach((t, i) => { t.enabled = i === id; }),
    setSub: (id) => subList().forEach((t, i) => { t.mode = i === id ? 'showing' : 'disabled'; }),
    goLive: () => seekToEnd(video, video.seekable),
    destroy: () => undefined,
  };
}

function nativeEngine(video: HTMLVideoElement, o: EngineOptions): Engine {
  video.src = o.relayed ? o.relay(o.url) : o.url;
  video.onerror = () => o.onFatal(video.error?.message || 'Playback error');
  video.textTracks.onaddtrack = o.onTracks;
  const audio = (video as any).audioTracks;
  if (audio) audio.onaddtrack = o.onTracks;
  return {
    ...staticEngine(video),
    destroy: () => {
      video.onerror = null;
      video.textTracks.onaddtrack = null;
      if (audio) audio.onaddtrack = null;
      video.removeAttribute('src');
      video.load();
    },
  };
}

/** Libraries can throw while a stream is still loading; never let that reach the UI. */
function guarded(engine: Engine): Engine {
  const safe = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    try {
      fn(...a);
    } catch {
      // Ignore: the control just won't change until the stream is ready.
    }
  };
  return {
    tracks: () => {
      try {
        return engine.tracks();
      } catch {
        return NO_TRACKS;
      }
    },
    setQuality: safe(engine.setQuality),
    setAudio: safe(engine.setAudio),
    setSub: safe(engine.setSub),
    goLive: safe(engine.goLive),
    destroy: safe(engine.destroy),
  };
}

export async function createEngine(kind: Kind, video: HTMLVideoElement, o: EngineOptions): Promise<Engine> {
  switch (kind) {
    case 'hls': return guarded(await hlsEngine(video, o));
    case 'dash': return guarded(await dashEngine(video, o));
    case 'mpegts':
    case 'flv': return guarded(await mpegtsEngine(video, o, kind));
    default: return guarded(nativeEngine(video, o));
  }
}

/** Guesses the format from the link; returns null when the link doesn't say. */
export function kindFromUrl(url: string): Kind | null {
  let path = url;
  try {
    path = new URL(url, location.href).pathname;
  } catch {
    // keep the raw string
  }
  if (/\.m3u8?$/i.test(path)) return 'hls';
  if (/\.mpd$/i.test(path)) return 'dash';
  if (/\.(ts|mts|m2ts)$/i.test(path)) return 'mpegts';
  if (/\.flv$/i.test(path)) return 'flv';
  if (/\.(mp4|m4v|webm|mov)$/i.test(path)) return 'native';
  return null;
}
