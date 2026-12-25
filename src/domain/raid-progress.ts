import type { GrowthCard } from './growth-types';

export const ELEMENTS = { holy: '성', dark: '암', fire: '화', water: '수', earth: '토', lightning: '뇌', general: '일반' } as const;
export type Element = keyof typeof ELEMENTS;
/** `value` is in hundredths of a percent and is the final value of its stage, not an increment.
 * A `plain` effect is a number instead of a percentage, also in hundredths. */
export type RaidEffect = { key: string; label: string; value: number; plain?: boolean };
export type RaidStage = { count: number; awakening: number; effect: RaidEffect };
export type RaidSet = { id: string; name: string; alias: string; role: 'dealer' | 'support' | 'other'; element: Element | 'all' | null; cardIds: string[]; stages: RaidStage[] };
export type RaidMaster = { version: string; cards: GrowthCard[]; sets: RaidSet[] };
export type RaidOwned = { id: string; awakening: number | null; extraCopies: number | null; review: string[]; countReliable?: boolean };
export type RaidMember = { card: GrowthCard; status: 'known' | 'missing' | 'unknown'; awakening: number | null; copies: number | null };
export type RaidPlan = { missing: number; xp: number; selected: { id: string; from: number; to: number; register: boolean; missing: number }[] };

const integer = (v: number | null, max: number): v is number => v !== null && Number.isInteger(v) && v >= 0 && v <= max;

/** Identity/jewels determine current effects; only growth planning needs copy counts. */
export function raidMembers(set: RaidSet, master: RaidMaster, owned: RaidOwned[], complete: boolean): RaidMember[] {
  const definitions = new Map(master.cards.map(card => [card.id, card]));
  return set.cardIds.map(id => {
    const card = definitions.get(id)!;
    const observations = owned.filter(row => row.id === id);
    const row = observations[0];
    if (!row) return { card, status: complete ? 'missing' : 'unknown', awakening: complete ? 0 : null, copies: complete ? 0 : null };
    const identityOrAwakeningIssue = row.review.some(reason => /이름|식별|사전|그림 보조|각성/.test(reason));
    if (observations.length !== 1 || identityOrAwakeningIssue || !integer(row.awakening, card.steps.length))
      return { card, status: 'unknown', awakening: null, copies: null };
    const maxCopies = card.steps.slice(row.awakening).reduce((n, step) => n + step.copies, 0);
    const copies = row.countReliable !== false && !row.review.some(reason => /장수/.test(reason)) && integer(row.extraCopies, maxCopies) ? row.extraCopies : null;
    return { card, status: 'known', awakening: row.awakening, copies };
  });
}

function better(a: RaidPlan, b: RaidPlan | undefined) {
  return !b || a.missing < b.missing || (a.missing === b.missing && a.xp < b.xp);
}

/** Exact DP over all members: fewest additional copies first, then XP, for one stage.
 * Plans of different sets are independent, not a shared spending schedule. */
export function nextRaidPlan(members: RaidMember[], target: { count: number; awakening: number }): RaidPlan | null {
  let states = new Map<string, RaidPlan>([['0:0', { missing: 0, xp: 0, selected: [] }]]);
  for (const member of members) {
    if (member.status === 'unknown') continue;
    const next = new Map(states); // A stage may not need every member.
    const from = member.awakening!;
    const register = member.status === 'missing';
    for (const [key, plan] of states) {
      const [count, total] = key.split(':').map(Number);
      let copies = 0, xp = 0;
      for (let to = from; to <= member.card.steps.length; to++) {
        // An unknown reserve still contributes its observed awakening, but never funds upgrades.
        if (member.copies === null && to > from) break;
        if (to > from) { copies += member.card.steps[to - 1].copies; xp += member.card.steps[to - 1].xp; }
        const missing = Math.max(0, copies - (member.copies ?? 0)) + (register ? 1 : 0);
        const candidate: RaidPlan = { missing: plan.missing + missing, xp: plan.xp + xp,
          selected: [...plan.selected, { id: member.card.id, from, to, register, missing }] };
        const nextKey = `${Math.min(target.count, count + 1)}:${Math.min(target.awakening, total + to)}`;
        if (better(candidate, next.get(nextKey))) next.set(nextKey, candidate);
      }
    }
    states = next;
  }
  return states.get(`${target.count}:${target.awakening}`) ?? null;
}

const sum = (members: RaidMember[]) => members.reduce((total, member) => total + member.awakening!, 0);
const reached = (set: RaidSet, count: number, total: number) =>
  set.stages.filter(stage => count >= stage.count && total >= stage.awakening);

/** Awakening reachable with the copies already owned, whatever the XP. */
function grow(member: RaidMember): RaidMember {
  let awakening = member.awakening!, copies = member.copies ?? 0;
  while (awakening < member.card.steps.length && copies >= member.card.steps[awakening].copies)
    copies -= member.card.steps[awakening++].copies;
  return { ...member, awakening, copies };
}

/** Representative effects need registered cards only; nothing is equipped, so every member counts. */
export function raidProgress(set: RaidSet, master: RaidMaster, owned: RaidOwned[], complete: boolean) {
  const members = raidMembers(set, master, owned, complete);
  const known = members.filter(member => member.status === 'known');
  const total = sum(known), grownTotal = sum(known.map(grow));
  const active = reached(set, known.length, total);
  const stage = set.stages.find(candidate => !active.includes(candidate));
  return { set, members, registered: known.length, total, active,
    next: stage ? { stage, plan: nextRaidPlan(members, stage) } : null,
    growth: { total: grownTotal, active: reached(set, known.length, grownTotal),
      uncertain: members.some(member => member.status === 'unknown' || member.copies === null) },
    unknown: members.some(member => member.status === 'unknown') };
}

/** Stages that are reached together, in order: some sets give several effects at one card count. */
export function stageGroups(set: RaidSet) {
  const groups: { stage: RaidStage; effects: RaidEffect[] }[] = [];
  for (const stage of set.stages) {
    const last = groups.at(-1);
    if (last && last.stage.count === stage.count && last.stage.awakening === stage.awakening) last.effects.push(stage.effect);
    else groups.push({ stage, effects: [stage.effect] });
  }
  return groups;
}

export const stageText = (stage: RaidStage) => `${stage.count}장${stage.awakening ? ` ${stage.awakening}각` : ''}`;

export function effectText(effect: RaidEffect) {
  return effect.key.startsWith('grant:') ? effect.label : `${effect.label} +${effect.value / 100}${effect.plain ? '' : '%'}`;
}

export const elementLabel = (set: RaidSet) => set.element === null ? '기타' : set.element === 'all' ? '모든 속성' : `${ELEMENTS[set.element]}속성`;
export const elementClass = (set: RaidSet) => `raid-element-${set.element === null || set.element === 'all' ? 'general' : set.element}`;

export type RaidProgress = ReturnType<typeof raidProgress>;
