/** What one player is allowed to know. The screen and computer opponents both look through here. */
import { cellOf } from './geometry.ts';
import type { Cart, Company, PlayerId, Town, World } from './types.ts';

/** 0 never seen, 1 seen before, 2 in sight now. */
export const sightAt = (world: World, player: PlayerId, x: number, z: number): number => world.players[player].sight[cellOf(world.map, x, z)];
const friendly = (world: World, player: PlayerId, owner: PlayerId): boolean => world.players[owner].team === world.players[player].team;

export const canSee = (world: World, player: PlayerId, thing: { owner: PlayerId; x: number; z: number }): boolean =>
  friendly(world, player, thing.owner) || sightAt(world, player, thing.x, thing.z) === 2;
/** Towns do not move, so one seen before stays known. */
export const knowsTown = (world: World, player: PlayerId, t: Town): boolean => friendly(world, player, t.owner) || sightAt(world, player, t.x, t.z) > 0;

export const visibleCompanies = (world: World, player: PlayerId): Company[] => world.companies.filter(c => canSee(world, player, c));
export const visibleCarts = (world: World, player: PlayerId): Cart[] => world.carts.filter(c => canSee(world, player, c));
export const knownTowns = (world: World, player: PlayerId): Town[] => world.towns.filter(t => knowsTown(world, player, t));
