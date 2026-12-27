/**
 * Aircraft. A company of them lives at an airfield and flies out as long as it has
 * an order: a place to watch, an enemy to strike or a friend to cover. When the
 * fuel runs low it goes back by itself, fills up and sets out again, so nobody has
 * to send it twice. Bread is fuel here: seconds that it can stay aloft.
 *
 * On the ground its state is 'ready'. Aloft it is 'marching', and on the way home
 * its path is the airfield. The fighting itself is in combat.ts.
 */
import { clamp, dist, len } from '../core/dmath.ts';
import { LATER } from '../data/later.ts';
import { flies, unitOf } from '../data/units.ts';
import { boost, boosts } from '../effects.ts';
import { allied, findCart, findCompany, findTown, mapWidth, plotPosition, TICKS_PER_SECOND } from '../geometry.ts';
import { countBuildings } from '../town.ts';
import type { Company, EntityId, PlayerId, Town, World } from '../types.ts';
import type { System } from './system.ts';

const A = LATER.air, DT = 1 / TICKS_PER_SECOND;

/** In the air, where only some weapons reach it. */
export const aloft = (c: Pick<Company, 'kind' | 'state'>): boolean => flies(c) && (c.state === 'marching' || c.state === 'fighting');
/** Metres that this nation's aircraft fly from their airfield. */
export const airRange = (world: World, player: PlayerId): number => A.range * boost(world, player, 'air-range');

const hasField = (t: Town, owner: PlayerId): boolean => t.owner === owner && !t.free && t.captor === null && countBuildings(t, 'airfield') > 0;
/** Whether one more company fits on a town's airfields. */
export const hangarFull = (world: World, t: Town): boolean => world.companies.filter(c => flies(c) && c.homeId === t.id && c.owner === t.owner).length >= countBuildings(t, 'airfield') * A.wings;

/** The town whose airfield a company uses: its own, or else the nearest that is left. */
export function airBase(world: World, c: Company): Town | undefined {
  const home = findTown(world, c.homeId);
  if (home && hasField(home, c.owner)) return home;
  let best: Town | undefined, bd = Infinity;
  for (const t of world.towns) if (hasField(t, c.owner)) { const d = dist(t.x, t.z, c.x, c.z); if (d < bd) { bd = d; best = t; } }
  return best;
}

/** Why these companies cannot fly to a place, or null. Those on foot do not count. */
export function outOfRange(world: World, ids: readonly EntityId[], player: PlayerId, x: number, z: number): string | null {
  const group = world.companies.filter(c => c.owner === player && ids.includes(c.id));
  if (!group.length || !group.every(flies)) return null;
  const range = airRange(world, player);
  return group.some(c => { const t = airBase(world, c); return t && dist(t.x, t.z, x, z) <= range; }) ? null : 'That is too far from their airfield';
}

/** What it flies to now. Null when it has nothing to do, or when that lies too far off. */
function goal(world: World, c: Company, base: Town, range: number): { x: number; z: number } | null {
  const o = c.order;
  let at: { x: number; z: number } | undefined;
  if (o.type === 'move') at = o;
  else if (o.type === 'attack') { const e = findCompany(world, o.targetId) ?? findTown(world, o.targetId); if (e && !allied(world, e.owner, c.owner)) at = e; }
  else if (o.type === 'guard') at = findCompany(world, o.targetId) ?? findTown(world, o.targetId) ?? findCart(world, o.targetId);
  if (!at) { if (o.type !== 'hold' && o.type !== 'home') c.order = c.queue.shift() ?? { type: 'hold' }; return null; }
  return dist(at.x, at.z, base.x, base.z) <= range ? at : null;
}

/** Turns towards a point no faster than wings allow, and flies on. */
function steer(world: World, c: Company, x: number, z: number, step: number): void {
  const dx = x - c.x, dz = z - c.z, d = len(dx, dz) || 1, across = c.fx * dz - c.fz * dx;
  let fx = c.fx + (dx / d) * A.turn, fz = c.fz + (dz / d) * A.turn;
  // Nearly straight behind, both ways round are as long, so it banks to one side.
  if ((c.fx * dx + c.fz * dz) / d < -0.9) { const side = across < 0 ? 1 : -1; fx = c.fx + c.fz * side * A.turn; fz = c.fz - c.fx * side * A.turn; }
  const l = len(fx, fz) || 1, w = mapWidth(world.map);
  c.fx = fx / l; c.fz = fz / l;
  c.x = clamp(c.x + c.fx * step, 2, w - 2); c.z = clamp(c.z + c.fz * step, 2, w - 2);
}

export const air: System = {
  name: 'air',
  run(world, ctx) {
    if (!world.companies.some(flies)) return;
    const ranges = boosts(world, 'air-range').map(k => k * A.range), march = boosts(world, 'march');
    let lost = false;
    for (const c of world.companies) {
      if (!flies(c)) continue;
      const base = airBase(world, c);
      // Nowhere left to land.
      if (!base) { c.men = 0; lost = true; ctx.events.push({ type: 'destroyed', companyId: c.id, owner: c.owner, x: c.x, z: c.z }); continue; }
      const field = plotPosition(base, base.plots.findIndex(p => p?.kind === 'airfield' && p.progress >= 1));
      c.charging = false;
      if (c.state === 'mustering') { c.x = field.x; c.z = field.z; continue; }
      const to = goal(world, c, base, ranges[c.owner]), step = unitOf(c).speed * march[c.owner] * DT;
      if (!aloft(c)) {
        c.state = 'ready'; c.path = []; c.x = field.x; c.z = field.z;
        c.bread = Math.min(A.aloft, c.bread + A.refuel * DT);
        c.nerve = Math.min(100, Math.max(c.nerve, 0) + A.rest * DT);
        if (to && c.bread >= A.aloft * 0.95 && c.nerve >= A.ready) c.state = 'marching';
        continue;
      }
      c.state = 'marching'; c.bread = Math.max(0, c.bread - DT);
      if (!c.path.length && (!to || c.nerve < A.shaken || c.bread < dist(c.x, c.z, field.x, field.z) / (step / DT) + A.spare)) c.path = [field.x, field.z];
      if (c.path.length) {
        c.path = [field.x, field.z];
        if (dist(c.x, c.z, field.x, field.z) > step * 3) { steer(world, c, field.x, field.z, step); continue; }
        c.state = 'ready'; c.path = []; c.x = field.x; c.z = field.z;
        // One flight for each order, if others wait behind it.
        if (c.queue.length) c.order = c.queue.shift()!;
      } else if (to) steer(world, c, to.x, to.z, step);
    }
    if (lost) world.companies = world.companies.filter(c => c.men > 0);
  },
};
