// The TV box app: the Apple TV app's look and layout, driven by a remote.
import { useEffect, useRef, useState } from 'react';
import { fromChannel, type PlayableStream } from '../sources';
import type { SportEvent } from '../types';
import { eventKey } from '../schedule';
import { focusEl, pressKey, startFocusEngine, useTvKeys } from './focus';
import { TvChannels } from './TvChannels';
import { TvChannel, TvGame } from './TvPlayer';
import { TvSchedule } from './TvSchedule';
import { TvSettings } from './TvSettings';

type Tab = 'schedule' | 'channels' | 'settings';
const TABS: { key: Tab; label: string }[] = [
  { key: 'schedule', label: 'Schedule' },
  { key: 'channels', label: 'Channels' },
  { key: 'settings', label: 'Settings' },
];

type Playing = { game: SportEvent } | { channel: PlayableStream };

export function TvApp() {
  const [tab, setTab] = useState<Tab>('schedule');
  const [playing, setPlaying] = useState<Playing | null>(null);
  const tabRefs = useRef(new Map<Tab, HTMLButtonElement>());
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    startFocusEngine();
    // Focus starts on the tab bar, as on the Apple TV.
    focusEl(tabRefs.current.get('schedule'));
    // The remote's Back button can arrive as a Windows app command instead of a key.
    return (window as any).fieldhouse?.tv?.onKey?.((key: 'back') => pressKey(key));
  }, []);

  // Back on a page goes to the tab bar; from another tab's bar, back to Schedule.
  useTvKeys((k) => {
    if (k !== 'back') return false;
    const bar = tabRefs.current.get(tab);
    if (document.activeElement === bar) {
      if (tab !== 'schedule') {
        setTab('schedule');
        focusEl(tabRefs.current.get('schedule'));
      }
    } else {
      focusEl(bar);
    }
    return true;
  }, !playing);

  const play = (p: Playing) => {
    returnTo.current = document.activeElement as HTMLElement | null;
    setPlaying(p);
  };
  const exit = () => {
    setPlaying(null);
    // Back where you were, on the card you opened.
    requestAnimationFrame(() => focusEl(returnTo.current?.isConnected ? returnTo.current : tabRefs.current.get(tab)));
  };

  return (
    <>
      <div className="tv-app" hidden={!!playing}>
        <nav className="tv-tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              ref={(el) => { if (el) tabRefs.current.set(t.key, el); }}
              data-tv=""
              className={t.key === tab ? 'tv-tab-btn on' : 'tv-tab-btn'}
              // As on the Apple TV, moving onto a tab opens it.
              onFocus={() => setTab(t.key)}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div hidden={tab !== 'schedule'}><TvSchedule onPlay={(ev) => play({ game: ev })} /></div>
        {tab === 'channels' && <TvChannels onPlay={(ch) => play({ channel: fromChannel(ch) })} />}
        {tab === 'settings' && <TvSettings />}
      </div>
      {playing && 'game' in playing && (
        <TvGame key={eventKey(playing.game)} ev={playing.game} onExit={exit} onSwap={(ev) => setPlaying({ game: ev })} />
      )}
      {playing && 'channel' in playing && <TvChannel stream={playing.channel} onExit={exit} />}
    </>
  );
}
