/**
 * Marching, turning and keeping companies apart.
 *
 * Each company follows its own way points. What makes a group an army is that
 * they share one search, each keeps its lane, and all of them match the pace of
 * the middle of the group. In a narrow place the lanes close up and the line
 * becomes a column; past it, the line forms again by the same rules.
 */
import { clamp, dist, len } from '../core/dmath.ts';
import { MARCH } from '../data/march.ts';
import { SEA } from '../data/sea.ts';
import { flies, unitOf, walks } from '../data/units.ts';
import { boosts } from '../effects.ts';
import { allied, atPeace, cellOf, findCompany, findTown, heightAt, inside, lineLength, seconds, TICKS_PER_SECOND, TOWN_RADIUS, WALL_RADIUS } from '../geometry.ts';
import { canStand, Finder, findWater, nearestStand, roomAt, type Grid } from '../path.ts';
import { nearestTown } from '../town.ts';
import { canBreakGround, findTunnel } from '../tunnel.ts';
import { Ground, type Company, type EntityId, type March, type Order, type Town, type World } from '../types.ts';
import { outOfRange } from './air.ts';
import { knowsTown } from '../view.ts';
import { bodyAt, isFord, isShip, nearestWater, portFor, quaysOf, sails, watersOf } from '../water.ts';
import { gunReach } from './siege.ts';
import { isHungry } from './supply.ts';
import { every, newId, type SimContext, type System } from './system.ts';

const mine = (world: World, ids: EntityId[], player: number): Company[] => {
  if (!Array.isArray(ids)) return [];
  return world.companies.filter(c => c.owner === player && ids.includes(c.id) && c.state !== 'broken');
};
const some = (world: World, ids: EntityId[], player: number): string | null => (mine(world, ids, player).length ? null : 'No company can take that order');

/** Why another order cannot wait behind the ones they have. */
const full = (world: World, c: { companyIds: EntityId[]; player: number; queue: boolean }): string | null => (c.queue && mine(world, c.companyIds, c.player).every(g => g.queue.length >= MARCH.queue) ? 'They have as many orders as they can remember' : null);

export function setOrder(c: Company, order: Order): void {
  c.order = order; c.path = []; c.queue = []; c.charging = false; c.stall = 0;
}

/** Where a company is trying to get to, or null when it stands. Boats go as near as the water lets them, and companies on foot stop at the shore. */
function goal(world: World, ctx: SimContext, c: Company): { x: number; z: number } | null {
  const to = isShip(c) && (c.state === 'broken' || c.order.type === 'home') ? portFor(world, c) : aim(world, c);
  if (!to || c.order.type === 'move') return to;
  if (!isShip(c)) return c.state !== 'broken' && c.order.type !== 'home' && !canStand(world, ctx, to.x, to.z) ? nearestStand(world, ctx, to.x, to.z) : to;
  const body = bodyAt(world.map, c.x, c.z), town = world.towns.find(t => t === to), quay = town && quaysOf(world.map, town).find(q => q.body === body);
  return quay ?? nearestWater(world.map, to.x, to.z, body);
}
/** The town that an order to dig is about. */
const digsAt = (world: World, o: Extract<Order, { type: 'dig' | 'counter-dig' }>): Town | undefined => findTown(world, o.type === 'dig' ? o.townId : findTunnel(world, o.tunnelId)?.townId ?? -1);
function aim(world: World, c: Company): { x: number; z: number } | null {
  const o = c.order;
  if (c.state === 'broken' || o.type === 'home') {
    const t = findTown(world, c.homeId);
    return t && t.owner === c.owner ? t : nearestTown(world, c.owner, c.x, c.z) ?? null;
  }
  if (o.type === 'move') return o;
  // A town that has come over to us since is no longer a target.
  // Nor is one whose wagons have gone out of sight.
  if (o.type === 'attack') { const foe = findCompany(world, o.targetId), t = foe ?? findTown(world, o.targetId); return t && !atPeace(world, t.owner, c.owner) && (foe || !(t as Town).wagons || knowsTown(world, c.owner, t as Town)) ? t : null; }
  if (o.type === 'guard') return findCompany(world, o.targetId) ?? findTown(world, o.targetId) ?? world.carts.find(k => k.id === o.targetId) ?? null;
  if (o.type === 'dig' || o.type === 'counter-dig') return digsAt(world, o) ?? null;
  return null;
}

