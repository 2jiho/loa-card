import { nextRaidPlan, raidProgress } from './raid-progress';
import type { Element, RaidEffect, RaidMaster, RaidOwned, RaidPlan, RaidProgress, RaidSet, RaidStage } from './raid-progress';

export type RaidRole = 'dealer' | 'support';
type Strongest = Map<string, RaidEffect & { sets: RaidSet[] }>;
/** `element` is the attribute the result comes from; null when no effect applies. */
export type RaidDamage = { element: Element | null; boost: number; damage: number; weakness: number; keys: string[] };
export type RaidResult = RaidDamage & { sets: RaidSet[]; xp: number; uncertain: boolean };
/** `gains` holds only the compared bosses that improve, by index. `gain` (added percentage points) and
 * `increase` (damage relative to now) are averages over every compared boss. */
export type RaidBoss = { element: Element; weaknessBonus: number };
export type RaidUpgrade = { set: RaidSet; stage: RaidStage; plan: RaidPlan; gain: number; increase: number; gains: { boss: number; gain: number }[] };

/** Each effect applies once, at its strongest; different effects apply together. */
export function strongestEffects(progresses: { set: RaidSet; active: RaidStage[] }[]): Strongest {
  const best: Strongest = new Map();
  for (const { set, active } of progresses) for (const { effect } of active) {
    const previous = best.get(effect.key);
    if (!previous || effect.value > previous.value) best.set(effect.key, { ...effect, sets: [set] });
    else if (effect.value === previous.value && !previous.sets.includes(set)) previous.sets.push(set);
  }
  return best;
}

/** Estimated damage increase, not an official formula.
 * Dealer: the granted attribute with the largest increase including the boss weakness is used.
 * Attribute damage and boss weakness multiply, as players measured. Between the damage of that attribute
 * and all-attribute damage only the higher counts: the notice activates one of several similar effects.
 * Support: the party effect of the attribute the party attacks with, before weakness. */
export function raidDamage(effects: Strongest, role: RaidRole, element: Element, weaknessBonus: number): RaidDamage {
  const value = (key: string) => (effects.get(key)?.value ?? 0) / 10000;
  if (role === 'support') {
    const key = `party:${element}`, boost = value(key);
    return { element: boost ? element : null, boost, damage: boost, weakness: 0, keys: boost ? [key] : [] };
  }
  let best: RaidDamage = { element: null, boost: 0, damage: 0, weakness: 0, keys: [] };
  for (const key of effects.keys()) {
    if (!key.startsWith('grant:')) continue;
    const granted = key.slice('grant:'.length) as Element;
    const own = value(`damage:${granted}`), all = value('damage:all'), damage = Math.max(own, all);
    const weakness = granted === element ? weaknessBonus / 100 : 0;
    const boost = (1 + damage) * (1 + weakness) - 1;
    if (best.element && boost <= best.boost) continue;
    best = { element: granted, boost, damage, weakness,
      keys: damage ? [key, all > own ? 'damage:all' : `damage:${granted}`] : [key] };
  }
  return best;
}

/** The fewest sets that explain a result, preferring one set that gives several of its effects. */
function sources(effects: Strongest, keys: string[]) {
  const chosen: RaidSet[] = [];
  for (const key of [...keys].reverse()) {
    const sets = effects.get(key)!.sets;
    if (sets.some(set => chosen.includes(set))) continue;
    chosen.push(sets.find(set => keys.every(other => effects.get(other)!.sets.includes(set))) ?? sets[0]);
  }
  return chosen;
}

export function allRaidProgress(master: RaidMaster, owned: RaidOwned[], complete: boolean) {
  return master.sets.map(set => raidProgress(set, master, owned, complete));
}

/** XP to reach the stages behind a grown result. Cards shared by two sets are paid once. */
function growthXp(progresses: RaidProgress[], sets: RaidSet[], keys: string[], effects: Strongest) {
  const levels = new Map<string, { from: number; to: number }>();
  for (const { set, active, members } of progresses) {
    if (!sets.includes(set)) continue;
    const needed = set.stages.filter(stage => !active.includes(stage) && keys.includes(stage.effect.key)
      && stage.effect.value === effects.get(stage.effect.key)!.value);
    for (const stage of needed) {
      const plan = nextRaidPlan(members.filter(member => member.status === 'known').map(member => ({ ...member, copies: member.copies ?? 0 })), stage);
      for (const { id, from, to } of plan?.selected ?? [])
        levels.set(id, { from, to: Math.max(to, levels.get(id)?.to ?? 0) });
    }
  }
  const steps = new Map(progresses.flatMap(progress => progress.members).map(member => [member.card.id, member.card.steps]));
  return [...levels].reduce((total, [id, { from, to }]) =>
    total + steps.get(id)!.slice(from, to).reduce((xp, step) => xp + step.xp, 0), 0);
}

