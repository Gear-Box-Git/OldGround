/**
 * What scholars learn from a buried building. Each study ends in a fork: the player
 * keeps one idea and the other is lost for the match. A nation's first study of a
 * kind opens its first fork, the second its second, and so on.
 *
 * An old barracks teaches war, a granary bread, a kiln craft and walls, a market
 * trade, a well building, and a shrine sight and spirit. Both sides of a fork
 * should tempt: change the numbers, not the promise, when one always wins.
 */
import type { GiftKind } from '../types.ts';
import type { Effects } from './effects.ts';
import { isSoon, type Needs } from './soon.ts';

/** A pair of scholars goes down to each building, for this many seconds. This many people have to stay at work above. */
export const STUDY = { scholars: 2, seconds: 90, least: 8 } as const;

export interface IdeaData { name: string; does: string; effects: Effects; /** Worth nothing without this. Its fork is not offered while nobody can make one. */ needs?: Needs }

const idea = (name: string, does: string, effects: Effects, needs?: Needs): IdeaData => ({ name, does, effects, ...(needs && { needs }) });

export const IDEAS = {
  terraces: idea('Terraces', 'Fields give a fifth more grain', { 'work-grain': 1.2 }),
  thrift: idea('Thrift', 'People at home eat a quarter less', { eats: 0.75 }),
  'hard-bread': idea('Hard bread', 'Companies carry bread for one and a half times as long', { 'bread-carried': 1.5 }),
  'field-kitchens': idea('Field kitchens', 'Each bread cart feeds a company for one and a half times as long', { 'bread-load': 1.5 }),
  'open-door': idea('Open door', 'New people arrive a quarter sooner', { growth: 1.25 }),
  cellars: idea('Cellars', 'A town that is cut off loses its people half as fast', { 'starve-time': 2 }),

  drill: idea('Drill', 'Companies turn to face an enemy twice as fast', { turn: 2 }),
  muster: idea('Muster', 'Call farmers to arms in half the time', { 'muster-time': 0.5 }),
  'long-stride': idea('Long stride', 'Companies march a tenth faster', { march: 1.1 }),
  'hard-blows': idea('Hard blows', 'Companies strike a tenth harder', { power: 1.1 }),
  quartermasters: idea('Quartermasters', 'Companies cost a fifth less', { 'muster-cost': 0.8 }),
  'old-soldiers': idea('Old soldiers', 'Companies earn rank one and a half times as fast', { learning: 1.5 }),

  'deep-clay': idea('Deep clay', 'Clay pits give a quarter more', { 'work-clay': 1.25 }),
  'hot-furnace': idea('Hot furnace', 'Metal pits give a quarter more', { 'work-metal': 1.25 }),
  'thick-walls': idea('Thick walls', 'Your walls take a fifth less damage', { 'wall-damage': 0.8 }),
  'quick-mortar': idea('Quick mortar', 'Your walls are mended twice as fast', { mend: 2 }),
  'siege-craft': idea('Siege craft', 'Your companies break walls a quarter faster', { siege: 1.25 }),
  'heavy-stones': idea('Heavy stones', 'Stones from your walls hit one and a half times as hard', { stones: 1.5 }),

  'deep-carts': idea('Deep carts', 'Carts carry a fifth more', { 'cart-load': 1.2 }),
  'good-axles': idea('Good axles', 'Carts go a quarter faster', { 'cart-speed': 1.25 }),
  'toll-books': idea('Toll books', 'Your tolls bring one and a half times as much', { toll: 1.5 }),
  'cart-guards': idea('Cart guards', 'Raiders need twice as long to rob a cart', { 'cart-health': 2 }),
  'laid-stone': idea('Laid stone', 'New lanes cost a third less', { 'lane-cost': 0.67 }),
  spoils: idea('Spoils', 'Your raiders carry off one and a half times as much', { loot: 1.5 }),

  'plumb-line': idea('Plumb line', 'Buildings go up a third sooner', { 'build-time': 0.67 }),
  'shared-tools': idea('Shared tools', 'Buildings cost a fifth less', { 'build-cost': 0.8 }),
  'road-gangs': idea('Road gangs', 'Lanes are laid in half the time', { 'lane-time': 0.5 }),
  'light-packs': idea('Light packs', 'New towns cost a third less', { 'found-cost': 0.67 }),
  'deep-shafts': idea('Deep shafts', 'Your miners dig a third faster', { dig: 1.33 }, 'miners'),
  'listening-wells': idea('Listening wells', 'Your towns hear miners from one and a half times as far', { listen: 1.5 }, 'miners'),

  'high-watch': idea('High watch', 'Your towns see a tenth further', { 'town-sight': 1.1 }),
  'far-eyes': idea('Far eyes', 'Your companies see a third further', { 'company-sight': 1.33 }),
  'short-rites': idea('Short rites', 'A Turning takes a quarter less time', { 'turning-time': 0.75 }),
  'long-memory': idea('Long memory', 'Studies take a third less time', { 'study-time': 0.67 }),
  'steady-hearts': idea('Steady hearts', 'Your companies lose a tenth less nerve', { 'nerve-loss': 0.9 }),
  mercy: idea('Mercy', 'Towns you capture resist for half as long', { resist: 0.5 }),
} as const satisfies Record<string, IdeaData>;
export type IdeaKind = keyof typeof IDEAS;

export type Fork = readonly [IdeaKind, IdeaKind];
export const FORKS: Record<GiftKind, readonly Fork[]> = {
  granary: [['terraces', 'thrift'], ['hard-bread', 'field-kitchens'], ['open-door', 'cellars']],
  barracks: [['drill', 'muster'], ['long-stride', 'hard-blows'], ['quartermasters', 'old-soldiers']],
  kiln: [['deep-clay', 'hot-furnace'], ['thick-walls', 'quick-mortar'], ['siege-craft', 'heavy-stones']],
  market: [['deep-carts', 'good-axles'], ['toll-books', 'cart-guards'], ['laid-stone', 'spoils']],
  well: [['plumb-line', 'shared-tools'], ['road-gangs', 'light-packs'], ['deep-shafts', 'listening-wells']],
  shrine: [['high-watch', 'far-eyes'], ['short-rites', 'long-memory'], ['steady-hearts', 'mercy']],
};
/** Forks that mean something in this version. */
export const openForks = (kind: GiftKind): readonly Fork[] => FORKS[kind].filter(f => !f.some(i => isSoon(IDEAS[i])));
