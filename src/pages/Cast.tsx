import { AIRPLAY_NATIVE } from '../components/AirPlay';
import { Player } from '../components/Player';

/** Plays a single stream handed off from the desktop app, so Safari can AirPlay it. */
export function Cast({ src, title }: { src: string; title: string }) {
  return (
    <main className="page">
      <div className="stack-xs">
        <h1 className="watch-title">{title || 'Stream'}</h1>
        <span className="muted">
          {AIRPLAY_NATIVE
            ? 'Press AirPlay below the video and pick your Apple TV.'
            : 'AirPlay only works in Safari. Open this page in Safari to send it to your Apple TV.'}
        </span>
      </div>
      <div className="cast">
        <Player src={src} title={title} />
      </div>
    </main>
  );
}
