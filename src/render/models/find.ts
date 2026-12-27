/** What the smokes on the land turn out to be: a family by its cart, or goods that someone left behind. */
import type { BufferGeometry } from 'three';
import type { Find } from '../../sim/index.ts';
import { Kit } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { pot, woodpile } from './ages/reed.ts';

function hearth(k: Kit): void {
  for (let i = 0; i < 7; i++) k.ball(0.26, S.boulder, { x: Math.sin(i * 0.898) * 0.85, z: Math.cos(i * 0.898) * 0.85, ry: i }, 0.8, 4, 0.1);
  for (let i = 0; i < 3; i++) k.drum(0.12, 0.09, 1.2, 5, S.ember, { x: Math.sin(i * 2.1) * 0.45, z: Math.cos(i * 2.1) * 0.45, y: 0.1, rx: -Math.cos(i * 2.1) * 0.7, rz: Math.sin(i * 2.1) * 0.7 });
}
/** Skins over a ridge pole, open at the front. */
function shelter(k: Kit, x: number, z: number, ry: number): void {
  k.group({ x, z, ry }, () => {
    k.gable(3.4, 2.3, 3, S.canvas, S.door, { y: 0.05 }, 0.25);
    for (const s of [-1.9, 1.9]) k.box(0.13, 2.7, 0.13, S.wood, { x: s });
  });
}
function cart(k: Kit, x: number, z: number, ry: number): void {
  k.group({ x, z, ry }, () => {
    k.box(1.7, 0.7, 2.7, S.wood, { y: 0.65 }).box(0.12, 0.12, 2.2, S.woodDark, { x: 0.6, y: 0.5, z: 2.2, rx: 0.22 }).box(0.12, 0.12, 2.2, S.woodDark, { x: -0.6, y: 0.5, z: 2.2, rx: 0.22 });
    for (const s of [-1, 1]) k.drum(0.68, 0.68, 0.16, 12, S.woodDark, { x: s * 1.02 + 0.08, y: 0.68, rz: Math.PI / 2 }, false);
    for (let i = 0; i < 4; i++) k.ball(0.5, i % 2 ? S.sack : S.linen, { x: i % 2 ? 0.4 : -0.4, y: 1.55, z: i < 2 ? -0.6 : 0.5, ry: i }, 0.7, 5);
  });
}

/** `y` gives the height of the ground beside the middle. */
export function findModel(kind: Find['kind'], amount: number, y: (x: number, z: number) => number): BufferGeometry {
  const k = new Kit(23), at = (x: number, z: number, draw: () => void): void => { k.group({ x, y: y(x, z) - 0.05, z }, draw); }; k.vary = 0.06; k.grounded = 0.18;
  at(0, 0, () => hearth(k));
  if (kind === 'family') {
    at(-3.6, -1.6, () => shelter(k, 0, 0, 0.7));
    if (amount > 5) at(1.4, -4.6, () => shelter(k, 0, 0, -0.25));
    at(4.2, -0.4, () => cart(k, 0, 0, 0.5));
    at(2.4, 2.8, () => { pot(k, 0, 0); pot(k, 0.8, 0.3, 0.8); });
    return k.geometry();
  }
  // Old posts of a place that somebody once lived in.
  for (const [i, h] of [1.9, 1.2, 2.3, 0.8, 1.6].entries()) { const a = 2.4 + i * 0.62, x = Math.sin(a) * 5, z = Math.cos(a) * 5; at(x, z, () => k.box(0.28, h, 0.28, S.woodDark, { rx: Math.sin(i * 3) * 0.16, rz: Math.cos(i * 5) * 0.16 })); }
  if (kind === 'timber') { at(-2.8, 0.4, () => woodpile(k, 0, 0, 0.5)); at(2.6, -1.8, () => woodpile(k, 0, 0, -0.7)); at(2.2, 2.2, () => woodpile(k, 0, 0, 1.4)); }
  else if (kind === 'metal') for (const [x, z, s] of [[-2.6, 0.3, 1], [2.4, -1.6, 0.8]]) at(x, z, () => { for (let i = 0; i < 6; i++) k.box(0.42 * s, 0.24 * s, 1.1 * s, S.iron, { x: ((i % 3) - 1) * 0.55 * s, y: Math.floor(i / 3) * 0.26 * s, ry: i > 2 ? 0.3 : 0 }); });
  else for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 2.4 + (i % 3) * 0.6; at(Math.sin(a) * r, Math.cos(a) * r, () => pot(k, 0, 0, 1.1 + (i % 3) * 0.3)); }
  return k.geometry();
}
