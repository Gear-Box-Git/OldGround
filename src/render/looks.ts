/**
 * What a company looks like: which model, how many men to each one, how they stand and what they fire.
 * It goes by the gear a company carries, so an old company in a new age still looks its own age.
 */
import type { BufferGeometry } from 'three';
import type { Age, Company, UnitKind } from '../sim/types.ts';
import { AIRCRAFT } from './models/aircraft.ts';
import { ram, soldier } from './models/figures.ts';
import { SHIPS } from './models/ships.ts';
import { TROOPS } from './models/troops.ts';
import { VEHICLES } from './models/vehicles.ts';

export const MODELS = {
  spear: () => soldier('spears'), bow: () => soldier('archers'), rider: () => soldier('riders'), miner: () => soldier('miners'), ram,
  ...TROOPS, loader: () => TROOPS.loader('brim'), crew: () => TROOPS.loader('round'), engineer: () => TROOPS.loader('cap'), ...VEHICLES, ...SHIPS, ...AIRCRAFT,
} satisfies Record<string, () => BufferGeometry>;
export type ModelName = keyof typeof MODELS;

/** What leaves the muzzle: it decides the flash, the smoke, the flight and the noise. */
export type Fire = 'none' | 'arrow' | 'musket' | 'rifle' | 'burst' | 'cannon' | 'shell' | 'rocket' | 'salvo' | 'bombs';

export interface Look {
  model: ModelName;
  /** How it moves: on foot, on a horse, a gun with its crew, on wheels or tracks, on water, in the air. */
  gait: 'foot' | 'horse' | 'gun' | 'wheels' | 'water' | 'air';
  /** Men to each model. */
  per: number;
  size: number;
  /** Metres between two of them: side by side, and front to back. */
  gap: readonly [number, number];
  /** Side by side at most. Left out, it follows the company's own frontage. */
  wide?: number;
  /** Fastest it catches up with its place, in metres a second. */
  top: number;
  fire: Fire;
  /** How far the weapon comes down to fight hand to hand, and to shoot. */
  jab?: number;
  aim?: number;
  /** Where the shot comes out, from the middle of the model: up and forward. */
  muzzle: readonly [number, number];
  /** Men who serve a gun: their model, and where each stands. */
  crew?: ModelName;
  posts?: readonly (readonly [number, number])[];
  /** A part that turns by itself, and where it sits. */
  turret?: { model: ModelName; y: number; z: number };
  /** Trucks that carry the men on a march. */
  ride?: { model: ModelName; per: number };
  /** Half its length, so that it stops short of an enemy. */
  long?: number;
}

const FOOT = { gait: 'foot', per: 1, size: 1.32, top: 6 } as const;
const GUN = { gait: 'gun', per: 4, size: 1, top: 3 } as const;
const AROUND = [[1.9, -0.2], [-1.9, -0.4], [1.3, -2.6], [-1.3, -2.8]] as const;

