/** What stands and sails on the water: piers, rafts, buoys and trade ships. War boats are with the armies. */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { flag, pot } from './ages/reed.ts';

/** A plank pier on posts, `length` long from the shore at z = 0 out to sea. The water line is y = 0. */
export function pier(length: number, seed: number): BufferGeometry {
  const k = new Kit(seed), deck = 1.05, wide = 3.6, planks = Math.round(length / 0.72);
  k.vary = 0.12;
  for (let i = 0; i < planks; i++) k.box(wide + (k.random() - 0.5) * 0.5, 0.17, 0.64, i % 4 === 1 ? S.straw : S.scaffold, { y: deck, z: (i + 0.5) * (length / planks), ry: (k.random() - 0.5) * 0.04 });
  for (let z = 1.5; z < length; z += 4.2) for (const x of [-1, 1]) {
    k.drum(0.2, 0.18, 6.2, 7, S.wood, { x: x * (wide / 2 - 0.1), y: -4.2, z });
    if (z + 4.2 >= length || z < 3) k.drum(0.24, 0.24, 0.9, 7, S.woodDark, { x: x * (wide / 2 - 0.1), y: 1.3, z });
  }
  for (const x of [-1, 1]) k.box(0.2, 0.22, length, S.wood, { x: x * (wide / 2 - 0.35), y: deck - 0.2, z: length / 2 });
  // Goods that wait for a ship, and a crane to lift them.
  const end = length - 3;
  k.box(1.1, 0.8, 1, S.wood, { x: -1, y: deck + 0.17, z: end - 3, ry: 0.2 }).box(0.9, 0.7, 0.9, S.scaffold, { x: -0.9, y: deck + 0.97, z: end - 3.1, ry: 0.5 }).box(1, 0.7, 0.9, S.reedWall, { x: 0.9, y: deck + 0.17, z: 5, ry: -0.3 });
  for (let i = 0; i < 3; i++) k.drum(0.36, 0.44, 0.85, 9, [S.wood, S.scaffold], { x: 1.05, y: deck + 0.17, z: end - 5.4 + i * 1 });
  k.ball(0.45, S.sack, { x: -1, y: deck + 0.5, z: 6.6 }, 0.8, 5).ball(0.45, S.sack, { x: -0.5, y: deck + 0.5, z: 7.3 }, 0.8, 5);
  k.box(0.3, 4.6, 0.3, S.wood, { x: 1.2, y: deck, z: end }).box(0.22, 0.22, 4.4, S.wood, { x: 1.2, y: deck + 4.3, z: end + 1.2, rx: -0.22 }).box(0.05, 2.2, 0.05, S.sack, { x: 1.2, y: deck + 2.6, z: end + 3.1 }).box(0.7, 0.6, 0.7, S.scaffold, { x: 1.2, y: deck + 2.1, z: end + 3.1 });
  k.group({ y: deck }, () => flag(k, -1.5, length - 0.7, 4.4));
  return k.geometry();
}

/** A float of logs and reeds about 9 m wide. Whatever stands on it stands at y = 0; the water line is 0.55 m below. */
export function raft(k: Kit): void {
  const wide = 9, logs = k.fine ? 11 : 5;
  for (let i = 0; i < logs; i++) k.drum(0.36, 0.36, wide, 7, [S.wood, S.straw], { x: ((i + 0.5) / logs - 0.5) * wide, y: -0.55, z: -wide / 2, rx: Math.PI / 2 });
  k.box(wide - 0.3, 0.22, wide - 0.3, [S.thatchDark, S.scaffold], { y: -0.24 });
  if (!k.fine) return;
  for (const x of [-1, 1]) k.box(0.24, 0.24, wide + 0.4, S.wood, { x: x * (wide / 2 - 0.25), y: -0.1 });
  for (const z of [-1, 1]) k.box(wide + 0.4, 0.2, 0.24, S.wood, { y: -0.02, z: z * (wide / 2 - 0.25) });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.drum(0.17, 0.14, 4.6, 6, S.woodDark, { x: x * (wide / 2 + 0.1), y: -3.2, z: z * (wide / 2 + 0.1) });
}

/** A home on a raft: one wide dome of thatch over a low wall. */
export function dome(k: Kit, v = 0): void {
  const r = 3.5, rings = 6, turn = 16, straw = [S.thatch, S.thatchPale][v % 2];
  k.drum(r * 0.84, r * 0.84, 1.2, 12, S.reedWall);
  for (let i = 0; i < 10; i++) k.box(0.16, 1.15, 0.16, S.wood, { x: Math.sin(i * 0.628) * r * 0.93, z: Math.cos(i * 0.628) * r * 0.93 });
  k.box(1.1, 1.15, 0.2, S.door, { z: r * 0.84 });
  const at = (j: number): [number, number] => { const a = (j / rings) * Math.PI * 0.5; return [Math.cos(a) ** 0.85 * r * 1.13, 0.95 + Math.sin(a) * 2.75]; };
  for (let j = 0; j < rings; j++) { const [r0, y0] = at(j), [r1, y1] = at(j + 1); k.drum(r0, Math.max(0.05, r1), y1 - y0, turn, j === 0 ? S.thatchDark : straw, { y: y0, ry: v }); }
  k.ball(0.35, S.thatchDark, { y: 3.8 }, 1, 5);
  if (k.fine) { pot(k, 3.4, 2.9); pot(k, -3.4, 3, 0.8); }
}

