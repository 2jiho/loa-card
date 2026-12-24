import type {Element} from '../../domain/raid-progress';
import type {RaidRole} from '../../domain/raid-ranking';

/** What to raise cards for. Shared by the next-card list and the merchant order. */
export type NextSettings = {role: RaidRole; element: Element; target: string};
export const defaultNextSettings: NextSettings = {role: 'dealer', element: 'holy', target: '126'};
