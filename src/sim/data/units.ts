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
  /** Nerve the enemy loses when this company charges home. */
  charge: number;
}

export const UNITS: Record<UnitKind, UnitData> = {
  spears: { name: 'Spears', does: 'Hold ground and stop riders. Weak to archers.', from: 'barracks', age: 0, men: 20, cost: { timber: 30 }, speed: 3.6, health: 12, melee: 0.3, ranged: 0, reach: 0, against: { riders: 2 }, siege: 0.03, frontage: 7, charge: 8 },
  archers: { name: 'Archers', does: 'Best from high ground. Weak to riders.', from: 'barracks', age: 0, men: 20, cost: { timber: 50 }, speed: 3.8, health: 8, melee: 0.12, ranged: 0.2, reach: 45, against: { spears: 1.5, riders: 0.7 }, siege: 0.01, frontage: 10, charge: 0 },
  riders: { name: 'Riders', does: 'Raid farms and catch archers. Useless on a steep mound.', from: 'stable', age: 1, men: 12, cost: { grain: 60, metal: 15 }, speed: 7.5, health: 23, melee: 0.65, ranged: 0, reach: 0, against: { archers: 2.2, siege: 2 }, siege: 0.01, frontage: 4, charge: 18 },
  siege: { name: 'Siege crews', does: 'Break walls. They need a guard at all times.', from: 'workshop', age: 1, men: 12, cost: { timber: 120, metal: 40 }, speed: 2.2, health: 10, melee: 0.12, ranged: 0, reach: 0, against: {}, siege: 0.9, frontage: 3, charge: 0 },
  miners: { name: 'Miners', does: 'Dig for buried layers, or dig to meet enemy miners.', from: 'workshop', age: 2, men: 10, cost: { timber: 60, metal: 30 }, speed: 3, health: 9, melee: 0.2, ranged: 0, reach: 0, against: {}, siege: 0.04, frontage: 5, charge: 0 },
};
