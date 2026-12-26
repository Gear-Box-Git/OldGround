/** Marching, turning and keeping companies apart. */
import { len } from '../core/dmath.ts';
import { UNITS } from '../data/units.ts';
import { allied, findCompany, findTown, heightAt, inside, TICKS_PER_SECOND } from '../geometry.ts';
import { canStand, findPath, nearestStand } from '../path.ts';
import { nearestTown } from '../town.ts';
import type { Company, EntityId, Order, World } from '../types.ts';
import { isHungry } from './supply.ts';
import { every, type SimContext, type System } from './system.ts';

const mine = (world: World, ids: EntityId[], player: number): Company[] => {
  if (!Array.isArray(ids)) return [];
  return world.companies.filter(c => c.owner === player && ids.includes(c.id) && c.state !== 'broken');
};
const some = (world: World, ids: EntityId[], player: number): string | null => (mine(world, ids, player).length ? null : 'No company can take that order');

export function setOrder(c: Company, order: Order): void {
  c.order = order; c.path = []; c.queue = []; c.charging = false;
}

/** Where a company is trying to get to, or null when it stands. */
function goal(world: World, c: Company): { x: number; z: number } | null {
  const o = c.order;
  if (c.state === 'broken' || o.type === 'home') {
    const t = findTown(world, c.homeId);
    return t && t.owner === c.owner ? t : nearestTown(world, c.owner, c.x, c.z) ?? null;
  }
  if (o.type === 'move') return o;
  if (o.type === 'attack' || o.type === 'guard') return findCompany(world, o.targetId) ?? findTown(world, o.targetId) ?? world.carts.find(k => k.id === o.targetId) ?? null;
  return null;
}

export const movement: System = {
  name: 'movement',
  handlers: {
    move: {
      check: (world, c) => some(world, c.companyIds, c.player) ?? (Number.isFinite(c.x + c.z + c.fx + c.fz) && inside(world.map, c.x, c.z) ? null : 'That is off the map'),
      run(world, c, ctx) {
        const group = mine(world, c.companyIds, c.player);
        const l = len(c.fx, c.fz), fx = l > 0 ? c.fx / l : group[0].fx, fz = l > 0 ? c.fz / l : group[0].fz;
        // Companies form a line across the facing, spears in the middle of it, in up to rows of six.
        const perRow = Math.min(6, group.length);
        group.forEach((g, i) => {
          const row = Math.floor(i / perRow), inRow = Math.min(perRow, group.length - row * perRow);
          const side = ((i % perRow) - (inRow - 1) / 2) * 14, back = row * 12;
          const at = nearestStand(world, ctx, c.x - fz * side - fx * back, c.z + fx * side - fz * back), order: Order = { type: 'move', ...at, fx, fz };
          if (c.queue && g.order.type !== 'hold') g.queue.push(order); else setOrder(g, order);
        });
      },
    },
    attack: {
      check(world, c) {
        const t = findCompany(world, c.targetId) ?? findTown(world, c.targetId);
        return some(world, c.companyIds, c.player) ?? (!t ? 'The target is gone' : allied(world, t.owner, c.player) ? 'That is a friend' : null);
      },
      run(world, c) {
        for (const g of mine(world, c.companyIds, c.player)) {
          if (c.queue && g.order.type !== 'hold') g.queue.push({ type: 'attack', targetId: c.targetId }); else setOrder(g, { type: 'attack', targetId: c.targetId });
        }
      },
    },
    guard: {
      check(world, c) {
        const t = findCompany(world, c.targetId) ?? findTown(world, c.targetId) ?? world.carts.find(k => k.id === c.targetId);
        return some(world, c.companyIds, c.player) ?? (!t ? 'There is nothing to guard' : allied(world, t.owner, c.player) ? null : 'You can only guard friends');
      },
      run(world, c) { for (const g of mine(world, c.companyIds, c.player)) setOrder(g, { type: 'guard', targetId: c.targetId }); } },
    halt: { check: (world, c) => some(world, c.companyIds, c.player), run(world, c) { for (const g of mine(world, c.companyIds, c.player)) setOrder(g, { type: 'hold' }); } },
    charge: { check: (world, c) => some(world, c.companyIds, c.player), run(world, c) { for (const g of mine(world, c.companyIds, c.player)) g.charging = true; } },
    'set-frontage': {
      check: (world, c) => some(world, c.companyIds, c.player) ?? (Number.isInteger(c.frontage) && c.frontage >= 2 && c.frontage <= 20 ? null : 'Between 2 and 20 men wide'),
      run(world, c) { for (const g of mine(world, c.companyIds, c.player)) g.frontage = c.frontage; },
    },
    'send-home': { check: (world, c) => some(world, c.companyIds, c.player), run(world, c) { for (const g of mine(world, c.companyIds, c.player)) setOrder(g, { type: 'home' }); } },
  },

  run(world, ctx) {
    for (const c of world.companies) {
      if (c.state === 'mustering' || c.state === 'digging') continue;
      // Combat holds a fighting company in place. Only the broken leave a fight.
      if (c.state === 'fighting') continue;
      march(world, ctx, c);
    }
    separate(world, ctx);
  },
};