export const movement: System = {
  name: 'movement',
  handlers: {
    move: {
      check: (world, c) => some(world, c.companyIds, c.player) ?? (Number.isFinite(c.x + c.z + c.fx + c.fz) && inside(world.map, c.x, c.z) ? outOfRange(world, c.companyIds, c.player, c.x, c.z) ?? full(world, c) : 'That is off the map'),
      run(world, c, ctx) {
        const all = mine(world, c.companyIds, c.player);
        for (const g of all) if (flies(g)) give(world, g, { type: 'move', x: c.x, z: c.z, fx: g.fx, fz: g.fz }, c.queue);
        for (const group of parts(all)) {
          const from = middle(group, c.queue), l = len(c.fx, c.fz), fx = l > 0 ? c.fx / l : group[0].fx, fz = l > 0 ? c.fz / l : group[0].fz;
          const to = standFor(world, ctx, group[0], c.x, c.z), [rx, rz] = rightOf(to.x - from.x, to.z - from.z, fx, fz), id = group.length > 1 ? newId(world) : 0;
          for (const p of lineUp(world, ctx, group, to.x, to.z, fx, fz)) {
            const order: Order = { type: 'move', x: p.x, z: p.z, fx, fz };
            if (id) order.march = { id, x: to.x, z: to.z, lane: (p.x - to.x) * rx + (p.z - to.z) * rz };
            give(world, p.company, order, c.queue);
          }
        }
      },
    },
    attack: {
      check(world, c) {
        const t = findCompany(world, c.targetId) ?? findTown(world, c.targetId);
        const bad = some(world, c.companyIds, c.player) ?? (!t ? 'The target is gone' : allied(world, t.owner, c.player) ? 'That is a friend' : atPeace(world, t.owner, c.player) ? 'You have a pact with them. End it first' : outOfRange(world, c.companyIds, c.player, t.x, t.z) ?? full(world, c));
        return bad ?? ('kind' in t! && !mine(world, c.companyIds, c.player).some(g => reaches(world, g, t)) ? 'Only bows and boats can reach a boat' : null);
      },
      run(world, c, ctx) {
        const t = (findCompany(world, c.targetId) ?? findTown(world, c.targetId))!;
        const all = mine(world, c.companyIds, c.player);
        for (const g of all) if (flies(g)) give(world, g, { type: 'attack', targetId: c.targetId }, c.queue);
        for (const group of parts(all)) {
          const from = middle(group, c.queue);
          if (group.length === 1) { give(world, group[0], { type: 'attack', targetId: c.targetId }, c.queue); continue; }
          // They come on in line, facing the target, and close in from there.
          const [rx, rz] = rightOf(t.x - from.x, t.z - from.z, group[0].fx, group[0].fz), id = newId(world), at = standFor(world, ctx, group[0], from.x, from.z), to = isShip(group[0]) ? standFor(world, ctx, group[0], t.x, t.z) : t;
          for (const p of lineUp(world, ctx, group, at.x, at.z, rz, -rx)) {
            const march: March = { id, x: to.x, z: to.z, lane: (p.x - at.x) * rx + (p.z - at.z) * rz };
            give(world, p.company, { type: 'attack', targetId: c.targetId, march }, c.queue);
          }
        }
      },
    },
    guard: {
      check(world, c) {
        const t = findCompany(world, c.targetId) ?? findTown(world, c.targetId) ?? world.carts.find(k => k.id === c.targetId);
        return some(world, c.companyIds, c.player) ?? (!t ? 'There is nothing to guard' : allied(world, t.owner, c.player) ? outOfRange(world, c.companyIds, c.player, t.x, t.z) ?? full(world, c) : 'You can only guard friends');
      },
      run(world, c) { for (const g of mine(world, c.companyIds, c.player)) give(world, g, { type: 'guard', targetId: c.targetId }, c.queue); } },
    'drop-order': {
      check: (world, c) => some(world, c.companyIds, c.player) ?? (mine(world, c.companyIds, c.player).some(g => g.queue.length) ? null : 'They have no order waiting'),
      // Those with the longest list go first, so an order given to all of them later is the one that goes.
      run(world, c) { const group = mine(world, c.companyIds, c.player), most = Math.max(...group.map(g => g.queue.length)); for (const g of group) if (g.queue.length === most) g.queue.pop(); },
    },
    halt: { check: (world, c) => some(world, c.companyIds, c.player), run(world, c) { for (const g of mine(world, c.companyIds, c.player)) setOrder(g, { type: 'hold' }); } },
    charge: { check: (world, c) => some(world, c.companyIds, c.player), run(world, c) { for (const g of mine(world, c.companyIds, c.player)) g.charging = true; } },
    'set-frontage': {
      check: (world, c) => some(world, c.companyIds, c.player) ?? (Number.isInteger(c.frontage) && c.frontage >= 2 && c.frontage <= 20 ? null : 'Between 2 and 20 men wide'),
      run(world, c) { for (const g of mine(world, c.companyIds, c.player)) g.frontage = c.frontage; },
    },
    'send-home': { check: (world, c) => some(world, c.companyIds, c.player) ?? full(world, c), run(world, c) { for (const g of mine(world, c.companyIds, c.player)) give(world, g, { type: 'home' }, c.queue); } },
  },

  *run(world, ctx) {
    const finder = new Finder(world, ctx), waiting = new Set(world.pathQueue);
    for (const c of world.companies) if (free(c)) plan(world, ctx, finder, c, waiting);
    yield* search(world, ctx, finder);
    advance(world, ctx, finder);
  },
};

