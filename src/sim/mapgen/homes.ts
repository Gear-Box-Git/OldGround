/** What the land round a start looks like for a people that needs a certain kind of place: a mountainside for Keth, open grass for Tamsi, a shore for Oru and Veyle. */
import { clamp, dcos, dist, dsin, smoothstep, TAU } from '../core/dmath.ts';
import { noise2 } from '../core/rng.ts';
import { CELL, cellX, cellZ, mapWidth } from '../geometry.ts';
import { Ground, type MapState, type PeopleKind } from '../types.ts';

/**
 * Changes the finished map round one start, before the town stands there: height,
 * ground and deposits. `ruins` are the old mounds, which stay where they are. The land is the same for both halves of the players, so keep
 * what the other seats need: level ground for the first fields, a deposit of each
 * good in reach, and a way out on foot.
 */
export type ShapeHome = (map: MapState, start: { x: number; z: number }, seed: number, ruins: readonly { x: number; z: number }[]) => void;

interface Spot { x: number; z: number }

/** Bed of the sea, and the height of a causeway: dry, but low. */
const BED = 0.6, CAUSEWAY = 5.4;
/** Metres from the edge of the map to the shore, all the way round, and how far things on land keep from the edge then. */
const SHORE = 26, INLAND = 44;
/** A town works pits no further away than this. See `addWorksites` in spawn.ts. */
const REACH = 80;

/** Straight out from a start to the nearest edge of the map. */
function seaward(map: MapState, s: Spot): Spot {
  const w = mapWidth(map), gaps = [s.x, w - s.x, s.z, w - s.z], i = gaps.indexOf(Math.min(...gaps));
  return [{ x: -1, z: 0 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: 0, z: 1 }][i];
}

/** Lowers or raises each corner to what `shape` says, and paints the ground that changed. */
function reshape(map: MapState, shape: (x: number, z: number, h: number) => number): void {
  const n = map.size, w = n + 1, H = map.height, was = H.slice();
  for (let i = 0; i < w * w; i++) H[i] = shape((i % w) * CELL, Math.floor(i / w) * CELL, was[i]);
  for (let c = 0; c < n * n; c++) {
    const i = Math.floor(c / n) * w + (c % n);
    if (H[i] === was[i] && H[i + 1] === was[i + 1] && H[i + w] === was[i + w] && H[i + w + 1] === was[i + w + 1]) continue;
    const h = (H[i] + H[i + 1] + H[i + w] + H[i + w + 1]) / 4, slope = Math.max(Math.abs(H[i] - H[i + w + 1]), Math.abs(H[i + 1] - H[i + w])), old = map.ground[c];
    map.ground[c] = h < map.waterLevel - 0.6 ? Ground.Water : h < map.waterLevel + 0.9 ? Ground.Sand : slope > 5.5 ? Ground.Rock : old === Ground.Forest ? old : Ground.Grass;
  }
  map.version++;
}

/** The sea lies all round the map and takes in the mouths of the rivers. It is the same for every seat, however often this is asked for. */
function coast(map: MapState, seed: number): void {
  const w = mapWidth(map);
  if (map.ground[Math.floor(map.size / 2)] === Ground.Water && map.ground[Math.floor(map.size / 2) * map.size] === Ground.Water && map.ground[0] === Ground.Water && map.ground[Math.floor(map.size / 4)] === Ground.Water) return;
  reshape(map, (x, z, h) => {
    const d = Math.min(x, z, w - x, w - z), even = noise2(x / 40, z / 40, seed + 21) + noise2((w - x) / 40, (w - z) / 40, seed + 21), t = smoothstep(SHORE - 8, SHORE + 11, d + even * 4);
    return t < 1 && h > BED ? BED + (h - BED) * t : h;
  });
}