function march(world: World, ctx: SimContext, c: Company): void {
  const to = goal(world, c);
  if (!to) { if (c.state === 'marching') c.state = 'ready'; next(c); return; }
  const near = c.order.type === 'move' ? 0.8 : c.order.type === 'guard' ? 14 : c.order.type === 'attack' ? 5 : 8;
  const gap = len(to.x - c.x, to.z - c.z);
  if (gap <= near) {
    c.path = [];
    if (c.order.type === 'move') { c.fx = c.order.fx; c.fz = c.order.fz; c.order = { type: 'hold' }; }
    if (c.state === 'marching') c.state = 'ready';
    return;
  }
  const n = c.path.length, stale = n > 0 && len(c.path[n - 2] - to.x, c.path[n - 1] - to.z) > 6;
  if (n === 0 || (stale && every(world, 10, c.id))) {
    const path = findPath(world, ctx, c.x, c.z, to.x, to.z, c.owner);
    if (!path) { if (c.state !== 'broken') { ctx.events.push({ type: 'rejected', player: c.owner, command: 'move', reason: 'There is no way there' }); setOrder(c, { type: 'hold' }); } return; }
    c.path = path;
  }
  const u = UNITS[c.kind];
  const dx = c.path[0] - c.x, dz = c.path[1] - c.z, d = len(dx, dz) || 1e-6;
  const climb = heightAt(world.map, c.x + (dx / d) * 2, c.z + (dz / d) * 2) - heightAt(world.map, c.x, c.z);
  let speed = u.speed / (1 + Math.max(0, climb) * (c.kind === 'riders' ? 0.8 : 0.4));
  if (isHungry(c) && c.state !== 'broken') speed *= 0.6;
  if (c.state === 'broken') speed *= 1.25; else if (c.charging) speed *= 1.4;
  const step = speed / TICKS_PER_SECOND;
  if (step >= d) { c.x = c.path[0]; c.z = c.path[1]; c.path.splice(0, 2); }
  else { c.x += (dx / d) * step; c.z += (dz / d) * step; }
  // Wheel towards the way ahead rather than snapping round.
  const fx = c.fx + (dx / d) * 0.35, fz = c.fz + (dz / d) * 0.35, l = len(fx, fz);
  if (l > 0.05) { c.fx = fx / l; c.fz = fz / l; } else { c.fx = -dz / d; c.fz = dx / d; }
  if (c.state === 'ready') c.state = 'marching';
}

function next(c: Company): void {
  if (c.order.type === 'hold' && !c.queue.length) return;
  const [first, ...rest] = c.queue;
  setOrder(c, first ?? { type: 'hold' }); c.queue = rest;
}

/** Standing companies of one side drift apart so banners never stack up. */
function separate(world: World, ctx: SimContext): void {
  const all = world.companies;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (a.owner !== b.owner || a.state !== 'ready' || b.state !== 'ready') continue;
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
    if (d2 >= 81) continue;
    const d = Math.sqrt(d2), ux = d > 0.01 ? dx / d : 1, uz = d > 0.01 ? dz / d : 0, push = (9 - d) * 0.05;
    if (canStand(world, ctx, a.x - ux * push, a.z - uz * push)) { a.x -= ux * push; a.z -= uz * push; }
    if (canStand(world, ctx, b.x + ux * push, b.z + uz * push)) { b.x += ux * push; b.z += uz * push; }
  }
}