/** Boats and those on foot each go their own way, whoever they were ordered with. Aircraft need no line at all. */
const parts = (group: Company[]): Company[][] => [group.filter(walks), group.filter(isShip)].filter(p => p.length);
function standFor(world: World, ctx: SimContext, c: Company, x: number, z: number): { x: number; z: number } {
  if (!isShip(c)) return nearestStand(world, ctx, x, z);
  const { map } = world, at = nearestWater(map, x, z, bodyAt(map, c.x, c.z)) ?? { x: c.x, z: c.z }, straight = dist(c.x, c.z, x, z);
  if (sails(map, x, z)) return at;
  // Sent onto land, boats keep to their own shore. The nearest water may be another river, a long way round.
  const way = findWater(world, ctx, c.x, c.z, at.x, at.z);
  if (way && lineLength([c.x, c.z, ...way]) < straight * 2 + 60) return at;
  let far = 0;
  while (far + 2 < straight && sails(map, c.x + ((x - c.x) * (far + 2)) / straight, c.z + ((z - c.z) * (far + 2)) / straight)) far += 2;
  return { x: c.x + ((x - c.x) * far) / (straight || 1), z: c.z + ((z - c.z) * far) / (straight || 1) };
}
/** Whether a company can harm another at all: the water keeps blades apart, except at a ford. */
export const reaches = (world: World, c: Company, e: Company): boolean => unitOf(c).ranged > 0 || isShip(c) === isShip(e) || isFord(world.map, e.x, e.z) || isFord(world.map, c.x, c.z);

/** Combat holds a fighting company in place. Only the broken leave a fight. Aircraft go their own way (air.ts). */
const free = (c: Company): boolean => !flies(c) && c.state !== 'mustering' && c.state !== 'digging' && c.state !== 'fighting';

/** An order that never ends by itself, so nothing behind it would ever be carried out. */
const endless = (world: World, o: Order): boolean => o.type === 'hold' || o.type === 'home' || (o.type === 'guard' && !world.carts.some(k => k.id === o.targetId));

/** Gives one company an order, in place of those it has or behind them. */
export function give(world: World, c: Company, order: Order, queue: boolean): void {
  // The next order takes the place of one that would never end.
  if (queue && c.queue.length && endless(world, c.queue[c.queue.length - 1])) c.queue.pop();
  if (!queue || (!c.queue.length && endless(world, c.order))) setOrder(c, order);
  else if (c.queue.length < MARCH.queue) c.queue.push(order);
}

/** Middle of a group, or of where its orders so far will take it. */
function middle(group: Company[], queued: boolean): { x: number; z: number } {
  let x = 0, z = 0;
  for (const c of group) {
    const last = queued ? [c.order, ...c.queue].filter(o => o.type === 'move').at(-1) : undefined, at = last?.type === 'move' ? last : c;
    x += at.x / group.length; z += at.z / group.length;
  }
  return { x, z };
}

/** Unit vector to the right of a direction, or of (fx, fz) when there is hardly any. */
function rightOf(dx: number, dz: number, fx: number, fz: number): [number, number] {
  const l = len(dx, dz);
  return l > 4 ? [-dz / l, dx / l] : [-fz, fx];
}

const RANK = { spears: 0, archers: 1, miners: 2, siege: 2, riders: 0, ships: 0, planes: 0 } as const;

/**
 * Where each company of a group stands around (x, z), facing (fx, fz): spears in
 * front, archers behind them, siege crews and miners at the back, riders on the
 * wings. Each takes the place nearest to where it is now, so their ways do not cross.
 */
