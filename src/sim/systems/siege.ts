/** Walls, storming and what happens to a town that falls. */
import { TAU, dist } from '../core/dmath.ts';
import { BALANCE } from '../data/balance.ts';
import { UNITS } from '../data/units.ts';
import { allied, seconds, TICKS_PER_SECOND, TOWN_RADIUS, WALL_SECTIONS } from '../geometry.ts';
import { gatesOpen } from '../town.ts';
import type { Company, Town, World } from '../types.ts';
import { ALL, noGoods, type SimContext, type System } from './system.ts';

/** Which wall section faces a point. Section 0 is centred on the south, and they count towards the east. */
export function sectionFacing(town: { x: number; z: number }, x: number, z: number): number {
  // Compare against section directions rather than using atan2, which differs between machines.
  let best = 0, bd = -Infinity;
  for (let i = 0; i < WALL_SECTIONS; i++) {
    const [sx, sz] = SECTION_DIRS[i], d = sx * (x - town.x) + sz * (z - town.z);
    if (d > bd) { bd = d; best = i; }
  }
  return best;
}
const H = Math.sqrt(0.5);
const SECTION_DIRS: readonly (readonly [number, number])[] = [[0, 1], [H, H], [1, 0], [H, -H], [0, -1], [-H, -H], [-1, 0], [-H, H]];
export const sectionAngle = (i: number): number => (i / WALL_SECTIONS) * TAU;

/** How long attackers must hold the square. */
export const STORM_TICKS = seconds(12);

export const siege: System = {
  name: 'siege',
  run(world, ctx) {
    for (const t of world.towns) {
      let attackers = 0, defenders = 0, first: Company | null = null;
      for (const c of world.companies) {
        if (c.state === 'mustering' || c.state === 'broken') continue;
        const d = dist(c.x, c.z, t.x, t.z);
        if (d > TOWN_RADIUS + 14) continue;
        if (allied(world, c.owner, t.owner)) { defenders += c.men; continue; }
        if (c.order.type !== 'attack' || c.order.targetId !== t.id) continue;
        if (!gatesOpen(t)) {
          const s = sectionFacing(t, c.x, c.z);
          if (d < TOWN_RADIUS + 10 && c.state !== 'fighting') {
            const before = t.walls[s];
            t.walls[s] = Math.max(0, before - (c.men * UNITS[c.kind].siege) / TICKS_PER_SECOND);
            if (world.tick % 10 === c.id % 10) ctx.events.push({ type: 'wall-hit', townId: t.id, section: s, health: t.walls[s] });
          }
        } else if (d < TOWN_RADIUS - 6) { attackers += c.men; first ??= c; }
      }
      // A town falls when an enemy has held its square for a while and nobody is left to stop them.
      if (first && attackers > defenders * 2) {
        if (t.storm?.by !== first.owner) { t.storm = { by: first.owner, ticks: 0 }; ctx.events.push({ type: 'storming', townId: t.id, by: first.owner }); }
        if (++t.storm.ticks >= STORM_TICKS) capture(world, ctx, t, first.owner);
      } else if (t.storm && --t.storm.ticks <= 0) t.storm = null;
    }
    // Keep attackers at the foot of a wall that still stands.
    for (const c of world.companies) {
      if (c.state === 'broken') continue;
      for (const t of world.towns) {
        if (allied(world, c.owner, t.owner) || gatesOpen(t)) continue;
        const d = dist(c.x, c.z, t.x, t.z), stop = TOWN_RADIUS + 5;
        if (d < stop && d > 0.01) { c.x = t.x + ((c.x - t.x) / d) * stop; c.z = t.z + ((c.z - t.z) / d) * stop; }
      }
    }
  },
};

/** Stage 1 always keeps a captured town. Stage 2 asks: keep, strip or free. */
function capture(world: World, ctx: SimContext, t: Town, by: number): void {
  const from = t.owner;
  ctx.events.push({ type: 'town-captured', townId: t.id, from, by });
  world.roads = world.roads.filter(r => r.a !== t.id && r.b !== t.id);
  t.owner = by; t.turning = null; t.waiting = noGoods(); t.storm = null; t.study = null;
  t.resistsUntil = world.tick + seconds(BALANCE.town.resists);
  for (const c of world.companies) if (c.order.type === 'attack' && c.order.targetId === t.id) { c.order = { type: 'hold' }; c.path = []; }
  if (t.capital) {
    t.capital = false;
    // The oldest town left becomes the capital.
    const heir = world.towns.filter(o => o.owner === from).sort((a, b) => b.layers.length - a.layers.length || a.id - b.id)[0];
    if (heir) {
      heir.capital = true;
      for (const g of ['grain', 'timber', 'clay', 'metal'] as const) world.players[from].goods[g] += heir.waiting[g];
      heir.waiting = noGoods();
      world.roads = world.roads.filter(r => r.owner !== from);
    }
  }
  if (!world.towns.some(o => o.owner === by && o.capital)) t.capital = true;
  for (const s of ALL) s.onCapture?.(world, ctx, t, from);
}
