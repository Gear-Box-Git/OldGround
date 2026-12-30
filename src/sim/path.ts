/**
 * Finding a way across the land. Everything that travels asks here.
 *
 * The land is a grid of times: how long each cell takes to cross, against open
 * grass, and 0 where nobody can go. A lone traveller searches forward (A*). A
 * group going to one place shares one search spreading back from the goal, and
 * each company reads its own way out of it.
 *
 * Everything kept here is a pure function of the world, and the work reported
 * is what a fresh search would have cost, so a loaded save does the same.
 */
import { clamp, dcos, dsin, len, TAU } from './core/dmath.ts';
import { SITE } from './data/landmarks.ts';
import { MARCH } from './data/march.ts';
import { allied, CELL, cellOf, cellX, cellZ, inside, TOWN_RADIUS, WALL_RADIUS } from './geometry.ts';
import { sectionFacing } from './systems/siege.ts';
import { gatesOpen } from './town.ts';
import { unitAt } from './data/units.ts';
import type { SimContext } from './systems/system.ts';
import { watersOf } from './water.ts';
import { Ground, type MapState, type Town, type UnitKind, type World } from './types.ts';

/** Attackers of a shut town stop here, and everyone else goes round, a little wider so that nobody grazes it. */
const FOOT_OF_WALL = TOWN_RADIUS + 5;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], FAR = [1, 1, 1, 1, 1.41421, 1.41421, 1.41421, 1.41421];

/** The land as one kind of traveller of one player meets it. */
export interface Grid {
  /** Time to cross each cell. */
  cost: Float32Array;
  /** 1 on a road that speeds this player up, 2 on rails, or null when there is none. */
  road: Uint8Array | null;
  /** Some of it is rails. */
  rail: boolean;
  fields: Map<number, Field>;
  /** Parts of the land with no way between them, as far as anyone has asked: which part each cell is in, from 1, and how many cells each has. */
  parts: { of: Uint16Array; sizes: number[] } | null;
  /** The same for two grids only if they are the same land for the same traveller. */
  key: string;
  /** Last tick anyone asked for it. */
  used: number;
}
interface Land {
  map: MapState; version: number;
  foot: Float32Array; riders: Float32Array;
  /** Where boats can go. */
  sea: Float32Array;
  /** Cells to the nearest place nobody can go, up to 9. */
  room: Uint8Array;
  grids: Map<string, Grid>; fields: number;
  /** Cells that a town's wall closes, by where the town is and how its walls stand. */
  walls: Map<string, Int32Array>;
  g: Float32Array; from: Int32Array; stamp: Int32Array; run: number;
}

const slopeAt = (h: ArrayLike<number>, i: number, w: number): number => Math.max(Math.abs(h[i] - h[i + w + 1]), Math.abs(h[i + 1] - h[i + w])) / CELL;

function landOf(world: World, ctx: SimContext): Land {
  const map = world.map, n = map.size;
  let s = ctx.cache.path as Land | undefined;
  if (!s || s.map !== map) {
    const f = (): Float32Array => new Float32Array(n * n);
    s = { map, version: -1, foot: f(), riders: f(), sea: f(), room: new Uint8Array(n * n), grids: new Map(), fields: 0, walls: new Map(), g: f(), from: new Int32Array(n * n), stamp: new Int32Array(n * n), run: 0 };
    ctx.cache.path = s;
  }
  if (s.version !== map.version) {
    const h = map.height, w = n + 1, { foot, riders, room } = s;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const c = z * n + x, i = z * w + x, ground = MARCH.ground[map.ground[c] as Ground];
      const slope = slopeAt(h, i, w), open = ground > 0 && slope <= MARCH.cliff;
      foot[c] = open ? ground + slope : 0;
      riders[c] = open ? ground + slope + Math.max(0, slope - MARCH.steepFrom / 2) * 4 : 0;
    }
    // Nobody walks through a landmark. The map's version goes up when one is begun or falls.
    for (const l of world.landmarks) for (let z = Math.floor((l.z - SITE.radius) / CELL); z <= (l.z + SITE.radius) / CELL; z++) for (let x = Math.floor((l.x - SITE.radius) / CELL); x <= (l.x + SITE.radius) / CELL; x++)
      if (x >= 0 && z >= 0 && x < n && z < n && len((x + 0.5) * CELL - l.x, (z + 0.5) * CELL - l.z) < SITE.radius) foot[z * n + x] = riders[z * n + x] = 0;
    for (let c = 0; c < n * n; c++) { const x = c % n; room[c] = foot[c] === 0 ? 0 : x === 0 || c < n ? 1 : 1 + Math.min(8, room[c - 1], room[c - n], room[c - n - 1], x < n - 1 ? room[c - n + 1] : 0); }
    for (let c = n * n - 1; c >= 0; c--) { const x = c % n; if (room[c] > 0) room[c] = Math.min(room[c], x === n - 1 || c >= n * (n - 1) ? 1 : 1 + Math.min(room[c + 1], room[c + n], room[c + n + 1], x > 0 ? room[c + n - 1] : 0)); }
    s.sea = watersOf(map).cost; s.version = map.version; s.grids.clear(); s.fields = 0;
  }
  return s;
}

