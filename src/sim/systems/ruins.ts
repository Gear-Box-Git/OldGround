/** Old mounds on the land. Whoever settles one has everything that is still whole below. */
import { walks } from '../data/units.ts';
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { boost } from '../effects.ts';
import { allied, cellOf, findTown, moundFoot, stepsOf, TOWN_SPACING } from '../geometry.ts';
import { findPath } from '../path.ts';
import { addRoad, addTown } from '../spawn.ts';
import type { Goods, PlayerId, Ruin, World } from '../types.ts';
import { lacks, pay, priced, type SimContext, type System } from './system.ts';
import { owned } from './towns.ts';

const R = BALANCE.ruin;
export const settleCost = (world: World, player: PlayerId): Partial<Goods> => priced(R.cost, boost(world, player, 'found-cost'));
export const findRuin = (world: World, id: number): Ruin | undefined => world.ruins.find(r => r.id === id);

/** Why nobody of this nation can settle there now, or null. Goods and people are another matter: `short` says what is missing of them. */
export function ruinProblem(world: World, ctx: SimContext, player: PlayerId, r: Ruin, short: string | null = null): string | null {
  if (world.towns.filter(t => t.owner === player && !t.free).length >= BALANCE.town.max) return 'A nation holds six towns at most';
  if (world.towns.some(t => dist(t.x, t.z, r.x, r.z) < TOWN_SPACING - 1)) return 'Too close to another town';
  const o = world.land[cellOf(world.map, r.x, r.z)] - 1;
  if (o >= 0 && !allied(world, o, player)) return `It lies in the land of ${world.players[o].name}`;
  const there = world.companies.filter(c => walks(c) && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, r.x, r.z) < R.reach);
  if (there.some(c => !allied(world, c.owner, player))) return 'Rivals stand on the old mound. Drive them off first';
  if (o !== player && !there.some(c => c.owner === player)) return 'Send scouts or a company there first';
  if (short) return short;
  const capital = world.towns.find(t => t.owner === player && t.capital);
  return capital && findPath(world, ctx, r.x, r.z, capital.x, capital.z, player) ? null : 'No cart could reach the capital from there';
}

export const ruins: System = {
  name: 'ruins',
  handlers: {
    'settle-ruin': {
      check(world, c, ctx) {
        const bad = owned(world, c.fromId, c.player), r = findRuin(world, c.ruinId);
        if (bad) return bad;
        if (!r) return 'Someone has settled there already';
        const need = BALANCE.town.settlers + 6;
        return ruinProblem(world, ctx, c.player, r, findTown(world, c.fromId)!.people < need ? `Needs ${need} people at home` : lacks(world.players[c.player].goods, settleCost(world, c.player)));
      },
      run(world, c, ctx) {
        const r = findRuin(world, c.ruinId)!;
        pay(world.players[c.player].goods, settleCost(world, c.player));
        findTown(world, c.fromId)!.people -= BALANCE.town.settlers;
        // Whoever comes home knows these rooms. To anyone else they are new, whoever read them before.
        if (r.was !== c.player) for (const l of r.layers) for (const b of l.buried) b.studied = false;
        world.ruins = world.ruins.filter(o => o !== r);
        const town = addTown(world, c.player, r.x, r.z, false, BALANCE.town.settlers, undefined, r), capital = world.towns.find(t => t.owner === c.player && t.capital)!;
        addRoad(world, ctx, town, capital);
        ctx.events.push({ type: 'ruin-settled', ruinId: r.id, townId: town.id }, { type: 'terrain-changed', x: town.x, z: town.z, radius: moundFoot(stepsOf(town)) + 12 });
      },
    },
  },
};
