/** What one player is allowed to know. The screen and computer opponents both look through here. */
import { cellOf, cellX, cellZ, inside, moundFoot, sharesSight, stepsOf } from './geometry.ts';
import type { Cart, Company, Deposit, Find, Lookout, PlayerId, Ruin, Town, World } from './types.ts';

/** 0 never seen, 1 seen before, 2 in sight now. */
export const sightAt = (world: World, player: PlayerId, x: number, z: number): number => world.players[player].sight[cellOf(world.map, x, z)];
const friendly = (world: World, player: PlayerId, owner: PlayerId): boolean => sharesSight(world, owner, player);

export const canSee = (world: World, player: PlayerId, thing: { owner: PlayerId; x: number; z: number }): boolean =>
  friendly(world, player, thing.owner) || sightAt(world, player, thing.x, thing.z) === 2;
/**
 * Whose land each cell is, as far as a nation knows. Wagons that have slipped away hold land where they are,
 * and that would show where they went, so land out of sight whose nearest town is unknown belongs to nobody.
 */
export function landFor(world: World, player: PlayerId): Uint8Array {
  const lost = world.towns.filter(t => t.wagons && !knowsTown(world, player, t));
  if (!lost.length) return world.land;
  const { map } = world, seen = world.players[player].sight, out = world.land.slice();
  for (let i = 0; i < out.length; i++) {
    const o = out[i] - 1;
    if (o < 0 || seen[i] === 2 || !lost.some(t => t.owner === o)) continue;
    const x = cellX(map, i), z = cellZ(map, i);
    let near: Town | undefined, best = Infinity;
    for (const t of world.towns) if (t.owner === o) { const d = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z); if (d < best) { best = d; near = t; } }
    if (near && lost.includes(near)) out[i] = 0;
  }
  return out;
}
/** Whether any side of a town is in sight. From low ground its own mound hides the middle. */
export const seesTown = (world: World, player: PlayerId, t: Town): boolean =>
  sightAt(world, player, t.x, t.z) === 2 || EDGE.some(([x, z]) => { const r = moundFoot(stepsOf(t)) - 4; return inside(world.map, t.x + x * r, t.z + z * r) && sightAt(world, player, t.x + x * r, t.z + z * r) === 2; });
const EDGE: readonly (readonly [number, number])[] = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
/** One seen before stays known. Only wagons can leave a place, and whoever does not see them go no longer knows the town (systems/trek.ts). */
export const knowsTown = (world: World, player: PlayerId, t: Town): boolean => friendly(world, player, t.owner) || world.players[player].known.includes(t.id);

export const visibleCompanies = (world: World, player: PlayerId): Company[] => world.companies.filter(c => canSee(world, player, c));
export const visibleCarts = (world: World, player: PlayerId): Cart[] => world.carts.filter(c => canSee(world, player, c));
export const knownTowns = (world: World, player: PlayerId): Town[] => world.towns.filter(t => knowsTown(world, player, t));
/** Everyone knows of the mounds that nobody remembers building. One that a war has left is known once its place has been seen. */
export const knowsRuin = (world: World, player: PlayerId, r: Ruin): boolean => r.was === null || r.was === player || sightAt(world, player, r.x, r.z) > 0;
/** What is buried in it is known to whoever has had the place in sight. Until then, settling is a guess. */
export const readsRuin = (world: World, player: PlayerId, r: Ruin): boolean => sightAt(world, player, r.x, r.z) === 2 || r.read?.includes(player) === true;
/** A clay pit, a seam or a rare good is known once somebody has been in sight of it. */
export const knowsDeposit = (world: World, player: PlayerId, d: Deposit): boolean => sightAt(world, player, d.x, d.z) > 0;
/** Everyone sees the smoke of a find. What it is, only those who have had it in sight. */
export const knowsFind = (world: World, player: PlayerId, f: Find): boolean => sightAt(world, player, f.x, f.z) > 0;
/** Somebody who is winning by the Long view shows everyone the towers they hold the land with, or nobody could take it back. */
export const knownLookouts = (world: World, player: PlayerId): Lookout[] => world.lookouts.filter(l => canSee(world, player, l) || world.clocks.some(c => c.how === 'long-view' && c.team === world.players[l.owner].team));