/** Whether a kind of company can be here at all: boats on water, the others on land. */
export function canStand(world: World, ctx: SimContext, x: number, z: number, kind: UnitKind = 'spears'): boolean {
  const land = landOf(world, ctx);
  return (sails(kind) ? land.sea : land.foot)[cellOf(world.map, x, z)] > 0;
}
const sails = (kind: UnitKind): boolean => unitAt(kind, 0).moves === 'water';

/** Metres of open ground around a point, up to 36. */
export const roomAt = (world: World, ctx: SimContext, x: number, z: number): number => landOf(world, ctx).room[cellOf(world.map, x, z)] * CELL;

/** Nearest open cell to `cell`, at most `most` cells away, or -1. */
function nearestOpen(map: MapState, cost: Float32Array, cell: number, most: number): number {
  if (cost[cell] > 0) return cell;
  const n = map.size, cx = cell % n, cz = Math.floor(cell / n);
  for (let r = 1; r <= most; r++) {
    let best = -1, bd = Infinity;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += dz === -r || dz === r ? 1 : r * 2) {
      const X = cx + dx, Z = cz + dz;
      if (X < 1 || Z < 1 || X >= n - 1 || Z >= n - 1 || cost[Z * n + X] === 0) continue;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = Z * n + X; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** The nearest place to (x, z) where a company can stand, inside the map. */
export function nearestStand(world: World, ctx: SimContext, x: number, z: number): { x: number; z: number } {
  const map = world.map, w = map.size * CELL;
  x = clamp(x, 6, w - 6); z = clamp(z, 6, w - 6);
  const c = cellOf(map, x, z), at = nearestOpen(map, landOf(world, ctx).foot, c, map.size);
  return at === c || at < 0 ? { x, z } : { x: cellX(map, at), z: cellZ(map, at) };
}

// ---------------------------------------------------------------- one player's view of the land

/** Shut to this player: an enemy town whose walls all stand. */
const shutTo = (world: World, t: Town, player: number): boolean => !gatesOpen(world, t) && !allied(world, t.owner, player);

/** The wall ring is built of this many straight parts. Part 0 faces south, and they count towards the east. */
export const WALL_PARTS = 24;
const PARTS: readonly (readonly [number, number])[] = Array.from({ length: WALL_PARTS }, (_, i) => [dsin((i / WALL_PARTS) * TAU), dcos((i / WALL_PARTS) * TAU)]);

/** Parts of a town's wall ring that have a gate: one due south, and one wherever a road comes in. Where rock bars all of these, one more opens at the nearest place with a way out. The picture and the rules share this. */
export function gates(world: World, t: Town): number[] {
  const parts = [0];
  for (const r of world.roads) {
    if (r.way === 'sea') continue;
    if (r.a !== t.id && r.b !== t.id) continue;
    const l = r.line, n = l.length / 2;
    // The first point of the road beyond the wall, seen from this town, or its far end.
    for (let i = 0; i < n; i++) {
      const j = r.a === t.id ? i : n - 1 - i, dx = l[j * 2] - t.x, dz = l[j * 2 + 1] - t.z;
      if (len(dx, dz) < WALL_RADIUS && i < n - 1) continue;
      let g = 0;
      for (let k = 1; k < WALL_PARTS; k++) if (dx * PARTS[k][0] + dz * PARTS[k][1] > dx * PARTS[g][0] + dz * PARTS[g][1] + 1e-9) g = k;
      if (parts.every(p => apart(p, g) > 1)) parts.push(g);
      break;
    }
  }
  if (!parts.some(p => wayOut(world.map, t, p))) for (let k = 1; k <= WALL_PARTS / 2; k++) {
    const g = [k, WALL_PARTS - k].find(g => wayOut(world.map, t, g));
    if (g === undefined) continue;
    if (parts.every(p => apart(p, g) > 1)) parts.push(g); else parts[parts.findIndex(p => apart(p, g) <= 1)] = g;
    break;
  }
  return parts;
}
const apart = (a: number, b: number): number => Math.min(Math.abs(a - b), WALL_PARTS - Math.abs(a - b));

/** Whether people can walk straight out of a town through one part of its wall ring, and a little way on. */
function wayOut(map: MapState, t: Town, part: number): boolean {
  const n = map.size, w = n + 1, [dx, dz] = PARTS[part];
  for (let d = WALL_RADIUS - 7; d <= WALL_RADIUS + 15; d += 2) for (const side of [-2, 0, 2]) {
    const x = t.x + dx * d + dz * side, z = t.z + dz * d - dx * side;
    if (!inside(map, x, z)) return false;
    const c = cellOf(map, x, z), cx = c % n;
    if (MARCH.ground[map.ground[c] as Ground] <= 0 || slopeAt(map.height, ((c - cx) / n) * w + cx, w) > MARCH.cliff) return false;
  }
  return true;
}

/** How one town's walls stand to one player. `ways` are the gates that let them through. */
interface Wall { t: Town; how: 'shut' | 'ring'; ways: number[] }

/** Roads that speed a player up: their own and their friends', once the owner's capital has reached the Road Age. */
const fastRoads = (world: World, player: number): World['roads'] => world.roads.filter(r => r.way !== 'sea' && allied(world, r.owner, player) && world.towns.some(t => t.owner === r.owner && t.capital && t.age >= 2));

/**
 * Answers for one tick. It remembers which walls and roads matter to whom, so make
 * a new one each time the world may have changed.
 */
export class Finder {
  private readonly world: World;
  private readonly land: Land;
  private readonly ways = new Map<number, number[]>();
  private readonly keys = new Map<string, { shut: Town[]; walls: Wall[]; key: string; roads: World['roads'] }>();

  constructor(world: World, ctx: SimContext) { this.world = world; this.land = landOf(world, ctx); }

  private gatesOf(t: Town): number[] {
    let g = this.ways.get(t.id);
    if (!g) this.ways.set(t.id, g = gates(this.world, t));
    return g;
  }

  /**
   * `x, z` is where they are going: a shut enemy town is no obstacle to those who are going into it.
   * A `survey` for a road counts no road as fast and no friendly wall as closed: a new road makes its own gate.
   */
  grid(player: number, kind: UnitKind, x: number, z: number, survey = false): Grid {
    if (sails(kind)) return this.water(false);
    const { world, land } = this, horse = kind === 'riders', id = `${player}${horse ? 'r' : 'f'}${survey ? 's' : ''}`;
    let k = this.keys.get(id);
    if (!k) {
      const shut = world.towns.filter(t => shutTo(world, t, player)), fast = survey ? [] : fastRoads(world, player), walls: Wall[] = [];
      for (const t of world.towns) {
        if (!t.walls.length) continue;
        const friend = allied(world, t.owner, player);
        if (shut.includes(t)) walls.push({ t, how: 'shut', ways: [] });
        // Enemies get in where a section has fallen. Gates are for friends, and for everyone during a Turning.
        else if (!(friend && survey)) walls.push({ t, how: 'ring', ways: friend || t.turning ? this.gatesOf(t) : [] });
      }
      const key = walls.map(w => `${w.t.id}${w.how === 'shut' ? 's' : `${w.t.walls.map(h => (h > 0 ? 1 : 0)).join('')}g${w.ways.join('.')}`}`).join();
      this.keys.set(id, k = { shut, walls, roads: fast, key: `${horse ? 'r' : 'f'}|${key}|${fast.map(r => (r.way === 'rail' ? `${r.id}t` : r.id)).join()}` });
    }
    const into = k.shut.find(t => len(x - t.x, z - t.z) < FOOT_OF_WALL), key = into ? `${k.key}|${into.id}` : k.key;
    let g = land.grids.get(key);
    if (!g) {
      // Make room, but never throw out what this tick or the last one needed.
      if (land.grids.size >= 64) for (const [name, old] of land.grids) if (old.used < world.tick - 1) { land.fields -= old.fields.size; land.grids.delete(name); }
      land.grids.set(key, g = this.build(key, horse ? land.riders : land.foot, k.walls, into, k.roads));
    }
    g.used = world.tick;
    return g;
  }

  /** The water, with no walls and no roads in it. With `carried`, goods go by land as well, but would rather go by boat. */
  water(carried: boolean): Grid {
    const { land } = this, key = carried ? 'carried' : 'water';
    let g = land.grids.get(key);
    if (!g) {
      const cost = land.sea.slice();
      if (carried) for (let c = 0; c < cost.length; c++) cost[c] = land.sea[c] > 0 ? land.sea[c] : land.foot[c] * 2;
      land.grids.set(key, g = { cost, road: null, rail: false, fields: new Map(), parts: null, key, used: 0 });
    }
    g.used = this.world.tick;
    return g;
  }

  private build(key: string, base: Float32Array, walls: Wall[], into: Town | undefined, roads: World['roads']): Grid {
    const { world } = this, map = world.map, n = map.size, cost = base.slice(), road = roads.length ? new Uint8Array(n * n) : null;
    for (const r of roads) for (let i = 0; i + 3 < r.line.length; i += 2) {
      const dx = r.line[i + 2] - r.line[i], dz = r.line[i + 3] - r.line[i + 1], steps = Math.ceil(len(dx, dz) / 2);
      for (let s = 0; s <= steps; s++) { const c = cellOf(map, r.line[i] + (dx * s) / (steps || 1), r.line[i + 1] + (dz * s) / (steps || 1)); const rail = r.way === 'rail'; if (base[c] > 0 && (rail || road![c] !== 2)) { road![c] = rail ? 2 : 1; cost[c] = base[c] / (rail ? MARCH.railSpeed : MARCH.roadSpeed); } }
    }
    // Whoever only passes by keeps out of reach of the stones and guns of a shut enemy town, where there is another way.
    const reach = WALL_RADIUS + MARCH.berth;
    for (const { t, how } of walls) if (how === 'shut' && t !== into) for (let z = Math.max(0, Math.floor((t.z - reach) / CELL)); z <= Math.min(n - 1, (t.z + reach) / CELL); z++) for (let x = Math.max(0, Math.floor((t.x - reach) / CELL)); x <= Math.min(n - 1, (t.x + reach) / CELL); x++)
      if (len((x + 0.5) * CELL - t.x, (z + 0.5) * CELL - t.z) < reach) cost[z * n + x] *= MARCH.shun;
    for (const w of walls) if (w.t !== into) for (const c of this.closed(w)) cost[c] = 0;
    return { cost, road, rail: roads.some(r => r.way === 'rail'), fields: new Map(), parts: null, key, used: world.tick };
  }

  /** The cells that one town's wall closes. Working them out is most of the cost of a grid, and few walls change at a time. */
  private closed({ t, how, ways }: Wall): Int32Array {
    const { land } = this, shut = how === 'shut', key = `${t.x},${t.z},${shut ? 's' : `${t.walls.map(h => (h > 0 ? 1 : 0)).join('')}g${ways.join('.')}`}`, had = land.walls.get(key);
    if (had) return had;
    const n = land.map.size, cells: number[] = [], out = shut || !ways.length ? FOOT_OF_WALL + CELL * 0.7 : WALL_RADIUS + 3;
    for (let z = Math.max(0, Math.floor((t.z - out) / CELL)); z <= Math.min(n - 1, (t.z + out) / CELL); z++) for (let x = Math.max(0, Math.floor((t.x - out) / CELL)); x <= Math.min(n - 1, (t.x + out) / CELL); x++) {
      const wx = (x + 0.5) * CELL, wz = (z + 0.5) * CELL, dx = wx - t.x, dz = wz - t.z, d = len(dx, dz);
      if (d >= out || (!shut && (d < WALL_RADIUS - 2.9 || t.walls[sectionFacing(t, wx, wz)] <= 0 || ways.some(g => dx * PARTS[g][0] + dz * PARTS[g][1] > 0 && Math.abs(dx * PARTS[g][1] - dz * PARTS[g][0]) < 4.5)))) continue;
      cells.push(z * n + x);
    }
    if (land.walls.size >= 512) land.walls.clear();
    const made = Int32Array.from(cells);
    land.walls.set(key, made);
    return made;
  }

  /** The enemy town with shut gates that a point lies in, if any. */
  shutAt(player: number, x: number, z: number): Town | undefined {
    return this.world.towns.find(t => len(x - t.x, z - t.z) < FOOT_OF_WALL && shutTo(this.world, t, player));
  }

  /** Time to walk a straight line, or Infinity when something is in the way. */
  line(grid: Grid, ax: number, az: number, bx: number, bz: number): number {
    return lineCost(this.world.map.size, grid.cost, ax, az, bx, bz);
  }

  /** Whether there is a way at all. Far quicker than finding it. */
  joined(grid: Grid, ax: number, az: number, bx: number, bz: number): boolean {
    const map = this.world.map, start = nearestOpen(map, grid.cost, cellOf(map, ax, az), 12), goal = nearestOpen(map, grid.cost, cellOf(map, bx, bz), 12);
    return start >= 0 && goal >= 0 && partOf(grid, map.size, start) === grid.parts!.of[goal];
  }

  /** The way for one traveller, searched for alone. `work` counts the cells looked at. */
  alone(grid: Grid, ax: number, az: number, bx: number, bz: number): { path: number[] | null; work: number } {
    const map = this.world.map, start = nearestOpen(map, grid.cost, cellOf(map, ax, az), 12), goal = nearestOpen(map, grid.cost, cellOf(map, bx, bz), 12);
    if (start < 0 || goal < 0) return { path: null, work: 1 };
    const { cells, work } = search(this.land, map.size, grid, start, goal);
    return { path: cells && this.pull(grid, ax, az, cells, bx, bz), work };
  }

  /** The same out of a search shared by everyone going to (gx, gz). The path ends at (bx, bz), a company's own place there. */
  shared(grid: Grid, ax: number, az: number, gx: number, gz: number, bx: number, bz: number): { path: number[] | null; work: number } {
    const map = this.world.map, start = nearestOpen(map, grid.cost, cellOf(map, ax, az), 12), goal = nearestOpen(map, grid.cost, cellOf(map, gx, gz), 12);
    if (start < 0 || goal < 0) return { path: null, work: 1 };
    let f = grid.fields.get(goal);
    if (!f) {
      if (this.land.fields >= 72) { for (const g of this.land.grids.values()) g.fields.clear(); this.land.fields = 0; }
      grid.fields.set(goal, f = new Field(map.size, grid.cost, goal)); this.land.fields++;
    }
    const work = f.settle(start);
    if (f.order[start] === 0) return { path: null, work };
    const cells = [start];
    for (let c = start; c !== goal;) cells.push(c = f.next(c));
    return { path: this.pull(grid, ax, az, cells, bx, bz), work };
  }

  /** Pulls a way through cells tight: keep a corner only where cutting it would take longer. */
  private pull(grid: Grid, ax: number, az: number, cells: number[], bx: number, bz: number): number[] {
    const map = this.world.map, n = map.size, { cost } = grid, out: number[] = [];
    let px = ax, pz = az, lx = cellX(map, cells[0]), lz = cellZ(map, cells[0]), spent = len(lx - ax, lz - az) * (cost[cells[0]] || 1);
    if (cost[cellOf(map, ax, az)] === 0) { out.push(lx, lz); px = lx; pz = lz; spent = 0; }
    for (let i = 1; i < cells.length; i++) {
      const x = cellX(map, cells[i]), z = cellZ(map, cells[i]), leg = len(x - lx, z - lz) * (cost[cells[i - 1]] + cost[cells[i]]) / 2;
      if (lineCost(n, cost, px, pz, x, z) <= (spent + leg) * 1.02 + 0.5) spent += leg;
      else { out.push(lx, lz); px = lx; pz = lz; spent = leg; }
      lx = x; lz = z;
    }
    // From the first corner that sees the end, go straight there.
    for (let i = 0; i <= out.length; i += 2) {
      const x = i ? out[i - 2] : ax, z = i ? out[i - 1] : az, gap = len(bx - x, bz - z);
      if (gap < 90 && lineCost(n, cost, x, z, bx, bz) <= gap * 1.25) { out.length = i; out.push(bx, bz); return out; }
    }
    if (lineCost(n, cost, px, pz, bx, bz) === Infinity) out.push(lx, lz);
    out.push(bx, bz);
    return out;
  }
}

/**
 * A way for a road or a cart: x0, z0, x1, z1, ... after the starting point, or null when there is no way.
 * It takes no notice of friendly walls, because a gate stands wherever a road comes in.
 */
export function findPath(world: World, ctx: SimContext, ax: number, az: number, bx: number, bz: number, player: number): number[] | null {
  if (!inside(world.map, bx, bz) || !canStand(world, ctx, bx, bz)) return null;
  const f = new Finder(world, ctx);
  return f.alone(f.grid(player, 'spears', bx, bz, true), ax, az, bx, bz).path;
}

/** Whether `findPath` would find one. */
export function hasPath(world: World, ctx: SimContext, ax: number, az: number, bx: number, bz: number, player: number): boolean {
  if (!inside(world.map, bx, bz) || !canStand(world, ctx, bx, bz)) return false;
  const f = new Finder(world, ctx);
  return f.joined(f.grid(player, 'spears', bx, bz, true), ax, az, bx, bz);
}

/** The same by water, between two points on it. With `carried` it may start and go on over land. */
export function findWater(world: World, ctx: SimContext, ax: number, az: number, bx: number, bz: number, carried = false): number[] | null {
  const f = new Finder(world, ctx);
  return f.alone(f.water(carried), ax, az, bx, bz).path;
}

// ---------------------------------------------------------------- searching

/** Binary heap ordered by key, then by cell, so ties break the same way everywhere. */
class Heap {
  cells = new Int32Array(256);
  keys = new Float64Array(256);
  size = 0;
  push(c: number, k: number): void {
    if (this.size === this.cells.length) {
      const { cells, keys } = this;
      this.cells = new Int32Array(this.size * 2); this.cells.set(cells);
      this.keys = new Float64Array(this.size * 2); this.keys.set(keys);
    }
    const { cells, keys } = this;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] < k || (keys[p] === k && cells[p] <= c)) break;
      cells[i] = cells[p]; keys[i] = keys[p]; i = p;
    }
    cells[i] = c; keys[i] = k;
  }
  /** Drops the first. Read `cells[0]` and `keys[0]` before. */
  pop(): void {
    const { cells, keys } = this, n = --this.size, c = cells[n], k = keys[n];
    let i = 0;
    for (;;) {
      let m = i * 2 + 1;
      if (m >= n) break;
      if (m + 1 < n && (keys[m + 1] < keys[m] || (keys[m + 1] === keys[m] && cells[m + 1] < cells[m]))) m++;
      if (k < keys[m] || (k === keys[m] && c <= cells[m])) break;
      cells[i] = cells[m]; keys[i] = keys[m]; i = m;
    }
    cells[i] = c; keys[i] = k;
  }
}

