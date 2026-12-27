/** What one player is allowed to know. The screen and computer opponents both look through here. */
import { cellOf, inside, moundFoot, sharesSight, stepsOf } from './geometry.ts';
import type { Cart, Company, Find, PlayerId, Town, World } from './types.ts';

/** 0 never seen, 1 seen before, 2 in sight now. */
export const sightAt = (world: World, player: PlayerId, x: number, z: number): number => world.players[player].sight[cellOf(world.map, x, z)];
const friendly = (world: World, player: PlayerId, owner: PlayerId): boolean => sharesSight(world, owner, player);

export const canSee = (world: World, player: PlayerId, thing: { owner: PlayerId; x: number; z: number }): boolean =>
  friendly(world, player, thing.owner) || sightAt(world, player, thing.x, thing.z) === 2;
/** Whether any side of a town is in sight. From low ground its own mound hides the middle. */
export const seesTown = (world: World, player: PlayerId, t: Town): boolean =>
  sightAt(world, player, t.x, t.z) === 2 || EDGE.some(([x, z]) => { const r = moundFoot(stepsOf(t)) - 4; return inside(world.map, t.x + x * r, t.z + z * r) && sightAt(world, player, t.x + x * r, t.z + z * r) === 2; });
const EDGE: readonly (readonly [number, number])[] = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
/** Towns do not move, so one seen before stays known. */
export const knowsTown = (world: World, player: PlayerId, t: Town): boolean => friendly(world, player, t.owner) || world.players[player].known.includes(t.id);

export const visibleCompanies = (world: World, player: PlayerId): Company[] => world.companies.filter(c => canSee(world, player, c));
export const visibleCarts = (world: World, player: PlayerId): Cart[] => world.carts.filter(c => canSee(world, player, c));
export const knownTowns = (world: World, player: PlayerId): Town[] => world.towns.filter(t => knowsTown(world, player, t));
/** Everyone sees the smoke of a find. What it is, only those who have had it in sight. */
export const knowsFind = (world: World, player: PlayerId, f: Find): boolean => sightAt(world, player, f.x, f.z) > 0;
