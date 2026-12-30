import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextRaidPlan, raidMembers, raidProgress } from '../src/features/raid/raid-progress';
import type { RaidMaster, RaidOwned } from '../src/features/raid/raid-progress';
import { bestRaidDamage, raidDamage, raidOverview, raidSetOrder, raidUpgrades, strongestEffects } from '../src/features/raid/raid-ranking';

const json = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const master: RaidMaster = json('public/raid/master.json');
const official = json('tests/fixtures/part2-card-set-effects.json') as { source: string; sets: { name: string; stages: { count: number; awakening: number; effect: string }[] }[] };
const set = (name: string) => master.sets.find(s => s.name === name)!;
const own = (id: string, awakening = 0, extraCopies = 0): RaidOwned => ({ id, awakening, extraCopies, review: [], countReliable: true });
const inventory = (name: string, level: number, copies = 0) => set(name).cardIds.map(id => own(id, level, copies));
/** One row per card, keeping the highest awakening when sets share a card. */
const together = (...lists: RaidOwned[][]) => [...lists.flat().sort((a, b) => a.awakening! - b.awakening!)
  .reduce((map, card) => map.set(card.id, card), new Map<string, RaidOwned>()).values()];
const progress = (name: string, cards: RaidOwned[], complete = true) => raidProgress(set(name), master, cards, complete);
const dealer = (cards: RaidOwned[], element: Parameters<typeof raidDamage>[2] = 'holy', bonus = 10) =>
  raidOverview(master, cards, true, 'dealer', element, bonus).current;
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const LOS = '세상을 구하는 빛', DARK = '카제로스의 군단장', STAR = '운명의 별', TRISION = '트리시온', WHO = '알고 보면';

test('the master holds every officially published representative effect with its value', () => {
  assert.equal(official.sets.length, 54);
  // The two sets added by the update are not in the adjustment table; see part2-new-cards.test.ts.
  assert.deepEqual(master.sets.map(s => s.name), [...official.sets.map(s => s.name), '모험가의 나침반', '수호의 부적']);
  for (const source of official.sets) {
    const stages = set(source.name).stages;
    assert.deepEqual(stages.map(s => [s.count, s.awakening]), source.stages.map(s => [s.count, s.awakening]), source.name);
    source.stages.forEach((stage, i) => {
      assert.equal(stages[i].effect.label, stage.effect.replace(/ \+[\d.]+%$/, ''), source.name);
      assert.equal(stages[i].effect.value, Math.round(Number(/\+([\d.]+)%$/.exec(stage.effect)?.[1] ?? 0) * 100), source.name);
    });
  }
});

test('every set can reach its last stage with its own members', () => {
  for (const s of master.sets) {
    assert.equal(new Set(s.cardIds).size, s.cardIds.length);
    // Event cards cannot be awakened, and their sets have no awakening stage.
    const steps = s.cardIds.map(id => master.cards.find(c => c.id === id)!.steps.length);
    assert.ok(steps.every(n => n === 5) || s.stages.every(stage => stage.awakening === 0), s.name);
    const p = raidProgress(s, master, s.cardIds.map((id, i) => own(id, steps[i])), true);
    assert.equal(p.active.length, s.stages.length, s.name);
    assert.equal(p.next, null, s.name);
  }
});

test('all seven registered members add awakening, as no cards are equipped any more', () => {
  const p = progress(LOS, inventory(LOS, 5));
  assert.equal(p.total, 35);
  assert.equal(p.registered, 7);
  const low = progress(LOS, inventory(LOS, 4).map((c, i) => i === 6 ? { ...c, awakening: 0 } : c));
  assert.equal(low.total, 24);
  assert.equal(low.active.at(-1)?.awakening, 24);
});

test('a stage needs both its registered card count and its awakening sum', () => {
  const five = progress(DARK, inventory(DARK, 5).slice(0, 5));
  assert.equal(five.total, 25);
  assert.deepEqual(five.active.map(s => s.count), [2, 4]);
  assert.equal(five.next?.stage.count, 6);
  assert.equal(five.next?.plan?.missing, 1);
  const unawakened = progress(LOS, inventory(LOS, 0));
  assert.deepEqual(unawakened.active.map(s => [s.count, s.awakening]), [[2, 0], [4, 0], [6, 0]]);
});

test('stage values are final: a higher stage replaces the lower one', () => {
  const effects = strongestEffects([progress(LOS, inventory(LOS, 5))]);
  assert.equal(effects.get('damage:holy')?.value, 1500);
  assert.equal(effects.get('reduce:dark')?.value, 3000);
});

