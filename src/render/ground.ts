/** Height of the ground as drawn: the simulation's grid, smoothed. Place everything visible with this. */
import { CELL } from '../sim/geometry.ts';
import type { MapState } from '../sim/types.ts';

const cubic = (a: number, b: number, c: number, d: number, t: number): number =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

export function groundAt(map: MapState, x: number, z: number): number {
  const n = map.size, w = n + 1, h = map.height;
  const gx = Math.min(Math.max(x / CELL, 0), n - 1e-6), gz = Math.min(Math.max(z / CELL, 0), n - 1e-6);
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
  const x0 = Math.max(ix - 1, 0), x2 = ix + 1, x3 = Math.min(ix + 2, n);
  const row = (r: number): number => { const k = Math.min(Math.max(r, 0), n) * w; return cubic(h[k + x0], h[k + ix], h[k + x2], h[k + x3], u); };
  return cubic(row(iz - 1), row(iz), row(iz + 1), row(iz + 2), v);
}
