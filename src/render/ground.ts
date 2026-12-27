/**
 * Height of the ground as drawn. Place everything visible with this.
 *
 * It is the simulation's grid, smoothed, with one liberty: a town's mound is
 * drawn taller than it counts, in one step for each buried age, so its layers
 * can be read. It also moves: after a Turning the ground rises for a while.
 */
import { smoothstep } from '../sim/core/dmath.ts';
import { CELL, moundFoot, TOWN_RADIUS } from '../sim/geometry.ts';
import type { MapState } from '../sim/types.ts';

/** Drawn height of a buried age, and of the ground the living town stands on. */
export const DRAWN_LAYER = 6.4, DRAWN_BASE = 3.2;
/** Ticks a town takes to rise after a Turning. */
export const RISE_TICKS = 50;

/** A mound as the player last saw it. While it rises, `risen` goes from 0 to 1 and `from` is how many layers it had. */
export interface Mound { id: number; x: number; z: number; base: number; layers: number; from: number; since: number; risen: number; /** A ring of wagons: people live on the grass as it lies. */ flat?: boolean; /** Steps cut into a mountain: grass on the ledges and bare rock between them. */ rocky?: boolean; /** Rising because a step was cut, not because a town was buried: whoever lives on top goes up with it. */ lifts?: boolean }

interface Drawn { mounds: Mound[]; version: number }
const drawn = new WeakMap<MapState, Drawn>();
const of = (map: MapState): Drawn => { let d = drawn.get(map); if (!d) drawn.set(map, d = { mounds: [], version: 1 }); return d; };

export const moundsOf = (map: MapState): readonly Mound[] => of(map).mounds;
/** Goes up when drawn ground changes, and again when a rising mound comes to rest. */
export const drawnVersion = (map: MapState): number => of(map).version;
export function setMound(map: MapState, m: Mound): void {
  const d = of(map), i = d.mounds.findIndex(o => o.id === m.id);
  if (i < 0) d.mounds.push(m); else d.mounds[i] = m;
  d.version++;
}
export function dropMound(map: MapState, id: number): void { const d = of(map), i = d.mounds.findIndex(m => m.id === id); if (i >= 0) { d.mounds.splice(i, 1); d.version++; } }
/** Moves rising mounds on to this moment, given in ticks. */
export function raise(map: MapState, now: number): void {
  const d = of(map);
  for (const m of d.mounds) if (m.risen < 1) { m.risen = Math.min(1, Math.max(0, (now - m.since) / RISE_TICKS)); if (m.risen === 1) d.version++; }
}
/** Changes with every frame while any mound rises, and is empty while all rest. */
export const rising = (map: MapState): string => of(map).mounds.filter(m => m.risen < 1).map(m => `${m.id}:${m.risen.toFixed(3)}`).join();
/** How far a town has risen since its last Turning: 1 when it stands still. */
export const risen = (map: MapState, id: number): number => of(map).mounds.find(m => m.id === id)?.risen ?? 1;

/** Buried layers of a town as the player last saw it. Those added since are not known yet. */
export const layersSeen = (map: MapState, t: { id: number; layers: readonly unknown[]; steps?: number; wagons?: boolean }): number => { const m = t.wagons ? undefined : of(map).mounds.find(m => m.id === t.id); return Math.min(t.layers.length, m ? m.layers - (t.steps ?? 0) : t.layers.length); };

export const drawnHeight = (layers: number): number => layers * DRAWN_LAYER + DRAWN_BASE;

/** Height above the old ground, `d` metres from the middle of a town: a flat top, then a step down for each age. */
export function moundShape(layers: number, d: number): number {
  const top = drawnHeight(layers);
  if (d <= TOWN_RADIUS) return top;
  const step = (moundFoot(layers) - TOWN_RADIUS) / (layers + 1), u = (d - TOWN_RADIUS) / step, i = Math.floor(u);
  if (i > layers) return 0;
  const high = i === 0 ? top : (layers + 1 - i) * DRAWN_LAYER, low = (layers - i) * DRAWN_LAYER, f = u - i;
  // Half a stair and half a ramp, so the steps show but houses can stand on them.
  return high - (high - low) * (f * 0.45 + smoothstep(0.12, 0.72, f) * 0.55);
}

const cubic = (a: number, b: number, c: number, d: number, t: number): number =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** The land without the liberty. */
export function landAt(map: MapState, x: number, z: number): number {
  const n = map.size, w = n + 1, h = map.height;
  const gx = Math.min(Math.max(x / CELL, 0), n - 1e-6), gz = Math.min(Math.max(z / CELL, 0), n - 1e-6);
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
  const x0 = Math.max(ix - 1, 0), x2 = ix + 1, x3 = Math.min(ix + 2, n);
  const row = (r: number): number => { const k = Math.min(Math.max(r, 0), n) * w; return cubic(h[k + x0], h[k + ix], h[k + x2], h[k + x3], u); };
  return cubic(row(iz - 1), row(iz), row(iz + 1), row(iz + 2), v);
}

/** How much of a mound's own shape shows, `d` metres from its middle: all of it as far as its foot, then it eases into the `land` around it. It never fills in a river. */
export function moundShare(map: MapState, m: Mound, d: number, land: number): number {
  if (d < TOWN_RADIUS) return 1;
  const foot = moundFoot(m.layers);
  return (1 - smoothstep(foot - 1, foot + 5, d)) * smoothstep(map.waterLevel - 0.6, map.waterLevel + 0.6, land);
}

function at(map: MapState, x: number, z: number, settled: boolean): number {
  let y = -Infinity, land = NaN;
  for (const m of of(map).mounds) {
    const dx = x - m.x, dz = z - m.z, edge = moundFoot(m.layers) + 5, dd = dx * dx + dz * dz;
    if (dd >= edge * edge) continue;
    const d = Math.sqrt(dd), to = m.flat ? 0 : moundShape(m.layers, d), h = m.base + (settled || m.risen >= 1 ? to : moundShape(m.from, d) + (to - moundShape(m.from, d)) * smoothstep(0, 1, m.risen));
    if (d < TOWN_RADIUS) return h;
    if (land !== land) land = landAt(map, x, z);
    // Where the feet of two mounds meet, the higher one shows.
    y = Math.max(y, land + (h - land) * moundShare(map, m, d, land));
  }
  return y > -Infinity ? y : landAt(map, x, z);
}

/** The ground right now. */
export const groundAt = (map: MapState, x: number, z: number): number => at(map, x, z, false);
/** The ground once every mound has come to rest. Models that are built once stand on this. */
export const restAt = (map: MapState, x: number, z: number): number => at(map, x, z, true);
