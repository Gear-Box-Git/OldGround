/** What a bot sees and thinks with during one thought. */
import { dist } from '../sim/core/dmath.ts';
import { unitOf, walks } from '../sim/data/units.ts';
import { atPeace } from '../sim/geometry.ts';
import type { CommandBody } from '../sim/commands.ts';
import type { SimContext } from '../sim/systems/system.ts';
import type { Company, Goods, PlayerId, Town, World } from '../sim/types.ts';
import { knownTowns, visibleCompanies } from '../sim/view.ts';
import type { Character } from './characters.ts';
import type { Level } from './levels.ts';

export interface Sights {
  /** Own towns that take orders. */
  mine: Town[];
  capital: Town | undefined;
  /** Own companies on land that can take an order now. Scouts are not soldiers: see scouts.ts. Boats are in sea.ts and aircraft in later.ts. */
  army: Company[];
  /** Enemy companies on land, in sight, that can still fight. Scouts do no harm, so they are left out. */
  foes: Company[];
  /** Enemy towns seen at some time. */
  marks: Town[];
}
export interface Mind extends Sights {
  world: World;
  ctx: SimContext;
  /** Places worked out so far. Only a shortcut: they are thrown away whenever the land, the walls or the roads change. */
  spots: Map<string, Spot>;
  /** Goods that a part has spent in this thought. The world does not show it yet. */
  spent: Goods;
  player: PlayerId;
  level: Level;
  who: Character;
  can(body: CommandBody): boolean;
  /** Scouts who have their orders for this thought. */
  sent: Set<number>;
  /** Gives an order if it is allowed, and tells whether it was. */
  say(body: CommandBody): boolean;
}

export function look(world: World, player: PlayerId): Sights {
  const mine = world.towns.filter(t => t.owner === player && !t.free);
  return {
    mine, capital: mine.find(t => t.capital),
    army: world.companies.filter(c => c.owner === player && walks(c) && !c.scouts && c.state !== 'mustering' && c.state !== 'broken' && c.order.type !== 'home'),
    foes: visibleCompanies(world, player).filter(c => walks(c) && !c.scouts && !atPeace(world, c.owner, player) && c.state !== 'broken' && c.state !== 'mustering'),
    marks: knownTowns(world, player).filter(t => !atPeace(world, t.owner, player)),
  };
}

const WORTH = { spears: 1, archers: 1, riders: 1, siege: 0.25, miners: 0.2, ships: 1, planes: 1 } as const;
/** Fighting strength, where a fresh company of spears counts 1. */
export const power = (c: Company): number => WORTH[c.kind] * (c.men / unitOf(c).men) * (0.4 + 0.6 * Math.min(1, c.nerve / 100)) * (1 + c.rank * 0.15);
export const powerOf = (list: readonly Company[]): number => list.reduce((n, c) => n + power(c), 0);

export interface Spot { x: number; z: number }
export const near = <T extends Spot>(list: readonly T[], at: Spot, reach: number): T[] => list.filter(t => dist(t.x, t.z, at.x, at.z) < reach);
export function nearest<T extends Spot>(list: readonly T[], at: Spot): T | undefined {
  let best: T | undefined, bd = Infinity;
  for (const t of list) { const d = dist(t.x, t.z, at.x, at.z); if (d < bd) { bd = d; best = t; } }
  return best;
}
export function middleOf(list: readonly Spot[]): Spot {
  let x = 0, z = 0;
  for (const c of list) { x += c.x / list.length; z += c.z / list.length; }
  return { x, z };
}
/** A point `d` metres from `a` on the way to `b`. */
export function towards(a: Spot, b: Spot, d: number): Spot {
  const l = dist(a.x, a.z, b.x, b.z) || 1;
  return { x: a.x + ((b.x - a.x) / l) * d, z: a.z + ((b.z - a.z) / l) * d };
}
