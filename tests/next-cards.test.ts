import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {nextCardGoals, nextCards} from '../src/domain/next-cards';
import type {GrowthMaster} from '../src/domain/growth-types';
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
const options = {growth, raid, complete: true, role: 'dealer' as const, element: 'holy' as const, target: 'demon', stat: '3'};

test('one card carries every next effect it helps to reach', () => {
  const goals = nextCardGoals({...options, cards: [own('a', 0, 3), own('b', 0, 0), own('c', 0, 0)]});
  const {ready, collect} = nextCards(goals);
  assert.deepEqual(ready.map(row => row.id), ['a']);
  assert.deepEqual(ready[0].uses.map(use => [use.goal.kind, use.to]).sort(), [['damage', 2], ['raid', 2]]);
  assert.equal(ready[0].from, 0);
  // d completes a pair: registration needs one copy and no experience.
  assert.deepEqual(collect.map(row => [row.id, row.absent, row.uses[0].missing, row.uses[0].goal.xp]), [['d', true, 1, 0]]);
});

test('a card that waits for copies of another card is not called ready', () => {
  const goals = nextCardGoals({...options, cards: [own('a', 1, 0), own('b', 0, 0), own('c', 1, 0), own('d', 0, 0)]});
  const {ready, collect} = nextCards(goals);
  assert.deepEqual(ready.map(row => row.id), []);
  // The raid stage is already active; only the book still needs one copy of b.
  assert.deepEqual(collect.map(row => [row.id, row.uses.map(use => use.goal.name)]), [['b', ['도감']]]);
});

test('cards not read yet are never recommended as cards to collect', () => {
  const goals = nextCardGoals({...options, complete: false, cards: [own('a', 0, 0), own('c', 0, 0)]});
  const ids = goals.flatMap(goal => goal.cards.map(item => item.id));
  assert.equal(ids.includes('b'), false);
  assert.equal(ids.includes('d'), false);
});

test('shipped data: every goal lists what is missing and lists are ordered by the cheapest next effect', () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'));
  const master = read('growth/master.json') as GrowthMaster;
  const cards = master.cards.filter((_, i) => i % 9).map((item, i) => own(item.id, item.steps.length ? i % 4 : 0, item.steps.length ? i % 5 : 0));
  const goals = nextCardGoals({...options, growth: master, raid: read('raid/master.json'), cards, target: '126'});
  assert.ok(goals.length > 10);
  for (const goal of goals) {
    assert.ok(goal.gain > 0 && goal.cards.length > 0);
    assert.equal(goal.missing, goal.cards.reduce((n, item) => n + item.missing, 0));
    assert.equal(goal.xp, goal.cards.reduce((n, item) => n + item.xp, 0));
  }
  const {ready, collect} = nextCards(goals);
  for (const row of ready) for (const use of row.uses) assert.equal(use.goal.missing, 0);
  for (const row of collect) for (const use of row.uses) assert.ok(use.missing > 0);
  const costs = ready.map(row => row.uses[0].goal.xp), copies = collect.map(row => row.uses[0].goal.missing);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
  assert.deepEqual(copies, [...copies].sort((a, b) => a - b));
});