export function buoy(): BufferGeometry {
  const k = new Kit(8);
  k.drum(0.5, 0.42, 0.5, 9, TEAM, { y: -0.15 }).drum(0.07, 0.05, 2, 5, S.wood, { y: 0.3 }).cloth([[[0, 2.2, 0], [0, 1.5, 0], [1, 1.85, 0.15]]], TEAM);
  return k.geometry();
}

/** A deep trader about 13 m long: high ends, a wide belly full of goods and one big striped sail. The water line is y = 0. */
export function trader(): BufferGeometry {
  const k = new Kit(9), deck = 1.1, ribs = [[-6.4, 0.7, 3.1], [-5, 1.6, 2.2], [-2.4, 2.1, 1.5], [1.2, 2.1, 1.4], [4, 1.5, 1.8], [5.8, 0.6, 2.7], [7, 0.08, 3.6]];
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [z0, w0, h0] = ribs[i], [z1, w1, h1] = ribs[i + 1], end = i === 0 || i >= ribs.length - 3;
    for (const s of [-1, 1]) {
      const low = [[s * w0 * 0.5, -0.7, z0], [s * w1 * 0.5, -0.7, z1], [s * w1 * 0.95, h1 * 0.45, z1], [s * w0 * 0.95, h0 * 0.45, z0]], high = [low[3], low[2], [s * w1, h1, z1], [s * w0, h0, z0]];
      const inner = [[s * w0, h0, z0], [s * w1, h1, z1], [s * w1 * 0.9, deck, z1], [s * w0 * 0.9, deck, z0]], rail = [[s * w0, h0, z0], [s * w1, h1, z1], [s * w1 * 1.05, h1 + 0.14, z1], [s * w0 * 1.05, h0 + 0.14, z0]];
      const way = (p: number[][]): number[][] => (s > 0 ? [...p].reverse() : p);
      k.faces([way(low), way(high), way(inner)], [S.woodDark, end ? S.wood : TEAM, S.wood]).cloth([way(rail)], S.scaffold);
    }
    k.faces([[[-w0 * 0.9, deck, z0], [-w1 * 0.9, deck, z1], [w1 * 0.9, deck, z1], [w0 * 0.9, deck, z0]]], S.scaffold);
  }
  k.faces([[[-0.7, 3.1, -6.4], [0.7, 3.1, -6.4], [0.35, -0.7, -6.4], [-0.35, -0.7, -6.4]]], S.wood);
  k.box(2.4, 1.5, 2.2, S.reedWall, { y: deck, z: -4.5 }).box(2.8, 0.2, 2.6, S.thatch, { y: deck + 1.5, z: -4.5 }).drum(0.1, 0.1, 3.4, 5, S.woodDark, { x: 1.1, y: -0.6, z: -6, rx: -0.4 });
  k.drum(0.16, 0.1, 9, 7, S.wood, { y: 0.4, z: 0.6 }).box(6.8, 0.17, 0.17, S.woodDark, { y: 8.6, z: 0.78 });
  const rows = 5, sail = (u: number, v: number): number[] => [u * 3.1, 8.5 - v * 5.3, 0.9 + Math.sin(v * Math.PI * 0.85) * 1.4 * (1 - u * u * 0.35)], bands: [number, number, number][] = [[-1, -0.6, S.canvas], [-0.6, -0.2, TEAM], [-0.2, 0.2, S.canvas], [0.2, 0.6, TEAM], [0.6, 1, S.canvas]];
  for (const [a, b, paint] of bands) for (let r = 0; r < rows; r++) k.cloth([[sail(a, r / rows), sail(a, (r + 1) / rows), sail(b, (r + 1) / rows), sail(b, r / rows)]], paint);
  for (const [x, z] of [[-0.8, -1.8], [0.7, -2], [0.8, 2.4], [-0.7, 2.7]]) k.box(1, 0.75, 1, x * z > 0 ? S.wood : S.reedWall, { x, y: deck, z, ry: z });
  for (const [x, z] of [[-1, 0.2], [1, 0.1], [0, 3.6]]) k.drum(0.34, 0.42, 0.8, 9, S.clay, { x, y: deck, z });
  k.ball(0.45, S.sack, { x: 0, y: deck + 0.35, z: -1 }, 0.8, 5).ball(0.4, S.sack, { x: 0.3, y: deck + 0.3, z: 2 }, 0.8, 5);
  return k.geometry();
}
