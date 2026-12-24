/** Public surface of the merchants feature. Other features import only this file. */
import {merchants} from './merchant-progress';

/** Regions whose wandering merchant sells each card. */
export const merchantRegions: ReadonlyMap<string, readonly string[]> = merchants.reduce((regions, group) => {
  for (const card of group.cards) regions.set(card.id, [...new Set([...(regions.get(card.id) ?? []), group.region])]);
  return regions;
}, new Map<string, string[]>());
