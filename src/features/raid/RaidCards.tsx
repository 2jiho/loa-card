import { useEffect, useMemo, useRef, useState } from 'react';
import { ELEMENTS, effectText, elementClass } from './raid-progress';
import type { Element, RaidMaster, RaidOwned } from './raid-progress';
import { allRaidProgress, raidOverview, raidSetOrder, raidUpgrades, strongestEffects } from './raid-ranking';
import type { RaidRole } from './raid-ranking';
import { RaidRecommendations } from './RaidRecommendations';
import { RaidSetCard } from './RaidSetCard';
import type { CardUpgrades } from '../growth/public';
import './raid.css';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Button from '@mui/material/Button';
import Popover from '@mui/material/Popover';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import {loadRaidMaster} from '../../data/catalog';

const elementMark = (element: Element | 'all' | null) => element === null ? '기타' : element === 'all' ? '모두' : ELEMENTS[element];

export function RaidCards({ cards, complete, xp, busy, onComplete }: {
  cards: RaidOwned[]; complete: boolean; xp?: number; busy: boolean; onComplete: (cards: RaidMaster['cards'], upgrades: CardUpgrades) => void;
}) {
  const [master, setMaster] = useState<RaidMaster | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [role, setRole] = useState<RaidRole>('dealer');
  const [element, setElement] = useState<Element>('holy');
  const [bonus, setBonus] = useState(5);
  const [focused, setFocused] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [infoAnchor, setInfoAnchor] = useState<HTMLButtonElement | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    void loadRaidMaster(abort.signal)
      .then(setMaster).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [attempt]);
  const progresses = useMemo(() => master ? allRaidProgress(master, cards, complete) : [], [master, cards, complete]);
  const effects = useMemo(() => [...strongestEffects(progresses).values()], [progresses]);
  const comparison = useMemo(() => master && { ...raidOverview(master, cards, complete, role, element, bonus, progresses),
    upgrades: raidUpgrades(master, cards, complete, role, [{ element, weaknessBonus: bonus }], progresses) }, [master, cards, complete, role, element, bonus, progresses]);
  const sets = useMemo(() => master ? raidSetOrder(master, role, element) : [], [master, role, element]);
  const selectedSet = sets.find(set => set.id === focused) ?? comparison?.current.sets[0] ?? sets[0];
  const progressOf = (id: string) => progresses.find(progress => progress.set.id === id)!;
  useEffect(() => {
    const list = listRef.current;
    const button = list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (list && button && (button.offsetTop < list.scrollTop || button.offsetTop + button.offsetHeight > list.scrollTop + list.clientHeight)) {
      list.scrollTop = Math.max(0, button.offsetTop - (list.clientHeight - button.offsetHeight) / 2);
    }
  }, [selectedSet?.id, sets]);
  const changeRole = (value: RaidRole) => { setRole(value); setFocused(null); if (value === 'dealer' && element === 'general') setElement('holy'); };
  return <section className="panel raid-cards" aria-label="대표 효과">
    <div className="raid-heading"><h2>대표 효과</h2>
      <ToggleButtonGroup value={role} exclusive size="small" aria-label="역할" onChange={(_, value) => { if (value) changeRole(value); }}>
        <ToggleButton value="dealer">딜러</ToggleButton><ToggleButton value="support">서포터</ToggleButton>
      </ToggleButtonGroup>
    </div>
    <div className={`raid-elements${role === 'support' ? ' has-general' : ''}`} role="group" aria-label={role === 'support' ? '파티 공격 속성' : '보스 취약 속성'}>
      {Object.entries(ELEMENTS).filter(([value]) => role === 'support' || value !== 'general').map(([value, label]) => <button key={value} aria-pressed={element === value}
        className={`raid-element-${value}`} onClick={() => { setElement(value as Element); setFocused(null); }}>
        <span className="raid-element-mark" aria-hidden="true">{label}</span><span>{label}속성</span></button>)}
    </div>
    {role === 'dealer' && <div className="raid-weakness"><span>보스 취약</span>
      <ToggleButtonGroup value={bonus} exclusive size="small" aria-label="취약 정도" onChange={(_, value) => { if (value !== null) setBonus(value); }}>
        <ToggleButton value={0}>없음</ToggleButton><ToggleButton value={5}>조금 취약 5%</ToggleButton><ToggleButton value={10}>취약 10%</ToggleButton><ToggleButton value={15}>매우 취약 15%</ToggleButton>
      </ToggleButtonGroup>
    </div>}
    <div className="raid-context"><span>{role === 'support' ? `파티가 ${ELEMENTS[element]}속성으로 공격할 때 적용되는 서포터 전용 효과`
      : '가진 카드로 얻은 속성 가운데 피해가 가장 많이 오르는 속성으로 계산'}</span>
    <Button color="inherit" startIcon={<InfoOutlined />} aria-haspopup="dialog" aria-expanded={!!infoAnchor} onClick={event => setInfoAnchor(event.currentTarget)}>계산 방법</Button>
    <Popover open={!!infoAnchor} anchorEl={infoAnchor} onClose={() => setInfoAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { role: 'dialog', 'aria-label': '계산 방법', sx: { width: 440, maxWidth: 'calc(100vw - 32px)', maxHeight: '65dvh', mt: 1, border: '1px solid var(--line)' } } }}>
      <div className="raid-settings-panel">
      <p>카드를 장착하지 않아도 모은 세트의 대표 효과가 항상 적용돼요. 같은 효과가 여러 세트에 있으면 가장 높은 것 하나만 계산해요.</p>
      <p>각성 합은 세트에 있는 카드를 모두 더해요. 게임 안내 화면에 세구빛 7장이 35각으로 나온 것을 보고 정한 기준이에요.</p>
      <p>여러 공격 속성이 있으면 보스 취약을 포함해 피해가 가장 많이 오르는 속성 하나를 써요. 속성 피해는 그 공격 속성이 있어야 적용돼요.</p>
      <p>퍼센트는 추정값이고 공식 계산식이 아니에요. 속성 피해와 보스 취약은 유저 실측에 맞춰 곱해요. ‘모든 속성 피해’는 비슷한 효과 중 가장 강한 하나만 발동한다는 공지에 따라 해당 속성 피해와 비교해 높은 쪽만 써요. 주는 피해에서 실제로 재 본 자료는 아직 없어요. 스킬 자체의 속성과 파티의 서포터 효과는 넣지 않아요.</p>
      <p>성장은 새로 구할 카드가 가장 적은 조합을 고르고, 그중 경험치가 가장 적게 드는 조합을 골라요. 카드에 이미 넣은 경험치는 비용에서 빼지 않아요.</p>
      <p>효과 수치는 <a href="https://lostark.game.onstove.com/News/Notice/Views/13623" target="_blank" rel="noreferrer">2026년 12월 23일 공지</a>의 조정표를 따랐어요. 이때 추가된 ‘모험가의 나침반’과 ‘수호의 부적’은 게임 도감 화면의 값이에요.</p>
      <p>데이터 {master?.version ?? '불러오는 중'}</p>
      </div>
    </Popover></div>
    {!complete && <p className="raid-muted">스캔을 끝까지 마치기 전이라 일부 카드는 아직 몰라요.</p>}
    {error ? <p role="alert">{error} <button onClick={() => { setError(''); setAttempt(n => n + 1); }}>다시 불러오기</button></p> :
      !master || !comparison ? <p role="status">카드 세트 불러오는 중</p> :
        <><RaidRecommendations {...comparison} role={role} element={element} xp={xp} onSelect={setFocused} />
        <details className="raid-details raid-effects"><summary>지금 적용되는 대표 효과 {effects.length}개</summary>
          {effects.length ? <ul>{effects.map(effect => <li key={effect.key}><span>{effectText(effect)}</span><small>{effect.sets.map(set => set.name).join(', ')}</small></li>)}</ul>
            : <p className="raid-muted">아직 달성한 대표 효과가 없어요.</p>}
        </details>
        <div className="raid-list-heading"><h3>세트별 각성 <span>{sets.length}</span></h3><small>현재 → 성장 가능</small></div>
        <div className="raid-browser"><div className="raid-set-list">
          <div className="raid-set-options" ref={listRef} role="group" aria-label="세트 상세 선택">{sets.map(set => {
            const p = progressOf(set.id);
            const awakens = set.stages.some(stage => stage.awakening > 0);
            return <button key={set.id} aria-pressed={selectedSet?.id === set.id} onClick={() => setFocused(set.id)} title={set.alias}>
              <span className={`raid-list-element ${elementClass(set)}`}>{elementMark(set.element)}</span>
              <span className="raid-list-name">{set.alias}</span>
              {awakens ? <span className="raid-list-count"><span>{p.total}</span><i>→</i><b>{p.growth.total}</b><small>각{p.growth.uncertain ? '+' : ''}</small></span>
                : <span className="raid-list-registered">{p.registered} / {set.cardIds.length}장</span>}
            </button>;
          })}</div></div>
          {selectedSet && <RaidSetCard key={selectedSet.id} set={selectedSet} master={master} progress={progressOf(selectedSet.id)} xp={xp} busy={busy} onComplete={upgrades => onComplete(master.cards, upgrades)} />}
        </div></>}
  </section>;
}
