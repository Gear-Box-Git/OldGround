/** Seeded randomness. The state lives in the world, so saves and replays carry it. */
export interface RngState { s: number }

export const makeRng = (seed: number): RngState => ({ s: seed >>> 0 });

/** Next number in [0, 1). mulberry32. */
export function rand(r: RngState): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randInt = (r: RngState, n: number): number => Math.floor(rand(r) * n);
export const randRange = (r: RngState, a: number, b: number): number => a + rand(r) * (b - a);

/** Stateless hash of a lattice point, in [0, 1). */
export function hash2(x: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1]. */
export function noise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 2 - 1;
}

export function fbm(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, z, seed + i * 101) * amp;
    x = x * 2.03 + 17.1; z = z * 2.03 + 9.2; amp *= 0.5;
  }
  return sum;
}
