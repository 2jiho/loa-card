import {useMemo} from 'react';
import {cardsToCollect, nextCardGoals} from '../../domain/next-cards';
import type {RaidOwned} from '../../domain/raid-progress';
import type {RaidRole} from '../../domain/raid-ranking';
import {bosses} from './bosses';
import {STAT, useCardMasters} from './use-card-masters';

/** Cards to collect for the listed raids, every gate counted alike. */
export function useCardsToCollect(cards: RaidOwned[], complete: boolean, role: RaidRole) {
  const {masters, error, retry} = useCardMasters();
  const collect = useMemo(() => masters && cardsToCollect(
    nextCardGoals({...masters, cards, complete, role, gates: bosses.flatMap(boss => boss.gates), stat: STAT}), role), [masters, cards, complete, role]);
  return {collect, error, retry};
}
