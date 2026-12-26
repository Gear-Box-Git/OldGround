/** Builds a map from a seed. Same seed, same map, on every machine. */
import { clamp, dcos, dsin, dist, smoothstep, TAU } from '../core/dmath.ts';
import { fbm, makeRng, noise2, rand, randRange } from '../core/rng.ts';
import { CELL, shapeMound, TOWN_RADIUS } from '../geometry.ts';
import { Ground, type Good, type MapKind, type MapState } from '../types.ts';

const WATER = 4;

export interface MapSpec { name: string; about: string; hills: number; ridge: number; river: boolean; ruins: number }
export const MAPS: Record<MapKind, MapSpec> = {
  'two-rivers': { name: 'Two Rivers', about: 'A flat delta where every metre of height counts. Good for learning.', hills: 7, ridge: 14, river: true, ruins: 0 },
  'broken-ridge': { name: 'The Broken Ridge', about: 'Hills everywhere, so blind spots decide the match.', hills: 20, ridge: 34, river: false, ruins: 0 },
  'seven-ruins': { name: 'Seven Ruins', about: 'Empty mounds dot the map, each with unknown gifts inside.', hills: 11, ridge: 20, river: true, ruins: 7 },
};

/** Cells along a side: 128 (512 m) for two players, up to 256 (1 km) for eight. */
export const mapSizeFor = (players: number): number => (players <= 2 ? 128 : players <= 4 ? 176 : 256);

export function generateMap(kind: MapKind, players: number, seed: number, takeId: () => number): MapState {
  const spec = MAPS[kind], size = mapSizeFor(players), w = size + 1, width = size * CELL;
  const rng = makeRng(seed ^ 0x51ed27);
  const map: MapState = {
    kind, size, height: new Float32Array(w * w), ground: new Uint8Array(size * size),
    waterLevel: WATER, version: 1, deposits: [], starts: [],
  };

  // Starts stand on a ring, evenly spaced, with the ring turned by the seed.
  const turn = rand(rng) * TAU, ring = width * (players <= 2 ? 0.31 : 0.35);
  for (let i = 0; i < players; i++) {
    const a = turn + (i / players) * TAU;
    map.starts.push({
      x: Math.round(width / 2 + dsin(a) * ring), z: Math.round(width / 2 + dcos(a) * ring),
    });
  }

  // Rivers run beside the starts, never through them.
  const rivers = spec.river ? [0.2, 0.5] : [];
  const riverSide = rand(rng) < 0.5 ? 1 : -1;
  const riverX = (r: number, z: number): number => {
    let x = width / 2 + riverSide * (r - 0.35) * width * 1.15 + noise2(z / 95, r * 31, seed + 5) * 34 + noise2(z / 38, r * 17, seed + 6) * 9;
    for (const s of map.starts) {
      const gap = x - s.x, keep = 74 * (1 - smoothstep(60, 150, Math.abs(z - s.z)));
      if (Math.abs(gap) < keep) x = s.x + (gap < 0 ? -keep : keep);
    }
    return x;
  };
  /** 1 at a ford, where the river is shallow enough to walk and drive across. */
  const ford = (r: number, z: number): number => {
    let f = 0;
    for (const at of [0.2, 0.5, 0.8]) f = Math.max(f, 1 - smoothstep(9, 20, Math.abs(z - (at + (r - 0.35) * 0.3) * width)));
    return f;
  };

  for (let iz = 0; iz < w; iz++) for (let ix = 0; ix < w; ix++) {
    const x = ix * CELL, z = iz * CELL;
    const rolling = fbm(x / 110, z / 110, seed + 1, 4);
    const ridges = 1 - Math.abs(noise2(x / 150, z / 150, seed + 2)) * 2;
    let h = 9 + rolling * spec.hills + smoothstep(0.35, 1, ridges) * spec.ridge * smoothstep(-0.3, 0.6, noise2(x / 190, z / 190, seed + 3));
    let start = Infinity;
    for (const s of map.starts) start = Math.min(start, dist(x, z, s.x, s.z));
    h = 8.5 + (Math.max(h, 6.2) - 8.5) * smoothstep(TOWN_RADIUS, TOWN_RADIUS + 75, start);
    for (const r of rivers) {
      const bank = 1 - smoothstep(9, 27, Math.abs(x - riverX(r, z)));
      const bed = 1.2 + ford(r, z) * (WATER + 0.35 - 1.2);
      h += (Math.min(h, bed) - h) * bank;
    }
    map.height[iz * w + ix] = h;
  }
  for (const s of map.starts) shapeMound(map, s.x, s.z, 8.5, 0);

  for (let cz = 0; cz < size; cz++) for (let cx = 0; cx < size; cx++) {
    const i = cz * w + cx, H = map.height;
    const h = (H[i] + H[i + 1] + H[i + w] + H[i + w + 1]) / 4;
    const slope = Math.max(Math.abs(H[i] - H[i + w + 1]), Math.abs(H[i + 1] - H[i + w]));
    const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL;
    let start = Infinity;
    for (const s of map.starts) start = Math.min(start, dist(x, z, s.x, s.z));
    let g: Ground = Ground.Grass;
    if (h < WATER) g = Ground.Water;
    else if (h < WATER + 0.9) g = Ground.Sand;
    else if (h > 24 || slope > 5.5) g = Ground.Rock;
    else if (start > 58 && fbm(x / 60, z / 60, seed + 9, 3) > 0.13) g = Ground.Forest;
    map.ground[cz * size + cx] = g;
  }

  // Nobody starts without timber: plant a grove where the woods are too far off.
  for (const s of map.starts) {
    let near = 0;
    for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Forest && dist(((c % size) + 0.5) * CELL, (Math.floor(c / size) + 0.5) * CELL, s.x, s.z) < 90) near++;
    for (let t = 0; t < 24 && near < 30; t++) {
      const a = rand(rng) * TAU, gx = clamp(s.x + dsin(a) * 80, 20, width - 20), gz = clamp(s.z + dcos(a) * 80, 20, width - 20);
      for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Grass) {
        const d = dist(((c % size) + 0.5) * CELL, (Math.floor(c / size) + 0.5) * CELL, gx, gz);
        if (d < 16 + noise2(c * 0.37, 4, seed) * 4) { map.ground[c] = Ground.Forest; near++; }
      }
    }
  }

  // Each start gets fair clay and metal nearby; more lies further out.
  const place = (good: Good, ox: number, oz: number, near: number, far: number): void => {
    for (let t = 0; t < 60; t++) {
      const a = rand(rng) * TAU, d = randRange(rng, near, far) + t * 0.4;
      const x = clamp(ox + dsin(a) * d, 24, width - 24), z = clamp(oz + dcos(a) * d, 24, width - 24);
      const g = map.ground[Math.floor(z / CELL) * size + Math.floor(x / CELL)];
      if (g === Ground.Water || g === Ground.Sand) continue;
      if (map.deposits.some(p => dist(p.x, p.z, x, z) < 24) || map.starts.some(s => dist(s.x, s.z, x, z) < 46)) continue;
      map.deposits.push({ id: takeId(), good, x: Math.round(x), z: Math.round(z) });
      return;
    }
  };
  for (const s of map.starts) { place('clay', s.x, s.z, 50, 66); place('metal', s.x, s.z, 56, 78); }
  for (let i = 0; i < players * 5; i++) place(i % 2 ? 'metal' : 'clay', width / 2, width / 2, 0, width * 0.47);
  return map;
}