test('one effect from several sets applies once, at its strongest', () => {
  // The example in the official notice: 가디언 정화 I 15% and 세상을 구하는 빛 30%.
  const cards = together(inventory(LOS, 0), inventory('가디언 정화 I', 0));
  const effects = strongestEffects(master.sets.map(s => raidProgress(s, master, cards, true)));
  assert.equal(effects.get('reduce:dark')?.value, 3000);
  assert.deepEqual(effects.get('reduce:dark')?.sets.map(s => s.name), [LOS]);
});

test('different effects of several sets apply together', () => {
  const cards = together(inventory(LOS, 5), inventory(DARK, 5));
  const effects = strongestEffects(master.sets.map(s => raidProgress(s, master, cards, true)));
  assert.equal(effects.get('damage:holy')?.value, 1500);
  assert.equal(effects.get('damage:dark')?.value, 1500);
  assert.ok(effects.has('grant:holy') && effects.has('grant:dark'));
});

test('the granted attribute with the largest increase including weakness is used', () => {
  const cards = together(inventory(LOS, 5), inventory(DARK, 2));
  const onHoly = dealer(cards, 'holy'), onDark = dealer(cards, 'dark'), neutral = dealer(cards, 'dark', 0);
  assert.equal(onHoly.element, 'holy');
  near(onHoly.boost, 1.15 * 1.1 - 1);
  const darkDamage = strongestEffects(master.sets.map(s => raidProgress(s, master, cards, true))).get('damage:dark')?.value ?? 0;
  assert.equal(darkDamage, 0);
  assert.equal(onDark.element, 'holy'); // 15% beats a 10% weakness without a damage effect.
  near(onDark.boost, .15);
  assert.equal(neutral.element, 'holy');
  near(dealer(cards, 'dark', 15).boost, .15);
  assert.equal(dealer(together(inventory(LOS, 3), inventory(DARK, 3)), 'dark').element, 'dark');
});

test('an attribute damage effect does nothing until that attribute is granted', () => {
  const only = dealer(inventory(WHO, 5));
  assert.equal(only.element, null);
  assert.equal(only.boost, 0);
  const granted = dealer(together(inventory(WHO, 5), inventory(STAR, 0)));
  assert.equal(granted.element, 'general');
  near(granted.boost, .1);
  assert.deepEqual(granted.sets.map(s => s.name).sort(), [STAR, WHO].sort());
});

test('all-attribute damage is not added to the damage of the granted attribute', () => {
  // The notice applies only the higher of the two for damage taken; outgoing damage follows it here.
  const cards = together(inventory(LOS, 5), inventory(TRISION, 5));
  near(dealer(cards, 'holy', 0).boost, .15);
  near(dealer(together(inventory(LOS, 2).slice(0, 6), inventory(TRISION, 5)), 'holy', 0).boost, .14);
});

test('support uses the strongest party effect of the attribute the party attacks with', () => {
  const cards = together(inventory('대사부 시험', 5), inventory('너는 계획이 다 있구나', 5));
  const earth = raidOverview(master, cards, true, 'support', 'earth', 10).current;
  near(earth.boost, .025);
  assert.equal(earth.sets[0].name, '대사부 시험');
  near(raidOverview(master, cards, true, 'support', 'general', 0).current.boost, .015);
  assert.equal(raidOverview(master, cards, true, 'support', 'holy', 10).current.boost, 0);
});

test('dealer results never use effects marked for supporters', () => {
  assert.equal(dealer(inventory('남겨진 바람의 절벽', 5)).boost, 0);
});

test('growing with owned copies raises the result without changing the inventory', () => {
  const cards = inventory(DARK, 2, 12);
  const before = JSON.stringify(cards);
  const result = raidOverview(master, cards, true, 'dealer', 'dark', 10);
  near(result.current.boost, .1);
  near(result.growth.boost, 1.15 * 1.1 - 1);
  assert.ok(result.growth.xp > 0);
  assert.equal(JSON.stringify(cards), before);
});

test('growth cost stops at the stage that gives the result', () => {
  const cards = inventory(DARK, 0, 10).slice(0, 6); // Each reaches 4: 24 in all.
  cards[0].extraCopies = 15; // 25 is reachable, but no stage starts there.
  const p = progress(DARK, cards);
  assert.equal(p.growth.total, 25);
  assert.equal(p.growth.active.at(-1)?.awakening, 24);
  const result = raidOverview(master, cards, true, 'dealer', 'dark', 10).growth;
  assert.equal(result.xp, nextRaidPlan(p.members, { count: 6, awakening: 24 })!.xp);
});

test('nothing left to grow costs nothing and repeats the current result', () => {
  const result = raidOverview(master, inventory(LOS, 5), true, 'dealer', 'holy', 10);
  near(result.growth.boost, result.current.boost);
  assert.equal(result.growth.xp, 0);
});