/** Tells where on dry ground, in walking distance of a start, something can lie. */
function dryLand(map: MapState, start: Spot, clear: number, ruins: readonly Spot[]): (x: number, z: number, self?: Spot) => boolean {
  const n = map.size, w = n + 1, H = map.height, width = mapWidth(map), reach = new Uint8Array(n * n), queue = [Math.floor(start.z / CELL) * n + Math.floor(start.x / CELL)];
  reach[queue[0]] = 1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], x = c % n;
    for (const d of [x > 0 ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) {
      if (d < 0 || d >= n * n || reach[d] || map.ground[d] === Ground.Water) continue;
      const k = Math.floor(d / n) * w + (d % n);
      if (Math.max(Math.abs(H[k] - H[k + w + 1]), Math.abs(H[k + 1] - H[k + w])) > 1.6 * CELL) continue;
      reach[d] = 1; queue.push(d);
    }
  }
  return (x, z, self) => {
    const things: Spot[] = [...map.deposits, ...map.finds ?? []];
    if (Math.min(x, z) < INLAND || Math.max(x, z) > width - INLAND) return false;
    const c = Math.floor(z / CELL) * n + Math.floor(x / CELL);
    return reach[c] === 1 && (map.ground[c] === Ground.Grass || map.ground[c] === Ground.Forest || map.ground[c] === Ground.Rock)
      && map.starts.every(s => dist(s.x, s.z, x, z) > (s === start ? clear : 46)) && ruins.every(r => dist(r.x, r.z, x, z) > 50) && things.every(o => o === self || dist(o.x, o.z, x, z) > 18);
  };
}
/** Moves clay, metal and finds that lie in the water now to the nearest dry ground that people can walk to. */
function toDryLand(map: MapState, start: Spot, clear: number, ruins: readonly Spot[]): void {
  const fits = dryLand(map, start, clear, ruins), width = mapWidth(map);
  for (const t of [...map.deposits, ...map.finds ?? []]) {
    if (fits(t.x, t.z, t)) continue;
    let done = false;
    for (let r = 4; r < width && !done; r += 4) {
      const around = Math.max(8, Math.floor(r / 3));
      // Whatever lay in reach of the town still does.
      let best: Spot | null = null, bd = Infinity;
      for (let i = 0; i < around; i++) {
        const a = (i / around) * TAU, x = Math.round(t.x + dsin(a) * r), z = Math.round(t.z + dcos(a) * r), d = dist(x, z, start.x, start.z);
        if (d < bd && fits(x, z, t)) { bd = d; best = { x, z }; }
      }
      if (best) { t.x = best.x; t.z = best.z; done = true; }
    }
  }
}

/** Oru live on an island: open water all round, a channel out to sea, and two low causeways to the fields. */
const ISLAND = 41, MOAT = 58, LANE = 7;
const oru: ShapeHome = (map, s, seed, ruins) => {
  coast(map, seed);
  const out = seaward(map, s), level = map.waterLevel + 4.5;
  // Both causeways lead inland, one to each side.
  const ways = [1, -1].map(side => ({ x: -out.x * 0.64 - out.z * 0.77 * side, z: -out.z * 0.64 + out.x * 0.77 * side }));
  reshape(map, (x, z, h) => {
    const dx = x - s.x, dz = z - s.z, d = dist(x, z, s.x, s.z), along = dx * out.x + dz * out.z, across = Math.abs(dx * out.z - dz * out.x);
    if (d > 125 && (along < 0 || across > 40)) return h;
    const wobble = noise2(x / 17, z / 17, seed + 31) * 2.5, far = MOAT + 12 * Math.max(0, d > 0 ? along / d : 0) + wobble;
    const ring = smoothstep(ISLAND - 3, ISLAND + 6, d) * (1 - smoothstep(far - 4, far + 9, d)), channel = along > ISLAND ? (1 - smoothstep(13, 24, across + wobble)) * smoothstep(ISLAND, ISLAND + 8, along) : 0;
    const wet = Math.max(ring, channel);
    // The ground of the island and the far bank is level enough to walk on and to plough.
    let to = d < far + 45 && h > level ? level + (h - level) * smoothstep(far + 16, far + 45, d) : h;
    to = to > BED ? to + (BED - to) * wet : to;
    let lane = 0;
    for (const w of ways) { const on = dx * w.x + dz * w.z, off = Math.abs(dx * w.z - dz * w.x); if (on > 0 && d < far + 22) lane = Math.max(lane, 1 - smoothstep(LANE - 2, LANE + 5, off)); }
    return lane > 0 && to < CAUSEWAY ? to + (CAUSEWAY - to) * lane : to;
  });
  // Room for the first fields on the far bank.
  for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Forest && dist(cellX(map, c), cellZ(map, c), s.x, s.z) < 96) map.ground[c] = Ground.Grass;
  toDryLand(map, s, MOAT + 6, ruins);
};

/** Veyle live on a bay: deep water comes right up to the town on the side of the sea. */
const veyle: ShapeHome = (map, s, seed, ruins) => {
  coast(map, seed);
  const out = seaward(map, s);
  reshape(map, (x, z, h) => {
    const dx = x - s.x, dz = z - s.z, along = dx * out.x + dz * out.z, across = Math.abs(dx * out.z - dz * out.x), wobble = noise2(x / 21, z / 21, seed + 33) * 4;
    const wet = smoothstep(39, 50, along + wobble * 0.4 - clamp(across - 34, 0, 60) * 0.35) * (1 - smoothstep(56, 82, across + wobble));
    return h > BED ? h + (BED - h) * wet : h;
  });
  toDryLand(map, s, 46, ruins);
};

