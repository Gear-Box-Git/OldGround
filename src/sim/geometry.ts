/** Shape of the land and of a town. The simulation and the renderer share it, so they always agree. */
import { clamp, dcos, dsin, dist, smoothstep, TAU } from './core/dmath.ts';
import { Ground, type MapState, type Pact, type Town, type World } from './types.ts';

export const TICKS_PER_SECOND = 10;
export const seconds = (s: number): number => Math.round(s * TICKS_PER_SECOND);

/** Metres along one side of a cell. Sight, land and paths all use this grid. */
export const CELL = 4;
export const PLOTS = 12;
export const WALL_SECTIONS = 8;
export const MAX_LAYERS = 6;

/** Height each buried age adds. */
export const LAYER_HEIGHT = 3.5;
/** Flat top of a town, and the ring its walls stand on. */
export const TOWN_RADIUS = 30;
export const WALL_RADIUS = 27;
export const PLOT_RADIUS = 18;
/** Metres of slope added around the mound by each layer. */
export const LAYER_SLOPE = 4.5;
export const WORKSITE_RADIUS = 9;
/** Two towns may not stand closer than this. */
export const TOWN_SPACING = 110;

export const mapWidth = (map: MapState): number => map.size * CELL;
export const cellOf = (map: MapState, x: number, z: number): number =>
  clamp(Math.floor(z / CELL), 0, map.size - 1) * map.size + clamp(Math.floor(x / CELL), 0, map.size - 1);
export const cellX = (map: MapState, cell: number): number => ((cell % map.size) + 0.5) * CELL;
export const cellZ = (map: MapState, cell: number): number => (Math.floor(cell / map.size) + 0.5) * CELL;
export const inside = (map: MapState, x: number, z: number, margin = 0): boolean =>
  x >= margin && z >= margin && x < mapWidth(map) - margin && z < mapWidth(map) - margin;

/** Ground height at a point, bilinear between cell corners. */
export function heightAt(map: MapState, x: number, z: number): number {
  const n = map.size, w = n + 1;
  const gx = clamp(x / CELL, 0, n), gz = clamp(z / CELL, 0, n);
  const ix = Math.min(Math.floor(gx), n - 1), iz = Math.min(Math.floor(gz), n - 1);
  const u = gx - ix, v = gz - iz, i = iz * w + ix, h = map.height;
  return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + w] * (1 - u) + h[i + w + 1] * u) * v;
}

export const isWater = (map: MapState, x: number, z: number): boolean => map.ground[cellOf(map, x, z)] === Ground.Water;

/** Steps up to a town: its buried layers, and those that Keth cut into the slope below them. A town of wagons carries its layers, so it stands on level ground. */
export const stepsOf = (town: Pick<Town, 'layers' | 'wagons' | 'steps'>): number => (town.wagons ? 0 : town.layers.length + (town.steps ?? 0));

export const moundHeight = (layers: number): number => layers * LAYER_HEIGHT;
export const moundFoot = (layers: number): number => TOWN_RADIUS + 4 + layers * LAYER_SLOPE;

/**
 * Shape the ground under a town: flat on top, sloping down to `baseHeight` at the
 * foot, then easing into the land around it.
 */
export function shapeMound(map: MapState, x: number, z: number, baseHeight: number, layers: number): void {
  const foot = moundFoot(layers), skirt = foot + 12, w = map.size + 1;
  const x0 = Math.max(0, Math.floor((x - skirt) / CELL)), x1 = Math.min(map.size, Math.ceil((x + skirt) / CELL));
  const z0 = Math.max(0, Math.floor((z - skirt) / CELL)), z1 = Math.min(map.size, Math.ceil((z + skirt) / CELL));
  for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
    const d = dist(ix * CELL, iz * CELL, x, z);
    if (d >= skirt) continue;
    const i = iz * w + ix;
    const mound = baseHeight + moundHeight(layers) * (1 - smoothstep(TOWN_RADIUS - 1, foot, d));
    // Never fill in a river next to the town.
    const natural = map.height[i];
    if (natural < map.waterLevel && d > TOWN_RADIUS) continue;
    map.height[i] = mound + (natural - mound) * smoothstep(foot, skirt, d);
  }
  map.version++;
}

/** Centre of a building plot, on a ring around the hall. Plot 0 is due south, by the main gate. Plots past the twelfth float beside the town. */
export function plotPosition(town: Pick<Town, 'x' | 'z' | 'rafts'>, plot: number): { x: number; z: number } {
  const raft = town.rafts?.[plot - PLOTS];
  if (raft) return { x: raft.x, z: raft.z };
  const a = ((plot + 0.5) / PLOTS) * TAU;
  return { x: town.x + dsin(a) * PLOT_RADIUS, z: town.z + dcos(a) * PLOT_RADIUS };
}

/** Eyes on the hall roof: what a town can see from. */
export const townEyeHeight = (town: Town): number => town.baseHeight + moundHeight(stepsOf(town)) + 7;

// ---------------------------------------------------------------- lookups

const byId = <T extends { id: number }>(list: T[], id: number): T | undefined => {
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return undefined;
};
export const findTown = (w: World, id: number) => byId(w.towns, id);
export const findRoad = (w: World, id: number) => byId(w.roads, id);
export const findCompany = (w: World, id: number) => byId(w.companies, id);
export const findCart = (w: World, id: number) => byId(w.carts, id);
export const capitalOf = (w: World, player: number): Town | undefined => w.towns.find(t => t.owner === player && t.capital);
/** The pact in force between two players. */
export const pactOf = (w: World, a: number, b: number): Pact | undefined => w.pacts.find(p => p.brokenBy === null && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));
/** On one side, for the match or by a pact: they share land, bread, gates and sight. */
export const allied = (w: World, a: number, b: number): boolean =>
  a === b || w.players[a].team === w.players[b].team || w.pacts.some(p => p.kind === 'ally' && p.brokenBy === null && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));

/** Neither may harm the other. Ask this before anything that hurts, and `allied` before anything that friends share. */
export const atPeace = (w: World, a: number, b: number): boolean => w.players[a].role !== undefined || w.players[b].role !== undefined || allied(w, a, b) || pactOf(w, a, b) !== undefined;

/** Whether `b` sees what `a` sees. */
export const sharesSight = (w: World, a: number, b: number): boolean =>
  allied(w, a, b) || w.pacts.some(p => p.kind === 'sight' && p.brokenBy === null && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));

/** Point `at` metres along a polyline. Writes to `out` and returns true at the end of the line. */
export function alongLine(line: number[], at: number, out: { x: number; z: number }): boolean {
  let left = at;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const d = dist(line[i], line[i + 1], line[i + 2], line[i + 3]);
    if (left < d) {
      const t = left / d;
      out.x = line[i] + (line[i + 2] - line[i]) * t; out.z = line[i + 1] + (line[i + 3] - line[i + 1]) * t;
      return false;
    }
    left -= d;
  }
  out.x = line[line.length - 2]; out.z = line[line.length - 1];
  return true;
}

export function lineLength(line: number[]): number {
  let sum = 0;
  for (let i = 0; i + 3 < line.length; i += 2) sum += dist(line[i], line[i + 1], line[i + 2], line[i + 3]);
  return sum;
}