test('growth counts cumulative copies, not one card per awakening', () => {
  const p = progress(LOS, inventory(LOS, 3, 8));
  assert.equal(p.growth.total, 28); // 3→4 costs 4; 4→5 needs 5 more.
  assert.equal(nextRaidPlan(p.members, { count: 6, awakening: 30 })!.missing, 2); // Two cards lack one copy each.
});

test('the next stage plan uses the fewest missing copies, then the least XP', () => {
  const cards = inventory(LOS, 4);
  cards[0].extraCopies = 5;
  cards[1].extraCopies = 5;
  const plan = progress(LOS, cards).next!.plan!; // 28 now, 30 next.
  assert.equal(plan.missing, 0);
  assert.deepEqual(plan.selected.filter(c => c.to > c.from).map(c => c.id).sort(), [cards[0].id, cards[1].id].sort());
});

test('a missing member costs its registration copy only when the stage needs it', () => {
  const six = inventory(LOS, 5).slice(0, 6);
  assert.equal(progress(LOS, six).next, null);
  const p = progress(LOS, inventory(LOS, 5).slice(0, 5));
  assert.equal(p.next?.plan?.missing, 1);
  assert.equal(p.next?.plan?.selected.filter(c => c.register).length, 1);
});

test('unknown copy counts keep current effects but are never spent', () => {
  const cards = inventory(DARK, 3);
  cards[0] = { ...cards[0], extraCopies: null, review: ['추가 장수 확인'], countReliable: false };
  const p = progress(DARK, cards);
  assert.equal(p.total, 3 * cards.length);
  assert.equal(p.growth.total, p.total);
  assert.equal(p.growth.uncertain, true);
  assert.equal(p.next?.plan?.selected.find(c => c.id === cards[0].id)?.to ?? 3, 3);
});

test('unconfirmed identity, awakening, duplicates and absent partial-scan rows are unknown', () => {
  const cards = inventory(DARK, 3);
  cards[0].review = ['이름 확인'];
  cards[1].awakening = 9;
  cards.push(cards[2]);
  const p = progress(DARK, cards.slice(0, 5).concat(cards.at(-1)!), false);
  assert.equal(p.registered, 2);
  assert.equal(p.members.filter(m => m.status === 'unknown').length, set(DARK).cardIds.length - 2);
  assert.equal(p.unknown, true);
});

test('an unknown member does not block a stage the confirmed members reach', () => {
  const cards = inventory(LOS, 0, 15);
  cards[6] = { ...cards[6], awakening: null, extraCopies: null, review: ['이름 확인'], countReliable: false };
  const p = progress(LOS, cards, false);
  assert.equal(p.unknown, true);
  assert.equal(p.next?.plan?.missing, 0);
  assert.ok(!p.next?.plan?.selected.some(c => c.id === cards[6].id));
});

test('upgrades list only stages that raise the result, owned copies first', () => {
  const cards = together(inventory(LOS, 3, 9), inventory(DARK, 2));
  const rows = raidUpgrades(master, cards, true, 'dealer', [{ element: 'holy', weaknessBonus: 10 }]);
  assert.equal(rows.find(row => row.set.name === LOS)?.plan.missing, 0);
  assert.ok(rows.every(row => row.gain > 0));
  assert.ok(rows.every((row, i) => !i || rows[i - 1].plan.missing <= row.plan.missing));
  assert.ok(!rows.some(row => row.set.name === '남겨진 바람의 절벽'));
});

test('an upgrade skips stages of the set that do not change the result', () => {
  // 0 awakening: 6장 12각 grants 성속성, worth the 10% weakness; the 6장 0각 stage is only a reduction.
  const row = raidUpgrades(master, inventory(LOS, 0, 15), true, 'dealer', [{ element: 'holy', weaknessBonus: 10 }]).find(r => r.set.name === LOS)!;
  assert.equal(row.stage.awakening, 12);
  near(row.gain, .1);
  const neutral = raidUpgrades(master, inventory(LOS, 0, 15), true, 'dealer', [{ element: 'holy', weaknessBonus: 0 }]).find(r => r.set.name === LOS)!;
  assert.equal(neutral.stage.awakening, 18);
});

test('sets that matter for the chosen attribute come first in the list', () => {
  assert.equal(raidSetOrder(master, 'dealer', 'fire')[0].name, '힘찬 화염의 숨결');
  assert.equal(raidSetOrder(master, 'support', 'holy')[0].name, '남겨진 바람의 절벽');
  assert.equal(raidSetOrder(master, 'dealer', 'fire').length, 56);
});

test('finished sets reach the same limit against either weakness', () => {
  near(bestRaidDamage(master, 'dealer', 'holy', 10).boost, 1.15 * 1.1 - 1);
  near(bestRaidDamage(master, 'dealer', 'dark', 10).boost, 1.15 * 1.1 - 1);
  near(bestRaidDamage(master, 'dealer', 'holy', 0).boost, .15);
});
