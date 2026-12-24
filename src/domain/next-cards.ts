import { collectionCandidates } from './collection-candidates';
import { trustedInventory } from './growth';
import type { GrowthMaster } from './growth-types';
import { growthInput } from './live-results';
import type { Element, RaidMaster, RaidOwned, RaidStage } from './raid-progress';
import { raidUpgrades } from './raid-ranking';
import type { RaidRole } from './raid-ranking';
import { statCollectionPlans } from './stat-collection';

export type NextGoalCard = { id: string; from: number; to: number; absent: boolean; missing: number; xp: number };
/** One next effect and everything it takes from the current inventory. Goals are alternatives:
 * their costs and gains are never added up. `gain` is a raid boost ratio, hundredths of a percent
 * of collection damage, or stat points, so gains of different kinds are not comparable. */
export type NextGoal = {
  key: string; kind: 'raid' | 'damage' | 'stat'; name: string; others: number; gain: number;
  stage?: RaidStage; missing: number; xp: number; cards: NextGoalCard[];
};
export type NextUse = { goal: NextGoal; to: number; missing: number };
export type NextCard = { id: string; name: string; rarity: number; from: number; absent: boolean; uses: NextUse[] };
export type NextOptions = {
  growth: GrowthMaster; raid: RaidMaster; cards: RaidOwned[]; complete: boolean;
  role: RaidRole; element: Element; weaknessBonus?: number; target: string; stat: string;
};

/** The first of `candidates` for each id, without repeating a candidate that serves several ids. */
function firstPerBook<T>(candidates: T[], ids: (candidate: T) => string[]): T[] {
  const served = new Set<string>();
  return candidates.filter(candidate => {
    const fresh = ids(candidate).filter(id => !served.has(id));
    fresh.forEach(id => served.add(id));
    return fresh.length > 0;
  });
}

export function nextCardGoals({ growth, raid, cards, complete, role, element, weaknessBonus = 10, target, stat }: NextOptions): NextGoal[] {
  const steps = new Map([...raid.cards, ...growth.cards].map(card => [card.id, card.steps]));
  const xpOf = (id: string, from: number, to: number) => steps.get(id)!.slice(from, to).reduce((n, step) => n + step.xp, 0);
  const raidGoals = raidUpgrades(raid, cards, complete, role, element, weaknessBonus).map(({ set, stage, plan, gain }): NextGoal => ({
    key: `raid:${set.id}`, kind: 'raid', name: set.alias, others: 0, gain, stage, missing: plan.missing, xp: plan.xp,
    cards: plan.selected.filter(card => card.register || card.to > card.from)
      .map(({ id, from, to, register, missing }) => ({ id, from, to, absent: register, missing, xp: xpOf(id, from, to) })),
  }));
  const input = growthInput(cards.map(card => ({ ...card })), growth.cards, complete);
  const { owned, valid } = trustedInventory(growth, input);
  const damage = firstPerBook(collectionCandidates({ master: growth, cards: input, xp: 0, target }, valid, owned)
    .sort((a, b) => a.missingCopies - b.missingCopies || a.xp - b.xp || b.gain - a.gain), candidate => candidate.bookIds);
  const damageGoals = damage.map((candidate): NextGoal => ({
    key: `damage:${candidate.key}`, kind: 'damage', name: candidate.books[0], others: candidate.books.length - 1, gain: candidate.gain,
    missing: candidate.missingCopies, xp: candidate.xp,
    cards: candidate.cards.map(({ id, from, to, absent, missing, xp }) => ({ id, from, to, absent, missing, xp })),
  }));
  const stats = firstPerBook(statCollectionPlans(growth, input, stat).candidates
    .sort((a, b) => a.cards.length - b.cards.length || b.gain - a.gain), candidate => candidate.books.map(book => book.id));
  const statGoals = stats.map((candidate): NextGoal => ({
    key: `stat:${candidate.key}`, kind: 'stat', name: candidate.books[0].name, others: candidate.books.length - 1, gain: candidate.gain,
    missing: candidate.cards.length, xp: 0,
    cards: candidate.cards.map(({ id }) => ({ id, from: 0, to: 0, absent: true, missing: 1, xp: 0 })),
  }));
  return [...raidGoals, ...damageGoals, ...statGoals];
}

/** Cards ordered by the cheapest next effect each one leads to: experience for effects that need no
 * more copies, copies for the rest. Cards that only wait for another card are in neither list. */
export function nextCards(goals: NextGoal[], names: ReadonlyMap<string, { name: string; rarity: number }> = new Map()) {
  const order = (a: NextGoal, b: NextGoal) => a.missing - b.missing || a.xp - b.xp || a.key.localeCompare(b.key);
  const group = (selected: NextGoal[], includes: (card: NextGoalCard) => boolean) => {
    const rows = new Map<string, NextCard>();
    for (const goal of [...selected].sort(order)) for (const card of goal.cards) {
      if (!includes(card)) continue;
      const row = rows.get(card.id) ?? { id: card.id, name: names.get(card.id)?.name ?? card.id, rarity: names.get(card.id)?.rarity ?? 0,
        from: card.from, absent: card.absent, uses: [] };
      row.uses.push({ goal, to: card.to, missing: card.missing });
      rows.set(card.id, row);
    }
    return [...rows.values()].sort((a, b) => a.uses[0].goal.missing - b.uses[0].goal.missing ||
      a.uses[0].goal.xp - b.uses[0].goal.xp || b.uses.length - a.uses.length || a.name.localeCompare(b.name, 'ko'));
  };
  return { ready: group(goals.filter(goal => goal.missing === 0), () => true),
    collect: group(goals.filter(goal => goal.missing > 0), card => card.missing > 0) };
}
