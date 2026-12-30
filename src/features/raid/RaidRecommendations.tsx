import { ELEMENTS, stageText } from './raid-progress';
import type { Element } from './raid-progress';
import type { RaidResult, RaidRole, RaidUpgrade } from './raid-ranking';

const percent = (value: number) => (Math.round((value * 100 + 1e-9) * 100) / 100).toFixed(2);
const xpState = (needed: number, xp?: number) => xp === undefined ? '보유 경험치 모름' : needed > xp ? '경험치 부족' : '지금 성장 가능';

function basis(result: RaidResult, role: RaidRole, element: Element) {
  if (!result.element) return role === 'support' ? `파티의 ${ELEMENTS[element]}속성 피해를 올리는 효과가 없어요.` : '공격 속성을 부여하는 세트가 아직 없어요.';
  if (role === 'support') return `파티의 ${ELEMENTS[element]}속성 피해 +${percent(result.damage)}%`;
  const parts = [result.damage ? `속성 피해 +${percent(result.damage)}%` : '속성 피해 효과 없음'];
  if (result.weakness) parts.push(`보스 취약 +${percent(result.weakness)}%`);
  return parts.join(' · ');
}

function Choice({ result, role, element, grow, unchanged, xp, onSelect }: {
  result: RaidResult; role: RaidRole; element: Element; grow: boolean; unchanged: boolean; xp?: number; onSelect: (id: string) => void;
}) {
  return <div className={`raid-choice ${grow ? 'is-growth' : 'is-current'}`}>
    <span className="raid-choice-label">{grow ? '보유 카드로 성장 후' : '지금 적용되는 효과'}</span>
    <div className="raid-choice-main">
      <strong>{result.element ? `${ELEMENTS[result.element]}속성` : '적용 효과 없음'}</strong>
      <span className="raid-choice-gain">+{percent(result.boost)}<small>%</small></span>
    </div>
    <small>{basis(result, role, element)}</small>
    {result.sets.length > 0 && <div className="raid-choice-sets">{result.sets.map(set =>
      <button key={set.id} onClick={() => onSelect(set.id)}>{set.alias}</button>)}</div>}
    <div className="raid-choice-meta">
      <span>{grow ? unchanged ? '성장해도 달라지지 않아요' : `경험치 ${result.xp.toLocaleString()}` : '장착 없이 항상 적용'}{result.uncertain ? ' · 읽은 카드로만 계산' : ''}</span>
      {grow && !unchanged && <span className={xp !== undefined && result.xp <= xp ? 'ready' : 'needs-xp'}>{xpState(result.xp, xp)}</span>}
    </div>
  </div>;
}

export function RaidRecommendations({ current, growth, upgrades, role, element, xp, onSelect }: {
  current: RaidResult; growth: RaidResult; upgrades: RaidUpgrade[]; role: RaidRole; element: Element; xp?: number; onSelect: (id: string) => void;
}) {
  return <>
    <div className="raid-recommendations" role="group" aria-label={`${ELEMENTS[element]}속성 피해 비교`}>
      <Choice result={current} role={role} element={element} grow={false} unchanged={false} onSelect={onSelect} />
      <Choice result={growth} role={role} element={element} grow unchanged={growth.boost <= current.boost + 1e-9} xp={xp} onSelect={onSelect} />
    </div>
    <section className="raid-upgrades" aria-label="다음에 올릴 세트">
      <h3>다음에 올릴 세트</h3>
      {upgrades.length === 0 ? <p className="raid-muted">{ELEMENTS[element]}속성 기준으로는 한 세트만 더 올려서 높일 방법이 없어요. 다른 속성은 위에서 바꿔 확인해 주세요.</p> :
        <ul>{upgrades.slice(0, 4).map(row => <li key={row.set.id}><button onClick={() => onSelect(row.set.id)}>
          <span className="raid-upgrade-name"><b>{row.set.alias}</b><small>{stageText(row.stage)} · {row.plan.missing ? `카드 ${row.plan.missing}장 더 필요` : row.plan.xp ? xpState(row.plan.xp, xp) : '지금 가능'}{row.plan.xp > 0 && ` · 경험치 ${row.plan.xp.toLocaleString()}`}</small></span>
          <span className="raid-upgrade-gain">+{percent(row.gain)}%p</span>
        </button></li>)}</ul>}
    </section>
  </>;
}
