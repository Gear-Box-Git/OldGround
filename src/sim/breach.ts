/**
 * Which sections of a town's wall anybody could walk in by. A town above a river or a
 * cliff has some that lead nowhere. When one of those falls the town is no more open
 * than before: guns go on to another, and nobody waits below for a way that is not there.
 */
import { SITE } from './data/landmarks.ts';
import { MARCH } from './data/march.ts';
import { CELL, cellOf, cellX, cellZ, TOWN_RADIUS, WALL_RADIUS, WALL_SECTIONS } from './geometry.ts';
import { len } from './core/dmath.ts';
import { sectionFacing } from './systems/siege.ts';
import type { Ground, MapState, Town, World } from './types.ts';

/** Follows from the map alone, so it need not be saved. */
interface Known { version: number; ways: Map<string, boolean>; /** Of each cell looked at so far: 1 when people can stand there, 2 when not. */ open: Uint8Array; /** The last walk that came by each cell. */ seen: Int32Array; walks: number }
const known = new WeakMap<MapState, Known>();
/** A piece of land with this share of the map's cells is no ledge below a wall. */
const LEDGE = 1 / 8;

/** Whether there is a way from the land at large through one section into the town, once it has fallen. */
export function leadsIn(world: World, t: Town, section: number): boolean {
  const { map } = world;
  let had = known.get(map);
  if (!had) known.set(map, had = { version: map.version, ways: new Map(), open: new Uint8Array(map.size * map.size), seen: new Int32Array(map.size * map.size), walks: 0 });
  else if (had.version !== map.version) { had.version = map.version; had.ways.clear(); had.open.fill(0); }
  const key = `${t.x},${t.z},`, one = (s: number): boolean => {
    let way = had.ways.get(key + s);
    if (way === undefined) had.ways.set(key + s, way = walk(world, t, s, had));
    return way;
  };
  if (one(section)) return true;
  // Where none leads anywhere, all have to count, or the town could never fall.
  for (let s = 0; s < WALL_SECTIONS; s++) if (one(s)) return false;
  return true;
}

function walk(world: World, t: Town, section: number, had: Known): boolean {
  const { map } = world, n = map.size, w = n + 1, h = map.height, most = n * n * LEDGE, { seen } = had, run = ++had.walks, out = TOWN_RADIUS + 5 + CELL * 0.7;
  const sites = world.landmarks, stands = (c: number): boolean => {
    const x = c % n, i = ((c - x) / n) * w + x;
    if (MARCH.ground[map.ground[c] as Ground] <= 0 || Math.max(Math.abs(h[i] - h[i + w + 1]), Math.abs(h[i + 1] - h[i + w])) / CELL > MARCH.cliff) return false;
    return !sites.some(l => len(cellX(map, c) - l.x, cellZ(map, c) - l.z) < SITE.radius);
  };
  const open = (c: number): boolean => {
    if ((had.open[c] ||= stands(c) ? 1 : 2) === 2) return false;
    const px = cellX(map, c), pz = cellZ(map, c), dx = px - t.x, dz = pz - t.z;
    if (dx > out || dx < -out || dz > out || dz < -out) return true;
    const d = len(dx, dz);
    return d >= out || d < WALL_RADIUS - 2.9 || sectionFacing(t, px, pz) === section;
  };
  const found = [cellOf(map, t.x, t.z)];
  seen[found[0]] = run;
  const add = (c: number): void => { if (seen[c] !== run) { seen[c] = run; if (open(c)) found.push(c); } };
  for (let i = 0; i < found.length && found.length < most; i++) {
    const c = found[i], x = c % n;
    if (x > 0) add(c - 1); if (x + 1 < n) add(c + 1); if (c >= n) add(c - n); if (c + n < n * n) add(c + n);
  }
  return found.length >= most;
}
