/**
 * Three great landmarks for each age. Only one nation can finish each, and it
 * changes the rules for as long as it stands. `others` is what it does to everyone
 * else, friends too. Everyone hears when one is begun and can watch it rise.
 */
import type { Age, Goods } from '../types.ts';
import type { Effects } from './effects.ts';
import { isSoon, type Needs } from './soon.ts';

export const SITE = {
  /** Metres from the middle of a landmark to its edge. Nobody walks through it. */
  radius: 11,
  /** It stands at most this far from the middle of its town, and this far beyond the foot of any mound, however high that may grow. */
  reach: 128, clear: 5,
  /** The most the ground may rise or fall under it. Metres. */
  level: 3.2,
  /** Enemy soldiers this near stop the work and tear at it. Damage each man does in a second. */
  burnFrom: 23, burn: 0.4,
  /** A company needs this many men left to stop the work or do harm. */
  fewest: 5,
  /** Share of its health that builders mend in a second once the enemy has gone. */
  mends: 0.005,
  /** Share of the price that comes back when somebody else finishes theirs first. */
  back: 0.5,
} as const;

export interface LandmarkData {
  name: string;
  does: string;
  /** Open to a nation from this age on, until somebody has finished it. */
  age: Age;
  cost: Partial<Goods>;
  /** Seconds to build. */
  time: number;
  health: number;
  effects: Effects;
  others?: Effects;
  /** Worth nothing without this, and not offered while nobody can make one. */
  needs?: Needs;
  /** Waits for rules of another area. */
  soon?: boolean;
}

/** Later ages ask for more of everything, and for metal. */
const COST: readonly { cost: Partial<Goods>; time: number; health: number }[] = [
  { cost: { grain: 120, timber: 180 }, time: 80, health: 400 },
  { cost: { timber: 260, clay: 320 }, time: 100, health: 700 },
  { cost: { timber: 350, clay: 450, metal: 150 }, time: 120, health: 1000 },
  { cost: { timber: 500, clay: 600, metal: 400 }, time: 130, health: 1400 },
  { cost: { timber: 600, clay: 800, metal: 900 }, time: 140, health: 1800 },
  { cost: { timber: 700, clay: 1100, metal: 1500 }, time: 150, health: 2200 },
  { cost: { timber: 800, clay: 1400, metal: 2400 }, time: 160, health: 2600 },
];
const landmark = (age: Age, name: string, does: string, effects: Effects, others?: Effects, wait?: Pick<LandmarkData, 'needs' | 'soon'>): LandmarkData => ({ name, does, age, ...COST[age], effects, ...(others && { others }), ...wait });

export const LANDMARKS = {
  'first-fire': landmark(0, 'The First Fire', 'New people arrive a quarter sooner', { growth: 1.25 }),
  'smoke-house': landmark(0, 'The Long Smokehouse', 'Companies carry bread for a third longer', { 'bread-carried': 1.33 }),
  'reed-watch': landmark(0, 'The Reed Watch', 'Your towns see a tenth further, so you hold more land', { 'town-sight': 1.1 }),
  'stair-of-days': landmark(1, 'The Stair of Days', 'Your Turnings take half the time', { 'turning-time': 0.5 }),
  'red-gate': landmark(1, 'The Red Gate', 'Your walls take a third less damage', { 'wall-damage': 0.67 }),
  'house-of-seals': landmark(1, 'The House of Seals', 'Your tolls double, and other nations’ tolls fall by half', { toll: 2 }, { toll: 0.5 }),
  'hall-of-tides': landmark(2, 'The Hall of Tides', 'Trade ships carry twice as much', { 'ship-load': 2 }, undefined, { needs: 'dock' }),
  'mile-stones': landmark(2, 'The Thousand Stones', 'Carts go a third faster', { 'cart-speed': 1.33 }),
  'open-stage': landmark(2, 'The Open Stage', 'Your companies lose a fifth less nerve', { 'nerve-loss': 0.8 }),
  'great-bell': landmark(3, 'The Great Bell', 'Call farmers to arms in half the time. Everyone else needs a quarter longer', { 'muster-time': 0.5 }, { 'muster-time': 1.25 }),
  'house-of-maps': landmark(3, 'The House of Maps', 'Your companies see one and a half times as far', { 'company-sight': 1.5 }),
  'gun-court': landmark(3, 'The Gun Court', 'Your companies break walls one and a half times as fast', { siege: 1.5 }),
  'glass-market': landmark(4, 'The Glass Market', 'Carts carry one and a half times as much', { 'cart-load': 1.5 }),
  'deep-shaft': landmark(4, 'The Deep Shaft', 'Metal pits give one and a half times as much, and your miners dig faster', { 'work-metal': 1.5, dig: 1.25 }, undefined, { needs: 'miners' }),
  'clock-works': landmark(4, 'The Clock Works', 'Buildings go up in half the time', { 'build-time': 0.5 }),
  'sky-harbour': landmark(5, 'The Sky Harbour', 'Your aircraft fly one and a half times as far', { 'air-range': 1.5 }, undefined, { needs: 'airfield' }),
  'tower-of-records': landmark(5, 'The Tower of Records', 'Studies take half the time', { 'study-time': 0.5 }),
  'great-dam': landmark(5, 'The Great Dam', 'Everyone at work makes a tenth more', { 'work-grain': 1.1, 'work-timber': 1.1, 'work-clay': 1.1, 'work-metal': 1.1 }),
  'world-clock': landmark(6, 'The World Clock', 'Your Deep roots clock runs a quarter shorter, and everyone else’s a quarter longer', { 'roots-time': 0.75 }, { 'roots-time': 1.25 }, { soon: true }),
  'listening-field': landmark(6, 'The Listening Field', 'Your towns see a seventh further, so you hold more land', { 'town-sight': 1.15 }),
  'common-hall': landmark(6, 'The Common Hall', 'Towns you capture resist for a third of the time', { resist: 0.33 }),
} as const satisfies Record<string, LandmarkData>;
export type LandmarkKind = keyof typeof LANDMARKS;
/** Every landmark that means something in this version, by age. */
export const openLandmarks = (): LandmarkKind[] => (Object.keys(LANDMARKS) as LandmarkKind[]).filter(k => !isSoon(LANDMARKS[k]));