export function lineUp(world: World, ctx: SimContext, group: Company[], x: number, z: number, fx: number, fz: number): { company: Company; x: number; z: number }[] {
  const finder = new Finder(world, ctx), grid = finder.grid(group[0].owner, isShip(group[0]) ? 'ships' : 'spears', x, z), taken: number[] = [], out: { company: Company; x: number; z: number }[] = [];
  const spot = (side: number, back: number): [number, number] => [x - fz * side - fx * back, z + fx * side - fz * back];
  const fits = ([px, pz]: [number, number]): boolean => {
    if (!inside(world.map, px, pz, 6) || finder.line(grid, x, z, px, pz) === Infinity) return false;
    for (let i = 0; i < taken.length; i += 2) if (len(taken[i] - px, taken[i + 1] - pz) < MARCH.gap) return false;
    return true;
  };
  const wide = MARCH.perRow * 2, most = wide * (14 + Math.ceil(group.length / 4));
  let tried = 0;
  const put = (company: Company, side: number, back: number): void => {
    let at = spot(side, back);
    // No room there: take the first free place further back.
    // A place that did not do for one company will not do for the next, so the search goes on where it stopped.
    if (!fits(at)) for (; tried < most; tried++) {
      const i = tried % wide, row = Math.floor(tried / wide), p = spot((i % 2 ? 1 : -1) * (Math.floor(i / 2) + 0.5) * (MARCH.gap + 1), (row % 2 ? -1 : 1) * Math.ceil(row / 2) * (MARCH.gap + 1));
      if (fits(p)) { at = p; break; }
    }
    if (finder.line(grid, x, z, ...at) === Infinity) at = [x, z];
    taken.push(...at); out.push({ company, x: at[0], z: at[1] });
  };
  const across = (c: Company): number => (c.x - x) * -fz + (c.z - z) * fx, along = (c: Company): number => (c.x - x) * fx + (c.z - z) * fz;
  const wings = group.some(c => c.kind !== 'riders') ? group.filter(c => c.kind === 'riders').sort((a, b) => across(a) - across(b) || a.id - b.id) : [];
  const foot = group.filter(c => !wings.includes(c)).sort((a, b) => RANK[a.kind] - RANK[b.kind] || along(b) - along(a) || a.id - b.id);
  let back = 0, half = 0;
  for (let i = 0; i < foot.length;) {
    let n = 1;
    while (n < MARCH.perRow && i + n < foot.length && RANK[foot[i + n].kind] === RANK[foot[i].kind]) n++;
    const row = foot.slice(i, i + n).sort((a, b) => across(a) - across(b) || a.id - b.id);
    row.forEach((c, k) => put(c, (k - (n - 1) / 2) * MARCH.file, back));
    half = Math.max(half, (n - 1) / 2); back += MARCH.row; i += n;
  }
  const left = Math.ceil(wings.length / 2);
  wings.forEach((c, i) => {
    const k = i < left ? left - 1 - i : i - left;
    put(c, (i < left ? -1 : 1) * (half + 1 + (k % 2)) * MARCH.file, Math.floor(k / 2) * MARCH.row);
  });
  return out;
}

// ---------------------------------------------------------------- choosing the way

/** How near counts as there. */
function nearEnough(world: World, finder: Finder, c: Company): number {
  const o = c.order;
  if (o.type === 'move') return 0.8;
  if (o.type === 'guard') {
    // A big guard needs a wider ring.
    const n = world.companies.filter(g => g.owner === c.owner && g.order.type === 'guard' && g.order.targetId === o.targetId).length;
    return 14 + (n > 4 ? Math.sqrt(n) * 4.5 : 0);
  }
  if (o.type === 'dig' || o.type === 'counter-dig') { const t = digsAt(world, o); return t && canBreakGround(world, c, t) ? Infinity : 0; }
  if (o.type !== 'attack') return 8;
  const town = findTown(world, o.targetId);
  // Archers wait for a wall to fall, out of reach of stones.
  // Boats come right up to the pier, or they would not shut the port. Their guns reach the wall from there.
  if (town && isShip(c)) return 10;
  // Guns stay as far off as they shoot, whether the wall still stands or not.
  if (town && gunReach(c) > 0) return gunReach(c) * 0.9;
  if (town) return unitOf(c).shy && finder.shutAt(c.owner, town.x, town.z) ? TOWN_RADIUS + 14 : 12;
  // Archers stop where they can shoot.
  const u = unitOf(c), foe = findCompany(world, o.targetId);
  // Between land and water the shore may be as near as they get, but they need not go so far.
  if (foe && isShip(foe) !== isShip(c)) return len(foe.x - c.x, foe.z - c.z) <= u.reach * 0.85 ? Infinity : 3;
  return u.ranged > 0 ? u.reach * 0.85 : 5;
}

