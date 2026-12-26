import type { Age, BuildingKind, Goods, UnitKind } from '../types.ts';

export interface UnitData {
  name: string;
  does: string;
  from: BuildingKind;
  age: Age;
  men: number;
  cost: Partial<Goods>;
  /** Metres a second on open ground. */
  speed: number;
  /** Damage one man takes before he falls. */
  health: number;
  /** Damage a man deals each second, at arm's length and at range. */
  melee: number;
  ranged: number;
  /** Metres. 0 means no ranged attack. */
  reach: number;
  /** Damage multiplier against each kind. */
  against: Partial<Record<UnitKind, number>>;
  /** Damage a man deals to walls each second. */
  siege: number;
  frontage: number;
}

export const UNITS: Record<UnitKind, UnitData> = {
  spears: { name: 'Spears', does: 'Hold ground and stop riders. Weak to archers.', from: 'barracks', age: 0, men: 20, cost: { timber: 30 }, speed: 3.6, health: 12, melee: 1, ranged: 0, reach: 0, against: { riders: 2 }, siege: 0.15, frontage: 7 },
  archers: { name: 'Archers', does: 'Best from high ground. Weak to riders.', from: 'barracks', age: 0, men: 20, cost: { timber: 45 }, speed: 3.8, health: 8, melee: 0.4, ranged: 0.55, reach: 45, against: { spears: 1.5 }, siege: 0.02, frontage: 10 },
  riders: { name: 'Riders', does: 'Raid farms and catch archers. Useless on a steep mound.', from: 'stable', age: 1, men: 12, cost: { grain: 80, metal: 20 }, speed: 7.5, health: 18, melee: 1.6, ranged: 0, reach: 0, against: { archers: 2, siege: 2 }, siege: 0.05, frontage: 4 },
  siege: { name: 'Siege crews', does: 'Break walls. They need a guard at all times.', from: 'workshop', age: 1, men: 12, cost: { timber: 120, metal: 40 }, speed: 2.2, health: 10, melee: 0.3, ranged: 0, reach: 0, against: {}, siege: 3, frontage: 3 },
  miners: { name: 'Miners', does: 'Dig for buried layers, or dig to meet enemy miners.', from: 'workshop', age: 2, men: 10, cost: { timber: 60, metal: 30 }, speed: 3, health: 9, melee: 0.5, ranged: 0, reach: 0, against: {}, siege: 0.1, frontage: 5 },
};