/**
 * Spreads back from a goal. It stops as soon as the cell asked for is settled and
 * goes on from there next time. A settled cell never changes, so where it paused
 * makes no difference to the answer.
 *
 * Cells are settled in order of time, then of cell. They wait in a ring of buckets,
 * each covering less time than any step takes, so nothing is added to a bucket once
 * it is open: it is sorted once and read through. That is quicker than a heap.
 */
class Field {
  /** Place in the order in which cells were settled, from 1, or 0. */
  readonly order: Int32Array;
  /** Which of the eight neighbours leads to the goal. A byte each, because many fields are kept. */
  private readonly way: Uint8Array;
  private readonly dist: Float32Array;
  private readonly n: number;
  private readonly cost: Float32Array;
  /** Buckets to one unit of time. */
  private readonly per: number;
  private readonly ring: number[][];
  /** The open bucket, how far it has been read, and how many cells wait in all. */
  private open = -1;
  private read = 0;
  private waiting = 0;
  private count = 0;

  constructor(n: number, cost: Float32Array, goal: number) {
    this.n = n; this.cost = cost;
    this.way = new Uint8Array(n * n); this.order = new Int32Array(n * n); this.dist = new Float32Array(n * n).fill(Infinity);
    let least = Infinity, most = 0;
    for (let c = 0; c < cost.length; c++) { const v = cost[c]; if (v > 0) { if (v < least) least = v; if (v > most) most = v; } }
    this.per = 2 / least;
    this.ring = Array.from({ length: Math.ceil(most * FAR[7] * this.per) + 3 }, () => []);
    this.dist[goal] = 0; this.put(goal, 0);
  }