/** Sees that a company has a way to where it is going, or stands in line for one. */
function plan(world: World, ctx: SimContext, finder: Finder, c: Company, waiting: Set<EntityId>): void {
  const to = goal(world, ctx, c);
  if (!to) { if (c.state === 'marching') c.state = 'ready'; next(c); return; }
  if (len(to.x - c.x, to.z - c.z) <= nearEnough(world, finder, c)) { arrive(c); return; }
  // Nobody marches through a shut gate. The foot of the wall is as near as they get.
  const shut = c.order.type === 'move' ? finder.shutAt(c.owner, to.x, to.z) : undefined;
  if (shut && len(shut.x - c.x, shut.z - c.z) < TOWN_RADIUS + 7) { arrive(c); return; }
  // Nor does anyone stand inside a wall or a river that was not there when the order came.
  if (c.order.type === 'move' && len(to.x - c.x, to.z - c.z) < 12 && finder.grid(c.owner, c.kind, to.x, to.z).cost[cellOf(world.map, to.x, to.z)] === 0) { arrive(c); return; }
  const p = c.path, n = p.length;
  if (n > 0) {
    if (len(p[n - 2] - to.x, p[n - 1] - to.z) <= 6) return;
    // The goal has moved. Bend the last stretch if that is all it takes.
    const grid = finder.grid(c.owner, c.kind, to.x, to.z), fx = n > 2 ? p[n - 4] : c.x, fz = n > 2 ? p[n - 3] : c.z, gap = len(to.x - fx, to.z - fz);
    if (gap < 120 && finder.line(grid, fx, fz, to.x, to.z) <= gap * 1.25 + 1) { p[n - 2] = to.x; p[n - 1] = to.z; return; }
    if (!every(world, 10, c.id)) return;
  } else {
    // Most ways are short and open, and need no search.
    const grid = finder.grid(c.owner, c.kind, to.x, to.z), gap = len(to.x - c.x, to.z - c.z);
    if (gap < (grid.road ? 50 : 120) && finder.line(grid, c.x, c.z, to.x, to.z) <= gap * 1.2) { c.path = lanes(finder, grid, c, [to.x, to.z]); return; }
  }
  if (!waiting.has(c.id)) { waiting.add(c.id); world.pathQueue.push(c.id); }
}

function arrive(c: Company): void {
  c.path = []; c.stall = 0;
  if (c.order.type === 'move') { c.fx = c.order.fx; c.fz = c.order.fz; c.order = { type: 'hold' }; }
  if (c.state === 'marching') c.state = 'ready';
}

function next(c: Company): void {
  if (c.order.type === 'hold' && !c.queue.length) return;
  const [first, ...rest] = c.queue;
  setOrder(c, first ?? { type: 'hold' }); c.queue = rest;
}

/** Finds ways for those at the head of the line until this tick's share of work is done. */
function* search(world: World, ctx: SimContext, finder: Finder): Generator<void, void, void> {
  if (!world.pathQueue.length) return;
  interface Want { c: Company; x: number; z: number; gx: number; gz: number; grid: Grid; cell: number }
  const wants: Want[] = [], said = new Set<number>(), byId = new Map(world.companies.map(c => [c.id, c]));
  for (const id of world.pathQueue) {
    const c = byId.get(id), to = c && free(c) ? goal(world, ctx, c) : null;
    if (!c || !to) continue;
    const o = c.order, m = o.type === 'move' ? o.march ?? to : to;
    wants.push({ c, x: to.x, z: to.z, gx: m.x, gz: m.z, grid: finder.grid(c.owner, c.kind, m.x, m.z), cell: cellOf(world.map, m.x, m.z) });
  }
  const done = new Set<Want>();
  let cells: number = MARCH.searchCells;
  for (const first of wants) {
    if (cells <= 0 || done.size >= MARCH.searchWays) break;
    if (done.has(first)) continue;
    const mates = wants.filter(w => w.cell === first.cell && w.grid.key === first.grid.key && !done.has(w)), together = mates.length >= MARCH.shareFrom;
    let most = 0;
    for (const w of together ? mates : [first]) {
      const { c, grid } = w, r = together ? finder.shared(grid, c.x, c.z, w.gx, w.gz, w.x, w.z) : finder.alone(grid, c.x, c.z, w.x, w.z);
      done.add(w);
      most = Math.max(most, r.work);
      if (r.path) c.path = lanes(finder, grid, c, r.path);
      else if (c.state === 'broken') c.path = [w.x, w.z];
      else {
        if (!said.has(c.owner)) { said.add(c.owner); ctx.events.push({ type: 'rejected', player: c.owner, command: c.order.type === 'attack' ? 'attack' : 'move', reason: 'There is no way there' }); }
        setOrder(c, { type: 'hold' });
      }
      if (done.size >= MARCH.searchWays) break;
    }
    // A shared search costs what its farthest company needed. A group may overdraw, so even the longest way gets found.
    cells -= most;
    yield;
  }
  world.pathQueue = wants.filter(w => !done.has(w)).map(w => w.c.id);
}

