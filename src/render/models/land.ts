/** What stands on the open land: the walls of forgotten towns, lookouts, and rare goods where they lie. */
import type { BufferGeometry } from 'three';
import type { Rare } from '../../sim/index.ts';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { flag } from './ages/reed.ts';
import { horse } from './figures.ts';

/** The height of the ground at a place, measured from the ground in the middle. */
type Lie = (x: number, z: number) => number;
const TURN = Math.PI * 2;

/** What is left on top of an old mound: a broken ring of wall, stumps of towers and the columns of a hall. No roofs, and nothing in anyone's colour. */
export function ruinModel(seed: number, y: Lie): BufferGeometry {
  const k = new Kit(seed * 97 + 5); k.vary = 0.09; k.grounded = 0.22;
  const pale = [S.stone, S.stoneDark, WEATHERED], paint = (): number => pale[Math.floor(k.random() * 3)];
  const on = (x: number, z: number, ry: number, draw: () => void): void => { k.group({ x, y: y(x, z) - 0.25, z, ry }, draw); };
  const pieces = 26, R = 24.5, gap = Math.floor(k.random() * pieces);
  for (let i = 0; i < pieces; i++) {
    const a = (i / pieces) * TURN, near = Math.min((i - gap + pieces) % pieces, (gap - i + pieces) % pieces), x = Math.sin(a) * R, z = Math.cos(a) * R;
    // A gate that nobody shuts any more, and stretches that have fallen.
    if (near < 2 || k.random() < 0.24) { if (k.random() < 0.7) on(x * 1.04, z * 1.04, a + k.random(), () => k.box(1.6 + k.random(), 0.8, 1.2, paint(), { rz: 0.15 })); continue; }
    const wide = (TURN * R) / pieces + 0.3, h = 1.5 + k.random() * 2.6;
    if (i % 5 === 2) { on(x, z, a, () => k.drum(2.5, 2.3, h + 1.4, 9, paint(), {}, false).drum(1.7, 1.7, 0.12, 9, S.stoneDark, { y: h + 1.36 }, false).box(1.3, 1, 0.9, paint(), { x: 1.3, y: h + 1.3, z: 0.7, ry: 0.6 })); continue; }
    on(x, z, a, () => {
      const c = paint();
      k.box(wide, h * 0.62, 1.7, c).box(wide * 0.62, h * 0.38, 1.5, c, { x: (k.random() - 0.5) * wide * 0.36, y: h * 0.6 });
      if (k.random() < 0.4) k.box(1.1, 0.9, 1.4, c, { x: (k.random() - 0.5) * wide * 0.5, y: h * 0.96 });
    });
  }
  // The hall: a floor, and two rows of columns broken at different heights.
  const turn = k.random() * TURN;
  k.group({ ry: turn }, () => {
    k.box(13, 0.5, 9, S.stoneDark, { y: -0.1 }).box(11.6, 0.4, 7.6, S.stone, { y: 0.38 });
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const h = 1.1 + k.random() * 3.6; k.drum(0.62, 0.56, h, 9, S.stone, { x: (i - 2) * 2.5, y: 0.75, z: s * 2.9 }); if (h > 3.7) k.box(1.6, 0.4, 1.6, S.stone, { x: (i - 2) * 2.5, y: 0.7 + h, z: s * 2.9 }); }
    k.drum(0.55, 0.55, 3.4, 9, S.stone, { x: 0.6, y: 1.25, z: 0.5, rz: Math.PI / 2, ry: 0.5 });
  });
  // Footings of houses, and scrub that has come up between them.
  for (let i = 0; i < 9; i++) {
    const a = turn + i * 0.7 + 0.3, r = 13.5 + (i % 3) * 2.3, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (i % 3) on(x, z, a, () => { const c = paint(); k.box(4.2, 0.9, 0.6, c, { z: 1.5 }).box(0.6, 1.3, 3.4, c, { x: 2 }).box(0.6, 0.6, 2.2, c, { x: -2, z: 0.4 }); });
    else on(x, z, a, () => { k.ball(1 + k.random() * 0.5, S.leafDark, { y: 0.5 }, 0.7, 5).ball(0.8, S.leaf, { x: 1, y: 0.4, z: 0.4 }, 0.7, 5); });
  }
  return k.geometry();
}

