/**
 * Where boats can go. Everything here follows from the map alone, so it is worked
 * out once for each version of the land and shared by rules, picture and interface.
 */
import { dist } from './core/dmath.ts';
import { PEOPLES } from './data/peoples.ts';
import { SEA } from './data/sea.ts';
import { CELL, cellOf, cellX, cellZ, heightAt, inside, PLOTS, plotPosition, TOWN_RADIUS } from './geometry.ts';
import { unitOf } from './data/units.ts';
import { countBuildings } from './town.ts';
import { Ground, type Cart, type Company, type MapState, type Town, type World } from './types.ts';

/** Where a pier meets the water, and the direction it points: away from the town. */
export interface Quay { x: number; z: number; dx: number; dz: number; body: number }
export interface Waters {
  version: number;
  /** Time to sail across each cell against open water, 0 where no boat can go. Shallows at a ford take longer, and so does the water along a shore. */
  cost: Float32Array;
  /** Cells that a boat can sail between share a number. 0 is dry land. */
  body: Int32Array;
  /** Cells in each body. */
  size: number[];
  quays: Map<string, Quay[]>;
}

const known = new WeakMap<MapState, Waters>();

export function watersOf(map: MapState): Waters {
  const had = known.get(map);
  if (had && had.version === map.version) return had;
  const n = map.size, w = n + 1, h = map.height, cost = new Float32Array(n * n), body = new Int32Array(n * n), size = [0], queue: number[] = [];
  const deep = (c: number): boolean => map.ground[c] === Ground.Water;
  for (let c = 0; c < n * n; c++) {
    if (!deep(c) && map.ground[c] !== Ground.Sand) continue;
    const k = Math.floor(c / n) * w + (c % n), y = (h[k] + h[k + 1] + h[k + w] + h[k + w + 1]) / 4;
    // A town that has grown over the water's edge has filled it in.
    if (y < map.waterLevel - SEA.draught) cost[c] = deep(c) ? 1 : SEA.ford;
  }
  for (let c = 0; c < n * n; c++) {
    if (cost[c] !== 1) continue;
    const x = c % n;
    if ((x > 0 && cost[c - 1] === 0) || (x < n - 1 && cost[c + 1] === 0) || (c >= n && cost[c - n] === 0) || (c < n * (n - 1) && cost[c + n] === 0)) cost[c] = SEA.shore;
  }
  for (let from = 0; from < n * n; from++) {
    if (cost[from] === 0 || body[from]) continue;
    const id = size.length;
    queue.length = 0; queue.push(from); body[from] = id;
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i], x = c % n;
      for (const d of [x > 0 ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) if (d >= 0 && d < n * n && cost[d] > 0 && !body[d]) { body[d] = id; queue.push(d); }
    }
    size.push(queue.length);
  }
  const made: Waters = { version: map.version, cost, body, size, quays: new Map() };
  known.set(map, made);
  return made;
}

/** Whether a boat floats here. */
export const sails = (map: MapState, x: number, z: number): boolean => watersOf(map).cost[cellOf(map, x, z)] > 0;
/** Whether people on foot can wade to a boat here. */
export const isFord = (map: MapState, x: number, z: number): boolean => watersOf(map).cost[cellOf(map, x, z)] === SEA.ford;
/** Which water a point lies in, or 0. Two points in the same water can be sailed between. */
export const bodyAt = (map: MapState, x: number, z: number): number => watersOf(map).body[cellOf(map, x, z)];

/**
 * Where the docks of a town have their piers, the first one nearest to it. Empty when
 * the water is too far away, or is only a pond. Where more than one water is in reach,
 * the widest has them, for the others may lead nowhere. They keep clear of its rafts.
 */
export function quaysOf(map: MapState, town: { x: number; z: number; rafts?: readonly { x: number; z: number }[] }): readonly Quay[] {
  const waters = watersOf(map), key = `${town.x},${town.z}${town.rafts ? '~' : ''}`, had = waters.quays.get(key);
  if (had) return had;
  const n = map.size, r = SEA.quayReach, near: { c: number; d: number }[] = [], out: Quay[] = [];
  for (let z = Math.max(1, Math.floor((town.z - r) / CELL)); z <= Math.min(n - 2, (town.z + r) / CELL); z++) for (let x = Math.max(1, Math.floor((town.x - r) / CELL)); x <= Math.min(n - 2, (town.x + r) / CELL); x++) {
    const c = z * n + x, d = dist(cellX(map, c), cellZ(map, c), town.x, town.z);
    if (d < r && d > TOWN_RADIUS + 6 && map.ground[c] === Ground.Water && waters.cost[c] > 0 && waters.size[waters.body[c]] >= SEA.pond) near.push({ c, d });
  }
  let widest = 0;
  for (const { c } of near) if (waters.size[waters.body[c]] > waters.size[widest]) widest = waters.body[c];
  near.sort((a, b) => a.d - b.d || a.c - b.c);
  for (const { c, d } of near) {
    const x = cellX(map, c), z = cellZ(map, c), body = waters.body[c];
    if (body !== widest || out.some(q => dist(q.x, q.z, x, z) < SEA.quayGap) || town.rafts?.some(r => dist(r.x, r.z, x, z) < SEA.quayGap)) continue;
    out.push({ x, z, dx: (x - town.x) / d, dz: (z - town.z) / d, body });
    if (out.length === SEA.quays) break;
  }
  waters.quays.set(key, out);
  return out;
}

