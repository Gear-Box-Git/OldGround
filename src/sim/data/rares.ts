/** Rare goods. A nation has one while people of its own work a deposit of it. */
import type { Rare } from '../types.ts';
import type { Effects } from './effects.ts';

export interface RareData { name: string; does: string; effects: Effects }

export const RARES_DATA: Record<Rare, RareData> = {
  salt: { name: 'Salt', does: 'Keeps bread fresh, so companies carry it for one and a half times as long', effects: { 'bread-carried': 1.5 } },
  amber: { name: 'Amber', does: 'Buys pacts with rivals who would not sign one otherwise', effects: {} },
  horses: { name: 'Horses', does: 'Opens riders in towns without a stable', effects: {} },
  dye: { name: 'Dye', does: 'Bright banners: companies lose a tenth less nerve', effects: { 'nerve-loss': 0.9 } },
  oil: { name: 'Oil', does: 'Tanks, trucks, aircraft and warships cost a third less', effects: { fuel: 0.67 } },
};
