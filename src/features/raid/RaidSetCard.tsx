import { CardName } from '../../shared/ui/CardName';
import { effectText, elementClass, elementLabel, stageGroups, stageText } from './raid-progress';
import type { RaidMaster, RaidProgress, RaidSet } from './raid-progress';
import type { CardUpgrades } from '../growth/public';

const roles = { dealer: '딜러', support: '서포터', other: '방어·보조' };

export function RaidSetCard({ set, master, progress, xp, busy, onComplete }: {
  set: RaidSet; master: RaidMaster; progress: RaidProgress; xp?: number; busy: boolean; onComplete: (upgrades: CardUpgrades) => void;
}) {
  const stages = stageGroups(set).map(({ stage, effects }) => ({ stage, effects, active: progress.active.includes(stage) }));
  const maximum = Math.max(0, ...set.stages.map(stage => stage.awakening));
  const { next } = progress;
  const plan = next?.plan;
  const changes = plan?.selected.filter(choice => choice.to > choice.from || choice.register) ?? [];
  const xpKnown = xp !== undefined && Number.isSafeInteger(xp) && xp >= 0;
  const canGrow = !!plan && plan.missing === 0 && xpKnown && plan.xp <= xp;
  return <article className={`raid-set${next ? '' : ' raid-set-max'}`}>
    <header><div><span className={`raid-element ${elementClass(set)}`}>{elementLabel(set)}</span>
      <span className="raid-role">{roles[set.role]}</span>
      <h3>{set.alias}</h3></div>
      <div className="raid-total"><strong>{maximum ? progress.total : progress.registered}<small>{maximum ? '각' : ` / ${set.cardIds.length}장`}</small></strong>
        <span>{progress.unknown ? '읽은 카드로만 계산' : `${progress.registered} / ${set.cardIds.length}장 등록`}</span></div>
    </header>
    <ul className="raid-stages" aria-label="대표 효과 단계">{stages.map(({ stage, effects, active }) => <li key={`${stage.count}:${stage.awakening}`} className={active ? 'is-active' : ''}>
      <b>{active ? '✓ ' : ''}{stageText(stage)}<span className="raid-sr-only"> {active ? '달성' : '미달성'}</span></b><span>{effects.map(effectText).join(', ')}</span>
    </li>)}</ul>
    {maximum > 0 && <div className="raid-potential"><span>현재 <b>{progress.total}각</b></span><span>→</span><span>보유 카드 성장 <b>{progress.growth.total}각</b>{progress.growth.uncertain ? ' 이상 · 읽은 카드로만 계산' : ''}</span></div>}
    <ul className="raid-members">{progress.members.map(member => <li key={member.card.id} className={member.status === 'known' ? '' : 'is-unselected'}>
      <CardName name={member.card.name} rarity={member.card.rarity} />
      <span>{member.status === 'known' ? member.card.steps.length ? `${member.awakening}각` : '등록' : member.status === 'missing' ? '미등록' : '못 읽음'}</span>
    </li>)}</ul>
    {next && <div className={`raid-next${canGrow ? ' can-grow' : ''}`}>
      <strong>다음 {stageText(next.stage)}</strong><span>{!plan ? '카드를 다 읽으면 계산해요' : plan.missing > 0 ? `카드 ${plan.missing}장 더 필요` : canGrow ? '지금 성장 가능' : xpKnown ? '경험치 부족' : '카드는 충분 · 보유 경험치 모름'}</span>
    </div>}
    {next && changes.length > 0 && <details className="raid-details" open={canGrow}><summary>성장할 카드 보기</summary>
      <div className="raid-growth"><h4>{stageText(next.stage)}까지 · 경험치 {plan!.xp.toLocaleString()}</h4>
        {changes.map(choice => <p key={choice.id}><span>{master.cards.find(card => card.id === choice.id)!.name} <b>{choice.register ? '등록' : `${choice.from}각`}{choice.to > 0 && ` → ${choice.to}각`}</b></span>
          <span>{choice.missing ? `${choice.missing}장 부족` : '보유 카드 사용'}</span></p>)}
      </div>
    </details>}
    {next && canGrow && changes.length > 0 && <button className="secondary raid-complete" disabled={busy}
      title="게임에서 위 카드의 성장을 모두 마친 뒤 눌러 주세요."
      onClick={() => onComplete({ label: `${set.alias} ${stageText(next.stage)}`, cards: changes })}>성장 완료</button>}
  </article>;
}
