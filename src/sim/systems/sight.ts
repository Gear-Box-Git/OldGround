/**
 * What each player sees, and the land they own because their towns see it.
 * Rays run out from each viewer; a cell is seen when nothing nearer rises above
 * the line to it, so hills cast blind spots.
 */
import { TREK } from '../data/trek.ts';
import { BALANCE } from '../data/balance.ts';
import { LATER } from '../data/later.ts';
import { CELL, heightAt, moundFoot, sharesSight, stepsOf, townEyeHeight } from '../geometry.ts';
import { boost, boosts } from '../effects.ts';
import { Ground, type Lookout, type MapState, type Town, type World } from '../types.ts';
import { footing } from '../water.ts';
import { seesTown } from '../view.ts';
import { aloft } from './air.ts';
import { every, type SimContext, type System } from './system.ts';

const S = BALANCE.sight;

/** Lines of sight over an open plain: for each ray, the cells it crosses and how far away they are. */
interface Rays { ends: Int32Array; dx: Int16Array; dz: Int16Array; d: Float64Array }
const RAYS = new Map<number, Rays>();
function raysFor(range: number): Rays {
  const had = RAYS.get(range);
  if (had) return had;
  const r = Math.ceil(range / CELL), ends: number[] = [], dx: number[] = [], dz: number[] = [], ds: number[] = [];
  const ray = (tx: number, tz: number): void => {
    const steps = Math.max(Math.abs(tx), Math.abs(tz)), len = Math.sqrt(tx * tx + tz * tz) / steps;
    for (let i = 1; i <= steps; i++) {
      const d = i * len * CELL;
      if (d > range) break;
      dx.push(Math.floor((tx * i) / steps + 0.5)); dz.push(Math.floor((tz * i) / steps + 0.5)); ds.push(d);
    }
    ends.push(ds.length);
  };
  for (let i = -r; i <= r; i++) { ray(i, -r); ray(i, r); ray(-r, i); ray(r, i); }
  const rays = { ends: Int32Array.from(ends), dx: Int16Array.from(dx), dz: Int16Array.from(dz), d: Float64Array.from(ds) };
  RAYS.set(range, rays);
  return rays;
}

/** For each cell: the height that blocks the view, and the height of what may be seen there. */
interface Relief { map: MapState; version: number; bare: Float64Array; tall: Float64Array }
/** From one cell a higher eye never sees less, so whatever two heights both see, every height between them sees too: `low` to `high`. */
interface View { cell: number; low: number; high: number; range: number; clearTo: number; version: number; cells: Int32Array; d: Float64Array }
interface Cache { relief: Relief; views: Map<number, View>; /** Nearest distance to each cell in the cast under way, and which cast that was. */ near: Float64Array; stamp: Int32Array; run: number; found: Int32Array }

function relief(map: MapState): Relief {
  const n = map.size, w = n + 1, h = map.height, bare = new Float64Array(n * n), tall = new Float64Array(n * n);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * w + x, c = z * n + x;
    bare[c] = Math.max(map.waterLevel, (h[k] + h[k + w + 1]) * 0.5);
    // Judge the cell by what stands on it: a man, or a mast on the water. Bare ground blocks the view.
    tall[c] = bare[c] + (map.ground[c] === Ground.Water ? 8 : 2);
  }
  return { map, version: map.version, bare, tall };
}

function cacheFor(map: MapState, ctx: SimContext): Cache {
  let c = ctx.cache.sight as Cache | undefined;
  if (!c || c.relief.map !== map) {
    const cells = map.size * map.size;
    ctx.cache.sight = c = { relief: relief(map), views: new Map(), near: new Float64Array(cells), stamp: new Int32Array(cells), run: 0, found: new Int32Array(cells) };
  }
  if (c.relief.version !== map.version) {
    const old = c.relief, now = c.relief = relief(map), n = map.size;
    let x0 = n, x1 = -1, z0 = n, z1 = -1;
    for (let i = 0; i < n * n; i++) if (old.bare[i] !== now.bare[i] || old.tall[i] !== now.tall[i]) {
      const x = i % n, z = (i - x) / n;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; z1 = z;
    }
    // Whoever looks nowhere near the change sees what they saw before.
    for (const v of c.views.values()) {
      const r = Math.ceil(v.range / CELL), x = v.cell % n, z = (v.cell - x) / n;
      if (v.version === old.version && (x + r < x0 || x - r > x1 || z + r < z0 || z - r > z1)) v.version = map.version;
    }
  }
  return c;
}

