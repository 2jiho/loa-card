import type { ScannedCard, ScannerState } from '../card-scanner/public';
import type { GrowthCard, GrowthMaster } from './optimizer';
import { bookEffectActive, trustedInventory } from './optimizer';
import type { GrowthSequenceStep } from './growth-sequence';

export type GrowthCompletion = {
  label: string;
  cardsBefore: ScannedCard[];
  pointsBefore: NonNullable<ScannerState['growthPoints']>;
  estimatedBefore: boolean;
};

/** What to raise in the game: `cards` may list members that stay as they are. */
export type CardUpgrades = { label: string; cards: { id: string; from: number; to: number }[] };

/** Recheck each upgrade against the current inventory; costs come from the master, never the plan. */
function spend(state: ScannerState, master: Pick<GrowthMaster, 'cards'>, upgrades: CardUpgrades['cards']) {
  const { owned, valid } = trustedInventory(master, state.cards);
  const catalog = new Map(valid.map(c => [c.id, c]));
  const changed = new Map<string, ScannedCard>(), costs = new Map<string, { xp: number; copies: number }>();
  let xp = 0;
  for (const upgrade of upgrades) {
    const card = owned.get(upgrade.id), definition = catalog.get(upgrade.id);
    if (!card || !definition || changed.has(upgrade.id) || card.awakening !== upgrade.from || !Number.isInteger(upgrade.to) ||
        upgrade.to <= upgrade.from || upgrade.to > definition.steps.length)
      throw new Error('카드 목록이 바뀌었어요. 다시 계산해 주세요.');
    const cost = definition.steps.slice(upgrade.from, upgrade.to).reduce((n, s) =>
      ({ xp: n.xp + s.xp, copies: n.copies + s.copies }), { xp: 0, copies: 0 });
    if (card.extraCopies! < cost.copies)
      throw new Error('성장에 필요한 장수와 가진 장수가 맞지 않아요. 다시 계산해 주세요.');
    xp += cost.xp;
    costs.set(upgrade.id, cost);
    const original = state.cards.find(c => c.id === upgrade.id)!;
    // Do not set scanner manual-field locks: a later scan must replace these values.
    changed.set(upgrade.id, { ...original, awakening: upgrade.to, extraCopies: card.extraCopies! - cost.copies });
  }
  return { owned, valid, changed, costs, xp };
}

function commit(state: ScannerState, label: string, changed: Map<string, ScannedCard>, xp: number): ScannerState {
  const points = state.growthPoints!;
  return { ...state, cards: state.cards.map(c => changed.get(c.id) ?? c),
    growthPoints: { ...points, current: points.current - xp }, growthPointsEstimated: true,
    growthHistory: [...(state.growthHistory ?? []), {
      label, cardsBefore: state.cards.filter(c => changed.has(c.id)),
      pointsBefore: points, estimatedBefore: state.growthPointsEstimated ?? false,
    }] };
}

/** Commit one independent goal, such as the next stage of a raid set. */
export function completeCards(state: ScannerState, cards: GrowthCard[], { label, cards: members }: CardUpgrades): ScannerState {
  const upgrades = members.filter(card => card.to !== card.from);
  if (!upgrades.length) throw new Error('성장할 카드가 없어요. 다시 계산해 주세요.');
  const { changed, xp } = spend(state, { cards }, upgrades);
  const points = state.growthPoints;
  if (!points || !Number.isSafeInteger(points.current) || points.current < xp)
    throw new Error('보유 경험치를 다시 확인해 주세요.');
  return commit(state, label, changed, xp);
}

/** Commit only the first executable step: later rows assume earlier spending. */
export function completeGrowth(state: ScannerState, master: GrowthMaster, step: GrowthSequenceStep): ScannerState {
  const a = step.available, points = state.growthPoints;
  if (step.status !== 'ready' || a.missingCopies || a.conditional || a.usedXp !== a.xp || !a.cards.length)
    throw new Error('앞의 달성 가능한 단계부터 완료해 주세요.');
  if (!points || !Number.isSafeInteger(points.current) || points.current < a.xp)
    throw new Error('보유 경험치를 다시 확인해 주세요.');
  if (a.cards.some(card => card.absent || card.missing)) throw new Error('카드 목록이 바뀌었어요. 다시 계산해 주세요.');
  const { owned, valid, changed, costs, xp } = spend(state, master, a.cards);
  if (a.cards.some(card => costs.get(card.id)!.xp !== card.xp || costs.get(card.id)!.copies !== card.copies))
    throw new Error('성장에 필요한 장수와 가진 장수가 맞지 않아요. 다시 계산해 주세요.');
  if (xp !== a.xp || points.current - xp !== a.remainingXp)
    throw new Error('경험치가 바뀌었어요. 다시 계산해 주세요.');
  const levels = new Map(valid.map(card => [card.id, changed.get(card.id)?.awakening ?? owned.get(card.id)!.awakening!]));
  const books = new Map(master.books.map(book => [book.id, book]));
  if (!a.requirements?.length || a.requirements.some(requirement => {
    const book = books.get(requirement.bookId);
    const effect = book?.effects.find(effect => effect.target === requirement.target &&
      effect.threshold === requirement.threshold && effect.requiredCount === requirement.requiredCount);
    return !book || !effect || !bookEffectActive(book,effect,levels);
  })) throw new Error('도감에 필요한 카드가 바뀌었어요. 다시 계산해 주세요.');
  return commit(state, step.books.join(' · '), changed, xp);
}

export function undoGrowth(state: ScannerState): ScannerState {
  const last = state.growthHistory?.at(-1);
  if (!last) return state;
  const before = new Map(last.cardsBefore.map(c => [c.id, c]));
  return { ...state, cards: state.cards.map(c => before.get(c.id) ?? c), growthPoints: last.pointsBefore,
    growthPointsEstimated: last.estimatedBefore, growthHistory: state.growthHistory!.slice(0, -1) };
}
