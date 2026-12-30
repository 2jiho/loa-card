/** Public surface of the merchants feature. Other features import only this file. */
import {merchantPacks, merchants} from './merchant-progress';

/** Regions whose wandering merchant sells each card. */
export const merchantRegions: ReadonlyMap<string, readonly string[]> = merchants.reduce((regions, group) => {
  for (const card of group.cards) regions.set(card.id, [...new Set([...(regions.get(card.id) ?? []), group.region])]);
  return regions;
}, new Map<string, string[]>());

/** Name of the merchant card pack each card can come from. */
export const merchantPackNames: ReadonlyMap<string, string> = new Map(merchantPacks.flatMap(pack => pack.cards.map(card => [card.id, pack.name] as const)));