  private put(c: number, k: number): void { this.ring[Math.floor(k * this.per) % this.ring.length].push(c); this.waiting++; }

  /** Opens the next bucket that has anything in it. */
  private turn(): number[] {
    const { ring, dist } = this;
    if (this.open >= 0) ring[this.open % ring.length].length = 0;
    this.read = 0;
    let b: number[];
    do b = ring[++this.open % ring.length]; while (b.length === 0);
    for (let i = 1; i < b.length; i++) {
      const c = b[i], k = dist[c];
      let j = i - 1;
      for (; j >= 0 && (dist[b[j]] > k || (dist[b[j]] === k && b[j] > c)); j--) b[j + 1] = b[j];
      b[j + 1] = c;
    }
    return b;
  }

  /** The next cell on the way to the goal. */
  next(c: number): number { const w = this.way[c]; return c - DZ[w] * this.n - DX[w]; }

  /** Returns how many cells a fresh search would have settled to reach `cell`. */
  settle(cell: number): number {
    const { n, cost, way, order, dist, ring } = this;
    let b = this.open < 0 ? [] : ring[this.open % ring.length];
    while (order[cell] === 0 && this.waiting > 0) {
      if (this.read >= b.length) b = this.turn();
      const c = b[this.read++]; this.waiting--;
      if (order[c] > 0) continue;
      order[c] = ++this.count;
      const step = cost[c], g = dist[c], open = openRound(cost, n, c, c % n);
      for (let i = 0; i < 8; i++) {
        if ((open & (1 << i)) === 0) continue;
        const d = c + DZ[i] * n + DX[i];
        if (order[d] > 0) continue;
        const v = g + (step + cost[d]) * 0.5 * FAR[i];
        if (v < dist[d]) { dist[d] = v; way[d] = i; this.put(d, dist[d]); }
      }
    }
    return order[cell] || this.count;
  }
}