/** A timber tower on four legs. `progress` goes from the posts to the roof. */
export function lookoutModel(progress: number, y: Lie): BufferGeometry {
  const k = new Kit(31), up = Math.floor(Math.min(1, progress) * 4), H = 9.2, foot = 2.1, head = 1.25; k.vary = 0.07; k.grounded = 0.15;
  const legs = up === 0 ? 3.4 : up === 1 ? 6.4 : H, at = (h: number): number => foot + (head - foot) * (h / H);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const low = Math.min(0, y(x * foot, z * foot)) - 0.3, a = [x * foot, low, z * foot], b = [x * at(legs), legs, z * at(legs)], t = 0.17;
    const ring = (p: number[]): number[][] => [[p[0] - t, p[1], p[2] + t], [p[0] + t, p[1], p[2] + t], [p[0] + t, p[1], p[2] - t], [p[0] - t, p[1], p[2] - t]];
    const A = ring(a), B = ring(b);
    k.faces([[A[0], A[1], B[1], B[0]], [A[1], A[2], B[2], B[1]], [A[2], A[3], B[3], B[2]], [A[3], A[0], B[0], B[3]], B], S.wood);
    k.group({ x: x * foot, y: y(x * foot, z * foot), z: z * foot }, () => k.ball(0.5, S.boulder, {}, 0.7, 4, 0.12));
  }
  // Cross beams, so it does not look as if the wind could take it.
  for (const h of [2.6, 5.4, 8]) if (h < legs) for (let s = 0; s < 4; s++) k.group({ y: h, ry: (s * Math.PI) / 2 }, () => { const w = at(h); k.box(w * 2 + 0.5, 0.22, 0.2, S.scaffold, { z: w }); if (h < 6) k.box(0.18, 3.5, 0.14, S.scaffold, { x: -w * 0.8, y: 0, z: w * 0.98, rz: -0.72 }); });
  if (up < 1) { for (let i = 0; i < 5; i++) k.box(0.3, 0.3, 4.4, S.scaffold, { x: 3.4 + (i % 3) * 0.4, y: y(3.6, 0) + Math.floor(i / 3) * 0.32, z: 0 }); return k.geometry(); }
  // The ladder leans on the south side.
  for (const x of [-0.42, 0.42]) k.box(0.12, legs + 0.3, 0.12, S.woodDark, { x, z: foot + 0.7, rx: -Math.atan((foot + 0.7 - head) / H) });
  for (let h = 0.6; h < legs; h += 0.75) k.box(0.84, 0.09, 0.1, S.woodDark, { y: h, z: foot + 0.7 + (head - foot - 0.7) * (h / H) });
  if (up < 2) return k.geometry();
  k.box(4.6, 0.28, 4.6, S.reedWall, { y: H });
  if (up < 3) return k.geometry();
  for (let s = 0; s < 4; s++) k.group({ y: H + 0.28, ry: (s * Math.PI) / 2 }, () => { k.box(4.6, 0.95, 0.16, s % 2 ? S.reedWall : S.scaffold, { z: 2.2 }).box(0.24, 2.6, 0.24, S.wood, { x: -2.1, z: 2.1 }); });
  // A strip of cloth all round tells whose it is from far off.
  for (let s = 0; s < 4; s++) k.box(4.75, 0.5, 0.12, TEAM, { x: s === 1 ? 2.3 : s === 3 ? -2.3 : 0, y: H + 0.62, z: s === 0 ? 2.3 : s === 2 ? -2.3 : 0, ry: s % 2 ? Math.PI / 2 : 0 });
  if (progress < 1) return k.geometry();
  k.drum(3.6, 0.25, 2.5, 4, S.thatch, { y: H + 2.75, ry: Math.PI / 4 }, false).drum(3.7, 3.6, 0.2, 4, S.thatchDark, { y: H + 2.6, ry: Math.PI / 4 }, false);
  k.group({ y: H + 4.6 }, () => flag(k, 0, 0, 3.6));
  return k.geometry();
}

