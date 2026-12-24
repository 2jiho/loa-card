import {useEffect, useMemo, useState} from 'react';
import {loadGrowthMaster, loadRaidMaster} from '../../data/catalog';
import {nextCardGoals, nextCards} from '../../domain/next-cards';
import type {RaidMaster, RaidOwned} from '../../domain/raid-progress';
import type {GrowthMaster} from '../growth/public';
import type {NextSettings} from './settings';

/** Collection stat goals follow strength, dexterity and intelligence, which every book raises equally. */
const STAT = '3';

export function useNextCards(cards: RaidOwned[], complete: boolean, {role, element, target}: NextSettings) {
  const [masters, setMasters] = useState<{growth: GrowthMaster; raid: RaidMaster} | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void Promise.all([loadGrowthMaster(abort.signal), loadRaidMaster(abort.signal)])
      .then(([growth, raid]) => setMasters({growth, raid}))
      .catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '카드 자료를 불러오지 못했어요.'); });
    return () => abort.abort();
  }, [attempt]);
  const names = useMemo(() => new Map(masters?.growth.cards.map(card => [card.id, card])), [masters]);
  const lists = useMemo(() => masters && nextCards(nextCardGoals({...masters, cards, complete, role, element, target, stat: STAT}), names),
    [masters, cards, complete, role, element, target, names]);
  const retry = () => { setError(''); setAttempt(n => n + 1); };
  return {growth: masters?.growth ?? null, names, lists, error, retry};
}