/** Keth live on the shoulder of a mountain that rises behind them to the edge of the map. Their fields lie at its foot. */
const SHOULDER = 5, PEAK = 34;
const keth: ShapeHome = (map, s, seed, ruins) => {
  const out = seaward(map, s), dry = map.waterLevel;
  reshape(map, (x, z, h) => {
    // Rivers keep their beds, and cut a gorge where they come through.
    if (h < dry + 0.4) return h;
    const dx = x - s.x, dz = z - s.z, d = dist(x, z, s.x, s.z), along = dx * out.x + dz * out.z, across = Math.abs(dx * out.z - dz * out.x), wobble = noise2(x / 23, z / 23, seed + 35), crag = noise2(x / 11, z / 11, seed + 36);
    const bank = smoothstep(dry + 0.4, dry + 3, h), side = 1 - smoothstep(52, 96, across + wobble * 9), up = smoothstep(33, 92, along + wobble * 5) * side;
    const shoulder = SHOULDER * (1 - smoothstep(38, 74, d));
    return h + (Math.max(shoulder, up * (PEAK + crag * 7)) + up * (wobble * 4)) * bank;
  });
  // A bare mountain, so the town on it can be seen, and trees only in patches.
  for (let c = 0; c < map.ground.length; c++) { const x = cellX(map, c), z = cellZ(map, c); if (map.ground[c] === Ground.Forest && (x - s.x) * out.x + (z - s.z) * out.z > 20 && dist(x, z, s.x, s.z) < 80) map.ground[c] = Ground.Grass; }
  toDryLand(map, s, 46, ruins);
  groves(map, s);
};

/** Tamsi live on the open plain: level grass on every side, with the woods at its rim. */
const PLAIN = 92;
const tamsi: ShapeHome = (map, s, _seed, ruins) => {
  const dry = map.waterLevel, level = Math.max(dry + 2.5, map.height[Math.round(s.z / CELL) * (map.size + 1) + Math.round(s.x / CELL)]);
  reshape(map, (x, z, h) => {
    const d = dist(x, z, s.x, s.z);
    if (d > PLAIN + 40 || h < dry + 0.4) return h;
    return h + (level + (h - level) * 0.18 - h) * (1 - smoothstep(PLAIN - 12, PLAIN + 40, d)) * smoothstep(dry + 0.4, dry + 3, h);
  });
  for (let c = 0; c < map.ground.length; c++) if (dist(cellX(map, c), cellZ(map, c), s.x, s.z) < PLAIN - 10 && (map.ground[c] === Ground.Forest || map.ground[c] === Ground.Rock)) map.ground[c] = Ground.Grass;
  toDryLand(map, s, 46, ruins);
  groves(map, s);
};

/** Two woods in reach of the first timber camps, where the land has none left. */
function groves(map: MapState, s: Spot): void {
  const near = 80, far = 104, woods: Spot[] = [];
  for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Forest) { const x = cellX(map, c), z = cellZ(map, c); if (dist(x, z, s.x, s.z) < far && woods.every(w => dist(w.x, w.z, x, z) > 40)) woods.push({ x, z }); }
  const fits = dryLand(map, s, 60, []);
  for (let i = 0; i < 24 && woods.length < 2; i++) {
    const a = (i / 24) * TAU + 0.4, x = s.x + dsin(a) * (near + 6), z = s.z + dcos(a) * (near + 6);
    if (!fits(x, z) || woods.some(w => dist(w.x, w.z, x, z) < 60)) continue;
    for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Grass && dist(cellX(map, c), cellZ(map, c), x, z) < 13 + noise2(c, i, 5) * 3 && map.deposits.every(d => dist(d.x, d.z, cellX(map, c), cellZ(map, c)) > 11)) map.ground[c] = Ground.Forest;
    woods.push({ x, z });
  }
  map.version++;
}

/** Only in matches where each people plays in its own way. */
const HOMES: Partial<Record<PeopleKind, ShapeHome>> = { oru, veyle, keth, tamsi };

/** Shapes the land round every start for the people who will live there. */
export function shapeHomes(map: MapState, peoples: readonly PeopleKind[], seed: number, ruins: readonly Spot[], takeId: () => number): void {
  peoples.forEach((p, i) => HOMES[p]?.(map, map.starts[i], seed, ruins));
  // Where one shore after another pushed the clay or the metal out of reach, the town gets a pit of its own.
  peoples.forEach((p, i) => {
    const start = map.starts[i];
    if (!HOMES[p]) return;
    for (const good of ['clay', 'metal'] as const) {
      if (map.deposits.some(d => d.good === good && dist(d.x, d.z, start.x, start.z) < REACH)) continue;
      const fits = dryLand(map, start, MOAT + 6, ruins);
      search: for (let r = 64; r < REACH; r += 4) for (let k = 0; k < 32; k++) {
        const a = (k / 32) * TAU, x = Math.round(start.x + dsin(a) * r), z = Math.round(start.z + dcos(a) * r);
        if (fits(x, z)) { map.deposits.push({ id: takeId(), good, x, z }); break search; }
      }
    }
  });
}
