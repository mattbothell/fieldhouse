// App-wide settings and the multi-view list, kept in local storage so they
// survive restarts. Saving notifies the same listeners as the sources store.
import { useStoreVersion } from './router';
import type { PlayableStream } from './sources';
import { load, save, subscribe } from './sources/store';

const SCORES_KEY = 'fh.showScores.v1';
const MULTIVIEW_KEY = 'fh.multiview.v1';

export const MULTIVIEW_MAX = 4;

export function scoresShown(): boolean {
  return load<boolean>(SCORES_KEY, true);
}

export function setScoresShown(on: boolean): void {
  save(SCORES_KEY, on);
}

/** Re-renders when the scores switch changes. */
export function useScoresShown(): boolean {
  useStoreVersion(subscribe);
  return scoresShown();
}

export type MultiviewLayout = 'one' | 'two' | 'grid' | 'focus';

/** A game in multi-view: a schedule event (streams are found when it opens) or a stream picked directly. */
export interface MultiviewTile {
  id: string;
  title: string;
  /** "league:id" for a schedule event */
  event?: string;
  /** The stream to play; for events, empty until one is found or picked. */
  stream?: PlayableStream;
}

export interface Multiview {
  layout: MultiviewLayout;
  tiles: MultiviewTile[];
  /** Tile id whose sound is on */
  audio?: string;
}

export function multiview(): Multiview {
  return load<Multiview>(MULTIVIEW_KEY, { layout: 'grid', tiles: [] });
}

function saveMultiview(next: Multiview): void {
  if (!next.tiles.some((t) => t.id === next.audio)) next.audio = next.tiles[0]?.id;
  save(MULTIVIEW_KEY, next);
}

export function inMultiview(event: string): boolean {
  return multiview().tiles.some((t) => t.event === event);
}

/** Adds a tile; returns false when multi-view is already full. */
export function addToMultiview(tile: Omit<MultiviewTile, 'id'>): boolean {
  const mv = multiview();
  if (tile.event && mv.tiles.some((t) => t.event === tile.event)) return true;
  if (mv.tiles.length >= MULTIVIEW_MAX) return false;
  const tiles = [...mv.tiles, { ...tile, id: crypto.randomUUID() }];
  // Grow the layout to fit, so a newly added game is visible.
  const layout = tiles.length > 2 && (mv.layout === 'one' || mv.layout === 'two') ? 'grid' : tiles.length === 2 && mv.layout === 'one' ? 'two' : mv.layout;
  saveMultiview({ ...mv, layout, tiles });
  return true;
}

export function removeFromMultiview(id: string): void {
  const mv = multiview();
  saveMultiview({ ...mv, tiles: mv.tiles.filter((t) => t.id !== id) });
}

export function removeEventFromMultiview(event: string): void {
  const mv = multiview();
  saveMultiview({ ...mv, tiles: mv.tiles.filter((t) => t.event !== event) });
}

export function updateMultiviewTile(id: string, change: Partial<MultiviewTile>): void {
  const mv = multiview();
  saveMultiview({ ...mv, tiles: mv.tiles.map((t) => (t.id === id ? { ...t, ...change } : t)) });
}

export function setMultiviewLayout(layout: MultiviewLayout): void {
  saveMultiview({ ...multiview(), layout });
}

export function setMultiviewAudio(id: string): void {
  saveMultiview({ ...multiview(), audio: id });
}

/** Re-renders when multi-view changes. */
export function useMultiview(): Multiview {
  useStoreVersion(subscribe);
  return multiview();
}