/** Which of the eight neighbours of a cell can be stepped to, a bit each. Nobody cuts the corner of a closed cell. */
function openRound(cost: Float32Array, n: number, c: number, x: number): number {
  const e = x + 1 < n && cost[c + 1] !== 0, w = x > 0 && cost[c - 1] !== 0, s = c + n < n * n && cost[c + n] !== 0, o = c >= n && cost[c - n] !== 0;
  return (e ? 1 : 0) | (w ? 2 : 0) | (s ? 4 : 0) | (o ? 8 : 0)
    | (e && s && cost[c + n + 1] !== 0 ? 16 : 0) | (e && o && cost[c - n + 1] !== 0 ? 32 : 0) | (w && s && cost[c + n - 1] !== 0 ? 64 : 0) | (w && o && cost[c - n - 1] !== 0 ? 128 : 0);
}

const heap = new Heap();

function search(land: Land, n: number, grid: Grid, start: number, goal: number): { cells: number[] | null; work: number } {
  // A search that finds no way goes through all the land it can reach. It need not do so twice.
  const cut = grid.parts?.of[start];
  if (cut && grid.parts!.of[goal] !== cut) return { cells: null, work: grid.parts!.sizes[cut] };
  const { g, from, stamp } = land, { cost } = grid, run = ++land.run, least = grid.rail ? 1 / MARCH.railSpeed : grid.road ? 1 / MARCH.roadSpeed : 1;
  const gx = goal % n, gz = Math.floor(goal / n);
  const guess = (x: number, z: number): number => {
    const dx = Math.abs(x - gx), dz = Math.abs(z - gz);
    return (dx > dz ? dx + dz * 0.41421 : dz + dx * 0.41421) * least;
  };
  heap.size = 0;
  stamp[start] = run; g[start] = 0; from[start] = -1; heap.push(start, guess(start % n, Math.floor(start / n)));
  let work = 0;
  while (heap.size) {
    const c = heap.cells[0], k = heap.keys[0], x = c % n, z = (c - x) / n; heap.pop();
    if (c === goal) {
      const cells: number[] = [];
      for (let d = goal; d >= 0; d = from[d]) cells.push(d);
      return { cells: cells.reverse(), work };
    }
    if (k > g[c] + guess(x, z) + 1e-3) continue;
    work++;
    const open = openRound(cost, n, c, x);
    for (let i = 0; i < 8; i++) {
      if ((open & (1 << i)) === 0) continue;
      const d = c + DZ[i] * n + DX[i], v = g[c] + (cost[c] + cost[d]) * 0.5 * FAR[i];
      if (stamp[d] !== run || v < g[d] - 1e-6) { stamp[d] = run; g[d] = v; from[d] = c; heap.push(d, v + guess(x + DX[i], z + DZ[i])); }
    }
  }
  // The size of the part, not the work done, so that it is the same whether this search ran or was remembered.
  const part = partOf(grid, n, start);
  return { cells: null, work: grid.parts!.sizes[part] };
}

