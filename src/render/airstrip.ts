/** Where aircraft stand and take off: a strip of asphalt on flat ground outside the mound, as near to the town's airfield as the land allows. */
import { dist } from '../sim/core/dmath.ts';
import { cellOf, inside, moundFoot, stepsOf } from '../sim/geometry.ts';
import { Ground, type Town, type World } from '../sim/types.ts';
import { landAt } from './ground.ts';

export interface Airstrip { x: number; z: number; /** Along the strip. */ dx: number; dz: number; /** Away from the town. */ ox: number; oz: number }
/** Half its length, its width, and how far the row of sheds behind it reaches out from its middle. */
export const STRIP = { half: 27, wide: 9, deep: 24 } as const;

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
  if (plot < 0) return null;
  let known = found.get(world);
  if (!known) found.set(world, known = new Map());
  const key = `${plot}|${stepsOf(t)}|${world.map.version}|${world.roads.length}|${t.worksites.map(s => s.id).join()}`, had = known.get(t.id);
  if (had?.key === key) return had.strip;
  const strip = search(world, t, ((plot + 0.5) / t.plots.length) * Math.PI * 2);
  known.set(t.id, { key, strip });
  return strip;
}

function search(world: World, t: Town, from: number): Airstrip | null {
  const map = world.map, near = world.roads.filter(r => dist(r.line[0], r.line[1], t.x, t.z) < 200 || dist(r.line[r.line.length - 2], r.line[r.line.length - 1], t.x, t.z) < 200);
  let best: Airstrip | null = null, least = Infinity;
  for (const out of [10, 18, 28]) {
    for (let i = 0; i < 24; i++) {
      const a = from + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 12), ox = Math.sin(a), oz = Math.cos(a), r = moundFoot(stepsOf(t)) + out, x = t.x + ox * r, z = t.z + oz * r, dx = oz, dz = -ox;
      let low = Infinity, high = -Infinity, good = true;
      for (let u = -1; u <= 1.001 && good; u += 0.2) for (const v of [-5, 0, 8, 16, 24]) {
        const px = x + dx * u * STRIP.half + ox * v, pz = z + dz * u * STRIP.half + oz * v;
        if (!inside(map, px, pz, 8) || map.ground[cellOf(map, px, pz)] === Ground.Forest || near.some(q => toLine(q.line, px, pz) < 6) || world.towns.some(o => o.worksites.some(s => dist(s.x, s.z, px, pz) < 13) || (o !== t && dist(o.x, o.z, px, pz) < moundFoot(stepsOf(o)) + 8))) { good = false; break; }
        const y = landAt(map, px, pz); low = Math.min(low, y); high = Math.max(high, y);
      }
      if (!good || low < map.waterLevel + 0.8 || high - low > 6) continue;
      const cost = (high - low) * 2 + i * 0.35 + out * 0.1;
      if (cost < least) { least = cost; best = { x, z, dx, dz, ox, oz }; }
    }
    if (best) break;
  }
  return best;
}

/** Where aircraft number `i` waits: between the strip and the sheds, with its nose to the strip. */
export const parked = (s: Airstrip, i: number): { x: number; z: number; turn: number } => {
  const along = (i % 6 - 2.5) * 9, off = STRIP.wide / 2 + 5 + Math.floor(i / 6) * 8;
  return { x: s.x + s.dx * along + s.ox * off, z: s.z + s.dz * along + s.oz * off, turn: Math.atan2(-s.ox, -s.oz) + 0.35 };
};