/** Each form of each kind, from the age it begins in. */
const LOOKS: Record<UnitKind, readonly (readonly [Age, Look])[]> = {
  spears: [
    [0, { ...FOOT, model: 'spear', gap: [1.3, 1.6], fire: 'none', jab: 1.32, muzzle: [1.6, 0.8] }],
    [3, { ...FOOT, model: 'pike', gap: [1.3, 1.6], fire: 'none', jab: 1.36, muzzle: [1.6, 0.8] }],
    [4, { ...FOOT, model: 'rifle', gap: [1.35, 1.6], fire: 'rifle', jab: 0.95, aim: 1, muzzle: [1.5, 1.7] }],
    [6, { ...FOOT, model: 'motor', gap: [1.7, 2], fire: 'burst', jab: 0.95, aim: 1, muzzle: [1.5, 1.3], ride: { model: 'truck', per: 7 }, top: 8 }],
  ],
  archers: [
    [0, { ...FOOT, model: 'bow', gap: [1.45, 1.75], fire: 'arrow', jab: 0.9, aim: 1, muzzle: [1.8, 0.4] }],
    [3, { ...FOOT, model: 'handgun', gap: [1.45, 1.75], fire: 'musket', jab: 0.9, aim: 1, muzzle: [1.5, 1.8] }],
    [5, { ...GUN, model: 'machine', size: 1.3, gap: [3.3, 4], wide: 5, top: 4.4, fire: 'burst', muzzle: [1.25, 2.1], crew: 'loader', posts: [[0.1, -1.6], [1.2, -0.7], [-1.2, -0.9]] }],
    [6, { ...FOOT, model: 'rocket', gap: [1.9, 2.2], fire: 'rocket', jab: 0.9, aim: 1, muzzle: [1.7, 1.6] }],
  ],
  riders: [
    [0, { model: 'rider', gait: 'horse', per: 1, size: 1.3, gap: [2.1, 3.7], top: 12, fire: 'none', jab: 1.25, muzzle: [2, 1] }],
    [3, { model: 'lancer', gait: 'horse', per: 1, size: 1.3, gap: [2.1, 3.8], top: 12, fire: 'none', jab: 1.3, muzzle: [2, 1] }],
    [5, { model: 'car', gait: 'wheels', per: 3, size: 1.1, gap: [5, 7.4], wide: 2, top: 14, fire: 'burst', muzzle: [2.6, 2.4], turret: { model: 'carTurret', y: 2, z: -0.4 }, long: 2.6 }],
    [6, { model: 'tank', gait: 'wheels', per: 3, size: 1.12, gap: [5.8, 8.2], wide: 2, top: 11, fire: 'shell', muzzle: [2.5, 6.2], turret: { model: 'tankTurret', y: 1.62, z: -0.1 }, long: 3.4 }],
  ],
  siege: [
    [0, { ...GUN, model: 'ram', gap: [4.4, 7], fire: 'none', muzzle: [1.4, 3.6], crew: 'miner', posts: [[-2.3, 1.3], [2.3, 1.3], [-2.3, -1.3], [2.3, -1.3]] }],
    [3, { ...GUN, model: 'cannon', size: 1.15, gap: [6, 7], fire: 'cannon', muzzle: [1.45, 3.2], crew: 'gunner', posts: AROUND }],
    [4, { ...GUN, model: 'heavy', size: 1.12, gap: [6.4, 8], fire: 'cannon', muzzle: [2.2, 5], crew: 'loader', posts: AROUND }],
    [6, { model: 'rockets', gait: 'wheels', per: 4, size: 1.05, gap: [5.4, 9], top: 8, fire: 'salvo', muzzle: [4, 0.6], long: 3.4 }],
  ],
  miners: [
    [0, { ...FOOT, model: 'miner', gap: [1.6, 1.8], fire: 'none', jab: 0.9, muzzle: [1.5, 0.8] }],
    [4, { ...FOOT, model: 'sapper', gap: [1.6, 1.8], fire: 'none', jab: 0.9, muzzle: [1.5, 0.8] }],
  ],
  ships: [
    [0, { model: 'warboat', gait: 'water', per: 6, size: 1, gap: [8, 17], wide: 2, top: 10, fire: 'arrow', muzzle: [2.2, 2], long: 7 }],
    [3, { model: 'gunship', gait: 'water', per: 8, size: 1, gap: [11, 21], wide: 2, top: 10, fire: 'cannon', muzzle: [2, 2], long: 9 }],
    [4, { model: 'ironclad', gait: 'water', per: 8, size: 1, gap: [12, 25], wide: 2, top: 11, fire: 'cannon', muzzle: [2.6, 9], long: 11 }],
    [6, { model: 'warship', gait: 'water', per: 8, size: 1.05, gap: [12, 30], wide: 2, top: 13, fire: 'shell', muzzle: [3.6, 11], long: 14 }],
  ],
  planes: [
    [0, { model: 'propeller', gait: 'air', per: 1, size: 0.8, gap: [12, 9], top: 40, fire: 'bombs', muzzle: [-0.6, 0] }],
    [6, { model: 'jet', gait: 'air', per: 1, size: 0.85, gap: [11, 9], top: 48, fire: 'rocket', muzzle: [-0.5, 2] }],
  ],
};

/** A crew without a gun of its own age borrows the helmet of its age. */
const CREWS: Partial<Record<Age, ModelName>> = { 4: 'engineer' };

const made = new Map<string, Look>();
export function lookOf(c: Pick<Company, 'kind' | 'gear'>): Look {
  const key = c.kind + c.gear, had = made.get(key);
  if (had) return had;
  let look = LOOKS[c.kind][0][1];
  for (const [since, l] of LOOKS[c.kind]) if (c.gear >= since) look = l;
  if (look.crew === 'loader' && CREWS[c.gear]) look = { ...look, crew: CREWS[c.gear] };
  made.set(key, look);
  return look;
}

/** How many models stand for so many men. */
export const pieces = (l: Look, men: number): number => Math.ceil(men / l.per);

/** Where number `i` of `count` stands in its company: metres to the right and to the front. */
export function place(l: Look, frontage: number, count: number, i: number): [number, number] {
  // Aircraft keep the shape of an arrowhead.
  if (l.gait === 'air') { const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1; return [i ? side * row * l.gap[0] * 0.75 : 0, 8 - row * l.gap[1]]; }
  const wide = Math.min(l.wide ?? frontage, count), row = Math.floor(i / wide), inRow = Math.min(wide, count - row * wide), rows = Math.ceil(count / wide);
  return [((i % wide) - (inRow - 1) / 2) * l.gap[0], ((rows - 1) / 2 - row) * l.gap[1]];
}
export const depth = (l: Look, frontage: number, count: number): number => (Math.ceil(count / Math.max(1, Math.min(l.wide ?? frontage, count))) - 1) * l.gap[1];
