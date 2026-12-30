/** Public surface of the merchants feature. Other features import only this file. */
import {merchantPacks, merchants} from './merchant-progress';

/** Where wandering merchants sell each card: region names, or the name of the card pack holding it. */
export const merchantSources: ReadonlyMap<string, readonly string[]> = [
  ...merchants.map(({region, cards}) => ({name: region, cards})), ...merchantPacks,
].reduce((sources, {name, cards}) => {
  for (const card of cards) sources.set(card.id, [...new Set([...(sources.get(card.id) ?? []), name])]);
  return sources;
}, new Map<string, string[]>());
