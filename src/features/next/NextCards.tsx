import {useEffect, useMemo, useState} from 'react';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import {loadGrowthMaster, loadRaidMaster} from '../../data/catalog';
import {nextCardGoals, nextCards} from '../../domain/next-cards';
import type {NextCard, NextGoal, NextUse} from '../../domain/next-cards';
import {ELEMENTS, stageText} from '../../domain/raid-progress';
import type {Element, RaidMaster, RaidOwned} from '../../domain/raid-progress';
import type {RaidRole} from '../../domain/raid-ranking';
import {CardName} from '../../shared/ui/CardName';
import {CardThumbnail} from '../../shared/ui/CardThumbnail';
import {primaryStatLabel, primaryStatsAreGrouped} from '../growth/public';
import type {GrowthMaster} from '../growth/public';
import {merchantRegions} from '../merchants/public';
import './next.css';

const PAGE = 10, USES = 3;
const STAT = '3';
const number = (value: number) => value.toLocaleString('ko-KR');
const level = (from: number, to: number, absent: boolean) => absent ? to ? `등록 → ${to}각` : '등록' : `${from}각 → ${to}각`;

export function NextCards({cards, complete, xp, artworkById}: {
  cards: RaidOwned[]; complete: boolean; xp?: number; artworkById: ReadonlyMap<string, string | undefined>;
}) {
  const [masters, setMasters] = useState<{growth: GrowthMaster; raid: RaidMaster} | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [role, setRole] = useState<RaidRole>('dealer');
  const [element, setElement] = useState<Element>('holy');
  const [target, setTarget] = useState('126');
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
  const targetName = masters?.growth.targets.find(item => item.id === target)?.name ?? '악마';
  const statName = masters && primaryStatsAreGrouped(masters.growth) ? `${primaryStatLabel} 각` : '힘';
  const gain = (goal: NextGoal) => goal.kind === 'raid' ? `${role === 'support' ? '파티 피해' : '피해'} +${(goal.gain * 100).toFixed(2)}%p`
    : goal.kind === 'damage' ? `${targetName} 계열 피해 +${(goal.gain / 100).toFixed(2)}%p` : `${statName} +${number(goal.gain)}`;
  const row = (kind: 'ready' | 'collect') => (card: NextCard) => <CardRow key={card.id} card={card} kind={kind} xp={xp} gain={gain}
    nameOf={id => names.get(id)?.name ?? id} artwork={artworkById.get(card.id)} />;
  return <section className="panel next-cards" aria-label="다음 카드">
    <div className="next-heading"><h2>다음 카드</h2><details className="next-help"><summary>계산 기준</summary>
      <p>레이드 대표 효과, 도감 계열 피해, 도감 수집 능력치마다 바로 다음 효과 하나씩을 살펴보고 거기에 필요한 카드를 모았어요.</p>
      <p>세 효과는 서로 비교하기 어려워 점수로 합치지 않아요. 순서는 다음 효과가 적은 경험치나 적은 장수로 열리는 카드부터예요.</p>
      <p>효과마다 따로 계산한 값이라, 같은 카드 장수나 경험치를 여러 효과에 나눠 쓰는 것까지는 따지지 않아요. 하나를 올린 뒤에는 순서가 달라질 수 있어요.</p>
      <p>레이드 피해는 보스가 고른 속성에 10% 취약하다고 보고 추정한 값이에요. 공식 계산식이 아니에요.</p>
    </details></div>
    <div className="next-controls">
      <ToggleButtonGroup value={role} exclusive size="small" aria-label="역할" onChange={(_, value) => {
        if (!value) return;
        setRole(value);
        if (value === 'dealer' && element === 'general') setElement('holy');
      }}><ToggleButton value="dealer">딜러</ToggleButton><ToggleButton value="support">서포터</ToggleButton></ToggleButtonGroup>
      <TextField select size="small" label={role === 'support' ? '파티 공격 속성' : '보스 취약 속성'} value={element} onChange={event => setElement(event.target.value as Element)}
        slotProps={{select: {native: true}, inputLabel: {shrink: true}}}>
        {Object.entries(ELEMENTS).filter(([value]) => role === 'support' || value !== 'general').map(([value, label]) => <option key={value} value={value}>{label}속성</option>)}
      </TextField>
      <TextField select size="small" label="도감 계열" value={target} onChange={event => setTarget(event.target.value)}
        slotProps={{select: {native: true}, inputLabel: {shrink: true}}}>
        {(masters?.growth.targets ?? [{id: '126', name: '악마'}]).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </TextField>
    </div>
    {!complete && <p className="next-note">스캔을 끝까지 마치기 전이라 아직 못 읽은 카드는 추천에서 빠져 있어요.</p>}
    {error ? <p role="alert">{error} <button onClick={() => {setError(''); setAttempt(n => n + 1);}}>다시 불러오기</button></p>
      : !lists ? <p role="status">카드 자료 불러오는 중</p> : <>
        <CardList title="지금 올릴 카드" note={xp === undefined ? '가진 카드 장수로 다음 효과까지 올릴 수 있어요 · 보유 경험치 모름' : `가진 카드 장수로 다음 효과까지 올릴 수 있어요 · 보유 경험치 ${number(xp)}`}
          empty="가진 카드만으로 다음 효과를 열 수 있는 카드가 없어요." rows={lists.ready.map(row('ready'))} />
        <CardList title="더 모을 카드" note="적은 장수로 다음 효과가 열리는 순서예요"
          empty="더 모아야 할 카드가 없어요." rows={lists.collect.map(row('collect'))} />
      </>}
  </section>;
}

function CardList({title, note, empty, rows}: {title: string; note: string; empty: string; rows: React.ReactNode[]}) {
  const [limit, setLimit] = useState(PAGE);
  return <section className="next-list" aria-label={title}>
    <h3>{title} <span>{rows.length}종</span></h3><p className="next-note">{note}</p>
    {rows.length ? <ul>{rows.slice(0, limit)}</ul> : <p className="next-note">{empty}</p>}
    {rows.length > limit && <Button color="inherit" size="small" onClick={() => setLimit(n => n + PAGE)}>{Math.min(PAGE, rows.length - limit)}종 더 보기</Button>}
  </section>;
}

function CardRow({card, kind, xp, gain, nameOf, artwork}: {
  card: NextCard; kind: 'ready' | 'collect'; xp?: number; gain: (goal: NextGoal) => string; nameOf: (id: string) => string; artwork?: string;
}) {
  const [first] = card.uses;
  const regions = merchantRegions.get(card.id);
  const companions = (use: NextUse) => use.goal.cards.filter(other => other.id !== card.id)
    .map(other => `${nameOf(other.id)} ${level(other.from, other.to, other.absent)}${other.missing ? ` (${other.missing}장 부족)` : ''}`);
  const line = (use: NextUse) => {
    const {goal} = use, others = companions(use);
    const detail = [use.to !== first.to && level(card.from, use.to, card.absent),
      goal.xp > 0 && `${others.length ? '합계 ' : ''}경험치 ${number(goal.xp)}`, others.length > 0 && `함께 ${others.join(', ')}`].filter(Boolean).join(' · ');
    return <li key={goal.key}>
      <span className="next-use"><b>{goal.kind === 'raid' ? '레이드' : '도감'}</b>
        <span>{goal.name}{goal.others ? ` 외 ${goal.others}개` : ''}{goal.stage ? ` ${stageText(goal.stage)}` : ''}</span><strong>{gain(goal)}</strong></span>
      {detail && <small>{detail}</small>}
    </li>;
  };
  return <li className="next-card">
    <CardThumbnail src={artwork ? `${import.meta.env.BASE_URL}scanner/artwork/${artwork}` : ''} alt="" width={48} height={72} />
    <div className="next-body">
      <div className="next-title"><CardName name={card.name} rarity={card.rarity} />
        <span className="next-level">{level(card.from, first.to, card.absent)}</span>
        {kind === 'ready' ? xp !== undefined && <span className={first.goal.xp <= xp ? 'next-ok' : 'next-short'}>{first.goal.xp <= xp ? '지금 가능' : '경험치 부족'}</span>
          : <span className="next-short">{first.missing}장 부족</span>}
        {kind === 'collect' && regions && <span className="next-region">떠돌이 상인 {regions.join(', ')}</span>}
      </div>
      <ul className="next-uses">{card.uses.slice(0, USES).map(line)}</ul>
      {card.uses.length > USES && <details><summary>효과 {card.uses.length - USES}개 더 보기</summary><ul className="next-uses">{card.uses.slice(USES).map(line)}</ul></details>}
    </div>
  </li>;
}
