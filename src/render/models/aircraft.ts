/** Aircraft, nose at +z, with y = 0 through the middle of the body. The propeller is a model of its own, because it spins. */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';

/** A flat wing between two chords, [x, front z, back z, y], as thick as `t`. `paints` go from the body to the tip. */
function wing(k: Kit, a: readonly number[], b: readonly number[], t: number, paints: readonly number[]): void {
  const n = paints.length, at = (u: number, i: number): number => a[i] + (b[i] - a[i]) * u;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const p = i / n, q = (i + 1) / n, P = [s * at(p, 0), at(p, 3)], Q = [s * at(q, 0), at(q, 3)];
    const top = [[P[0], P[1] + t, at(p, 1)], [Q[0], Q[1] + t, at(q, 1)], [Q[0], Q[1] + t, at(q, 2)], [P[0], P[1] + t, at(p, 2)]], low = top.map(([x, y, z]) => [x, y - t, z]).reverse();
    const front = [low[3], low[2], top[1], top[0]], back = [low[1], low[0], top[3], top[2]], tip = [low[2], low[1], top[2], top[1]];
    const faces = [top, low, front, back, ...(i === n - 1 ? [tip] : [])];
    k.faces(s > 0 ? faces : faces.map(f => [...f].reverse()), paints[i]);
  }
}

/** A body through round cuts, [z, radius, y]. */
function body(k: Kit, cuts: readonly (readonly [number, number, number])[], paints: readonly number[], squash = 1): void {
  const n = k.fine ? 10 : 6, ring = ([z, r, y]: readonly [number, number, number]): number[][] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.sin(a) * r, y + Math.cos(a) * r * squash, z]; });
  for (let i = 0; i + 1 < cuts.length; i++) {
    const A = ring(cuts[i]), B = ring(cuts[i + 1]), polys: number[][][] = [], round: number[][][] = [];
    for (let j = 0; j < n; j++) { polys.push([A[j], B[j], B[j + 1], A[j + 1]]); const d = [j, j, j + 1, j + 1].map(m => { const a = (m / n) * Math.PI * 2; return [Math.sin(a), Math.cos(a), 0.01]; }); round.push(d); }
    k.faces(polys, paints[i % paints.length], {}, round);
  }
}

const both = (draw: (k: Kit) => void): BufferGeometry => {
  const a = new Kit(9), b = new Kit(9); a.vary = b.vary = 0; b.fine = false; draw(a); draw(b);
  const g = a.geometry(); g.userData.far = b.geometry(); return g;
};

export const AIRCRAFT = {
  /** One low wing in white and the owner's colour, as over the harbour in the picture. */
  propeller: () => both(k => {
    body(k, [[-4.6, 0.12, 0.25], [-2.6, 0.42, 0.12], [0, 0.68, 0], [2.2, 0.66, 0], [2.9, 0.5, 0]], [S.steel, S.steel, S.steel, S.gunmetal]);
    k.ball(0.42, S.gold, { z: 2.95 }, 1, 4);
    wing(k, [0.4, 1.75, -0.55, -0.35], [6.2, 1.2, -0.35, 0.15], 0.16, [S.linen, TEAM, S.linen, TEAM, S.linen]);
    wing(k, [0.1, -3.4, -4.6, 0.3], [2.1, -3.75, -4.6, 0.32], 0.1, [TEAM, S.linen]);
    k.faces([[[0.06, 0.3, -3.3], [0.06, 1.75, -4.4], [0.06, 1.7, -5], [0.06, 0.2, -4.8]], [[-0.06, 0.2, -4.8], [-0.06, 1.7, -5], [-0.06, 1.75, -4.4], [-0.06, 0.3, -3.3]]], TEAM);
    k.ball(0.5, S.curtain, { y: 0.55, z: 0.2 }, 0.8, 5);
    if (k.fine) for (const x of [-1.5, 1.5]) k.box(0.1, 0.95, 0.12, S.steelDark, { x, y: -1.15, z: 1.1 }).drum(0.34, 0.34, 0.2, 8, S.rubber, { x: x - 0.1, y: -1.2, z: 1.1, rz: -Math.PI / 2 }, false);
  }),
  spinner: () => both(k => { for (const r of [0, 2.094, 4.189]) k.box(0.2, 1.5, 0.07, S.gunmetal, { rz: r }, 0.6); }),

  /** Swept wings and a tail in the owner's colour. */
  jet: () => both(k => {
    body(k, [[-4.6, 0.42, 0.05], [-3, 0.62, 0.05], [0.5, 0.72, 0], [3, 0.5, 0], [5.4, 0.04, -0.08]], [S.steelDark, S.steel, S.steel, S.steel], 0.9);
    k.drum(0.4, 0.4, 0.05, 8, S.ember, { y: 0.05, z: -4.62, rx: -Math.PI / 2 });
    wing(k, [0.45, 2.0, -2.2, -0.1], [4.7, -2.3, -3.4, -0.1], 0.13, [S.steel, S.linen, TEAM]);
    wing(k, [0.3, -3.1, -4.6, 0.1], [2, -4.4, -5.2, 0.15], 0.1, [S.steel, TEAM]);
    for (const s of [-1, 1]) { const f = [[s * 0.45, 0.3, -2.6], [s * 0.95, 2.1, -4.3], [s * 0.95, 2.05, -5], [s * 0.45, 0.2, -4.5]]; k.faces([f, [...f].reverse()], TEAM); k.box(0.42, 0.55, 2.6, S.steelDark, { x: s * 0.75, y: -0.42, z: 0.2 }); }
    k.ball(0.46, S.curtain, { y: 0.5, z: 2.1 }, 0.8, 5);
    if (k.fine) for (const [x, z] of [[0, 3], [-0.9, -1.2], [0.9, -1.2]]) k.box(0.1, 0.8, 0.12, S.steelDark, { x, y: -1.15, z }).drum(0.26, 0.26, 0.16, 7, S.rubber, { x: x - 0.08, y: -1.25, z, rz: -Math.PI / 2 }, false);
  }),
} as const;
/** How high the body rides above the runway. */
export const STANCE = 1.52;
