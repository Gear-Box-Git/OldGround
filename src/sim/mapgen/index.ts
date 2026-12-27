/** Builds a map from a seed. Same seed, same map, on every machine. */
import { clamp, dcos, dsin, dist, smoothstep, TAU } from '../core/dmath.ts';
import { BALANCE } from '../data/balance.ts';
import { fbm, makeRng, noise2, rand, randRange } from '../core/rng.ts';
import { CELL, moundFoot, shapeMound, TOWN_RADIUS } from '../geometry.ts';
import { Ground, type Good, type MapKind, type MapState, type Rare, type Ruin } from '../types.ts';
import { buryIn, DRY, moundNames, planMounds, type Spot } from './mounds.ts';

const WATER = 4, PLAIN = 8.5;
/** River bed at a ford: ankle deep. */
const FORD = WATER - 0.35;

export interface MapSpec { name: string; about: string; /** Height of the rolling ground. */ hills: number; ridge: number; river: boolean; /** Lone hills by each start, and across the middle. */ knolls: number; /** Old mounds in a match of up to four. Larger lands have more, so that each start has one near by. */ ruins: number }
export const MAPS: Record<MapKind, MapSpec> = {
  'two-rivers': { name: 'Two Rivers', about: 'Flat land between two rivers, where even a low hill helps. Good for learning.', hills: 4, ridge: 0, river: true, knolls: 2, ruins: 0 },
  'broken-ridge': { name: 'The Broken Ridge', about: 'Hills everywhere, so blind spots decide the match.', hills: 20, ridge: 34, river: false, knolls: 1, ruins: 0 },
  'seven-ruins': { name: 'Seven Ruins', about: 'Empty mounds dot the map, each with unknown gifts inside.', hills: 11, ridge: 20, river: true, knolls: 1, ruins: 7 },
};

/** Cells along a side: 128 (512 m) for two players, up to 256 (1 km) for eight. */
export const mapSizeFor = (players: number): number => (players <= 2 ? 128 : players <= 4 ? 176 : 256);

interface Hill extends Spot { r: number; h: number; /** Longer along x or z. */ sx: number; sz: number }

/** What a match wants of its land besides the plan of the map. */
export interface Wishes {
  /** Finds for scouts. */
  finds?: boolean;
  /** At least this many old mounds, for maps that have none of their own. An even number, or one lies in the middle. Set to 0, there are none at all. */
  ruins?: number;
  /** Rare goods that are of use in this match. Left out: salt, horses and dye. */
  rares?: readonly Rare[];
}
const ALWAYS: readonly Rare[] = ['salt', 'horses', 'dye'];

export const generateMap = (kind: MapKind, players: number, seed: number, takeId: () => number, wishes: Wishes = {}): MapState => generateLand(kind, players, seed, takeId, wishes).map;

/**
 * Every map looks the same when it is turned half way round, so the first half of
 * the players and the second half have exactly the same land. Plans are drawn with
 * the rivers running north to south, then half of all maps are laid on their side.
 */
