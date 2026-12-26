/** Bread. Companies fill up inside their own land, eat what they carry outside it, and carts follow them. */
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { cellOf, findCompany, TICKS_PER_SECOND } from '../geometry.ts';
import { findPath } from '../path.ts';
import { nearestTown } from '../town.ts';
import type { Company, World } from '../types.ts';
import { every, newId, noGoods, type System } from './system.ts';

const B = BALANCE.bread;
export const atHome = (world: World, c: Company): boolean => {
  const o = world.land[cellOf(world.map, c.x, c.z)];
  return o > 0 && world.players[o - 1].team === world.players[c.owner].team;
};
export const isHungry = (c: Company): boolean => c.bread < B.hungry;

export const supply: System = {
  name: 'supply',
  run(world, ctx) {
    for (const c of world.companies) {
      if (c.state === 'mustering') continue;
      if (atHome(world, c)) { c.bread = Math.min(B.carried, c.bread + B.refill / TICKS_PER_SECOND); continue; }
      const before = c.bread;
      c.bread = Math.max(0, c.bread - 1 / TICKS_PER_SECOND);
      if (before >= B.hungry && c.bread < B.hungry) ctx.events.push({ type: 'hungry', companyId: c.id, owner: c.owner });

      const store = world.players[c.owner].goods;
      if (c.state === 'broken' || !every(world, 20, c.id) || c.bread > B.carried * 0.75 || store.grain < B.cartGrain) continue;
      if (world.carts.some(k => k.cargo === 'bread' && k.toId === c.id)) continue;
      const from = nearestTown(world, c.owner, c.x, c.z);
      const line = from && findPath(world, ctx, from.x, from.z, c.x, c.z, c.owner);
      if (!from || !line) continue;
      store.grain -= B.cartGrain;
      line.unshift(from.x, from.z);
      const load = noGoods(); load.grain = B.cartGrain;
      world.carts.push({ id: newId(world), owner: c.owner, cargo: 'bread', load, roadId: null, toId: c.id, line, at: 0, health: BALANCE.roads.cartHealth, x: from.x, z: from.z });
    }

    let used = false;
    for (const cart of world.carts) {
      if (cart.cargo !== 'bread') continue;
      const c = findCompany(world, cart.toId);
      if (c && dist(cart.x, cart.z, c.x, c.z) < 12) {
        c.bread = Math.min(B.carried, c.bread + B.cartSeconds); cart.health = 0; used = true;
      } else if (c && every(world, 30, cart.id)) {
        // The company has moved on, so follow it.
        const n = cart.line.length;
        if (dist(cart.line[n - 2], cart.line[n - 1], c.x, c.z) > 12) {
          const line = findPath(world, ctx, cart.x, cart.z, c.x, c.z, cart.owner);
          if (line) { line.unshift(cart.x, cart.z); cart.line = line; cart.at = 0; }
        }
      }
    }
    if (used) world.carts = world.carts.filter(k => k.health > 0);
  },
};