/** Moves the corners of a way over into the company's lane, as far as the ground allows. */
function lanes(finder: Finder, grid: Grid, c: Company, path: number[]): number[] {
  const o = c.order, march = o.type === 'move' || o.type === 'attack' ? o.march : undefined, n = path.length;
  // Whoever got stuck goes down the middle.
  if (!march || (c.stall ?? 0) > 0) return path;
  const out: number[] = [];
  let x = c.x, z = c.z;
  const shift = (px: number, pz: number, dx: number, dz: number): void => {
    const l = len(dx, dz) || 1;
    for (const part of [1, 0.7, 0.45, 0.25, 0.12]) {
      const qx = px - (dz / l) * march.lane * part, qz = pz + (dx / l) * march.lane * part, gap = len(qx - x, qz - z);
      if (finder.line(grid, px, pz, qx, qz) > len(qx - px, qz - pz) * 1.5 || finder.line(grid, x, z, qx, qz) > Math.min(finder.line(grid, x, z, px, pz) * 1.15 + 4, gap * 4)) continue;
      out.push(qx, qz); x = qx; z = qz; return;
    }
    out.push(px, pz); x = px; z = pz;
  };
  for (let i = 0; i + 2 < n; i += 2) {
    const px = i ? path[i - 2] : c.x, pz = i ? path[i - 1] : c.z;
    shift(path[i], path[i + 1], path[i + 2] - px, path[i + 3] - pz);
  }
  const ex = path[n - 2], ez = path[n - 1], dx = ex - (n > 2 ? path[n - 4] : c.x), dz = ez - (n > 2 ? path[n - 3] : c.z), l = len(dx, dz);
  // Attackers draw up in line before they close in.
  if (o.type === 'attack' && l > MARCH.closeIn + 10) shift(ex - (dx / l) * MARCH.closeIn, ez - (dz / l) * MARCH.closeIn, dx, dz);
  out.push(ex, ez);
  return out;
}

// ---------------------------------------------------------------- moving

const wayLeft = (c: Company): number => {
  let sum = 0, x = c.x, z = c.z;
  for (let i = 0; i < c.path.length; i += 2) { sum += len(c.path[i] - x, c.path[i + 1] - z); x = c.path[i]; z = c.path[i + 1]; }
  return sum;
};
/** The march a company keeps pace with. Whoever is stuck must not hold up the rest. */
const marchOf = (c: Company): March | undefined => (c.state !== 'broken' && c.state !== 'fighting' && !c.charging && c.path.length && (c.stall ?? 0) < 20 && (c.order.type === 'move' || c.order.type === 'attack') ? c.order.march : undefined);

/**
 * Companies of the same attack on a town that the first ones wait for before they go in, so that an army from
 * several towns does not arrive one company at a time. Nobody waits once there is a fight beside them, once they are shot at, or longer than `MARCH.patience`.
 */
export function awaited(world: World, c: Company): Company[] {
  const o = c.order, m = o.type === 'attack' && c.state !== 'fighting' && !isShip(c) ? marchOf(c) : undefined, t = m && o.type === 'attack' ? findTown(world, o.targetId) : undefined;
  if (!t || (m!.waited ?? 0) >= seconds(MARCH.patience) || c.nerve < MARCH.shaken) return [];
  const d = dist(c.x, c.z, t.x, t.z);
  if (d > MARCH.gather || d < MARCH.gather - 20) return [];
  const mates = world.companies.filter(o => o !== c && o.owner === c.owner && o.order.type === 'attack' && o.order.march?.id === m!.id);
  // Most have gone in already, so whoever comes now goes after them.
  if (mates.some(o => (o.state === 'fighting' || o.nerve < MARCH.shaken) && dist(o.x, o.z, c.x, c.z) < 90) || mates.filter(o => dist(o.x, o.z, t.x, t.z) < MARCH.gather - 20).length * 2 > mates.length) return [];
  const mine = wayLeft(c);
  return mates.filter(o => { const l = marchOf(o) ? wayLeft(o) : 0; return l > mine + 40 && l < mine + MARCH.latest; });
}

/** Beside water or cliffs, or under a town's walls. */
const narrow = (world: World, ctx: SimContext, c: Company): boolean => isShip(c) ? watersOf(world.map).cost[cellOf(world.map, c.x, c.z)] > 1 : roomAt(world, ctx, c.x, c.z) < 20 || world.towns.some(t => t.walls.length > 0 && Math.abs(len(c.x - t.x, c.z - t.z) - WALL_RADIUS) < 12);

