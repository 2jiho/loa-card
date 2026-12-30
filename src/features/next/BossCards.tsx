import {useMemo, useState} from 'react';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import {currentBookProgress} from '../../domain/growth';
import {largestFirst, nextCardGoals} from '../../domain/next-cards';
import type {Gate, NextGoal} from '../../domain/next-cards';
import {ELEMENTS, stageText} from '../../domain/raid-progress';
import type {Element, RaidMaster, RaidOwned} from '../../domain/raid-progress';
import {allRaidProgress, bestRaidDamage, raidDamage, strongestEffects} from '../../domain/raid-ranking';
import {CardName} from '../../shared/ui/CardName';
import {CardThumbnail} from '../../shared/ui/CardThumbnail';
import {primaryStatLabel, primaryStatsAreGrouped} from '../growth/public';
import type {CardUpgrades, GrowthMaster} from '../growth/public';
import {merchantSources} from '../merchants/public';
import {bosses} from './bosses';
import type {Boss} from './bosses';
import {customBoss, WEAKNESSES} from './settings';
import type {NextSettings} from './settings';
import {STAT, useCardMasters} from './use-card-masters';
import './next.css';

const FIRST = 3, MORE = 5;
type Filter = 'all' | 'ready' | 'collect';
const filters: Record<Filter, string> = {all: '전체', ready: '가진 카드로 가능', collect: '더 모아야 가능'};
const number = (value: number) => value.toLocaleString('ko-KR');
const percent = (value: number, digits: number) => `${(Math.round((value * 100 + 1e-9) * 10 ** digits) / 10 ** digits).toFixed(digits)}%`;
const level = (from: number, to: number, absent: boolean) => absent ? to ? `등록 → ${to}각` : '등록' : `${from}각 → ${to}각`;
const goalName = (goal: NextGoal) => `${goal.name}${goal.others ? ` 외 ${goal.others}개` : ''}${goal.stage ? ` ${stageText(goal.stage)}` : ''}`;
/** Items sharing a key, in first-seen order. */
function groupBy<T>(items: readonly T[], key: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...groups.get(key(item)) ?? [], item]);
  return [...groups];
}
/** "1관", or "1·2관"; nothing when it covers the whole raid. */
const gateLabel = (indices: number[], total: number) => indices.length === total ? '' : `${indices.map(index => index + 1).join('·')}관 `;

type Shared = {
  growth: GrowthMaster; raid: RaidMaster; role: NextSettings['role']; xp?: number; busy: boolean; filter: Filter;
  names: ReadonlyMap<string, {name: string; rarity: number}>; artworkById: ReadonlyMap<string, string | undefined>; onComplete: (goal: NextGoal) => void;
};

