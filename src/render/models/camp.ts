/** A supply camp: round tents, a flag, and a heap of sacks that shows how much bread is left. */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { flag, pot, woodpile } from './ages/reed.ts';

function tent(k: Kit, r: number): void {
  k.drum(r, r * 0.97, 1.5, 14, S.canvas).drum(r * 1.01, r * 1.01, 0.22, 14, TEAM, { y: 1.28 }).drum(r * 1.07, r * 0.2, 1.35, 14, S.linen, { y: 1.5 }).drum(r * 0.2, r * 0.16, 0.3, 8, S.wood, { y: 2.8 });
  k.box(1, 1.3, 0.16, S.door, { z: r * 0.97 });
  for (let i = 0; i < 6; i++) k.box(0.08, 0.5, 0.08, S.wood, { x: Math.sin(i * 1.047 + 0.5) * r * 1.35, z: Math.cos(i * 1.047 + 0.5) * r * 1.35 });
}

/** `y` gives the height of the ground beside the middle of the camp. */
export function camp(progress: number, grain: number, y: (x: number, z: number) => number): BufferGeometry {
  const k = new Kit(11); k.vary = 0.05; k.grounded = 0.18;
  const tents = [[-3.1, -1.8, 2.3, 0.5], [2.6, -3, 1.9, -0.3], [-2.4, 3.3, 1.7, 1.3]], up = Math.floor(Math.min(1, progress) * 4);
  tents.forEach(([x, z, r, ry], i) => {
    // The tents go up one after another. Before that there is a bundle of cloth and poles.
    if (up > i) k.group({ x, y: y(x, z) - 0.15, z, ry }, () => tent(k, r));
    else k.group({ x, y: y(x, z), z, ry }, () => k.box(2, 0.4, 1, S.canvas).box(2.6, 0.14, 0.2, S.wood, { y: 0.4, z: 0.2 }).box(2.6, 0.14, 0.2, S.wood, { y: 0.4, z: -0.2 }));
  });
  if (up > 0) k.group({ x: 4.6, y: y(4.6, 0.6), z: 0.6 }, () => flag(k, 0, 0, 5.6));
  k.group({ x: 2.4, y: y(2.4, 2.2), z: 2.2 }, () => {
    k.box(3.6, 0.16, 2.8, S.wood);
    // Up to ten sacks, in three tiers.
    const spots: number[][] = [];
    for (let t = 0; t < 3; t++) for (let i = 0; i < [6, 3, 1][t]; i++) spots.push(t === 0 ? [(i % 3 - 1) * 1.05, 0.46, (i < 3 ? -1 : 1) * 0.6] : t === 1 ? [(i - 1) * 0.95, 1.02, 0] : [0, 1.55, 0]);
    spots.slice(0, Math.min(10, Math.ceil(grain / 20))).forEach(([x, h, z], i) => k.ball(0.56, i % 3 ? S.sack : S.straw, { x, y: h, z, ry: i }, 0.68, 5));
  });
  k.group({ x: -0.2, y: y(-0.2, 0.4), z: 0.4 }, () => { for (let i = 0; i < 7; i++) k.ball(0.24, S.boulder, { x: Math.sin(i * 0.898) * 0.8, z: Math.cos(i * 0.898) * 0.8, ry: i }, 0.8, 4, 0.1); k.drum(0.3, 0, 0.7, 5, S.ember, { y: 0.05 }); });
  if (up > 1) { k.group({ y: y(-5, 1) }, () => { woodpile(k, -5, 1.2, 0.4); pot(k, 0.4, -4.2); pot(k, 1, -4.8, 0.8); }); }
  return k.geometry();
}
