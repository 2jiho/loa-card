import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {cardsToCollect, largestFirst, nextCardGoals} from '../src/domain/next-cards';
import {bosses} from '../src/features/next/bosses';
import type {GrowthMaster} from '../src/domain/growth-types';
import type {Gate, NextGoal} from '../src/domain/next-cards';
import type {RaidMaster} from '../src/domain/raid-progress';

const steps = [{xp: 10, silver: 0, copies: 1}, {xp: 20, silver: 0, copies: 2}];
const card = (id: string) => ({id, name: id, rarity: 4, steps});
const growth: GrowthMaster = {
  version: 't', targets: [{id: 'demon', name: '악마'}], stats: [{id: '3', name: '힘'}],
  cards: ['a', 'b', 'c', 'd'].map(card),
  books: [
    {id: 'book', name: '도감', cardIds: ['a', 'b'], effects: [{threshold: 2, requiredCount: 2, target: 'demon', value: 40}]},
    {id: 'pair', name: '수집', cardIds: ['c', 'd'], effects: [], collectionEffects: [{requiredCount: 2, stats: [{stat: '3', value: 7}]}]},
  ],
};
const raid: RaidMaster = {
  version: 't', cards: ['a', 'c'].map(card),
  sets: [{id: 'set', name: '세트', alias: '세트', role: 'dealer', element: 'holy', cardIds: ['a', 'c'], stages: [
    {count: 2, awakening: 0, effect: {key: 'grant:holy', label: '성속성', value: 0}},
    {count: 2, awakening: 2, effect: {key: 'damage:holy', label: '성속성 피해', value: 700}},
  ]}],
};
const own = (id: string, awakening: number, extraCopies: number) => ({id, awakening, extraCopies, review: [], countReliable: true});
const options = {growth, raid, complete: true, role: 'dealer' as const, gates: [{element: 'holy', weaknessBonus: 10, target: 'demon'}] as Gate[], stat: '3'};

const gate = (element: Gate['element'], target = 'demon'): Gate => ({element, weaknessBonus: element ? 10 : 0, target});

test('one card carries every next effect it helps to reach', () => {
  const goals = nextCardGoals({...options, cards: [own('a', 0, 3), own('b', 0, 0), own('c', 0, 0)]});
  assert.deepEqual(goals.filter(goal => goal.missing === 0).map(goal => [goal.kind, goal.cards.map(item => [item.id, item.from, item.to])]),
    [['raid', [['a', 0, 2]]], ['damage', [['a', 0, 2]]]]);
  // d completes a pair: registration needs one copy and no experience.
  assert.deepEqual(cardsToCollect(goals, 'dealer').map(row => [row.id, row.absent, row.uses[0].missing, row.uses[0].goal.xp]), [['d', true, 1, 0]]);
});

test('only cards short of copies are cards to collect', () => {
  const goals = nextCardGoals({...options, cards: [own('a', 1, 0), own('b', 0, 0), own('c', 1, 0), own('d', 0, 0)]});
  // The raid stage is already active; only the book still needs one copy of b.
  assert.deepEqual(cardsToCollect(goals, 'dealer').map(row => [row.id, row.uses.map(use => use.goal.name)]), [['b', ['도감']]]);
});

test('cards not read yet are never recommended as cards to collect', () => {
  const goals = nextCardGoals({...options, complete: false, cards: [own('a', 0, 0), own('c', 0, 0)]});
  const ids = goals.flatMap(goal => goal.cards.map(item => item.id));
  assert.equal(ids.includes('b'), false);
  assert.equal(ids.includes('d'), false);
});

const goal = (key: string, values: Partial<NextGoal>): NextGoal =>
  ({key, kind: 'damage', name: key, others: 0, gain: 1, increase: .01, gates: [], missing: 0, xp: 100, cards: [], ...values});
const keys = (goals: NextGoal[]) => goals.map(item => item.key);

test('a boss lists its largest step first, and the cheaper of equal steps', () => {
  assert.deepEqual(keys(largestFirst([goal('small', {increase: .001, xp: 1}), goal('dear', {xp: 900}), goal('large', {increase: .04, missing: 15}), goal('cheap', {})], 'dealer')),
    ['large', 'cheap', 'dear', 'small']);
});

test('stat points and a supporter\'s own damage never outrank what they cannot be compared with', () => {
  const list = [goal('stat', {kind: 'stat', gain: 99, increase: 0}), goal('own', {}), goal('party', {kind: 'raid', increase: .001})];
  assert.deepEqual(keys(largestFirst(list, 'support')), ['party', 'own', 'stat']);
  assert.deepEqual(keys(largestFirst(list, 'dealer')), ['own', 'party', 'stat']);
});