/** Everyone who moves takes one step. All steps are worked out from where everyone stood before any of them. */
function advance(world: World, ctx: SimContext, finder: Finder): void {
  const all = world.companies, map = world.map, n = all.length, march = boosts(world, 'march');
  // The middle of each group sets its pace, and nobody in it walks faster than its slowest can.
  // Those far behind are a group of their own, with a pace of their own.
  const marches = new Map<number, number[]>(), paces: ({ speed: number; middle: number } | undefined)[] = [], left = all.map(c => (c.path.length ? wayLeft(c) : 0));
  all.forEach((c, i) => { const m = marchOf(c); if (m) { const g = marches.get(m.id); if (g) g.push(i); else marches.set(m.id, [i]); } });
  for (const of of marches.values()) {
    of.sort((a, b) => left[a] - left[b] || a - b);
    for (let from = 0, to = 1; from < of.length; from = to++) {
      while (to < of.length && left[of[to]] - left[of[to - 1]] < MARCH.apart) to++;
      const near = of.slice(from, to), speed = Math.min(...near.map(i => unitOf(all[i]).speed * march[all[i].owner] * (isHungry(all[i]) ? 0.6 : 1))), pace = { speed, middle: left[near[near.length >> 1]] };
      for (const i of near) paces[i] = pace;
    }
  }

  const dirX = new Float64Array(n), dirZ = new Float64Array(n), speed = new Float64Array(n), grids: (Grid | null)[] = [];
  all.forEach((c, i) => {
    grids.push(null);
    if (!free(c) || !c.path.length) return;
    const p = c.path, e = p.length, grid = grids[i] = finder.grid(c.owner, c.kind, p[e - 2], p[e - 1]);
    // A corner counts as turned once it is near and the next stretch is open, so nobody has to queue for the same spot.
    while (p.length > 2) {
      const d = len(p[0] - c.x, p[1] - c.z);
      if (d > 2 && !(d < 12 && finder.line(grid, c.x, c.z, p[2], p[3]) < Infinity)) break;
      p.splice(0, 2);
    }
    const dx = p[0] - c.x, dz = p[1] - c.z, d = len(dx, dz) || 1e-6, cell = cellOf(map, c.x, c.z);
    dirX[i] = dx / d; dirZ[i] = dz / d;
    if (awaited(world, c).length) { const { march } = c.order as Extract<Order, { type: 'attack' }>; march!.waited = (march!.waited ?? 0) + 1; return; }
    const g = paces[i], own = unitOf(c).speed * march[c.owner] * (isHungry(c) && c.state !== 'broken' ? 0.6 : 1);
    let v = own;
    if (g && !(c.order.type === 'attack' && left[i] < MARCH.closeIn)) {
      const behind = left[i] - g.middle;
      v = Math.min(own * 1.15, g.speed * clamp(1 + behind / 25, 0.3, 1.5));
      // In a narrow place or on a road they march in column, and the head must not hold up the tail.
      if (behind < 0 && (grid.road?.[cell] || narrow(world, ctx, c))) v = g.speed;
    }
    if (c.state === 'broken') v *= 1.25; else if (c.charging) v *= 1.4;
    const climb = isShip(c) ? 0 : Math.max(0, heightAt(map, c.x + dirX[i] * 2, c.z + dirZ[i] * 2) - heightAt(map, c.x, c.z));
    v /= 1 + climb * MARCH.climb + (c.kind === 'riders' ? Math.max(0, climb - MARCH.steepFrom) * MARCH.steep : 0);
    if (isShip(c)) { if (isFord(map, c.x, c.z)) v /= SEA.ford; } else if (grid.road?.[cell]) v *= grid.road[cell] === 2 ? MARCH.railSpeed : MARCH.roadSpeed; else v /= MARCH.ground[map.ground[cell] as Ground] || 1;
    speed[i] = v / TICKS_PER_SECOND;
  });

  const air = all.map(flies), toX = new Float64Array(n), toZ = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = all[i];
    toX[i] = c.x; toZ[i] = c.z;
    const moving = speed[i] > 0, standing = !moving && c.state === 'ready' && !air[i];
    if (!moving && !standing) continue;
    // The longer something is in the way, the closer it squeezes past.
    const broken = c.state === 'broken', gap = (moving && narrow(world, ctx, c) ? MARCH.tight : MARCH.gap) * (moving ? clamp(1.2 - (c.stall ?? 0) / 25, 0.3, 1) : 1);
    let dx = dirX[i], dz = dirZ[i], step = speed[i], pushX = 0, pushZ = 0, turn = 0, blocked = false;
    for (let j = 0; j < n; j++) {
      const o = all[j];
      let rx = o.x - c.x, rz = o.z - c.z;
      if (j === i || air[j] || rx > MARCH.look || rx < -MARCH.look || rz > MARCH.look || rz < -MARCH.look) continue;
      let d = len(rx, rz);
      if (d < 0.01) { rx = i < j ? 0.01 : -0.01; rz = 0; d = 0.01; }
      if (o.owner !== c.owner && !atPeace(world, c.owner, o.owner)) {
        // An enemy in good order bars the way. The broken slip past.
        if (moving && !broken && isShip(o) === isShip(c) && o.state !== 'broken' && o.state !== 'mustering' && d < MARCH.block && rx * dx + rz * dz > 0) blocked = true;
        continue;
      }
      // The broken push through, and so does whoever has been stuck for long.
      if (broken || o.state === 'broken' || (c.stall ?? 0) > 60) continue;
      if (standing) {
        if (speed[j] === 0 && o.state === 'ready' && d < MARCH.gap) { pushX -= (rx / d) * (MARCH.gap - d) * 0.05; pushZ -= (rz / d) * (MARCH.gap - d) * 0.05; }
        continue;
      }
      const ahead = rx * dx + rz * dz, side = rz * dx - rx * dz, still = speed[j] === 0, facing = dirX[j] * dx + dirZ[j] * dz;
      if (d < gap) { const w = ((gap - d) / gap) * step * 0.9; pushX -= (rx / d) * w; pushZ -= (rz / d) * w; }
      if (ahead <= 0) continue;
      const near = len(c.path[0] - c.x, c.path[1] - c.z);
      if ((still || facing < -0.2) && Math.abs(side) < gap && (c.path.length > 2 || ahead < near + 4 || near > MARCH.look)) {
        // Go round, on the side it already leans to, or else on the right.
        const w = (1 - Math.abs(side) / gap) * (1 - ahead / (MARCH.look * 1.5)) * 2.2;
        turn += side > 1 ? -w : w;
      } else if (!still && facing > 0.3 && ahead < gap && Math.abs(side) < gap * 0.7) {
        // Behind a slower friend: fall in, or edge past.
        step = Math.min(step, Math.max(speed[j] * facing, step * 0.35));
        if (speed[j] < speed[i] * 0.8) turn += side > 0 ? -0.6 : 0.6;
      }
    }
    if (blocked) { c.stall = (c.stall ?? 0) + 1; continue; }
    const cost = (grids[i] ?? finder.grid(c.owner, c.kind, c.x, c.z)).cost, open = (x: number, z: number): boolean => inside(map, x, z, 2) && cost[cellOf(map, x, z)] > 0;
    if (turn !== 0) {
      // Not into the water or a wall: then round the other side, or else straight on.
      const t = clamp(turn, -2.5, 2.5);
      let clear = false;
      for (const side of [t, -t]) {
        const x = dx - dz * side, z = dz + dx * side, l = len(x, z);
        if (!open(c.x + (x / l) * 3, c.z + (z / l) * 3)) continue;
        dx = x / l; dz = z / l; clear = true; break;
      }
      if (!clear) { turn = 0; pushX = 0; pushZ = 0; }
    }
    let vx = dx * step + pushX, vz = dz * step + pushZ;
    if (moving) {
      const d = len(c.path[0] - c.x, c.path[1] - c.z);
      if (d <= step && turn === 0) { vx = c.path[0] - c.x + pushX; vz = c.path[1] - c.z + pushZ; }
      const l = len(vx, vz), most = speed[i] * 1.15;
      if (l > most) { vx *= most / l; vz *= most / l; }
    } else if (vx === 0 && vz === 0) continue;
    // At the water's edge, slide along it.
    if (open(c.x + vx, c.z + vz) || !open(c.x, c.z)) { toX[i] = c.x + vx; toZ[i] = c.z + vz; }
    else if (open(c.x + vx, c.z)) toX[i] = c.x + vx;
    else if (open(c.x, c.z + vz)) toZ[i] = c.z + vz;
  }

  for (let i = 0; i < n; i++) {
    const c = all[i], mx = toX[i] - c.x, mz = toZ[i] - c.z;
    c.x = toX[i]; c.z = toZ[i];
    if (speed[i] === 0) continue;
    if (c.state === 'ready') c.state = 'marching';
    // Wheel towards the way ahead rather than snapping round.
    const l = len(mx, mz), wx = l > speed[i] * 0.3 ? mx / l : dirX[i], wz = l > speed[i] * 0.3 ? mz / l : dirZ[i], fx = c.fx + wx * 0.3, fz = c.fz + wz * 0.3, k = len(fx, fz);
    if (k > 0.05) { c.fx = fx / k; c.fz = fz / k; } else { c.fx = -wz; c.fz = wx; }
    if (mx * dirX[i] + mz * dirZ[i] > speed[i] * 0.25) { c.stall = Math.max(0, (c.stall ?? 0) - 2); continue; }
    c.stall = (c.stall ?? 0) + 1;
    // Someone has its place, or the way is stopped up. Settle for near enough, or look for another way.
    if (c.order.type === 'move' && c.stall > 12 && left[i] < 24) arrive(c);
    else if (c.stall % 40 === 0 || (c.stall === 6 && c.path.length && finder.line(grids[i]!, c.x, c.z, c.path[0], c.path[1]) === Infinity)) c.path = [];
  }
}
