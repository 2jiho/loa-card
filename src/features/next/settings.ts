import type {Element} from '../../domain/raid-progress';
import type {RaidRole} from '../../domain/raid-ranking';
import type {Boss} from './bosses';

/** Shared by the boss screen and the merchant order. `custom` is the boss a player picks by hand. */
export type NextSettings = {role: RaidRole; custom: {element: Element | null; weaknessBonus: number; target: string}};
/** Weakness wording in the game and the damage it adds, in percent. */
export const WEAKNESSES = [[5, '조금 약함'], [10, '약함'], [15, '매우 약함']] as const;
export const defaultNextSettings: NextSettings = {role: 'dealer', custom: {element: 'fire', weaknessBonus: 5, target: '132'}};
export const customBoss = ({custom}: NextSettings): Boss =>
  ({id: 'custom', name: '다른 보스', gates: [{element: custom.element, weaknessBonus: custom.element ? custom.weaknessBonus : 0, target: custom.target}]});
