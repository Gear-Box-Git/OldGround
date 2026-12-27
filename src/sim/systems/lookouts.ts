/** Cheap towers. What one sees belongs to its nation, until somebody burns it. */
import { walks } from '../data/units.ts';
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { allied, atPeace, cellOf, inside, moundFoot, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { canStand } from '../path.ts';
import type { PlayerId, World } from '../types.ts';
import { byLandmark } from '../town.ts';
import { knowsDeposit, knowsTown, sightAt } from '../view.ts';
import { lacks, newId, pay, type SimContext, type System } from './system.ts';

const L = BALANCE.lookout;

/** How many towers this nation can keep. */
export const lookoutsAllowed = (world: World, player: PlayerId): number => world.towns.filter(t => t.owner === player && !t.free).length * L.perTown;

/** Why no tower can go up here, or null. Goods are another matter. */
export function lookoutProblem(world: World, ctx: SimContext, player: PlayerId, x: number, z: number): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !inside(world.map, x, z, 8)) return 'Too close to the edge of the land';
  const o = world.land[cellOf(world.map, x, z)] - 1;
  // This comes first, or the answers below would tell what lies in land that nobody has seen. Scouts carry no tools, so they cannot claim the whole land in the first minutes.
  if (o !== player && !world.companies.some(c => c.owner === player && !c.scouts && walks(c) && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, x, z) < L.reach)) return 'Outside your land a company must be there to build it';
  if (sightAt(world, player, x, z) === 0) return 'Nobody has seen that spot yet';
  if (!canStand(world, ctx, x, z)) return 'A lookout needs dry ground that people can climb';
  if (o >= 0 && !allied(world, o, player)) return `That is the land of ${world.players[o].name}`;
  if (world.towns.some(t => knowsTown(world, player, t) && t.worksites.some(s => dist(s.x, s.z, x, z) < L.work)) || world.map.deposits.some(d => knowsDeposit(world, player, d) && dist(d.x, d.z, x, z) < L.work)) return 'That is a place for people to work. A lookout would be in their way';
  if (world.ruins.some(r => dist(r.x, r.z, x, z) < moundFoot(r.layers.length))) return 'An old mound is for settling, not for a lookout';
  if (byLandmark(world, x, z, 7)) return 'A landmark stands there';
  if (world.towns.some(t => dist(t.x, t.z, x, z) < L.apart)) return 'Too close to a town, which sees as far by itself';
  if (world.towns.some(t => !allied(world, t.owner, player) && knowsTown(world, player, t) && dist(t.x, t.z, x, z) < L.clear)) return 'Too close to an enemy town';
  const mine = world.lookouts.filter(l => l.owner === player), most = lookoutsAllowed(world, player);
  if (mine.some(l => dist(l.x, l.z, x, z) < L.apart)) return 'Too close to another lookout';
  return mine.length >= most ? `You can keep ${most} lookouts: ${L.perTown} for each town` : null;
}

export const lookouts: System = {
  name: 'lookouts',
  handlers: {
    'build-lookout': {
      check: (world, c, ctx) => lookoutProblem(world, ctx, c.player, c.x, c.z) ?? lacks(world.players[c.player].goods, L.cost),
      run(world, c) {
        pay(world.players[c.player].goods, L.cost);
        world.lookouts.push({ id: newId(world), owner: c.player, x: c.x, z: c.z, progress: 0, health: L.health });
      },
    },
  },

  run(world, ctx) {
    let gone = false;
    for (const l of world.lookouts) {
      if (l.progress < 1) {
        l.progress = Math.min(1, l.progress + 1 / seconds(L.seconds));
        if (l.progress > 1 - 1e-9) { l.progress = 1; ctx.events.push({ type: 'lookout-built', lookoutId: l.id, owner: l.owner }); }
      }
      let burning = false;
      for (const e of world.companies) {
        if (e.owner === l.owner || e.scouts || !walks(e) || e.state === 'broken' || e.state === 'mustering' || e.state === 'fighting' || dist(e.x, e.z, l.x, l.z) > 12 || atPeace(world, e.owner, l.owner)) continue;
        burning = true;
        l.health -= (e.men * L.burn) / TICKS_PER_SECOND;
        if (l.health > 0) continue;
        ctx.events.push({ type: 'lookout-lost', lookoutId: l.id, owner: l.owner, by: e.owner, x: l.x, z: l.z });
        gone = true;
        break;
      }
      // Left alone, its watch puts the fire out and mends it.
      if (!burning && l.health < L.health) l.health = Math.min(L.health, l.health + L.mend / TICKS_PER_SECOND);
    }
    if (gone) world.lookouts = world.lookouts.filter(l => l.health > 0);
  },

  onPlayerOut(world, _ctx, player) { world.lookouts = world.lookouts.filter(l => l.owner !== player); },
};
