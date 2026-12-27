/** What each kind of company is, and what it becomes in later ages. */
import { UNIT_KINDS, type Age, type BuildingKind, type Company, type Goods, type UnitKind } from '../types.ts';

export interface UnitData {
  /** Where it moves: over ground, on water, or over everything. */
  moves: 'land' | 'water' | 'air';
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
  /** Shoots and keeps away: it gives ground to whoever comes close, and waits out of reach of stones while the gates are shut. Other shooters stand their ground and go up to the wall. */
  shy?: boolean;
  /** Its shells break what lies buried under a town. */
  cracks?: boolean;
  /** It runs on fuel, so the `fuel` stat changes its price. */
  engine?: boolean;
  /** No rules yet: nobody can call it up. The area that builds it takes this away. */
  soon?: boolean;
}

/** Every kind as it first appears. Anything that knows a company or an age asks `unitOf` or `unitAt` below. */
export const UNITS: Record<UnitKind, UnitData> = {
  spears: { moves: 'land', name: 'Spears', does: 'Hold ground and stop riders. Weak to archers.', from: 'barracks', age: 0, men: 20, cost: { timber: 30 }, speed: 3.6, health: 12, melee: 0.3, ranged: 0, reach: 0, against: { riders: 2 }, siege: 0.03, frontage: 7, charge: 8 },
  archers: { shy: true, moves: 'land', name: 'Archers', does: 'Best from high ground. Weak to riders.', from: 'barracks', age: 0, men: 20, cost: { timber: 50 }, speed: 3.8, health: 8, melee: 0.12, ranged: 0.2, reach: 45, against: { spears: 1.5, riders: 0.7 }, siege: 0.01, frontage: 10, charge: 0 },
  riders: { moves: 'land', name: 'Riders', does: 'Raid farms and catch archers. Useless on a steep mound.', from: 'stable', age: 1, men: 12, cost: { grain: 60, metal: 15 }, speed: 7.5, health: 23, melee: 0.65, ranged: 0, reach: 0, against: { archers: 2.2, siege: 2 }, siege: 0.01, frontage: 4, charge: 18 },
  siege: { moves: 'land', name: 'Siege crews', does: 'Break walls. They need a guard at all times.', from: 'workshop', age: 1, men: 12, cost: { timber: 120, metal: 40 }, speed: 2.2, health: 10, melee: 0.12, ranged: 0, reach: 0, against: {}, siege: 0.9, frontage: 3, charge: 0 },
  miners: { soon: true, moves: 'land', name: 'Miners', does: 'Dig for buried layers, or dig to meet enemy miners.', from: 'workshop', age: 2, men: 10, cost: { timber: 60, metal: 30 }, speed: 3, health: 9, melee: 0.2, ranged: 0, reach: 0, against: {}, siege: 0.04, frontage: 5, charge: 0 },
  ships: { soon: true, moves: 'water', name: 'War boats', does: 'Hold the water and stop trade ships.', from: 'dock', age: 1, men: 16, cost: { timber: 140, metal: 30 }, speed: 6, health: 22, melee: 0.4, ranged: 0.15, reach: 35, against: {}, siege: 0.05, frontage: 2, charge: 0 },
  planes: { moves: 'air', name: 'Aircraft', does: 'See over every hill and strike from above. They fly from an airfield.', from: 'airfield', age: 5, men: 6, cost: { timber: 80, metal: 260 }, speed: 26, health: 16, melee: 0, ranged: 1.6, reach: 20, against: { siege: 2, ships: 1.5, planes: 1.2 }, siege: 1.2, frontage: 3, charge: 0, engine: true },
};

/** What a company carries from an age on. Whatever is left out stays as it was in the form before. */
export type UnitForm = { since: Age } & Partial<Omit<UnitData, 'from' | 'age' | 'men' | 'moves'>>;

/**
 * A company keeps its kind, its banner and its record for the whole match, and only
 * its gear changes: a spear company of the Bronze Age can end the match in trucks.
 */