/** The water nearest to a point, in one body or in any, or null when there is none within `reach` metres. */
export function nearestWater(map: MapState, x: number, z: number, body = 0, reach = Infinity): { x: number; z: number } | null {
  const { cost, body: bodies } = watersOf(map), n = map.size, home = cellOf(map, x, z), cx = home % n, cz = Math.floor(home / n), fits = (c: number): boolean => cost[c] > 0 && (body === 0 || bodies[c] === body);
  if (fits(home)) return { x, z };
  for (let r = 1; r < Math.min(n, reach / CELL + 1); r++) {
    let best = -1, bd = Infinity;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += dz === -r || dz === r ? 1 : r * 2) {
      const X = cx + dx, Z = cz + dz, d = dx * dx + dz * dz;
      if (X >= 1 && Z >= 1 && X < n - 1 && Z < n - 1 && d < bd && fits(Z * n + X)) { bd = d; best = Z * n + X; }
    }
    if (best >= 0) return { x: cellX(map, best), z: cellZ(map, best) };
  }
  return null;
}

/** Why a town cannot have one more dock, or null. */
export function dockProblem(map: MapState, town: Town): string | null {
  const room = quaysOf(map, town).length, docks = town.plots.filter(p => p?.kind === 'dock').length;
  return room === 0 ? 'No open water is near enough for a dock' : docks >= room ? 'There is no room on the shore for another dock' : null;
}
/** The piers in use: one for each finished dock. */
export const piersOf = (map: MapState, town: Town): readonly Quay[] => quaysOf(map, town).slice(0, countBuildings(town, 'dock'));

export const isShip = (c: Pick<Company, 'kind' | 'gear'>): boolean => unitOf(c).moves === 'water';
/** Height of the ground a company stands on, or of the water its boats lie on. */
export const footing = (map: MapState, c: Company): number => (isShip(c) ? Math.max(map.waterLevel, heightAt(map, c.x, c.z)) : heightAt(map, c.x, c.z));

/** The nearest pier of its own nation that a boat can sail home to. */
export function portFor(world: World, c: Pick<Company, 'owner' | 'x' | 'z'>): Quay | null {
  const body = bodyAt(world.map, c.x, c.z);
  let best: Quay | null = null, bd = Infinity;
  for (const t of world.towns) if (t.owner === c.owner && !t.free) for (const q of quaysOf(world.map, t)) {
    const d = dist(q.x, q.z, c.x, c.z);
    if (d < bd && (body === 0 || q.body === body)) { bd = d; best = q; }
  }
  return best;
}

/** Places on the water beside a town for plots on rafts, spread round it and clear of its piers. */
export function raftSpots(map: MapState, town: { x: number; z: number }, count: number): { x: number; z: number }[] {
  const { cost } = watersOf(map), n = map.size, quays = quaysOf(map, town), out: { x: number; z: number }[] = [], fit: { x: number; z: number; d: number }[] = [];
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
    const c = z * n + x, px = cellX(map, c), pz = cellZ(map, c), d = dist(px, pz, town.x, town.z);
    if (d < SEA.rafts.near || d > SEA.rafts.far || cost[c] === 0 || map.ground[c] !== Ground.Water) continue;
    // Water on all four sides, so that no raft lies half on the beach.
    if ([c - 1, c + 1, c - n, c + n].some(o => map.ground[o] !== Ground.Water || cost[o] === 0) || quays.some(q => dist(q.x + q.dx * 6, q.z + q.dz * 6, px, pz) < SEA.rafts.gap + 2)) continue;
    fit.push({ x: px, z: pz, d });
  }
  while (out.length < count) {
    let best: (typeof fit)[number] | null = null, most = -Infinity;
    for (const f of fit) {
      const gap = out.length ? Math.min(...out.map(o => dist(o.x, o.z, f.x, f.z))) : SEA.rafts.gap;
      if (gap < SEA.rafts.gap) continue;
      const score = Math.min(gap, SEA.rafts.apart) - f.d * 1.5;
      if (score > most) { most = score; best = f; }
    }
    if (!best) break;
    out.push({ x: best.x, z: best.z });
  }
  return out;
}

/** What the people who built a town can do there. Null in a match where all peoples play alike. */
export const waysOf = (world: World, town: Pick<Town, 'folk'>): (typeof PEOPLES)[Town['folk']] | null => (world.config.peoples ? PEOPLES[town.folk] : null);

/** Whether plot `i` floats. */
export const onRaft = (plot: number): boolean => plot >= PLOTS;

/** A ship rather than a cart: on a sea road, or a merchant or a bought gift that has reached the water. */
export function afloat(world: World, cart: Cart): boolean {
  const road = cart.roadId === null ? undefined : world.roads.find(r => r.id === cart.roadId);
  // Under way when its road was given up, it is still what it was.
  if (road) return road.way === 'sea';
  return (cart.cargo === 'gift' || cart.cargo === 'goods') && inside(world.map, cart.x, cart.z) && sails(world.map, cart.x, cart.z);
}

/** The empty plot on the mound that is nearest to a point. */
export function plotNear(town: Town, to: { x: number; z: number }): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < PLOTS; i++) if (!town.plots[i]) { const p = plotPosition(town, i), d = dist(p.x, p.z, to.x, to.z); if (d < bd) { bd = d; best = i; } }
  return best;
}