test('merchant cards follow the gain per missing copy', () => {
  const needs = (id: string, missing: number) => [{id, from: 0, to: 1, absent: false, missing, xp: 0}];
  const list = [goal('many', {increase: .02, missing: 10, cards: needs('a', 10)}), goal('one', {increase: .01, missing: 1, cards: needs('b', 1)})];
  assert.deepEqual(cardsToCollect(list, 'dealer').map(row => row.id), ['b', 'a']);
});

test('each boss gains only from what applies to its gates', () => {
  const dark: RaidMaster = {...raid, cards: ['a', 'b', 'c', 'd'].map(card), sets: [...raid.sets, {id: 'dark', name: '암', alias: '암', role: 'dealer', element: 'dark', cardIds: ['b', 'd'], stages: [
    {count: 2, awakening: 0, effect: {key: 'grant:dark', label: '암속성', value: 0}},
    {count: 2, awakening: 1, effect: {key: 'damage:dark', label: '암속성 피해', value: 700}},
  ]}]};
  const cards = [own('a', 2, 0), own('c', 0, 0), own('b', 0, 1), own('d', 0, 0)];
  const goalsFor = (gates: Gate[], role: 'dealer' | 'support' = 'dealer') => nextCardGoals({...options, raid: dark, cards, gates, role}).filter(item => item.kind === 'raid');
  // The holy set is finished, so a holy boss has nothing left while a dark one does.
  assert.deepEqual(goalsFor([gate('holy')]), []);
  const [only] = goalsFor([gate('dark')]), [mixed] = goalsFor([gate('holy'), gate('dark')]);
  assert.equal(mixed.name, '암');
  assert.deepEqual(mixed.gates.map(item => item.gate), [1]);
  assert.ok(Math.abs(mixed.gates[0].gain - only.gain) < 1e-12);
  assert.ok(Math.abs(mixed.increase - only.increase / 2) < 1e-12);
  // Without a weakness the best damage is the plain one, which is already reached.
  assert.deepEqual(goalsFor([gate(null)]), []);
  assert.deepEqual(goalsFor([gate(null)], 'support'), []);
});

test('collection damage counts only for the gates of its monster type', () => {
  const cards = [own('a', 0, 3), own('b', 0, 0)];
  const damage = (gates: Gate[]) => nextCardGoals({...options, cards, gates}).filter(item => item.kind === 'damage');
  assert.deepEqual(damage([gate('holy', 'other')]), []);
  const [half] = damage([gate('holy', 'other'), gate('holy')]);
  assert.deepEqual(half.gates, [{gate: 1, gain: .004}]);
  assert.equal(half.increase, .002);
});

test('collection damage is weighed against the damage of that type already owned', () => {
  const book = {...growth.books[0], effects: [{threshold: 0, requiredCount: 2, target: 'demon', value: 1000}, ...growth.books[0].effects]};
  const [next] = nextCardGoals({...options, growth: {...growth, books: [book]}, cards: [own('a', 0, 3), own('b', 0, 0)]}).filter(item => item.kind === 'damage');
  assert.equal(next.gain, .004);
  assert.ok(Math.abs(next.increase - .004 / 1.1) < 1e-12);
});

test('the listed raids are only slightly weak, which adds 5%', () => {
  for (const {gates} of bosses) for (const {element, weaknessBonus} of gates) assert.equal(weaknessBonus, element ? 5 : 0);
});

test('shipped data: the listed bosses use known monster types, and every goal adds up', () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'));
  const master = read('growth/master.json') as GrowthMaster, raidMaster = read('raid/master.json') as RaidMaster;
  const cards = master.cards.filter((_, i) => i % 9).map((item, i) => own(item.id, item.steps.length ? i % 4 : 0, item.steps.length ? i % 5 : 0));
  for (const boss of bosses) {
    for (const {target} of boss.gates) assert.ok(master.targets.some(item => item.id === target));
    const goals = nextCardGoals({...options, growth: master, raid: raidMaster, cards, gates: boss.gates});
    assert.ok(goals.length > 10);
    assert.equal(new Set(goals.map(item => item.key)).size, goals.length);
    for (const item of goals) {
      assert.ok(item.gain > 0 && item.cards.length > 0);
      assert.equal(item.missing, item.cards.reduce((n, c) => n + c.missing, 0));
      assert.equal(item.xp, item.cards.reduce((n, c) => n + c.xp, 0));
    }
  }
});