/**
 * Every cell in view from a point, once each, with its distance. The answer is
 * kept under `id` until the viewer or the land changes. Ground nearer than
 * `clearTo` is always seen and blocks nothing: a town knows its own mound.
 */
export function viewFrom(map: MapState, ctx: SimContext, id: number, x: number, z: number, eye: number, range: number, clearTo = 0): View {
  const cache = cacheFor(map, ctx), had = cache.views.get(id);
  const n = map.size, ox = Math.floor(x / CELL), oz = Math.floor(z / CELL), { near, stamp, found } = cache, { bare, tall } = cache.relief, home = oz * n + ox;
  const same = had && had.cell === home && had.range === range && had.clearTo === clearTo && had.version === map.version;
  if (same && eye >= had.low && eye <= had.high) return had;
  const run = ++cache.run;
  let count = 0;
  if (ox >= 0 && oz >= 0 && ox < n && oz < n) {
    const { ends, dx, dz, d: far } = raysFor(range);
    stamp[home] = run; near[home] = 0; found[count++] = home;
    for (let r = 0, i = 0; r < ends.length; r++) {
      const end = ends[r];
      for (let top = -Infinity; i < end; i++) {
        const cx = ox + dx[i], cz = oz + dz[i];
        if (cx < 0 || cz < 0 || cx >= n || cz >= n) break;
        const c = cz * n + cx, d = far[i];
        if (d >= clearTo) {
          const seen = (tall[c] - eye) / d >= top, slope = (bare[c] - eye) / d;
          if (slope > top) top = slope;
          if (!seen) continue;
        }
        if (stamp[c] !== run) { stamp[c] = run; near[c] = d; found[count++] = c; } else if (d < near[c]) near[c] = d;
      }
      i = end;
    }
  }
  if (same && had.cells.length === count) {
    let i = 0;
    while (i < count && had.cells[i] === found[i] && had.d[i] === near[found[i]]) i++;
    if (i === count) { had.low = Math.min(had.low, eye); had.high = Math.max(had.high, eye); return had; }
  }
  const cells = found.slice(0, count), d = new Float64Array(count);
  for (let i = 0; i < count; i++) d[i] = near[cells[i]];
  const view: View = { cell: home, low: eye, high: eye, range, clearTo, version: map.version, cells, d };
  cache.views.set(id, view);
  return view;
}

export const townRange = (layers: number): number => S.town + layers * S.perLayer;

/** From this age on towns have radar: no hill hides anything within their range. */
const RADAR = 6;

/** A town on wagons never stands higher, so its riders go further out instead (TREK.outriders). */
const rangeOf = (t: Town): number => townRange(t.wagons ? Math.max(0, t.layers.length - TREK.outriders.from) * TREK.outriders.each : stepsOf(t));

/** `further` is the owner's `town-sight`. */
const ofTown = (map: MapState, ctx: SimContext, t: Town, further: number): View => viewFrom(map, ctx, t.id, t.x, t.z, townEyeHeight(t), rangeOf(t) * further, t.age >= RADAR ? rangeOf(t) * further : moundFoot(stepsOf(t)) + 6);
const ofLookout = (map: MapState, ctx: SimContext, l: Lookout): View => viewFrom(map, ctx, l.id, l.x, l.z, heightAt(map, l.x, l.z) + BALANCE.lookout.eye, BALANCE.lookout.sight);

export const sight: System = {
  name: 'sight',
  *run(world, ctx) {
    if (every(world, 20, 1) || world.tick === 1) drawLand(world, ctx) && ctx.events.push({ type: 'land-changed' });
    yield;
    for (const p of world.players) if (every(world, 5, p.id) || world.tick === 1) { look(world, ctx, p.id); yield; }
    if (every(world, 600)) forget(world, ctx);
  },
};

/** What was in view becomes known ground. A cell is 0, 1 or 2, so four of them can be done at once. */
function dim(seen: Uint8Array): void {
  const whole = seen.byteOffset % 4 === 0 ? seen.length >> 2 : 0, four = whole ? new Uint32Array(seen.buffer, seen.byteOffset, whole) : [];
  for (let i = 0; i < whole; i++) { const v = four[i]; if (v & 0x02020202) four[i] = (v & 0x01010101) | ((v >>> 1) & 0x01010101); }
  for (let i = whole * 4; i < seen.length; i++) if (seen[i] === 2) seen[i] = 1;
}

