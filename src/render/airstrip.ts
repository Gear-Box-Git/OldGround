/** Where aircraft stand and take off: a strip of asphalt on flat ground outside the mound, as near to the town's airfield as the land allows. */
import { dist } from '../sim/core/dmath.ts';
import { SITE } from '../sim/data/landmarks.ts';
import { cellOf, inside, moundFoot, stepsOf } from '../sim/geometry.ts';
import { aloft } from '../sim/systems/air.ts';
import { Ground, type Company, type Town, type World } from '../sim/types.ts';
import { landAt } from './ground.ts';

export interface Airstrip { x: number; z: number; /** Along the strip. */ dx: number; dz: number; /** Away from the town. */ ox: number; oz: number; /** Whether there is room for sheds behind it. */ sheds: boolean }
/** Half its length, its width, and how far the row of sheds behind it reaches out from its middle. */
export const STRIP = { half: 25, wide: 9, deep: 24 } as const;

const found = new WeakMap<World, Map<number, { key: string; strip: Airstrip | null }>>();

function toLine(line: readonly number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], l = dx * dx + dz * dz, t = l > 0 ? Math.min(1, Math.max(0, ((x - line[i]) * dx + (z - line[i + 1]) * dz) / l)) : 0;
    best = Math.min(best, dist(x, z, line[i] + dx * t, line[i + 1] + dz * t));
  }
  return best;
}

export function airstrip(world: World, t: Town): Airstrip | null {
  const plot = t.plots.findIndex(p => p?.kind === 'airfield' && p.progress >= 1);
  if (plot < 0 || (t.trek?.at ?? -1) >= 0) return null;
  let known = found.get(world);
  if (!known) found.set(world, known = new Map());
  const here = `${plot}|${stepsOf(t)}|${t.x},${t.z}|`, key = `${here}${world.map.version}|${world.roads.length}|${world.landmarks.map(l => l.id).join()}|${t.worksites.map(s => s.id).join()}`, had = known.get(t.id);
  if (had?.key === key) return had.strip;
  // Ground that is still free stays the runway, so a new road elsewhere never moves it under the aircraft.
  const slope = slopes(world, t), old = had?.strip, strip = old && had.key.startsWith(here) && slope(old.x, old.z, old.dx, old.dz, old.ox, old.oz, ROWS) < Infinity ? old : search(t, slope, ((plot + 0.5) / t.plots.length) * Math.PI * 2);
  known.set(t.id, { key, strip });
  return strip;
}

/** Lines along the strip that must be free, in metres outwards from its middle: the strip, and a row of aircraft on each side. */
const ROWS = [-10, -5, 0, 5, 11];
type Slope = (x: number, z: number, dx: number, dz: number, ox: number, oz: number, rows: readonly number[]) => number;

/** How much the ground under these rows rises and falls, or Infinity where something stands in the way. A few trees can be felled. */
function slopes(world: World, t: Town): Slope {
  const map = world.map, foot = moundFoot(stepsOf(t)), roads = world.roads.filter(r => toLine(r.line, t.x, t.z) < foot + 90);
  return (x, z, dx, dz, ox, oz, rows) => {
    let low = Infinity, high = -Infinity, wood = 0;
    for (const v of rows) for (let i = -5; i <= 5; i++) {
      const px = x + dx * i * STRIP.half * 0.2 + ox * v, pz = z + dz * i * STRIP.half * 0.2 + oz * v;
      if (!inside(map, px, pz, 8) || (map.ground[cellOf(map, px, pz)] === Ground.Forest && ++wood > rows.length * 1.5) || roads.some(r => toLine(r.line, px, pz) < 5) || world.landmarks.some(l => dist(l.x, l.z, px, pz) < SITE.radius + 3)) return Infinity;
      for (const o of world.towns) if (dist(o.x, o.z, px, pz) < moundFoot(stepsOf(o)) + 3 || o.worksites.some(s => dist(s.x, s.z, px, pz) < 11)) return Infinity;
      const y = landAt(map, px, pz); low = Math.min(low, y); high = Math.max(high, y);
    }
    return low < map.waterLevel + 0.8 || high - low > 7 ? Infinity : high - low;
  };
}

function search(t: Town, slope: Slope, from: number): Airstrip | null {
  const foot = moundFoot(stepsOf(t));
  let best: Airstrip | null = null, least = Infinity;
  for (const out of [10, 20, 32, 46]) {
    for (let i = 0; i < 24; i++) for (const lean of [0, 0.5, -0.5, 1.05, -1.05, Math.PI / 2]) {
      const a = from + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 12), r = foot + out, x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r, ox = Math.sin(a + lean), oz = Math.cos(a + lean);
      const rises = slope(x, z, oz, -ox, ox, oz, ROWS);
      const cost = rises * 1.5 + i * 0.35 + Math.abs(lean);
      if (cost < least) { least = cost; best = { x, z, dx: oz, dz: -ox, ox, oz, sheds: false }; }
    }
    if (best) break;
  }
  const b = best as Airstrip | null;
  return b && { ...b, sheds: slope(b.x, b.z, b.dx, b.dz, b.ox, b.oz, [16, 24]) < Infinity };
}

/** Where aircraft number `i` waits: six on each side of the strip, with their noses to it. The rest are in the sheds, out of sight, so there is no place for them. */
export const parked = (s: Airstrip, i: number): { x: number; z: number; turn: number } | null => {
  if (i >= 12) return null;
  const side = i < 6 ? 1 : -1, along = (i % 6 - 2.5) * 8.3, off = side * (STRIP.wide / 2 + 5);
  return { x: s.x + s.dx * along + s.ox * off, z: s.z + s.dz * along + s.oz * off, turn: Math.atan2(-s.ox * side, -s.oz * side) + 0.35 };
};

/** Where a company is drawn. Aircraft at rest stand on their strip and not in the middle of the town. */
export function standsAt(world: World, c: Company): { x: number; z: number } {
  if (c.kind !== 'planes' || aloft(c)) return c;
  const home = world.towns.find(t => t.id === c.homeId), strip = home && airstrip(world, home);
  if (!strip) return c;
  const first = world.companies.filter(o => o.kind === 'planes' && o.homeId === c.homeId && o.id < c.id).reduce((n, o) => n + o.maxMen, 0);
  return parked(strip, first + Math.floor(c.men / 2)) ?? c;
}
