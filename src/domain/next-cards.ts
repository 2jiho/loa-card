import { collectionCandidates } from './collection-candidates';
import { currentBookProgress, trustedInventory } from './growth';
import type { GrowthMaster } from './growth-types';
import { growthInput } from './live-results';
import type { Element, RaidMaster, RaidOwned, RaidStage } from './raid-progress';
import { raidUpgrades } from './raid-ranking';
import type { RaidRole } from './raid-ranking';
import { statCollectionPlans } from './stat-collection';

/** One boss to compare for. `element` is null when it has no elemental weakness. */
export type Gate = { element: Element | null; weaknessBonus: number; target: string };
export type NextGoalCard = { id: string; from: number; to: number; absent: boolean; missing: number; xp: number };
/** One next effect and everything it takes from the current inventory. Goals are alternatives:
 * their costs and gains are never added up. `gain` is a percentage-point ratio, or stat points for `stat`.
 * `gates` are the indices of the bosses it helps, each with its own gain; stats help everywhere.
 * `increase` is the estimated damage growth averaged over all bosses; stat points have no known damage value. */
export type NextGoal = {
  key: string; kind: 'raid' | 'damage' | 'stat'; name: string; others: number; gain: number; increase: number;
  gates: { gate: number; gain: number }[]; target?: string; stage?: RaidStage; missing: number; xp: number; cards: NextGoalCard[];
};
export type NextUse = { goal: NextGoal; to: number; missing: number };
export type NextCard = { id: string; name: string; rarity: number; from: number; absent: boolean; uses: NextUse[] };
export type NextOptions = {
  growth: GrowthMaster; raid: RaidMaster; cards: RaidOwned[]; complete: boolean; role: RaidRole; gates: readonly Gate[]; stat: string;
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

export function nextCardGoals({ growth, raid, cards, complete, role, gates, stat }: NextOptions): NextGoal[] {
  const steps = new Map([...raid.cards, ...growth.cards].map(card => [card.id, card.steps]));
  const xpOf = (id: string, from: number, to: number) => steps.get(id)!.slice(from, to).reduce((n, step) => n + step.xp, 0);
  // A supporter's effect follows the attribute the party attacks with, unknown without a weakness.
  const bosses = gates.map((gate, index) => ({ gate: index, element: gate.element ?? 'holy', weaknessBonus: gate.element ? gate.weaknessBonus : 0 }))
    .filter(({ gate }) => role === 'dealer' || gates[gate].element);
  const raidGoals = raidUpgrades(raid, cards, complete, role, bosses).map(({ set, stage, plan, gain, increase, gains }): NextGoal => ({
    key: `raid:${set.id}`, kind: 'raid', name: set.alias, others: 0, gain, increase, stage, missing: plan.missing, xp: plan.xp,
    gates: gains.map(item => ({ gate: bosses[item.boss].gate, gain: item.gain })),
    cards: plan.selected.filter(card => card.register || card.to > card.from)
      .map(({ id, from, to, register, missing }) => ({ id, from, to, absent: register, missing, xp: xpOf(id, from, to) })),
  }));
  const input = growthInput(cards.map(card => ({ ...card })), growth.cards, complete);
  const { owned, valid } = trustedInventory(growth, input);
  // Effects of one monster type add up with each other and multiply with everything else.
  const typeDamage = new Map(currentBookProgress(growth, input).targets.map(item => [item.id, item.current / 10000]));
  const damageGoals = [...new Set(gates.map(gate => gate.target))].flatMap(target => {
    const matching = gates.flatMap((gate, index) => gate.target === target ? [index] : []);
    return firstPerBook(collectionCandidates({ master: growth, cards: input, xp: 0, target }, valid, owned)
      .sort((a, b) => a.missingCopies - b.missingCopies || a.xp - b.xp || b.gain - a.gain), candidate => candidate.bookIds)
      .map((candidate): NextGoal => {
        const gain = candidate.gain / 10000;
        return { key: `damage:${target}:${candidate.key}`, kind: 'damage', name: candidate.books[0], others: candidate.books.length - 1, target,
          gain, increase: gain / (1 + (typeDamage.get(target) ?? 0)) * matching.length / gates.length, gates: matching.map(gate => ({ gate, gain })),
          missing: candidate.missingCopies, xp: candidate.xp,
          cards: candidate.cards.map(({ id, from, to, absent, missing, xp }) => ({ id, from, to, absent, missing, xp })) };
      });
  });
  const stats = firstPerBook(statCollectionPlans(growth, input, stat).candidates
    .sort((a, b) => a.cards.length - b.cards.length || b.gain - a.gain), candidate => candidate.books.map(book => book.id));
  const statGoals = stats.map((candidate): NextGoal => ({
    key: `stat:${candidate.key}`, kind: 'stat', name: candidate.books[0].name, others: candidate.books.length - 1, gain: candidate.gain, increase: 0, gates: [],
    missing: candidate.cards.length, xp: 0,
    cards: candidate.cards.map(({ id }) => ({ id, from: 0, to: 0, absent: true, missing: 1, xp: 0 })),
  }));
  return [...raidGoals, ...damageGoals, ...statGoals];
}

/** Party damage and the supporter's own damage are not comparable, so party effects come first.
 * Stat points cannot be compared with damage at all and come last. */
const tier = (goal: NextGoal, role: RaidRole) => goal.kind === 'stat' ? 2 : role === 'support' && goal.kind === 'damage' ? 1 : 0;
const value = (goal: NextGoal) => goal.kind === 'stat' ? goal.gain : goal.increase;
const cheaper = (a: NextGoal, b: NextGoal) => a.missing - b.missing || a.xp - b.xp || a.key.localeCompare(b.key);

/** What makes a boss fight stronger, the largest step first. Efficiency order would spend experience on small
 * steps that a larger set later makes useless. */
export function largestFirst(goals: readonly NextGoal[], role: RaidRole): NextGoal[] {
  return [...goals].sort((a, b) => tier(a, role) - tier(b, role) || value(b) - value(a) || cheaper(a, b));
}

/** Cards still to be collected, each under the goal that returns most per missing copy. */
export function cardsToCollect(goals: readonly NextGoal[], role: RaidRole, names: ReadonlyMap<string, { name: string; rarity: number }> = new Map()): NextCard[] {
  const rows = new Map<string, NextCard>();
  const order = goals.filter(goal => goal.missing > 0).sort((a, b) => tier(a, role) - tier(b, role) ||
    value(b) / b.missing - value(a) / a.missing || cheaper(a, b));
  for (const goal of order) for (const card of goal.cards) {
    if (!card.missing) continue;
    const row = rows.get(card.id) ?? { id: card.id, name: names.get(card.id)?.name ?? card.id, rarity: names.get(card.id)?.rarity ?? 0,
      from: card.from, absent: card.absent, uses: [] };
    row.uses.push({ goal, to: card.to, missing: card.missing });
    rows.set(card.id, row);
  }
  return [...rows.values()];
}