export function BossCards({cards, complete, busy, xp, artworkById, settings, onSettings, onComplete}: {
  cards: RaidOwned[]; complete: boolean; busy: boolean; xp?: number; artworkById: ReadonlyMap<string, string | undefined>;
  settings: NextSettings; onSettings: (settings: NextSettings) => void;
  onComplete: (cards: GrowthMaster['cards'], upgrades: CardUpgrades) => void;
}) {
  const {role, custom} = settings;
  const {masters, error, retry} = useCardMasters();
  const [filter, setFilter] = useState<Filter>('all');
  const names = useMemo(() => new Map(masters?.growth.cards.map(card => [card.id, card])), [masters]);
  const shown = useMemo(() => [...bosses, customBoss(settings)], [settings]);
  const results = useMemo(() => {
    if (!masters) return null;
    const effects = strongestEffects(allRaidProgress(masters.raid, cards, complete));
    const families = new Map(currentBookProgress(masters.growth, cards).targets.map(item => [item.id, item]));
    const goals = shown.map(boss => nextCardGoals({...masters, cards, complete, role, gates: boss.gates, stat: STAT}));
    return {effects, families, goals: goals.map(list => largestFirst(list.filter(goal => goal.kind !== 'stat'), role)),
      stats: largestFirst(goals[0].filter(goal => goal.kind === 'stat'), role)};
  }, [masters, cards, complete, role, shown]);
  const shared = masters && {...masters, role, xp, busy, filter, names, artworkById,
    onComplete: (goal: NextGoal) => onComplete(masters.growth.cards, {label: goalName(goal), cards: goal.cards})};
  return <section className="boss-cards" aria-label="보스별 카드 효과">
    <div className="panel boss-intro">
      <div className="next-heading"><h2>보스별</h2><details className="next-help"><summary>계산 기준</summary>
        <p>보스마다 내 카드가 올려 주는 피해와, 다음에 올리면 더 세지는 효과를 큰 것부터 보여 줘요. 작은 효과에 경험치를 먼저 쓰면 큰 세트에 쓸 경험치가 모자랄 수 있어요.</p>
        <p>속성 피해는 내 대표 효과 가운데 그 보스에게 가장 센 속성으로 계산한 추정값이에요. 게임에 ‘조금 약함’으로 나오는 약점은 5%, ‘약함’은 10%, ‘매우 약함’은 15%로 계산해요. 공식 수치가 아니라 유저 자료예요. 10%와 15%는 실제로 재 본 값이고, 5%는 재 본 자료를 찾지 못했어요. 계열 피해는 보유 효과를 모두 더한 값이에요.</p>
        <p>관문마다 약점이나 계열이 다르면 어느 관문에 적용되는지 적었어요. 순서는 관문들의 평균으로 정해요.</p>
        {role === 'support' && <p>서포터는 파티가 보스의 약점 속성으로 공격한다고 보고 파티 피해를 먼저 보여 줘요. 계열 피해는 서포터 자신의 피해에만 적용돼요.</p>}
        <p>효과마다 따로 계산해서, 하나를 올린 뒤에는 수치와 순서가 달라질 수 있어요. 전투력은 계산하지 않아요.</p>
        <p>보스의 약점과 계열은 2026년 12월 29일 나무위키를 따랐어요. 게임과 다르면 ‘다른 보스’에서 직접 골라 주세요.</p>
      </details></div>
      <div className="next-controls">
        <ToggleButtonGroup value={role} exclusive size="small" aria-label="역할" onChange={(_, value) => { if (value) onSettings({...settings, role: value}); }}>
          <ToggleButton value="dealer">딜러</ToggleButton><ToggleButton value="support">서포터</ToggleButton></ToggleButtonGroup>
        <ToggleButtonGroup value={filter} exclusive size="small" aria-label="보여 줄 효과" onChange={(_, value) => { if (value) setFilter(value); }}>
          {(Object.keys(filters) as Filter[]).map(key => <ToggleButton key={key} value={key}>{filters[key]}</ToggleButton>)}</ToggleButtonGroup>
      </div>
      {!complete && <p className="next-note">스캔을 끝까지 마치기 전이라 아직 못 읽은 카드는 추천에서 빠져 있어요.</p>}
      {error ? <p role="alert">{error} <button onClick={retry}>다시 불러오기</button></p> : !results && <p role="status">카드 자료 불러오는 중</p>}
    </div>
    {results && shared && <>
      {shown.map((boss, index) => <BossPanel key={boss.id} boss={boss} goals={results.goals[index]} effects={results.effects} families={results.families} {...shared}>
        {boss.id === 'custom' && <div className="next-controls">
          <TextField select size="small" label="약점 속성" value={custom.element ?? ''} slotProps={{select: {native: true}, inputLabel: {shrink: true}}}
            onChange={event => onSettings({...settings, custom: {...custom, element: (event.target.value || null) as Element | null}})}>
            {(Object.keys(ELEMENTS) as Element[]).filter(value => value !== 'general').map(value => <option key={value} value={value}>{ELEMENTS[value]}속성</option>)}
            <option value="">없음</option></TextField>
          {custom.element && <TextField select size="small" label="약점 정도" value={custom.weaknessBonus} slotProps={{select: {native: true}, inputLabel: {shrink: true}}}
            onChange={event => onSettings({...settings, custom: {...custom, weaknessBonus: Number(event.target.value)}})}>
            {WEAKNESSES.map(([value, label]) => <option key={value} value={value}>{label} {value}%</option>)}</TextField>}
          <TextField select size="small" label="계열" value={custom.target} slotProps={{select: {native: true}, inputLabel: {shrink: true}}}
            onChange={event => onSettings({...settings, custom: {...custom, target: event.target.value}})}>
            {shared.growth.targets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</TextField>
        </div>}
      </BossPanel>)}
      {filter !== 'ready' && results.stats.length > 0 && <section className="panel boss-panel" aria-label="등록하면 능력치가 오르는 카드">
        <h3>등록하면 능력치가 오르는 카드</h3><p className="next-note">모든 보스에 적용돼요. 피해로 바꿔 비교할 수 없어 따로 모았어요.</p>
        <GoalList goals={results.stats} total={1} {...shared} /></section>}
    </>}
  </section>;
}

function BossPanel({boss, goals, effects, families, children, ...shared}: Shared & {
  boss: Boss; goals: NextGoal[]; effects: ReturnType<typeof strongestEffects>; families: ReadonlyMap<string, {name: string; current: number; maximum: number}>; children?: React.ReactNode;
}) {
  const {role, raid, filter} = shared, total = boss.gates.length;
  const grouped = (key: (gate: Gate) => string) => groupBy(boss.gates.map((gate, index) => ({gate, index})), item => key(item.gate)).map(([, items]) => items);
  const meters = grouped(gate => `${gate.element}:${gate.weaknessBonus}`).filter(([{gate}]) => role === 'dealer' || gate.element).map(items => {
    const {gate} = items[0], element = gate.element ?? 'holy', bonus = gate.element ? gate.weaknessBonus : 0;
    return {key: `${gate.element}`, element: gate.element, gates: gateLabel(items.map(item => item.index), total),
      now: raidDamage(effects, role, element, bonus).boost, best: bestRaidDamage(raid, role, element, bonus).boost};
  });
  const finished = meters.length > 0 && meters.every(meter => meter.now >= meter.best - 1e-9);
  return <section className="panel boss-panel" aria-label={boss.name}>
    <h3>{boss.name}</h3>
    {children}
    <p className="next-note">{grouped(gate => gate.target).map(items => {
      const family = families.get(items[0].gate.target)!;
      return `${gateLabel(items.map(item => item.index), total)}${family.name} 계열 피해 +${percent(family.current / 10000, 2)}`;
    }).join(' · ')}</p>
    {meters.map(meter => <div key={meter.key} className="boss-meter">
      <div><span>{meter.gates}{meter.element ? `${ELEMENTS[meter.element]}속성 ${role === 'support' ? '파티 피해' : '약점 피해'}` : '약점 없음 · 속성 피해'}</span>
        <strong className={meter.element ? `boss-${meter.element}` : ''}>+{percent(meter.now, 1)}</strong></div>
      <div className="boss-bar" aria-hidden="true"><i className={meter.element ? `boss-${meter.element}` : ''} style={{width: `${meter.best ? Math.min(100, meter.now / meter.best * 100) : 0}%`}} /></div>
      <small>대표 효과로 최대 +{percent(meter.best, 1)}</small>
    </div>)}
    {finished && filter === 'all' && <p className="boss-done">대표 효과는 다 올렸어요.</p>}
    <GoalList goals={goals} total={total} {...shared} />
  </section>;
}

function GoalList({goals, total, ...shared}: Shared & {goals: NextGoal[]; total: number}) {
  const [limit, setLimit] = useState(FIRST);
  const {filter} = shared;
  const rows = goals.filter(goal => filter === 'all' || (filter === 'ready') === (goal.missing === 0));
  if (!rows.length) return <p className="next-note">{filter === 'ready' ? '가진 카드만으로 올릴 수 있는 효과가 없어요.' : filter === 'collect' ? '더 모을 카드가 없어요.' : '더 올릴 효과가 없어요.'}</p>;
  return <>
    <ul className="boss-goals">{rows.slice(0, limit).map(goal => <GoalRow key={goal.key} goal={goal} total={total} {...shared} />)}</ul>
    {rows.length > limit && <Button color="inherit" size="small" onClick={() => setLimit(n => n + MORE)}>{Math.min(MORE, rows.length - limit)}개 더 보기</Button>}
  </>;
}

function GoalRow({goal, total, growth, role, xp, busy, names, artworkById, onComplete}: Shared & {goal: NextGoal; total: number}) {
  const ready = goal.missing === 0, affordable = ready && xp !== undefined && goal.xp <= xp;
  const [only] = goal.cards, single = goal.kind !== 'raid' && goal.cards.length === 1;
  const title = single ? `${names.get(only.id)?.name ?? only.id} ${level(only.from, only.to, only.absent)}` : goalName(goal);
  const sellers = single && goal.missing > 0 ? merchantSources.get(only.id) : undefined;
  const target = growth.targets.find(item => item.id === goal.target)?.name;
  // Gates of one goal gain the same unless their weaknesses differ.
  const gains = goal.kind === 'stat' ? [`${primaryStatsAreGrouped(growth) ? `${primaryStatLabel} 각` : '힘'} +${number(goal.gain)}`]
    : groupBy(goal.gates, item => percent(item.gain, 2)).map(([gain, items]) => `${gateLabel(items.map(item => item.gate), total)}${goal.kind === 'damage' ? `${target} 계열 ` : role === 'support' ? '파티 피해 ' : '피해 '}+${gain}p`);
  return <li><details>
    <summary>
      <span className="boss-goal-name"><b>{title}</b>
        <small>{goal.kind === 'raid' ? '대표 효과' : single ? `보유 효과 · ${goalName(goal)}` : '보유 효과'}</small>
        <small>{ready ? xp === undefined ? <span>가진 카드로 가능</span> : <span className={affordable ? 'next-ok' : 'next-short'}>{affordable ? '지금 가능' : '경험치 부족'}</span>
          : <span className="next-short">{goal.missing}장 부족</span>}{goal.xp > 0 && ` · 경험치 ${number(goal.xp)}`}{sellers && ` · 떠돌이 상인 ${sellers.join(', ')}`}</small></span>
      <strong>{gains.map(text => <span key={text}>{text}</span>)}</strong>
    </summary>
    <div className="boss-goal-body">
      <ul className="next-members">{goal.cards.map(card => {
        const info = names.get(card.id), artwork = artworkById.get(card.id), sellers = card.missing ? merchantSources.get(card.id) : undefined;
        return <li key={card.id} className="next-card">
          <CardThumbnail src={artwork ? `${import.meta.env.BASE_URL}scanner/artwork/${artwork}` : ''} alt="" width={40} height={60} />
          <div className="next-body"><CardName name={info?.name ?? card.id} rarity={info?.rarity ?? 0} />
            <span className="next-level">{level(card.from, card.to, card.absent)}{card.missing > 0 && <span className="next-short"> · {card.missing}장 부족</span>}</span>
            {sellers && <small>떠돌이 상인 {sellers.join(', ')}</small>}</div></li>;
      })}</ul>
      {affordable && <button className="secondary next-complete" disabled={busy} onClick={() => onComplete(goal)}
        aria-label={`${goalName(goal)} 성장 완료`} title="게임에서 표시된 카드의 성장을 모두 마친 뒤 눌러 주세요.">성장 완료</button>}
    </div>
  </details></li>;
}
