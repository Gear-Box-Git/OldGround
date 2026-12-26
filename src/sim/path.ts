/**
 * Finding a way across the land. Everything that travels asks here, so the
 * pathfinding area can replace the inside without touching the callers.
 */
import { clamp, len } from './core/dmath.ts';
import { allied, CELL, cellOf, cellX, cellZ, TOWN_RADIUS } from './geometry.ts';
import { gatesOpen } from './town.ts';
import type { SimContext } from './systems/system.ts';
import { Ground, type World } from './types.ts';

interface Scratch { map: object; version: number; shut: Int32Array; cost: Float32Array; g: Float32Array; from: Int32Array; stamp: Int32Array; run: number }

/** Cost of crossing each cell: 1 on open grass, more in forest and on slopes, 0 where nobody can go. */
function scratch(world: World, ctx: SimContext): Scratch {
  const map = world.map, n = map.size;
  let s = ctx.cache.path as Scratch | undefined;
  if (!s || s.map !== map) {
    s = { map, version: -1, shut: new Int32Array(n * n), cost: new Float32Array(n * n), g: new Float32Array(n * n), from: new Int32Array(n * n), stamp: new Int32Array(n * n), run: 0 };
    ctx.cache.path = s;
  }
  if (s.version !== map.version) {
    const h = map.height, w = n + 1;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const c = z * n + x, i = z * w + x, g = map.ground[c];
      const slope = Math.max(Math.abs(h[i] - h[i + w + 1]), Math.abs(h[i + 1] - h[i + w])) / CELL;
      s.cost[c] = g === Ground.Water || slope > 1.9 ? 0 : (g === Ground.Forest ? 1.6 : g === Ground.Rock ? 1.5 : g === Ground.Sand ? 1.15 : 1) + slope * 1.5;
    }
    s.version = map.version;
  }
  return s;
}

export function canStand(world: World, ctx: SimContext, x: number, z: number): boolean {
  return scratch(world, ctx).cost[cellOf(world.map, x, z)] > 0;
}

/** The nearest place to (x, z) where a company can stand, inside the map. */
export function nearestStand(world: World, ctx: SimContext, x: number, z: number): { x: number; z: number } {
  const map = world.map, w = map.size * CELL;
  x = clamp(x, 6, w - 6); z = clamp(z, 6, w - 6);
  if (canStand(world, ctx, x, z)) return { x, z };
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), cost = scratch(world, ctx).cost;
  for (let r = 1; r < map.size; r++) {
    let best = -1, bd = Infinity;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += dz === -r || dz === r ? 1 : r * 2) {
      const X = cx + dx, Z = cz + dz;
      if (X < 1 || Z < 1 || X >= map.size - 1 || Z >= map.size - 1 || cost[Z * map.size + X] === 0) continue;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = Z * map.size + X; }
    }
    if (best >= 0) return { x: cellX(map, best), z: cellZ(map, best) };
  }
  return { x, z };
}

/** Way points x0, z0, x1, z1, ... after the starting point, or null when there is no way. */
export function findPath(world: World, ctx: SimContext, ax: number, az: number, bx: number, bz: number, player: number): number[] | null {
  const map = world.map, n = map.size, s = scratch(world, ctx), { cost, g, from, stamp, shut } = s;
  const start = cellOf(map, ax, az), goal = cellOf(map, bx, bz);
  if (cost[goal] === 0) return null;
  if (start === goal) return [bx, bz];
  const run = ++s.run;
  // Go round enemy towns whose gates are shut, unless the way starts or ends there.
  const wall = TOWN_RADIUS + 5;
  for (const t of world.towns) {
    if (gatesOpen(t) || allied(world, t.owner, player) || len(ax - t.x, az - t.z) < wall + 8 || len(bx - t.x, bz - t.z) < wall + 8) continue;
    for (let z = Math.floor((t.z - wall) / CELL); z <= (t.z + wall) / CELL; z++) for (let x = Math.floor((t.x - wall) / CELL); x <= (t.x + wall) / CELL; x++)
      if (x >= 0 && z >= 0 && x < n && z < n && len((x + 0.5) * CELL - t.x, (z + 0.5) * CELL - t.z) < wall) shut[z * n + x] = run;
  }
  const gx = goal % n, gz = Math.floor(goal / n);
  const guess = (c: number): number => {
    const dx = Math.abs((c % n) - gx), dz = Math.abs(Math.floor(c / n) - gz);
    return dx > dz ? dx + dz * 0.41421 : dz + dx * 0.41421;
  };
  // Binary heap ordered by estimate, then by cell, so ties break the same way everywhere.
  const heap: number[] = [], key: number[] = [];
  const less = (i: number, j: number): boolean => key[i] < key[j] || (key[i] === key[j] && heap[i] < heap[j]);
  const swap = (i: number, j: number): void => { [heap[i], heap[j]] = [heap[j], heap[i]]; [key[i], key[j]] = [key[j], key[i]]; };
  const push = (c: number, k: number): void => {
    let i = heap.push(c) - 1; key.push(k);
    while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; }
  };
  const pop = (): number => {
    const top = heap[0]; swap(0, heap.length - 1); heap.pop(); key.pop();
    for (let i = 0; ;) {
      const l = i * 2 + 1, r = l + 1; let m = i;
      if (l < heap.length && less(l, m)) m = l;
      if (r < heap.length && less(r, m)) m = r;
      if (m === i) break; swap(i, m); i = m;
    }
    return top;
  };
  stamp[start] = run; g[start] = 0; from[start] = -1; push(start, guess(start));
  let found = false;
  while (heap.length) {
    const k = key[0], c = pop();
    if (c === goal) { found = true; break; }
    if (k > g[c] + guess(c) + 1e-3) continue;
    const cx = c % n, cz = Math.floor(c / n);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      const d = nz * n + nx;
      if (cost[d] === 0 || shut[d] === run || (dx !== 0 && dz !== 0 && (cost[cz * n + nx] === 0 || cost[nz * n + cx] === 0))) continue;
      const step = g[c] + cost[d] * (dx !== 0 && dz !== 0 ? 1.41421 : 1);
      if (stamp[d] !== run || step < g[d] - 1e-6) { stamp[d] = run; g[d] = step; from[d] = c; push(d, step + guess(d)); }
    }
  }
  if (!found) return null;
  const cells: number[] = [];
  for (let c = goal; c !== start; c = from[c]) cells.push(c);
  cells.reverse();
  // Pull the string tight: keep a point only where the straight line to the next would cross worse ground.
  const out: number[] = [];
  let px = ax, pz = az;
  for (let i = 0; i < cells.length - 1; i++) {
    const nx = cellX(map, cells[i + 1]), nz = cellZ(map, cells[i + 1]);
    if (!clear(map.size, cost, shut, run, px, pz, nx, nz)) { px = cellX(map, cells[i]); pz = cellZ(map, cells[i]); out.push(px, pz); }
  }
  out.push(bx, bz);
  return out;
}

function clear(n: number, cost: Float32Array, shut: Int32Array, run: number, ax: number, az: number, bx: number, bz: number): boolean {
  const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(bz - az)) / (CELL * 0.5));
  let low = Infinity, high = 0;
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    const x = clamp(Math.floor((ax + (bx - ax) * t) / CELL), 0, n - 1), z = clamp(Math.floor((az + (bz - az) * t) / CELL), 0, n - 1);
    const c = cost[z * n + x];
    if (c === 0 || shut[z * n + x] === run) return false;
    if (c < low) low = c; if (c > high) high = c;
  }
  return high - low < 0.7;
}
