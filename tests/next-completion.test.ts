import assert from 'node:assert/strict';
import test from 'node:test';
import {completeCards, undoGrowth} from '../src/features/growth/complete-growth';
import {merchants, merchantProgress, nextMerchants, nextMerchantText} from '../src/features/merchants/merchant-progress';
import type {NextCard} from '../src/domain/next-cards';
import type {ScannedCard, ScannerState} from '../src/features/card-scanner/public';

const steps = [{xp: 10, silver: 0, copies: 1}, {xp: 20, silver: 0, copies: 2}];
const master = ['a', 'b'].map(id => ({id, name: id, rarity: 4, steps}));
const own = (id: string, awakening: number, extraCopies: number) =>
  ({id, name: id, awakening, extraCopies, review: [], countReliable: true} as unknown as ScannedCard);
const state = (cards: ScannedCard[], xp: number | null = 100) =>
  ({cards, growthPoints: xp === null ? undefined : {current: xp, required: null}} as unknown as ScannerState);
const plan = {label: '세구빛 6장 18각', cards: [{id: 'a', from: 0, to: 2}, {id: 'b', from: 1, to: 1}]};

test('finishing a raid stage spends copies and experience, and can be undone', () => {
  const before = state([own('a', 0, 3), own('b', 1, 0)]);
  const after = completeCards(before, master, plan);
  assert.deepEqual(after.cards.map(card => [card.awakening, card.extraCopies]), [[2, 0], [1, 0]]);
  assert.equal(after.growthPoints!.current, 70);
  assert.equal(after.growthPointsEstimated, true);
  assert.equal(after.growthHistory!.at(-1)!.label, plan.label);
  assert.equal(after.growthHistory!.at(-1)!.cardsBefore.length, 1, 'an unchanged member is not part of the undo');
  const undone = undoGrowth(after);
  assert.deepEqual(undone.cards, before.cards);
  assert.equal(undone.growthPoints!.current, 100);
});

test('a stale, unaffordable or unregistered plan changes nothing', () => {
  const reject = (value: ScannerState, cards = plan.cards) => assert.throws(() => completeCards(value, master, {...plan, cards}));
  reject(state([own('a', 1, 2), own('b', 1, 0)]));
  reject(state([own('a', 0, 2), own('b', 1, 0)]));
  reject(state([own('a', 0, 3), own('b', 1, 0)], 29));
  reject(state([own('a', 0, 3), own('b', 1, 0)], null));
  reject(state([own('b', 1, 0)]));
  reject(state([own('a', 0, 3), own('b', 1, 0)]), [{id: 'b', from: 1, to: 1}]);
  reject(state([{...own('a', 0, 3), review: ['장수 확인']}, own('b', 1, 0)]));
});

test('merchant regions follow the order of the next cards and name what is still missing', () => {
  const [first, second, third] = merchants;
  const next = (card: {id: string; name: string}, missing: number): NextCard => ({...card, rarity: 4, from: 0, absent: true,
    uses: [{goal: {key: card.id, kind: 'stat', name: '도감', others: 0, gain: 1, increase: 0, gates: [], missing, xp: 0, cards: []}, to: 0, missing}]});
  const rows = nextMerchants(merchantProgress([], true), [next(third.cards[1], 1), next(first.cards[0], 2), next(third.cards[0], 3), next({id: 'x', name: '상인 없음'}, 1)]);
  assert.deepEqual(rows.map(row => row.region), [third.region, first.region]);
  assert.deepEqual(rows[0].next.map(card => [card.id, card.missing]), [[third.cards[1].id, 1], [third.cards[0].id, 3]]);
  assert.equal(rows.some(row => row.region === second.region), false);
  assert.match(nextMerchantText(rows), new RegExp(`${third.region} \\(${third.merchant}\\): ${third.cards[1].name} 1장, ${third.cards[0].name} 3장`));
});
