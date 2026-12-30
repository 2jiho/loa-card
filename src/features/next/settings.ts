import type {Element} from '../../domain/raid-progress';
import type {RaidRole} from '../../domain/raid-ranking';
import type {Boss} from './bosses';

/** Shared by the boss screen and the merchant order. `custom` is the boss a player picks by hand. */
export type NextSettings = {role: RaidRole; custom: {element: Element | null; target: string}};
export const defaultNextSettings: NextSettings = {role: 'dealer', custom: {element: 'fire', target: '132'}};
export const customBoss = ({custom}: NextSettings): Boss =>
  ({id: 'custom', name: '다른 보스', gates: [{element: custom.element, weaknessBonus: custom.element ? 10 : 0, target: custom.target}]});
