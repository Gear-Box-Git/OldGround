/**
 * What each player sees, and the land they own because their towns see it.
 * Rays run out from each viewer; a cell is seen when nothing nearer rises above
 * the line to it, so hills cast blind spots.
 */
import { BALANCE } from '../data/balance.ts';
import { CELL, cellOf, heightAt, moundFoot, sharesSight, townEyeHeight } from '../geometry.ts';
import { Ground, type MapState, type World } from '../types.ts';
import { every, type System } from './system.ts';

const S = BALANCE.sight;

/**
 * Calls `see(cell, distance)` for each cell in view. A cell may be reported more than once.
 * Ground nearer than `clearTo` is always seen and blocks nothing: a town knows its own mound.
 */
export function castSight(map: MapState, x: number, z: number, eye: number, range: number, see: (cell: number, d: number) => void, clearTo = 0): void {
  const n = map.size, r = Math.ceil(range / CELL), ox = Math.floor(x / CELL), oz = Math.floor(z / CELL), w = n + 1, h = map.height;
  if (ox < 0 || oz < 0 || ox >= n || oz >= n) return;
  see(oz * n + ox, 0);
  const ray = (tx: number, tz: number): void => {
    let top = -Infinity;
    const steps = Math.max(Math.abs(tx), Math.abs(tz)), len = Math.sqrt(tx * tx + tz * tz) / steps;
    for (let i = 1; i <= steps; i++) {
      const d = i * len * CELL;
      if (d > range) return;
      const cx = ox + Math.floor((tx * i) / steps + 0.5), cz = oz + Math.floor((tz * i) / steps + 0.5);
      if (cx < 0 || cz < 0 || cx >= n || cz >= n) return;
      const k = cz * w + cx, ground = Math.max(map.waterLevel, (h[k] + h[k + w + 1]) * 0.5);
      if (d < clearTo) { see(cz * n + cx, d); continue; }
      // Judge the cell by what stands on it: a man, or a mast on the water. Bare ground blocks the view.
      const tall = map.ground[cz * n + cx] === Ground.Water ? 8 : 2;
      if ((ground + tall - eye) / d >= top) see(cz * n + cx, d);
      const slope = (ground - eye) / d;
      if (slope > top) top = slope;
    }
  };
  for (let i = -r; i <= r; i++) { ray(i, -r); ray(i, r); ray(-r, i); ray(r, i); }
}

export const townRange = (layers: number): number => S.town + layers * S.perLayer;

export const sight: System = {
  name: 'sight',
  run(world, ctx) {
    if (every(world, 20, 1) || world.tick === 1) drawLand(world) && ctx.events.push({ type: 'land-changed' });
    for (const p of world.players) if (every(world, 5, p.id) || world.tick === 1) look(world, p.id);
  },
};

function look(world: World, player: number): void {
  const map = world.map, seen = world.players[player].sight;
  for (let i = 0; i < seen.length; i++) if (seen[i] === 2) seen[i] = 1;
  const see = (cell: number): void => { seen[cell] = 2; };
  const ours = (owner: number): boolean => sharesSight(world, owner, player);
  for (const t of world.towns) if (ours(t.owner)) castSight(map, t.x, t.z, townEyeHeight(t), townRange(t.layers.length), see, moundFoot(t.layers.length) + 6);
  for (const l of world.lookouts) if (ours(l.owner) && l.progress >= 1) castSight(map, l.x, l.z, heightAt(map, l.x, l.z) + BALANCE.lookout.eye, BALANCE.lookout.sight, see);
  for (const c of world.companies) if (ours(c.owner)) castSight(map, c.x, c.z, heightAt(map, c.x, c.z) + S.eye, S.company, see);
  const known = world.players[player].known;
  for (const t of world.towns) if (seen[cellOf(map, t.x, t.z)] === 2 && !known.includes(t.id)) known.push(t.id);
}

/** Each cell goes to the town with the strongest claim: the share of its range left over at that distance. */
function drawLand(world: World): boolean {
  const map = world.map, land = world.land, claim = new Float32Array(land.length), next = new Uint8Array(land.length);
  const stake = (owner: number, range: number) => (cell: number, d: number): void => {
    const c = 1 - d / (range + 1);
    if (c > claim[cell]) { claim[cell] = c; next[cell] = owner + 1; }
  };
  for (const t of world.towns) { const r = townRange(t.layers.length); castSight(map, t.x, t.z, townEyeHeight(t), r, stake(t.owner, r), moundFoot(t.layers.length) + 6); }
  for (const l of world.lookouts) if (l.progress >= 1) castSight(map, l.x, l.z, heightAt(map, l.x, l.z) + BALANCE.lookout.eye, BALANCE.lookout.sight, stake(l.owner, BALANCE.lookout.sight));
  let changed = false;
  for (let i = 0; i < land.length; i++) if (land[i] !== next[i]) { land[i] = next[i]; changed = true; }
  return changed;
}