/** A rare good as it lies on the land. People work it where it is, so it looks the same with and without them. */
export function rareModel(good: Rare, seed: number, y: Lie): BufferGeometry {
  const k = new Kit(seed * 61 + 7); k.vary = 0.07; k.grounded = 0.15;
  const on = (x: number, z: number, ry: number, draw: () => void, scale = 1): void => { k.group({ x, y: y(x, z), z, ry }, draw, scale); };
  switch (good) {
    case 'salt':
      // Shallow pans where water dries, and the heaps raked up beside them.
      for (const [x, z, w, d] of [[-3.6, -2.6, 6, 4.4], [3.2, -3, 5.4, 4.6], [-3.2, 2.7, 6.4, 4.6], [3.5, 2.5, 5, 4.8]]) on(x, z, 0, () => { k.box(w, 0.42, d, S.mudDark, { y: -0.12 }).box(w - 0.7, 0.44, d - 0.7, [S.mudDark, SALT], { y: -0.1 }).box(w * 0.4, 0.45, d * 0.4, [SALT, BRINE], { x: w * 0.12, y: -0.09, z: d * 0.08 }); });
      for (const [x, z, r] of [[-0.2, -0.2, 1.5], [6.8, 0.2, 1.8], [-7, 0.4, 1.6], [0.2, 5.9, 1.3], [5.4, 5.8, 1.1]]) on(x, z, 0, () => k.drum(r, 0.12, r * 1.15, 9, SALT));
      break;
    case 'amber': {
      for (let i = 0; i < 10; i++) { const a = i * 0.63 + 0.4, r = 5.2 + (i % 3) * 0.8; on(Math.sin(a) * r, Math.cos(a) * r, i, () => k.ball(1 + k.random() * 1.2, S.boulder, {}, 0.75, 5, 0.12)); }
      k.drum(3.7, 2.4, 0.3, 11, [S.mudDark, S.furrow], { y: -0.05 });
      for (let i = 0; i < 15; i++) { const a = i * 2.4, r = 1 + (i % 5) * 1.15; on(Math.sin(a) * r, Math.cos(a) * r, i, () => k.ball(0.42 + k.random() * 0.55, i % 3 ? S.amber : HONEY, { y: 0.4 }, 0.85, 4, 0.12)); }
      on(-5.6, 3.6, 0.7, () => { k.drum(0.34, 0.28, 3.6, 7, S.trunk).drum(0.3, 0.22, 2.6, 7, S.trunk, { y: 1.4, x: 0.1, rz: -0.9 }).ball(0.3, S.amber, { x: 0.4, y: 1.7, z: 0.2 }, 1.4, 4); });
      break;
    }
    case 'horses': {
      const posts = 14, R = 7.6;
      for (let i = 0; i < posts; i++) {
        const a = (i / posts) * TURN, b = ((i + 1) / posts) * TURN, x = Math.sin(a) * R, z = Math.cos(a) * R, X = Math.sin(b) * R, Z = Math.cos(b) * R;
        on(x, z, 0, () => k.box(0.24, 1.7, 0.24, S.wood, { y: -0.1 }));
        if (i === 0) continue;
        for (const h of [0.6, 1.25]) { const p = [x, y(x, z) + h, z], q = [X, y(X, Z) + h, Z], up = (v: number[]): number[] => [v[0], v[1] + 0.17, v[2]]; k.faces([[p, q, up(q), up(p)], [q, p, up(p), up(q)]], S.scaffold); }
      }
      [[-2.8, 2, 0.6], [2.6, 3.4, 1.9], [1.4, -3.6, 4.9], [-3.8, -2.6, 5.9], [4.6, -0.8, 3.4]].forEach(([x, z, ry], i) => on(x, z, ry, () => horse(k, COATS[i]), 1.3));
      on(-0.4, 0.2, 0.3, () => k.box(2.6, 0.6, 0.9, S.woodDark).box(2.3, 0.2, 0.6, S.straw, { y: 0.5 }));
      break;
    }
    case 'dye': {
      // Low bushes in rows, vats, and lengths of new cloth drying in the wind.
      for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { const x = -7 + i * 1.75, z = -5.6 + r * 1.9; on(x, z, i, () => { k.ball(0.75, S.leafDark, { y: 0.35 }, 0.75, 4).ball(0.42, i % 2 ? MADDER : S.violet, { x: 0.1, y: 0.85, z: 0.12 }, 0.7, 4).ball(0.3, S.violet, { x: -0.4, y: 0.7, z: 0.3 }, 0.7, 3); }); }
      for (const [x, z, c] of [[5.2, -3.4, MADDER], [6.6, -0.6, S.violet], [4.2, -0.6, WOAD]]) on(x, z, 0, () => k.drum(1.05, 1.15, 1.2, 11, S.wood).drum(0.92, 0.92, 0.08, 11, c, { y: 1.16 }));
      for (const [z, colours] of [[3.4, [S.violet, MADDER, WOAD]], [5.6, [MADDER, S.violet, S.amber]]] as const) {
        for (const x of [-5.6, 0, 5.6]) on(x, z, 0, () => k.box(0.2, 3.1, 0.2, S.wood));
        k.box(11.4, 0.1, 0.1, S.woodDark, { y: y(0, z) + 2.9, z });
        colours.forEach((c, i) => { const x = -3.9 + i * 3.8 + (i > 1 ? 0.4 : 0), h = y(x, z) + 2.95; k.cloth([[[x - 1.4, h - 2.2, z + 0.35], [x + 1.4, h - 2.1, z + 0.2], [x + 1.4, h, z], [x - 1.4, h, z]]], c); });
      }
      break;
    }
    case 'oil':
      for (const [x, z, r] of [[0, 0.6, 3.4], [3.6, 2.4, 1.9], [-3.6, -1.6, 2.2], [1.6, -4, 1.3]]) on(x, z, 0, () => k.drum(r + 0.5, r + 0.3, 0.16, 13, S.furrowDark, { y: 0.02 }).drum(r, r, 0.08, 13, TAR, { y: 0.14 }));
      for (let i = 0; i < 7; i++) { const a = i * 0.95 + 0.5, r = 6 + (i % 2) * 0.9; on(Math.sin(a) * r, Math.cos(a) * r, i, () => k.ball(0.9 + k.random() * 0.8, i % 3 ? S.boulder : TAR, {}, 0.65, 5, 0.12)); }
      // Three poles over the seep, a rope and a bucket.
      on(0, 0.6, 0, () => { for (let i = 0; i < 3; i++) { const a = (i / 3) * TURN + 0.4; k.box(0.2, 6.4, 0.2, S.wood, { x: Math.sin(a) * 2.6, z: Math.cos(a) * 2.6, rx: -Math.cos(a) * 0.4, rz: Math.sin(a) * 0.4 }); } k.box(0.07, 3.9, 0.07, S.sack, { y: 1.7 }).drum(0.4, 0.5, 0.8, 8, S.woodDark, { y: 1.1 }); });
      for (const [x, z] of [[5, -1.6], [5.9, -0.7], [6, -2.2]]) on(x, z, 0, () => k.drum(0.5, 0.5, 1.3, 9, [S.wood, TAR]));
  }
  return k.geometry();
}
const WEATHERED = 0xbfb096, COATS = [0x8a5a34, 0xa9835a, 0x6e6a64, 0xd9cbb0, 0x7a4326];
const SALT = 0xf4f1ea, BRINE = 0xb9d3d1, HONEY = 0xb8701f, MADDER = 0xb23a56, WOAD = 0x3b5fa0, TAR = 0x211c1c;
