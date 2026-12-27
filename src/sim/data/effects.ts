/**
 * The words that ideas, landmarks, rare goods and peoples use to change the rules.
 *
 * Each source lists `effects`: a stat and what it is multiplied by. The system
 * that owns the number asks `boost(world, player, stat)` (sim/effects.ts), so a new
 * idea is one line of data and no system has to know that it exists.
 *
 * To add a stat: say here what it multiplies, then read it in exactly one place.
 * A test fails when a stat is promised by some source and read by nobody.
 */
export const STATS = {
  // work and people
  'work-grain': 'Grain made by each farmer',
  'work-timber': 'Timber made by each worker',
  'work-clay': 'Clay made by each worker',
  'work-metal': 'Metal made by each worker',
  eats: 'Grain that people at home eat',
  growth: 'How fast new people arrive',
  'starve-time': 'Time between people who slip away from a town that is cut off',
  // building
  'build-cost': 'What buildings cost',
  'build-time': 'Time to put up a building',
  'found-cost': 'What a new town costs',
  'turning-time': 'How long a Turning takes, with the gates open',
  'study-time': 'How long a study takes',
  // roads and trade
  'cart-load': 'What a goods cart carries on land',
  'cart-speed': 'How fast carts go on land',
  'cart-health': 'How long a cart holds out against raiders',
  'ship-load': 'What a trade ship carries',
  'lane-cost': 'What a new lane costs',
  'lane-time': 'Time to lay a lane',
  toll: 'Tolls from a buried market',
  loot: 'What this nation takes from the carts and camps it raids',
  // bread
  'bread-carried': 'Bread that a company sets out with',
  'bread-load': 'Bread that one bread cart brings',
  // soldiers
  'muster-cost': 'What a company costs',
  'muster-time': 'Time to call up a company',
  march: 'How fast companies march',
  turn: 'How fast companies wheel to face an enemy',
  power: 'Damage that companies do to other companies',
  'nerve-loss': 'Nerve that companies lose to fighting, stones, hunger and the sight of friends who run',
  learning: 'How fast companies earn rank',
  'company-sight': 'How far companies see',
  'air-range': 'How far aircraft fly from their airfield',
  fuel: 'What tanks, trucks, aircraft and warships cost',
  // towns at war
  siege: 'Damage that companies do to walls',
  'wall-damage': 'Damage that this nation’s walls take',
  mend: 'How fast walls are mended, by hand or by a buried kiln',
  stones: 'Damage done by stones from the wall',
  resist: 'How long a captured town resists this nation',
  'town-sight': 'How far towns see, and so how much land they hold',
  dig: 'How fast miners dig',
  listen: 'How far off this nation’s towns notice a tunnel',
  // victory
  'roots-time': 'How long the Deep roots clock runs',
} as const;
export type Stat = keyof typeof STATS;
export type Effects = Readonly<Partial<Record<Stat, number>>>;
