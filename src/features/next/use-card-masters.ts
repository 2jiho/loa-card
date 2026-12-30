import {useEffect, useState} from 'react';
import {loadGrowthMaster, loadRaidMaster} from '../../data/catalog';
import type {RaidMaster} from '../../domain/raid-progress';
import type {GrowthMaster} from '../growth/public';

/** Collection stat goals follow strength, dexterity and intelligence, which every book raises equally. */
export const STAT = '3';

export function useCardMasters() {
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
  return {masters, error, retry: () => { setError(''); setAttempt(n => n + 1); }};
}
