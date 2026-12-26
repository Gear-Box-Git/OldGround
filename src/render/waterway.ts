/** Ways for boats: deep water near a town, for the picture only. */
import { CELL, cellX, cellZ, mapWidth } from '../sim/geometry.ts';
import { Ground, type MapState } from '../sim/types.ts';
import { groundAt } from './ground.ts';
import { resample } from './ribbon.ts';

export interface Waterway { /** x0, z0, x1, z1, ... from the landing to the far end. */ line: number[]; /** Dry land by the water, and the direction from it to the water. */ landing: { x: number; z: number; dx: number; dz: number } }

/** The longest way over deep water that starts near (x, z) and stays within `reach` metres of it, or null. */
export function waterway(map: MapState, x: number, z: number, reach: number): Waterway | null {
  const n = map.size, from = new Map<number, number>(), queue: number[] = [];
  const deep = (cx: number, cz: number): boolean => {
    if (cx < 1 || cz < 1 || cx >= n - 1 || cz >= n - 1) return false;
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (map.ground[(cz + b) * n + cx + a] !== Ground.Water) return false;
    return groundAt(map, (cx + 0.5) * CELL, (cz + 0.5) * CELL) < map.waterLevel - 0.7;
  };
  let start = -1, near = reach * 0.8;
  for (let cz = Math.max(1, Math.floor((z - reach) / CELL)); cz <= Math.min(n - 2, (z + reach) / CELL); cz++) for (let cx = Math.max(1, Math.floor((x - reach) / CELL)); cx <= Math.min(n - 2, (x + reach) / CELL); cx++) {
    const d = Math.hypot((cx + 0.5) * CELL - x, (cz + 0.5) * CELL - z);
    if (d < near && deep(cx, cz)) { near = d; start = cz * n + cx; }
  }
  if (start < 0) return null;
  from.set(start, start); queue.push(start);
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], cx = c % n, cz = Math.floor(c / n);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = (cz + b) * n + cx + a;
      if (!from.has(to) && deep(cx + a, cz + b) && Math.hypot(cellX(map, to) - x, cellZ(map, to) - z) < reach) { from.set(to, c); queue.push(to); }
    }
  }
  const rough: number[] = [];
  for (let c = queue[queue.length - 1]; ; c = from.get(c)!) { rough.unshift(cellX(map, c), cellZ(map, c)); if (from.get(c) === c) break; }
  if (rough.length < 12) return null;
  // Every third point is enough, and rounding the rest hides the grid.
  const line = rough.filter((_, i) => Math.floor(i / 2) % 3 === 0 || i >= rough.length - 2);
  // Walk from the water to the town until the ground is dry.
  const sx = rough[0], sz = rough[1], l = Math.hypot(x - sx, z - sz) || 1, dx = (sx - x) / l, dz = (sz - z) / l;
  let d = 0;
  while (d < 26 && groundAt(map, sx - dx * d, sz - dz * d) < map.waterLevel + 0.45) d += 0.5;
  if (d >= 26 || mapWidth(map) === 0) return null;
  return { line: resample(line, 4), landing: { x: sx - dx * d, z: sz - dz * d, dx, dz } };
}