export function raidOverview(master: RaidMaster, owned: RaidOwned[], complete: boolean, role: RaidRole,
  element: Element, weaknessBonus: number, progresses = allRaidProgress(master, owned, complete)): { current: RaidResult; growth: RaidResult } {
  const now = strongestEffects(progresses);
  const later = strongestEffects(progresses.map(progress => ({ set: progress.set, active: progress.growth.active })));
  const before = raidDamage(now, role, element, weaknessBonus), after = raidDamage(later, role, element, weaknessBonus);
  const current = { ...before, sets: sources(now, before.keys), xp: 0, uncertain: progresses.some(progress => progress.unknown) };
  const uncertain = progresses.some(progress => progress.growth.uncertain);
  if (after.boost <= before.boost + 1e-9) return { current, growth: { ...current, uncertain } };
  const sets = sources(later, after.keys);
  return { current, growth: { ...after, sets, xp: growthXp(progresses, sets, after.keys, later), uncertain } };
}

/** The result with every set of the game finished: how far card sets can take this boss. */
export function bestRaidDamage(master: RaidMaster, role: RaidRole, element: Element, weaknessBonus: number): RaidDamage {
  return raidDamage(strongestEffects(master.sets.map(set => ({ set, active: set.stages }))), role, element, weaknessBonus);
}

/** The first stage of each set that would raise the current result against any of `bosses` on its own.
 * Every granted attribute applies at once, so bosses of different weaknesses can be compared together. */
export function raidUpgrades(master: RaidMaster, owned: RaidOwned[], complete: boolean, role: RaidRole,
  bosses: readonly RaidBoss[], progresses = allRaidProgress(master, owned, complete)): RaidUpgrade[] {
  const now = strongestEffects(progresses);
  const before = bosses.map(({ element, weaknessBonus }, boss) => ({ boss, element, weaknessBonus, boost: raidDamage(now, role, element, weaknessBonus).boost }));
  const rows: RaidUpgrade[] = [];
  for (const progress of progresses) {
    if (progress.set.role !== role) continue;
    for (const stage of progress.set.stages) {
      if (progress.active.includes(stage)) continue;
      const active = progress.set.stages.filter(other => other.count <= stage.count && other.awakening <= stage.awakening);
      const effects = strongestEffects([...progresses, { set: progress.set, active }]);
      const gains = before.map(({ boss, element, weaknessBonus, boost }) => ({ boss, boost, gain: raidDamage(effects, role, element, weaknessBonus).boost - boost }))
        .filter(({ gain }) => gain > 1e-9);
      if (!gains.length) continue;
      const plan = nextRaidPlan(progress.members, stage);
      if (plan) rows.push({ set: progress.set, stage, plan, gains: gains.map(({ boss, gain }) => ({ boss, gain })),
        gain: gains.reduce((n, { gain }) => n + gain, 0) / bosses.length,
        increase: gains.reduce((n, { gain, boost }) => n + gain / (1 + boost), 0) / bosses.length });
      break;
    }
  }
  return rows.sort((a, b) => a.plan.missing - b.plan.missing || a.plan.xp - b.plan.xp || b.gain - a.gain);
}

/** Sets that can matter most for the chosen attribute first, then the official order. */
export function raidSetOrder(master: RaidMaster, role: RaidRole, element: Element): RaidSet[] {
  const relevance = (set: RaidSet) => {
    const effects = set.stages.map(stage => stage.effect);
    const wanted = role === 'support' ? [`party:${element}`] : [`grant:${element}`, `damage:${element}`, 'damage:all'];
    const value = Math.max(0, ...effects.filter(effect => wanted.includes(effect.key)).map(effect => effect.value + 1));
    return value ? value + 1 : set.role === role ? 1 : 0;
  };
  return [...master.sets].sort((a, b) => relevance(b) - relevance(a));
}
