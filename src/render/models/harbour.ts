/** Piers of the last two ages, for the landing of a town and for its docks. The pier runs out over the water along +z from the bank at z = 0, and the water line is y = 0. */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { BOXES } from './ages/signal.ts';

/** A slab of concrete on piles, `long` metres out, with a red crane at its end and boxes waiting by the bank. `v` picks how they are stacked. */
export function quay(k: Kit, long = 22, boxes = true, v = 0): void {
  const deck = 1.5, wide = 5.4;
  k.box(wide, 1.1, long + 5, [S.concreteShade, S.concrete], { y: deck - 1.1, z: (long - 5) / 2 }).box(wide + 0.3, 0.3, long + 5.2, S.concreteDark, { y: deck - 0.75, z: (long - 5) / 2 });
  for (let z = 1; z < long; z += 4.2) for (const x of [-2.2, 2.2]) k.box(0.7, 4, 0.7, S.concreteDark, { x, y: deck - 4.6, z });
  if (k.fine) for (let z = 1; z < long; z += 3) for (const x of [-2.75, 2.75]) k.drum(0.2, 0.26, 0.4, 7, S.gunmetal, { x: x * 0.93, y: deck, z });
  // The crane: a pale column and a long red arm that reaches back over the boxes.
  k.box(1.5, 0.6, 1.5, S.concreteDark, { y: deck, z: long - 4 }).box(0.75, 8, 0.75, S.concreteShade, { y: deck, z: long - 4 }, 0.8).box(1.3, 1.2, 1.4, S.crane, { y: deck + 7.2, z: long - 4 }).box(1.32, 0.55, 0.5, S.pane, { y: deck + 7.6, z: long - 4.8 });
  k.box(0.55, 0.5, 13, S.crane, { y: deck + 8.4, z: long - 7.2 }).box(1.1, 0.8, 1.4, S.concreteDark, { y: deck + 8, z: long - 1.4 }).box(0.06, 3.2, 0.06, S.gunmetal, { y: deck + 5.2, z: long - 11.4 }).box(1.2, 0.16, 0.5, S.gunmetal, { y: deck + 5.1, z: long - 11.4 });
  if (boxes) for (let i = 0; i < 4; i++) for (let j = 0; j < 1 + ((i + v) % 3 === 0 ? 1 : 0); j++) k.box(4, 1.9, 2.1, BOXES[(i + j * 2 + v) % BOXES.length], { x: 0, y: deck + j * 1.92, z: 0.6 + i * 2.35 });
  else { for (let i = 0; i < 5; i++) k.box(1.3, 1.1, 1.3, [S.scaffold, S.wood][i % 2], { x: (i % 2 ? 1 : -1) * 1.1, y: deck, z: 0.6 + i * 1.6, ry: i * 0.3 }); k.box(3.6, 1.5, 2.6, S.brick, { y: deck, z: -2.8 }).box(3.9, 0.3, 2.9, TEAM, { y: deck + 1.5, z: -2.8 }); }
}

const both = (draw: (k: Kit) => void): BufferGeometry => {
  const a = new Kit(6), b = new Kit(6); a.vary = b.vary = 0.02; b.fine = false; draw(a); draw(b);
  const g = a.geometry(); g.userData.far = b.geometry(); return g;
};

/** Sides of a trading hull, from stern to bow. */
function sides(k: Kit, ribs: readonly (readonly [number, number, number])[], paint: number, band: number, deck: number): void {
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [z0, w0, h0] = ribs[i], [z1, w1, h1] = ribs[i + 1];
    for (const s of [-1, 1]) { const low = [[s * w0 * 0.75, -0.6, z0], [s * w1 * 0.75, -0.6, z1], [s * w1, h1 - 0.4, z1], [s * w0, h0 - 0.4, z0]], top = [[s * w0, h0 - 0.4, z0], [s * w1, h1 - 0.4, z1], [s * w1, h1 + 0.25, z1], [s * w0, h0 + 0.25, z0]]; k.faces(s > 0 ? [low.reverse(), top.reverse()] : [low, top], [paint, band]); }
    k.faces([[[-w0, h0, z0], [-w1, h1, z1], [w1, h1, z1], [w0, h0, z0]]], deck);
  }
  const [z, w, h] = ribs[0];
  k.faces([[[-w, h + 0.25, z], [w, h + 0.25, z], [w * 0.75, -0.6, z], [-w * 0.75, -0.6, z]]], band);
}

/** Boats that carry goods in the later ages. */
export const TRADERS = {
  /** A small steamer with one tall funnel. */
  steamer: () => both(k => {
    sides(k, [[-5.4, 1.1, 1.3], [-3.6, 1.6, 1.1], [1, 1.7, 1.05], [4, 1, 1.35], [5.8, 0.08, 1.9]], S.gunmetal, TEAM, S.scaffold);
    k.box(2, 1.4, 3.2, S.linen, { y: 1.1, z: -2.2 }).box(2.4, 0.16, 3.7, S.wood, { y: 2.5, z: -2.2 }).box(2.02, 0.5, 2.4, S.pane, { y: 1.65, z: -2.2 });
    k.drum(0.42, 0.36, 3, 10, [S.gunmetal, S.ember], { y: 1.1, z: 0.2 }).drum(0.44, 0.42, 0.55, 10, TEAM, { y: 2.9, z: 0.2 }).drum(0.09, 0.05, 4.4, 5, S.wood, { y: 1, z: 2.9 });
    for (const [x, z] of [[-0.6, 1.7], [0.5, 2], [0, 3.2]]) k.box(0.9, 0.8, 0.9, S.scaffold, { x, y: 1.1, z, ry: x });
  }),
  /** A coaster with boxes on its deck. */
  freighter: () => both(k => {
    sides(k, [[-7.6, 1.5, 1.7], [-5, 2, 1.4], [3, 2.05, 1.35], [6, 1.3, 1.8], [8.2, 0.08, 2.5]], S.gunmetal, TEAM, S.concreteShade);
    k.box(3.2, 2.6, 2.4, S.concrete, { y: 1.5, z: -5.4 }).box(3.4, 0.55, 2.2, S.pane, { y: 3.1, z: -5.2 }).box(3.6, 0.2, 2.8, S.concrete, { y: 4.1, z: -5.4 }).drum(0.5, 0.45, 1.6, 9, [TEAM, S.ember], { y: 4.2, z: -6.1 });
    for (let r = 0; r < 4; r++) for (const x of [-0.95, 0.95]) for (let h = 0; h < 1 + ((r + (x > 0 ? 1 : 0)) % 2); h++) k.box(1.8, 1.3, 2.1, BOXES[(r * 2 + h + (x > 0 ? 1 : 0)) % BOXES.length], { x, y: 1.45 + h * 1.32, z: -2.8 + r * 2.2 });
  }),
} as const;