export function generateLand(kind: MapKind, players: number, seed: number, takeId: () => number, wishes: Wishes = {}): { map: MapState; ruins: Ruin[] } {
  const spec = MAPS[kind], size = mapSizeFor(players), w = size + 1, width = size * CELL, mid = width / 2;
  const rng = makeRng(seed ^ 0x51ed27);
  const map: MapState = {
    kind, size, height: new Float32Array(w * w), ground: new Uint8Array(size * size),
    waterLevel: WATER, version: 1, deposits: [], starts: [],
  };
  const flip = rand(rng) < 0.5, swap = rand(rng) < 0.5;
  /** From the plan to the map, and back: the same step both ways. */
  const lay = (s: Spot): Spot => (flip ? { x: s.z, z: s.x } : s);
  const turned = (s: Spot): Spot => ({ x: width - s.x, z: width - s.z });

  // Half the starts stand down one side. The others are the same half, turned.
  const half = Math.ceil(players / 2), plan: Spot[] = [];
  for (let i = 0; i < half; i++) {
    const z = half === 1 ? randRange(rng, 0.35, 0.65) : 0.16 + (i / (half - 1)) * 0.68 + randRange(rng, -0.025, 0.025);
    plan.push({ x: Math.round(width * (half === 1 ? 0.2 : 0.16)), z: Math.round(width * z) });
  }
  if (swap) for (let i = 0; i < half; i++) plan[i] = turned(plan[i]);
  const all = [...plan, ...plan.map(turned)];
  map.starts = all.slice(0, players).map(lay);
  // Old mounds and rare goods draw from lots of their own, so that a map without them stays as it was.
  const lots = makeRng(seed ^ 0x2b1a12), many = spec.ruins > 0 && half > 2 ? spec.ruins + (half - 1) * 2 : spec.ruins;
  const mounds = planMounds(lots, width, wishes.ruins === 0 ? 0 : Math.max(many, wishes.ruins ?? 0), plan.map(p => (p.x < mid ? p : turned(p))), spec.river ? width * 0.375 : null);
  const moundGap = (x: number, z: number): number => { let d = Infinity; for (const m of mounds) d = Math.min(d, dist(x, z, m.x, m.z)); return d; };
  /** Everyone gets level, open ground out to here for the first four fields. */
  const open = spec.ridge ? 80 : 68;
  const startGap = (x: number, z: number): number => { let d = Infinity; for (const s of all) d = Math.min(d, dist(x, z, s.x, s.z)); return d; };

  // One river is drawn; the other is the same river, turned.
  const crossings = Math.max(3, Math.round(width / 190)), sway = 20 + width / 60;
  const fords: number[] = [], islands: number[] = [];
  for (let i = 0; i < crossings; i++) fords.push(width * ((i + 0.5) / crossings) + randRange(rng, -14, 14));
  for (let i = 0; i + 1 < crossings; i++) islands.push((fords[i] + fords[i + 1]) / 2 + randRange(rng, -8, 8));
  const riverX = (z: number): number => {
    let bend = noise2(z / 88, 3.5, seed + 5) * sway + noise2(z / 34, 8.5, seed + 6) * 7, near = 0;
    for (const s of all) if (s.x < mid) near = Math.max(near, 1 - smoothstep(50, 140, Math.abs(z - s.z)));
    // Beside a town it bends away more than towards it.
    if (bend < 0) bend *= 1 - near * 0.6;
    let at = width * 0.375 + bend;
    // It goes round an old mound, whichever side it was on.
    for (const m of mounds) { const wide = DRY * (1 - smoothstep(38, 120, Math.abs(z - m.z))); at = m.x > width * 0.375 ? Math.min(at, m.x - wide) : Math.max(at, m.x + wide); }
    return at;
  };
  /** Height of the ground after the river has cut through it. */
  const carve = (h: number, x: number, z: number): number => {
    const cx = riverX(z), lean = (riverX(z + 4) - riverX(z - 4)) / 8, d = Math.abs(x - cx) / Math.sqrt(1 + lean * lean);
    if (d > 60) return h;
    let ford = 0, wide = 11 + noise2(z / 46, 1.5, seed + 7) * 3, isle = 0;
    for (const f of fords) ford = Math.max(ford, 1 - smoothstep(8, 21, Math.abs(z - f)));
    for (const i of islands) {
      const along = Math.abs(z - i);
      wide += 11 * (1 - smoothstep(12, 46, along));
      isle = Math.max(isle, 1 - smoothstep(0.55, 1.15, Math.sqrt(((x - cx) * (x - cx)) / 81 + (along * along) / 784) + noise2(x / 9, z / 9, seed + 8) * 0.12));
    }
    wide *= 1 + ford * 0.25;
    // Steep under water, a short beach, then the bank. Fords have long easy banks.
    const bed = 1 + ford * (FORD - 1), shore = 1 - smoothstep(wide - 4, wide + 7 + ford * 9, d);
    h += (Math.min(h, bed) - h) * shore;
    // Whatever stands beside a ford, there is an easy way up from it.
    if (ford > 0) h += (Math.min(h, FORD + 1 + Math.max(0, d - wide) * 0.4) - h) * ford;
    return h + (6.6 - h) * isle * (h < 6.6 ? 1 : 0);
  };

  // Lone hills. One stands near enough to each start to hide what is behind it.
  const hills: Hill[] = [];
  const hill = (x: number, z: number, r: number, h: number): void => {
    const long = randRange(rng, 0.8, 1.25), a: Hill = { x, z, r, h, sx: long, sz: 1 / long };
    if (moundGap(x, z) < r * 1.6 + 48) return;
    hills.push(a, { ...a, ...turned(a) });
  };
  for (const p of plan) for (let i = 0; i < spec.knolls; i++) {
    const s = p.x < mid ? p : turned(p), side = i % 2 ? -1 : 1, r = randRange(rng, 25, 30), away = randRange(rng, 84, 94), a = randRange(rng, -0.45, 0.45), up = s.z + side * dcos(a) * away;
    const z = up < 36 || up > width - 36 ? s.z - side * dcos(a) * away * 1.25 : up, bank = spec.river ? riverX(z) - r - 20 : mid;
    hill(clamp(s.x + dsin(a) * away, 30, Math.max(30, bank)), z, r, randRange(rng, 12, 15));
  }
  if (spec.river) {
    // Between the rivers, where there is room for them.
    for (let i = 0; i < half; i++) {
      const z = mid - width * (0.2 + 0.26 * ((i + 0.5) / half)), west = riverX(z) + 16, east = width - riverX(width - z) - 16, r = Math.min(randRange(rng, 26, 32), (east - west) / 2);
      if (r > 14) hill(clamp(mid + randRange(rng, -16, 16), west + r, east - r), z, r, r * randRange(rng, 0.38, 0.46));
    }
    hill(mid, mid, 32, 8);
  }

  /** Noise that is the same when the map is turned half way round, with no seam in the middle. */
  const even = (f: (x: number, z: number) => number, x: number, z: number): number => {
    const t = smoothstep(-70, 70, x - mid);
    return (t < 1 ? f(x, z) * (1 - t) : 0) + (t > 0 ? f(width - x, width - z) * t : 0);
  };
  const land = (x: number, z: number): number => {
    let h = 9 + fbm(x / 110, z / 110, seed + 1, 4) * spec.hills;
    if (spec.ridge) {
      const ridges = 1 - Math.abs(noise2(x / 150, z / 150, seed + 2)) * 2;
      h += smoothstep(0.35, 1, ridges) * spec.ridge * smoothstep(-0.3, 0.6, noise2(x / 190, z / 190, seed + 3));
    }
    return Math.max(h, 6.4);
  };
  for (let k = 0; k * 2 < w * w; k++) {
    const { x, z } = lay({ x: (k % w) * CELL, z: Math.floor(k / w) * CELL }), start = startGap(x, z);
    let h = PLAIN + (even(land, x, z) - PLAIN) * smoothstep(spec.ridge ? open - 14 : TOWN_RADIUS, open + 40, start) * smoothstep(76, 116, moundGap(x, z));
    for (const l of hills) {
      const dx = (x - l.x) / l.sx, dz = (z - l.z) / l.sz, d = Math.sqrt(dx * dx + dz * dz) / l.r;
      if (d < 1.3) h += l.h * (1 - smoothstep(0.1, 1.15, d + even((a, b) => noise2(a / 13, b / 13, seed + 4), x, z) * 0.1));
    }
    if (spec.river) h = carve(carve(h, x, z), width - x, width - z);
    map.height[k] = map.height[w * w - 1 - k] = h;
  }
  for (const s of map.starts) shapeMound(map, s.x, s.z, PLAIN, 0);
  for (const m of mounds) { const s = lay(m); shapeMound(map, s.x, s.z, PLAIN, m.depth); }

  const cells = size * size, centre = (c: number): Spot => ({ x: ((c % size) + 0.5) * CELL, z: (Math.floor(c / size) + 0.5) * CELL });
  const paint = (c: number, g: Ground): void => { map.ground[c] = map.ground[cells - 1 - c] = g; };
  const woods = (x: number, z: number): number => fbm(x / 44, z / 44, seed + 9, 3);
  for (let c = 0; c * 2 < cells; c++) {
    const H = map.height, i = Math.floor(c / size) * w + (c % size), h = (H[i] + H[i + 1] + H[i + w] + H[i + w + 1]) / 4;
    const slope = Math.max(Math.abs(H[i] - H[i + w + 1]), Math.abs(H[i + 1] - H[i + w]));
    const { x, z } = lay(centre(c));
    if (h < FORD - 0.25) paint(c, Ground.Water);
    else if (h < WATER + 0.9) paint(c, Ground.Sand);
    else if (h > 24 || slope > 5.5) paint(c, Ground.Rock);
    // Woods keep to dry ground and like the feet of hills.
    else paint(c, startGap(x, z) > open && moundGap(x, z) > 78 && h > 6.2 && even(woods, x, z) > 0.12 - (h > 11 && h < 17 ? 0.08 : 0) ? Ground.Forest : Ground.Grass);
  }

  // Nobody starts without timber: plant a grove where the woods are too far off.
  for (const s of plan.map(lay)) {
    let near = 0;
    for (let c = 0; c < cells; c++) { const p = centre(c); if (map.ground[c] === Ground.Forest && dist(p.x, p.z, s.x, s.z) < 90) near++; }
    for (let t = 0; t < 24 && near < 30; t++) {
      const a = rand(rng) * TAU, gx = clamp(s.x + dsin(a) * 80, 20, width - 20), gz = clamp(s.z + dcos(a) * 80, 20, width - 20);
      for (let c = 0; c < cells; c++) if (map.ground[c] === Ground.Grass) {
        const p = centre(c);
        if (dist(p.x, p.z, gx, gz) < 16 + noise2(c * 0.37, 4, seed) * 4) { paint(c, Ground.Forest); near++; }
      }
    }
  }

  // Only ground that people can walk to from a start.
  const reach = new Uint8Array(cells), queue = [Math.floor(map.starts[0].z / CELL) * size + Math.floor(map.starts[0].x / CELL)];
  reach[queue[0]] = 1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], x = c % size;
    for (const d of [x > 0 ? c - 1 : -1, x < size - 1 ? c + 1 : -1, c - size, c + size]) {
      if (d < 0 || d >= cells || reach[d] || map.ground[d] === Ground.Water) continue;
      const k = Math.floor(d / size) * w + (d % size), H = map.height;
      if (Math.max(Math.abs(H[k] - H[k + w + 1]), Math.abs(H[k + 1] - H[k + w])) > 1.6 * CELL) continue;
      reach[d] = 1; queue.push(d);
    }
  }

  // Each start gets fair clay and metal nearby; more lies further out.
  const place = (good: Good | Rare, o: Spot, near: number, far: number, home: boolean, from = rng, clear = 46, edge = 24, most = far + 18): boolean => {
    for (let t = 0; t < 90; t++) {
      const a = rand(from) * TAU, d = Math.min(most, randRange(from, near, far) + t * 0.2);
      const at = (n: number): number => Math.round(clamp(n, edge, width - edge)), x = at(o.x + dsin(a) * d), z = at(o.z + dcos(a) * d), far2 = turned({ x, z });
      const dry = (s: Spot): boolean => { const c = Math.floor(s.z / CELL) * size + Math.floor(s.x / CELL); return reach[c] === 1 && map.ground[c] !== Ground.Sand; };
      if (dist(x, z, o.x, o.z) < near - 2 || !dry({ x, z }) || !dry(far2) || dist(x, z, far2.x, far2.z) < 24) continue;
      if (map.deposits.some(p => dist(p.x, p.z, x, z) < 24) || all.some(s => { const l = lay(s); return dist(l.x, l.z, x, z) < clear; }) || mounds.some(m => { const l = lay(m); return dist(l.x, l.z, x, z) < moundFoot(m.depth) + 10; })) continue;
      // The first pits lie on the town's own bank.
      if (home && spec.river && wet(map, o, { x, z })) continue;
      map.deposits.push({ id: takeId(), good, x, z }, { id: takeId(), good, ...far2 });
      return true;
    }
    return false;
  };
  for (const s of plan.map(lay)) { place('clay', s, 50, 66, true); place('metal', s, 56, 76, true); }
  for (let i = 0; i < half * 5; i++) place(i % 2 ? 'metal' : 'clay', { x: mid, z: mid }, 0, width * 0.47, false);
  // A pit in reach of every old mound, or a town there would live on fields alone.
  for (let i = 0; i < mounds.length; i += i || mounds.length % 2 === 0 ? 2 : 1) place(i % 4 < 2 ? 'clay' : 'metal', lay(mounds[i]), moundFoot(mounds[i].depth) + 12, 76, false, lots, 86, 24, 76);

  // Everyone has the same rare good within reach of a second town. The others lie further in, beside the old mounds where there are any.
  const useful = wishes.rares ?? ALWAYS, near = ALWAYS.filter(r => useful.includes(r)), first = near[Math.floor(rand(lots) * near.length)];
  if (first) for (const s of plan.map(lay)) place(first, s, BALANCE.rares.near[0], BALANCE.rares.near[1], true, lots, 98, 44);
  const wanted = mounds.filter(m => m.depth > 1).map(lay);
  useful.filter(r => r !== first).forEach((r, i) => {
    for (let k = 0; k < Math.ceil(half / 2); k++) {
      const by = wanted.length ? wanted[(i + k) % wanted.length] : null;
      // Where the ground beside a mound is taken, the open middle has room.
      if (!by || !place(r, by, 60, 76, false, lots, 98, 44)) place(r, { x: mid, z: mid }, 24, width * (half > 1 ? 0.34 : 0.26), false, lots, 98, 44);
    }
  });

  const names = moundNames(lots, mounds.length), ruins: Ruin[] = [];
  // Two that face each other hide the same, so neither half is luckier.
  let under = buryIn(lots, 1);
  mounds.forEach((m, i) => {
    if (i < mounds.length % 2 || i % 2 === mounds.length % 2) under = buryIn(lots, m.depth);
    ruins.push({ id: takeId(), name: names[i], was: null, ...lay(m), baseHeight: PLAIN, layers: structuredClone(under) });
  });
  if (!wishes.finds) return { map, ruins };

  // Drawn last, so that a match without finds has the very same land.
  const F = BALANCE.finds, list: NonNullable<MapState['finds']> = map.finds = [];
  const dry = (s: Spot): boolean => { const c = Math.floor(s.z / CELL) * size + Math.floor(s.x / CELL); return reach[c] === 1 && map.ground[c] === Ground.Grass; };
  const hide = ([kind, amount]: readonly ['family' | Good, number], o: Spot, near: number, far: number, home: boolean): void => {
    for (let t = 0; t < 120; t++) {
      const a = rand(rng) * TAU, d = randRange(rng, near, far), x = Math.round(o.x + dsin(a) * d), z = Math.round(o.z + dcos(a) * d), other = turned({ x, z });
      if (Math.min(x, z) < 24 || Math.max(x, z) > width - 24 || !dry({ x, z }) || !dry(other)) continue;
      if (list.some(f => dist(f.x, f.z, x, z) < 50) || dist(x, z, other.x, other.z) < 50 || map.deposits.some(p => dist(p.x, p.z, x, z) < 16) || ruins.some(r => dist(r.x, r.z, x, z) < 58)) continue;
      const gaps = all.map(s => { const l = lay(s); return dist(l.x, l.z, x, z); });
      // What lies near a start is clearly nearer to it than to any other, and on its own bank.
      if (gaps.some(g => g < (home ? 80 : half > 1 ? F.near[1] : 115)) || (home && (gaps.some(g => g < d * 1.25 && g !== d && Math.abs(g - d) > 1.5) || (t < 80 && spec.river && wet(map, o, { x, z }))))) continue;
      list.push({ id: takeId(), kind, amount, x, z, claim: null }, { id: takeId(), kind, amount, ...other, claim: null });
      return;
    }
  };
  for (const s of plan.map(lay)) for (const f of F.nearby) hide(f, s, F.near[0], F.near[1], true);
  for (let i = 0; i < half; i++) for (const f of F.middle) hide(f, { x: mid, z: mid }, 26, width * (half > 1 ? 0.36 : 0.26), false);
  return { map, ruins };
}

/** Whether the straight line between two spots crosses water. */
function wet(map: MapState, a: Spot, b: Spot): boolean {
  for (let i = 0; i <= 20; i++) if (map.ground[Math.floor((a.z + ((b.z - a.z) * i) / 20) / CELL) * map.size + Math.floor((a.x + ((b.x - a.x) * i) / 20) / CELL)] === Ground.Water) return true;
  return false;
}
