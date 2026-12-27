/** Bread. Companies fill up inside their own land, eat what they carry outside it, and carts follow them. Camps keep bread close to the front. */
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { flies, walks } from '../data/units.ts';
import { boost, boosts } from '../effects.ts';
import { allied, atPeace, cellOf, findCompany, inside, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { canStand, findPath } from '../path.ts';
import { nearestTown } from '../town.ts';
import { isCutOff } from './economy.ts';
import type { Company, Depot, Town, World } from '../types.ts';
import { every, lacks, newId, noGoods, pay, type SimContext, type System } from './system.ts';

const B = BALANCE.bread, D = BALANCE.depot;
export const atHome = (world: World, c: Company): boolean => {
  const o = world.land[cellOf(world.map, c.x, c.z)];
  if (o === 0 || !allied(world, o - 1, c.owner)) return false;
  // Soldiers in a town that is cut off live on what they carry.
  const t = nearestTown(world, o - 1, c.x, c.z);
  return !t || !isCutOff(t) || dist(t.x, t.z, c.x, c.z) > BALANCE.siege.reach;
};
/** Aircraft burn fuel instead, and turn back in time (air.ts). */
export const isHungry = (c: Company): boolean => c.bread < B.hungry && !flies(c);

/** Grain that keeps one company going for a second. */
const GRAIN_A_SECOND = B.cartGrain / B.cartSeconds;

/** The nearest camp with bread. Friends share a table, but each nation's carts serve its own. */
function campFor(world: World, c: Company, reach: number, grain: number, shared = false): Depot | undefined {
  let best: Depot | undefined, bd = reach;
  for (const d of world.depots) if ((d.owner === c.owner || (shared && allied(world, d.owner, c.owner))) && d.progress >= 1 && d.grain >= grain) {
    const far = dist(d.x, d.z, c.x, c.z);
    if (far < bd) { bd = far; best = d; }
  }
  return best;
}

/** Sends one cart of bread over open ground. False when there is no way. */
function sendBread(world: World, ctx: SimContext, owner: number, from: { x: number; z: number }, to: { id: number; x: number; z: number }): boolean {
  const line = findPath(world, ctx, from.x, from.z, to.x, to.z, owner);
  if (!line) return false;
  line.unshift(from.x, from.z);
  const load = noGoods(); load.grain = B.cartGrain;
  world.carts.push({ id: newId(world), owner, cargo: 'bread', load, roadId: null, toId: to.id, line, at: 0, health: BALANCE.roads.cartHealth * boost(world, owner, 'cart-health'), x: from.x, z: from.z });
  return true;
}
/** The nearest town that can send bread. Carts cannot leave one that is cut off. */
function openTown(world: World, owner: number, x: number, z: number): Town | undefined {
  let best: Town | undefined, bd = Infinity;
  for (const t of world.towns) if (t.owner === owner && !isCutOff(t)) { const d = dist(t.x, t.z, x, z); if (d < bd) { bd = d; best = t; } }
  return best;
}
const cartComing = (world: World, id: number): boolean => world.carts.some(k => k.cargo === 'bread' && k.toId === id);

export const supply: System = {
  name: 'supply',
  handlers: {
    'build-depot': {
      check(world, c, ctx) {
        if (!Number.isFinite(c.x) || !Number.isFinite(c.z) || !inside(world.map, c.x, c.z, 8) || !canStand(world, ctx, c.x, c.z)) return 'A camp needs dry, level ground';
        if (!world.companies.some(k => k.owner === c.player && walks(k) && k.state !== 'broken' && k.state !== 'mustering' && dist(k.x, k.z, c.x, c.z) < D.reach)) return 'A company must be there to pitch the camp';
        if (world.towns.some(t => !atPeace(world, t.owner, c.player) && dist(t.x, t.z, c.x, c.z) < D.clear)) return 'Too close to an enemy town';
        if (world.towns.some(t => isCutOff(t) && allied(world, t.owner, c.player) && dist(t.x, t.z, c.x, c.z) < BALANCE.siege.reach)) return 'Nothing gets through to a town that is cut off';
        const mine = world.depots.filter(d => d.owner === c.player);
        if (mine.length >= D.max) return `You can keep ${D.max} camps at most`;
        if (mine.some(d => dist(d.x, d.z, c.x, c.z) < D.reach)) return 'There is a camp here already';
        return lacks(world.players[c.player].goods, D.cost);
      },
      run(world, c) {
        pay(world.players[c.player].goods, D.cost);
        world.depots.push({ id: newId(world), owner: c.player, x: c.x, z: c.z, progress: 0, health: D.health, grain: D.cost.grain });
      },
    },
  },

  run(world, ctx) {
    const carried = boosts(world, 'bread-carried').map(k => k * B.carried);
    for (const c of world.companies) {
      if (c.state === 'mustering' || c.scouts || !walks(c)) continue; // crews live off the water, and aircraft carry fuel
      const full = carried[c.owner];
      if (atHome(world, c)) { c.bread = Math.min(full, c.bread + B.refill / TICKS_PER_SECOND); continue; }
      const before = c.bread, camp = campFor(world, c, D.feeds, 1, true);
      if (camp) {
        const eaten = Math.min(full - c.bread, B.refill / TICKS_PER_SECOND, camp.grain / GRAIN_A_SECOND);
        c.bread += eaten; camp.grain -= eaten * GRAIN_A_SECOND;
        continue;
      }
      c.bread = Math.max(0, c.bread - 1 / TICKS_PER_SECOND);
      if (before >= B.hungry && c.bread < B.hungry) ctx.events.push({ type: 'hungry', companyId: c.id, owner: c.owner });

      if (c.state === 'broken' || !every(world, 20, c.id) || c.bread > full * 0.75 || cartComing(world, c.id)) continue;
      // Bread comes from the nearest town or camp that has some.
      const store = world.players[c.owner].goods, town = openTown(world, c.owner, c.x, c.z);
      const near = campFor(world, c, town ? dist(town.x, town.z, c.x, c.z) : Infinity, B.cartGrain);
      if (near) { if (sendBread(world, ctx, c.owner, near, c)) near.grain -= B.cartGrain; }
      else if (town && store.grain >= B.cartGrain && sendBread(world, ctx, c.owner, town, c)) store.grain -= B.cartGrain;
    }

    let used = false;
    for (const cart of world.carts) {
      if (cart.cargo !== 'bread') continue;
      const c = findCompany(world, cart.toId), camp = c ? undefined : world.depots.find(d => d.id === cart.toId);
      if (camp && dist(cart.x, cart.z, camp.x, camp.z) < 6) { camp.grain = Math.min(D.holds, camp.grain + cart.load.grain); cart.health = 0; used = true; }
      else if (c && dist(cart.x, cart.z, c.x, c.z) < 12) { c.bread = Math.min(carried[c.owner], c.bread + B.cartSeconds * boost(world, cart.owner, 'bread-load')); cart.health = 0; used = true; }
      else if (c && every(world, 30, cart.id)) {
        // The company has moved on, so follow it.
        const n = cart.line.length;
        if (dist(cart.line[n - 2], cart.line[n - 1], c.x, c.z) > 12) {
          const line = findPath(world, ctx, cart.x, cart.z, c.x, c.z, cart.owner);
          if (line) { line.unshift(cart.x, cart.z); cart.line = line; cart.at = 0; }
        }
      }
    }
    if (used) world.carts = world.carts.filter(k => k.health > 0);
    camps(world, ctx);
  },

  onPlayerOut(world, _ctx, player) { world.depots = world.depots.filter(d => d.owner !== player); },
};

/** Camps are pitched, restocked from the nearest town, and burnt by enemies who reach them. */
function camps(world: World, ctx: SimContext): void {
  let gone = false;
  for (const d of world.depots) {
    if (d.progress < 1) {
      d.progress = Math.min(1, d.progress + 1 / seconds(D.seconds));
      if (d.progress > 1 - 1e-9) { d.progress = 1; ctx.events.push({ type: 'depot-built', depotId: d.id, owner: d.owner }); }
    } else if (every(world, 20, d.id) && d.grain < D.restock && !cartComing(world, d.id)) {
      const store = world.players[d.owner].goods, town = openTown(world, d.owner, d.x, d.z);
      if (town && store.grain >= B.cartGrain && sendBread(world, ctx, d.owner, town, d)) store.grain -= B.cartGrain;
    }
    for (const e of world.companies) {
      if (e.owner === d.owner || !walks(e) || e.scouts || e.state === 'broken' || e.state === 'mustering' || e.state === 'fighting' || dist(e.x, e.z, d.x, d.z) > 12 || atPeace(world, e.owner, d.owner)) continue;
      d.health -= (e.men * D.burn) / TICKS_PER_SECOND;
      if (d.health > 0) continue;
      // As with carts, half goes to the raiders and half burns.
      world.players[e.owner].goods.grain += (d.grain / 2) * boost(world, e.owner, 'loot');
      ctx.events.push({ type: 'depot-lost', depotId: d.id, owner: d.owner, by: e.owner, x: d.x, z: d.z });
      gone = true;
      break;
    }
  }
  if (gone) world.depots = world.depots.filter(d => d.health > 0);
}