function look(world: World, ctx: SimContext, player: number): void {
  const map = world.map, seen = world.players[player].sight;
  dim(seen);
  const see = ({ cells }: View): void => { for (let i = 0; i < cells.length; i++) seen[cells[i]] = 2; };
  const ours = (owner: number): boolean => sharesSight(world, owner, player);
  const towns = boosts(world, 'town-sight'), eyes = boosts(world, 'company-sight');
  for (const t of world.towns) if (ours(t.owner)) see(ofTown(map, ctx, t, towns[t.owner]));
  for (const l of world.lookouts) if (ours(l.owner) && l.progress >= 1) see(ofLookout(map, ctx, l));
  for (const c of world.companies) if (ours(c.owner)) {
    const up = aloft(c);
    see(viewFrom(map, ctx, c.id, c.x, c.z, footing(map, c) + (up ? LATER.air.height : S.eye), (up ? LATER.air.sight : S.company) * eyes[c.owner]));
  }
  const known = world.players[player].known;
  for (const t of world.towns) if (!known.includes(t.id) && seesTown(world, player, t)) known.push(t.id);
}

/** Each cell goes to the town with the strongest claim: the share of its range left over at that distance. */
function drawLand(world: World, ctx: SimContext): boolean {
  const map = world.map, land = world.land, claim = new Float32Array(land.length), next = new Uint8Array(land.length);
  const stake = (owner: number, { cells, d, range }: View): void => {
    for (let i = 0; i < cells.length; i++) {
      const c = 1 - d[i] / (range + 1), cell = cells[i];
      if (c > claim[cell]) { claim[cell] = c; next[cell] = owner + 1; }
    }
  };
  for (const t of world.towns) stake(t.owner, ofTown(map, ctx, t, boost(world, t.owner, 'town-sight')));
  for (const l of world.lookouts) if (l.progress >= 1) stake(l.owner, ofLookout(map, ctx, l));
  tidy(next, map.size);
  let changed = false;
  for (let i = 0; i < land.length; i++) if (land[i] !== next[i]) { land[i] = next[i]; changed = true; }
  return changed;
}

/** Smaller patches than this, in cells, join the land around them. A real blind spot is larger. */
const SPECK = 45;

/** Rays leave ragged edges and specks. Each cell goes the way of most of its neighbours, then small patches go. */
function tidy(land: Uint8Array, n: number): void {
  const votes = new Uint8Array(9);
  for (let pass = 0; pass < 2; pass++) {
    const old = land.slice();
    for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
      const c = z * n + x, mine = old[c];
      if (old[c - 1] === mine && old[c + 1] === mine && old[c - n] === mine && old[c + n] === mine) continue;
      votes.fill(0);
      for (let dz = -n; dz <= n; dz += n) for (let dx = -1; dx <= 1; dx++) votes[old[c + dz + dx]]++;
      let best = mine;
      for (let o = 0; o < 9; o++) if (votes[o] > votes[best]) best = o;
      if (votes[best] >= 5) land[c] = best;
    }
  }
  const seen = new Uint8Array(land.length), patch: number[] = [];
  for (let from = 0; from < land.length; from++) {
    if (seen[from]) continue;
    const owner = land[from];
    let around = -1;
    patch.length = 0; patch.push(from); seen[from] = 1;
    for (let i = 0; i < patch.length; i++) {
      const c = patch[i], x = c % n;
      for (const d of [x > 0 ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) {
        if (d < 0 || d >= land.length) continue;
        if (land[d] !== owner) { if (around < 0) around = land[d]; } else if (!seen[d]) { seen[d] = 1; patch.push(d); }
      }
    }
    if (patch.length < SPECK && around >= 0) for (const c of patch) land[c] = around;
  }
}

/** Drops what gone companies, towns and lookouts saw. */
function forget(world: World, ctx: SimContext): void {
  const views = cacheFor(world.map, ctx).views, alive = new Set<number>();
  for (const list of [world.towns, world.lookouts, world.companies]) for (const e of list) alive.add(e.id);
  for (const id of views.keys()) if (!alive.has(id)) views.delete(id);
}
