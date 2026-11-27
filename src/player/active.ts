// Every stream the app is playing, so starting one shuts down any that should no
// longer run. Many IPTV accounts allow a single connection: a stream left open in the
// background (or still closing) makes the provider send a blank placeholder instead.
//
// A main player is exclusive: starting it stops every other stream. Multi-view tiles
// run side by side, but starting one stops any main player.

interface ActiveStream {
  exclusive: boolean;
  stop: () => void;
}

const active = new Map<string, ActiveStream>();

/** Tells the local relay to cut every stream except the ones still playing. */
function syncRelay() {
  const keep = [...active.keys()].join(',');
  fetch(`/api/hls/stop?keep=${encodeURIComponent(keep)}`).catch(() => undefined);
}

/** Registers a starting stream and stops the ones it replaces. Returns the release function. */
export function claimStream(session: string, exclusive: boolean, stop: () => void): () => void {
  for (const [id, other] of active) {
    if (exclusive || other.exclusive) {
      active.delete(id);
      other.stop();
    }
  }
  active.set(session, { exclusive, stop });
  syncRelay();
  return () => {
    if (active.delete(session)) syncRelay();
  };
}

export function newSession(): string {
  return crypto.randomUUID().slice(0, 8);
}
