import type {Gate} from '../../domain/next-cards';

export type Boss = {id: string; name: string; gates: Gate[]};
const human = '125', ancient = '134';
/** End-game raids as of 2026-12-30, hardest first. Sources and the update rule: docs/boss-cards.md. */
export const bosses: Boss[] = [
  {id: 'belgardin', name: '벨가르딘', gates: [{element: 'holy', weaknessBonus: 10, target: human}, {element: 'holy', weaknessBonus: 10, target: ancient}]},
  {id: 'serca', name: '세르카', gates: [{element: null, weaknessBonus: 0, target: human}, {element: 'holy', weaknessBonus: 10, target: ancient}]},
  {id: 'horizon', name: '지평의 성당', gates: [{element: 'dark', weaknessBonus: 10, target: human}, {element: 'dark', weaknessBonus: 10, target: human}]},
];
