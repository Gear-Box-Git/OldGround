/** Who the opponent is this time. A character leans the same skills towards a different plan. */
import { hash2 } from '../sim/core/rng.ts';
import type { IdeaKind } from '../sim/data/ideas.ts';
import { GIFT_KINDS, type Difficulty, type GiftKind, type PlayerId, type Town, type UnitKind, type World } from '../sim/types.ts';

export type FieldKind = 'spears' | 'archers' | 'riders';

export interface Character {
  name: string;
  /** What a player is told once they have met, so that they can see it coming. */
  about: string;
  /** How much it likes to bury each building. */
  gifts: Record<GiftKind, number>;
  /** The army it wants, as shares. Siege crews come on top. */
  mix: Record<FieldKind, number>;
  /** Towns it wants before the last age. */
  towns: number;
  /** Multiplies the level's share of people under arms. */
  armed: number;
  /** Calls up its army before it saves for the Road Age. */
  warFirst: boolean;
  /** Multiplies the strength it wants before it marches on a town. Below 1 it comes early, above 1 late and in force. */
  waits: number;
  /** Raiding companies on top of the level's. */
  raiders: number;
  /** Trades with anyone who asks, not only against a common danger. */
  trades: boolean;
  /** How often it asks for pacts, from 0 to 1. */
  talks: number;
  /** Ends a pact with a weaker neighbour as soon as the promise has run out. */
  faithless: boolean;
  /** Ideas it leans to when scholars come up with two. The lot can still fall the other way. */
  leans: readonly IdeaKind[];
}

export const CHARACTERS: readonly Character[] = [
  { name: 'the Hammer', about: 'comes early, and with everything it has', gifts: { granary: 1, barracks: 2, kiln: 0.8, market: 0.7, well: 0.7, shrine: 1.5 }, mix: { spears: 3, archers: 2, riders: 1 }, towns: 3, armed: 1, warFirst: true, waits: 0.8, raiders: 0, trades: false, talks: 0.4, faithless: false, leans: ['hard-bread', 'drill', 'hard-blows', 'quartermasters', 'hot-furnace', 'siege-craft', 'steady-hearts', 'spoils'] },
  { name: 'the Wolf', about: 'lives off your roads and fields, and turns on friends who weaken', gifts: { granary: 1.2, barracks: 1.3, kiln: 0.7, market: 1.4, well: 0.7, shrine: 1 }, mix: { spears: 2, archers: 1.5, riders: 2.5 }, towns: 3, armed: 1, warFirst: true, waits: 0.9, raiders: 1, trades: true, talks: 0.6, faithless: true, leans: ['field-kitchens', 'long-stride', 'old-soldiers', 'spoils', 'good-axles', 'far-eyes', 'light-packs', 'mercy'] },
  { name: 'the Mason', about: 'builds before it fights, then comes in force', gifts: { granary: 1.3, barracks: 0.8, kiln: 1.8, market: 1, well: 1.0, shrine: 0.8 }, mix: { spears: 2.5, archers: 2.5, riders: 1 }, towns: 3, armed: 0.9, warFirst: false, waits: 1.25, raiders: 0, trades: true, talks: 0.5, faithless: false, leans: ['terraces', 'cellars', 'muster', 'deep-clay', 'thick-walls', 'heavy-stones', 'plumb-line', 'high-watch', 'short-rites'] },
  { name: 'the Merchant', about: 'settles more towns than anyone, and trades with whoever asks', gifts: { granary: 1, barracks: 0.8, kiln: 0.8, market: 2, well: 1.0, shrine: 1 }, mix: { spears: 2, archers: 2, riders: 1.5 }, towns: 4, armed: 0.95, warFirst: false, waits: 1, raiders: 0, trades: true, talks: 0.9, faithless: false, leans: ['thrift', 'open-door', 'deep-carts', 'toll-books', 'laid-stone', 'shared-tools', 'road-gangs', 'long-memory', 'quick-mortar'] },
];

/**
 * Who the lower levels are never like. They are said to be in no hurry, so nobody there comes early with everything, and
 * easy does not live off a player's roads either.
 */
const NEVER: Partial<Record<Difficulty, readonly string[]>> = { easy: ['the Hammer', 'the Wolf'], calm: ['the Hammer'] };
/** Fixed for the match, so a loaded save meets the same opponent. */
export function characterOf(world: World, player: PlayerId): Character {
  const never = NEVER[world.players[player].difficulty] ?? [], lot = hash2(world.config.seed, player, 91), first = CHARACTERS[Math.floor(lot * CHARACTERS.length)];
  if (!never.includes(first.name)) return first;
  const rest = CHARACTERS.filter(c => !never.includes(c.name));
  return rest[Math.floor(hash2(world.config.seed, player, 92) * rest.length)];
}

/**
 * The three buildings a town means to bury next, best first. Drawn by lot from
 * what the character likes and what the nation needs, so no two matches bury
 * alike. The same town and age always give the same answer while needs hold.
 */
export function burialPlan(world: World, town: Town, who: Character): GiftKind[] {
  const like = { ...who.gifts }, mine = world.towns.filter(t => t.owner === town.owner && !t.free).length;
  if (mine > 1) like.market *= 1.1;
  if (!town.capital) { like.barracks *= 0.6; like.granary *= 1.3; }
  const plan: GiftKind[] = [];
  for (let i = 0; i < 3; i++) {
    let sum = 0;
    for (const k of GIFT_KINDS) sum += like[k];
    let at = hash2(world.config.seed + town.id * 7, town.age * 3 + i, 17) * sum, pick: GiftKind = GIFT_KINDS[0];
    for (const k of GIFT_KINDS) { pick = k; at -= like[k]; if (at < 0) break; }
    plan.push(pick);
    // The same gift twice is stronger, but seldom the plan.
    like[pick] *= 0.35;
  }
  return plan;
}

const BEATS: Record<FieldKind, FieldKind> = { spears: 'archers', archers: 'riders', riders: 'spears' };
/** The character's army, leaning towards whatever beats the companies in sight. */
export function armyMix(who: Character, seen: readonly { kind: UnitKind }[], counters: boolean): Record<FieldKind, number> {
  const mix = { ...who.mix };
  if (counters && seen.length > 1) for (const c of seen) if (c.kind in BEATS) mix[BEATS[c.kind as FieldKind]] += 2.5 / seen.length;
  return mix;
}