/** The part of the land that an open cell is in. Corners are never cut, so the four nearest neighbours are enough. */
function partOf(grid: Grid, n: number, cell: number): number {
  const { of, sizes } = grid.parts ??= { of: new Uint16Array(n * n), sizes: [0] }, { cost } = grid;
  if (of[cell]) return of[cell];
  const part = sizes.length, found = [cell];
  of[cell] = part;
  const add = (c: number): void => { if (cost[c] > 0 && of[c] === 0) { of[c] = part; found.push(c); } };
  for (let i = 0; i < found.length; i++) {
    const c = found[i], x = c % n;
    if (x > 0) add(c - 1); if (x + 1 < n) add(c + 1); if (c >= n) add(c - n); if (c + n < n * n) add(c + n);
  }
  sizes.push(found.length);
  return part;
}

function lineCost(n: number, cost: Float32Array, ax: number, az: number, bx: number, bz: number): number {
  const length = len(bx - ax, bz - az), steps = Math.max(1, Math.ceil(length / (CELL * 0.45))), sx = (bx - ax) / steps / CELL, sz = (bz - az) / steps / CELL;
  let x = ax / CELL + sx / 2, z = az / CELL + sz / 2, sum = 0;
  for (let i = 0; i < steps; i++, x += sx, z += sz) {
    const cx = Math.floor(x), cz = Math.floor(z);
    const c = cx < 0 || cz < 0 || cx >= n || cz >= n ? 0 : cost[cz * n + cx];
    if (c === 0) return Infinity;
    sum += c;
  }
  return (sum / steps) * length;
}