export const FORMS: Record<UnitKind, readonly UnitForm[]> = {
  spears: [
    { since: 3, name: 'Pikes', health: 14, melee: 0.36, against: { riders: 2.2 } },
    { since: 4, name: 'Rifles', does: 'Hold ground with fire and bayonet.', cost: { timber: 30, metal: 30 }, melee: 0.34, ranged: 0.24, reach: 40, against: { riders: 1.6 } },
    { since: 6, name: 'Motor infantry', does: 'Riflemen in trucks: quick on open ground and roads.', cost: { timber: 30, metal: 70 }, speed: 6.5, health: 17, ranged: 0.4, reach: 48, engine: true },
  ],
  archers: [
    { since: 3, name: 'Handguns', does: 'Slow to load, and nothing stands long in front of them. Weak to riders.', cost: { timber: 40, metal: 30 }, melee: 0.15, ranged: 0.3, reach: 38, against: { spears: 1.5, riders: 0.8 } },
    { since: 5, name: 'Machine guns', does: 'Stop anyone on foot. Weak to armour.', cost: { timber: 40, metal: 80 }, speed: 3.4, ranged: 0.5, reach: 50, against: { spears: 1.6, riders: 0.6, planes: 0.5 } },
    { since: 6, name: 'Rocket teams', does: 'Made to stop tanks, and to bring down aircraft.', cost: { timber: 40, metal: 130 }, ranged: 0.5, reach: 55, against: { riders: 1.8, planes: 0.6 } },
  ],
  riders: [
    { since: 3, name: 'Lancers', health: 26, melee: 0.75 },
    { since: 5, name: 'Armoured cars', does: 'Raid roads and hunt gun crews. Useless on a steep mound.', cost: { grain: 20, metal: 120 }, speed: 9, health: 38, melee: 0.8, ranged: 0.4, reach: 35, engine: true },
    { since: 6, name: 'Tanks', does: 'Break a line and roll on. Weak to rocket teams.', cost: { metal: 240 }, speed: 7, health: 70, melee: 1.1, ranged: 0.9, reach: 50, siege: 0.6, charge: 24 },
  ],
  siege: [
    { since: 3, name: 'Cannons', does: 'Break walls from afar. They need a guard at all times.', cost: { timber: 120, metal: 120 }, ranged: 0.5, reach: 70, siege: 1.3 },
    { since: 4, name: 'Heavy guns', does: 'Break walls, and crack the mound under them. They need a guard at all times.', cost: { timber: 100, metal: 240 }, ranged: 0.8, reach: 95, siege: 1.9, cracks: true },
    { since: 6, name: 'Rocket batteries', does: 'Reach further than anything else on land. They need a guard at all times.', cost: { metal: 380 }, speed: 4.5, ranged: 1.2, reach: 130, siege: 2.4, engine: true },
  ],
  miners: [
    { since: 4, name: 'Sappers', does: 'Dig quickly, with powder. They also meet enemy miners below.', cost: { timber: 60, metal: 80 }, melee: 0.3, siege: 0.3 },
  ],
  ships: [
    { since: 3, name: 'Gun ships', does: 'Hold the water, and shell what stands near it.', cost: { timber: 260, metal: 120 }, health: 30, ranged: 0.5, reach: 60, siege: 0.6 },
    { since: 4, name: 'Ironclads', cost: { timber: 80, metal: 380 }, speed: 7, health: 55, ranged: 0.8, reach: 75, siege: 1, engine: true },
    { since: 6, name: 'Warships', does: 'Fast, and deadly to anything near the coast.', cost: { metal: 620 }, speed: 10, health: 80, ranged: 1.4, reach: 110, siege: 1.8, against: { planes: 0.6 } },
  ],
  planes: [
    { since: 6, name: 'Jets', cost: { metal: 420 }, speed: 40, health: 22, ranged: 2.2 },
  ],
};

/** Every kind in every age, put together once. */
const TABLE = Object.fromEntries(UNIT_KINDS.map(kind => {
  let now = UNITS[kind];
  return [kind, [0, 1, 2, 3, 4, 5, 6].map(age => {
    const form = FORMS[kind].find(f => f.since === age);
    if (form) { const { since: _, ...change } = form; now = { ...now, ...change }; }
    return now;
  })];
})) as unknown as Record<UnitKind, readonly UnitData[]>;

/** What a kind of company is when it is called up in a town of this age. */
export const unitAt = (kind: UnitKind, age: Age): UnitData => TABLE[kind][age];
/** What a company is now, by the gear it carries. */
export const unitOf = (c: Pick<Company, 'kind' | 'gear'>): UnitData => TABLE[c.kind][c.gear];
/** Goes about on the ground, so it can stand in a field, a square or somebody's way. Ships and aircraft cannot. */
export const walks = (c: Pick<Company, 'kind'>): boolean => UNITS[c.kind].moves === 'land';
export const flies = (c: Pick<Company, 'kind'>): boolean => UNITS[c.kind].moves === 'air';
