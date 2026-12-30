/** Old mounds on the land. Whoever settles one has everything that is still whole below. */
import { walks } from '../data/units.ts';
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { boost } from '../effects.ts';
import { allied, cellOf, findTown, moundFoot, stepsOf, TICKS_PER_SECOND, TOWN_SPACING } from '../geometry.ts';
import { hasPath } from '../path.ts';
import { addTown, joinRoad } from '../spawn.ts';
import type { Goods, PlayerId, Ruin, World } from '../types.ts';
import { every, lacks, pay, priced, type SimContext, type System } from './system.ts';
import { owned } from './towns.ts';
import { homesIn, peopleOf } from '../town.ts';
import { sightAt } from '../view.ts';
import { ownSeat } from './victory.ts';

const R = BALANCE.ruin;
export const settleCost = (world: World, player: PlayerId): Partial<Goods> => priced(R.cost, boost(world, player, 'found-cost'));
export const findRuin = (world: World, id: number): Ruin | undefined => world.ruins.find(r => r.id === id);

/** Why nobody of this nation can settle there now, or null. Goods and people are another matter: `short` says what is missing of them. */
export function ruinProblem(world: World, ctx: SimContext, player: PlayerId, r: Ruin, short: string | null = null): string | null {
  // A countdown may run on an emptied capital. Its people have to be able to stop it.
  const back = ownSeat(world, player, r);
  if (!back && world.towns.filter(t => t.owner === player && !t.free).length >= BALANCE.town.max) return 'A nation holds six towns at most';
  // Presence comes before all else, or the answer would tell of rivals and borders that nobody has seen.
  const o = world.land[cellOf(world.map, r.x, r.z)] - 1, there = world.companies.filter(c => walks(c) && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, r.x, r.z) < R.reach);
  if (o !== player && !there.some(c => c.owner === player)) return world.companies.some(c => c.owner === player && c.scouts) ? 'Send scouts or a company there first' : 'Send a company there first';
  if (o >= 0 && !back && !allied(world, o, player)) return `It lies in the land of ${world.players[o].name}`;
  if (world.towns.some(t => dist(t.x, t.z, r.x, r.z) < TOWN_SPACING - 1)) return 'Too close to another town';
  if (there.some(c => !allied(world, c.owner, player))) return 'Rivals stand on the old mound. Drive them off first';
  if (!back && r.until !== undefined && world.tick < r.until) return `Its people still hide in the walls. They leave in ${Math.ceil((r.until - world.tick) / TICKS_PER_SECOND)} seconds`;
  if (short) return short;
  const capital = world.towns.find(t => t.owner === player && t.capital);
  return capital && hasPath(world, ctx, r.x, r.z, capital.x, capital.z, player) ? null : 'No cart could reach the capital from there';
}

export const ruins: System = {
  name: 'ruins',
  handlers: {
    'settle-ruin': {
      check(world, c, ctx) {
        const bad = owned(world, c.fromId, c.player), r = findRuin(world, c.ruinId);
        if (bad) return bad;
        if (!r) return 'Someone has settled there already';
        const need = BALANCE.town.settlers + 6, home = findTown(world, c.fromId)!;
        return ruinProblem(world, ctx, c.player, r, home.people < need ? `${home.name} has ${Math.floor(home.people)} of the ${need} people it needs at home${peopleOf(world, home) >= homesIn(home) ? '. Build a house' : ''}` : lacks(world.players[c.player].goods, settleCost(world, c.player)));
      },
      run(world, c, ctx) {
        const r = findRuin(world, c.ruinId)!;
        pay(world.players[c.player].goods, settleCost(world, c.player));
        findTown(world, c.fromId)!.people -= BALANCE.town.settlers;
        // Whoever comes home knows these rooms. To anyone else they are new, whoever read them before.
        if (r.was !== c.player) for (const l of r.layers) for (const b of l.buried) b.studied = false;
        world.ruins = world.ruins.filter(o => o !== r);
        const town = addTown(world, c.player, r.x, r.z, false, BALANCE.town.settlers, undefined, r), capital = world.towns.find(t => t.owner === c.player && t.capital)!;
        joinRoad(world, ctx, town, capital);
        ctx.events.push({ type: 'ruin-settled', ruinId: r.id, townId: town.id }, { type: 'terrain-changed', x: town.x, z: town.z, radius: moundFoot(stepsOf(town)) + 12 });
      },
    },
  },

  /** Whoever has looked at a ruin remembers what is in it. */
  run(world) {
    if (every(world, TICKS_PER_SECOND)) for (const r of world.ruins) for (const p of world.players) if (!r.read?.includes(p.id) && sightAt(world, p.id, r.x, r.z) === 2) (r.read ??= []).push(p.id);
  },
};
