/** Bronze Age: mud brick, lime wash, flat roofs and awnings. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { flag, pot } from './reed.ts';

function block(k: Kit, w: number, h: number, d: number, colour: number, x = 0, y = 0, z = 0): void {
  const dark = colour === S.lime ? S.limeShade : S.mudDark, t = 0.3;
  k.box(w, h, d, [colour, dark], { x, y, z }, 0.95);
  // A low parapet round the roof.
  const W = w * 0.95, D = d * 0.95;
  for (const s of [-1, 1]) k.box(W, 0.42, t, colour, { x, y: y + h, z: z + s * (D / 2 - t / 2) }).box(t, 0.42, D - t * 2, colour, { x: x + s * (W / 2 - t / 2), y: y + h, z });
  // Ends of the roof beams show through the front.
  if (k.fine && w > 3.4) for (let i = 0; i < 4; i++) k.box(0.17, 0.17, 0.2, S.door, { x: x + (i - 1.5) * w * 0.21, y: y + h - 0.32, z: z + D / 2 });
}
const opening = (k: Kit, x: number, y: number, z: number, w = 0.55, h = 0.7): void => { k.box(w, h, 0.14, S.door, { x, y, z }); };
function awning(k: Kit, x: number, y: number, z: number, w = 2.5, d = 2.1): void {
  for (const px of [-1, 1]) for (const pz of [-1, 1]) k.box(0.1, 1.35, 0.1, S.wood, { x: x + px * w * 0.42, y, z: z + pz * d * 0.4 });
  k.box(w, 0.12, d, TEAM, { x, y: y + 1.32, z, rz: 0.07 });
}
function battlements(k: Kit, length: number, y: number, z: number, colour: number): void {
  const n = Math.max(2, Math.round(length / 1.25));
  for (let i = 0; i < n; i++) k.box(0.66, 0.66, 0.5, colour, { x: -length / 2 + ((i + 0.5) / n) * length, y, z });
}
export { battlements };

export const bronze: AgeStyle = {
  hall(k) {
    const tiers = [[15.5, 12.4, 0], [12.4, 9.8, -0.5], [9.4, 7.4, -0.9]], high = 2.6;
    tiers.forEach(([w, d, z], i) => k.box(w, high, d, [i % 2 ? S.mudPale : S.mud, S.mudPale], { y: i * high, z }, 0.92));
    k.box(5, 3.1, 4, S.lime, { y: 7.8, z: -1.2 }, 0.97).box(5.7, 0.5, 4.7, S.gold, { y: 10.8, z: -1.2 }).box(4.9, 0.3, 3.9, S.gold, { y: 11.3, z: -1.2 }).box(1.3, 2, 0.2, S.door, { y: 7.8, z: 0.8 });
    // One stair climbs all three tiers, on a ramp of its own.
    const steps = 18, foot = 9.6, top = 1.6;
    for (let i = 0; i < steps; i++) { const h = ((i + 1) / steps) * 7.8; k.box(2.7, h, (foot - top) / steps + 0.02, [i % 2 ? S.limeShade : S.lime, S.lime], { z: foot - ((i + 0.5) / steps) * (foot - top) }); }
    for (const x of [-1.6, 1.6]) for (let i = 0; i < 6; i++) k.box(0.5, ((i + 1) / 6) * 7.8 + 0.4, (foot - top) / 6 + 0.02, S.mud, { x, z: foot - ((i + 0.5) / 6) * (foot - top) });
    flag(k, -4.8, 7.4, 7.6); flag(k, 3.2, 7.4, 7.6);
    for (const x of [-6.6, 6.6]) for (const z of [-4.6, 4.4]) pot(k, x * 0.93, z * 0.93, 1.2, 2.6);
  },
  home(k, v) {
    const colour = v % 5 === 1 || v % 7 === 3 ? S.lime : [S.mud, S.mudPale, S.mudDark][v % 3], w = 4.1 + ((v * 7) % 5) * 0.24, d = 3.7 + ((v * 3) % 4) * 0.25, h = 2.5 + ((v * 5) % 6) * 0.36;
    block(k, w, h, d, colour);
    const front = d / 2 - 0.02;
    opening(k, w * 0.2, 0, front, 0.85, 1.5); opening(k, -w * 0.24, h * 0.52, front - 0.04); if (h > 3.2) opening(k, w * 0.22, h * 0.62, front - 0.05, 0.5, 0.6);
    if (k.fine) for (const s of [-1, 1]) k.box(0.14, 0.6, 0.5, S.door, { x: s * (w / 2 - 0.05), y: h * 0.5, z: -d * 0.12 });
    const up = v % 6;
    if (up < 2) { block(k, w * 0.52, 1.5 + (v % 2) * 0.5, d * 0.55, v % 4 ? colour : S.lime, -w * 0.18, h, -d * 0.15); opening(k, -w * 0.18, h + 0.55, d * 0.115, 0.42, 0.5); if (v % 4 < 2) pot(k, w * 0.28, d * 0.2, 0.85, h); }
    else if (up < 4) { awning(k, 0.2, h, 0, w * 0.6, d * 0.6); pot(k, -w * 0.34, -d * 0.25, 0.8, h); }
    else if (up === 4) { pot(k, -0.7, -0.6, 0.95, h); pot(k, 0.1, -0.7, 0.8, h); pot(k, 0.9, 0.5, 0.9, h); }
    else if (k.fine) for (let i = 0; i < 6; i++) k.box(0.42, 0.07, 0.07, S.wood, { x: w * 0.3, y: h + 0.1 + i * 0.05, z: -d * 0.3 + i * 0.35 });
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': for (const x of [-2.1, 2.1]) k.drum(2, 1.9, 2.9, 14, S.mud, { x }).ball(1.9, S.mudPale, { x, y: 2.9 }, 1.05, 7).box(0.8, 1.2, 0.3, S.door, { x, z: 1.85 }); break;
      case 'barracks': block(k, 8, 2.4, 2.6, S.mud, 0, 0, -2.4); k.box(8, 0.2, 5, S.sack, { z: 1.2 }).box(3, 0.08, 1.2, TEAM, { y: 0.2, z: 1.4 }); flag(k, -3.8, 2.6, 5.4); flag(k, 2.4, 2.6, 5.4); for (const x of [-2.4, 0, 2.4]) opening(k, x, 0, -1.05, 0.9, 1.6); break;
      case 'kiln': k.drum(2.8, 1.5, 4.4, 4, S.mudDark, { ry: Math.PI / 4 }).box(1.4, 1.1, 0.4, S.glow, { z: 1.9 }).drum(0.7, 0.6, 1, 8, S.mud, { y: 4.4 }); block(k, 2.4, 1.8, 2.4, S.mud, 3.1, 0, 0.4); break;
      case 'market': k.box(8, 0.25, 6, S.limeShade); for (const x of [-2.6, 0, 2.6]) { awning(k, x, 0.8, 0.2); k.box(1.9, 0.9, 1.1, S.wood, { x, y: 0.2, z: 0.2 }); } break;
      case 'well': k.box(4.4, 0.4, 4.4, S.lime).drum(1.3, 1.2, 1.1, 10, [S.lime, S.woodDark], { y: 0.4 }); awning(k, 0, 1.6, 0); break;
      case 'shrine': block(k, 5, 1.4, 4.6, S.lime); block(k, 3, 2.6, 2.8, S.lime, 0, 1.4, -0.4); k.drum(0.9, 0, 1.2, 4, S.gold, { y: 4.4, z: -0.4, ry: Math.PI / 4 }); opening(k, 0, 1.4, 1.05, 0.9, 1.7); break;
      case 'stable': block(k, 7.6, 2.4, 3, S.mud, 0, 0, -1.8); for (let i = 0; i < 3; i++) k.box(1.6, 1.7, 0.2, S.door, { x: -2.4 + i * 2.4, z: -0.3 }); for (let i = 0; i < 5; i++) k.box(0.16, 1.1, 0.16, S.wood, { x: -3.6 + i * 1.8, z: 3 }); k.box(7.4, 0.14, 0.14, S.wood, { y: 0.8, z: 3 }); break;
      case 'workshop': block(k, 6.6, 3, 4, S.mudDark, 0, 0, -1); k.box(3.6, 2.2, 0.2, S.door, { z: 1.05 }).box(4, 0.4, 0.4, S.wood, { y: 0.1, z: 2.4, ry: 0.2 }).box(4, 0.4, 0.4, S.wood, { y: 0.4, z: 2.8, ry: -0.1 }); break;
      default: this.home(k, kind === 'house' ? 3 : 0); block(k, 2.6, 2.2, 3, S.lime, 3, 0, -0.4);
    }
  },
  clutter(k, v) { if (v % 3 === 0) { k.box(1.1, 0.7, 0.9, S.wood).box(1, 0.6, 0.8, S.scaffold, { x: 0.2, y: 0.7, ry: 0.4 }); } else for (let i = 0; i < 3; i++) pot(k, Math.sin(i * 2 + v) * 0.6, Math.cos(i * 2 + v) * 0.6, 0.9 + (i % 2) * 0.3); },
  wall(k, length) {
    k.box(length, 5.2, 1.7, [S.mud, S.mudPale], {}, 0.99); battlements(k, length, 5.2, 0.6, S.mud);
    if (k.fine) for (let i = 0; i < 3; i++) k.box(0.2, 0.2, 0.3, S.door, { x: (i - 1) * length * 0.3, y: 4, z: 0.85 });
  },
  tower(k) {
    k.box(5, 8, 5, S.mud, {}, 0.92).box(5, 0.5, 5, [S.mudDark, S.mudPale], { y: 7.8 });
    for (let i = 0; i < 4; i++) k.group({ ry: i * Math.PI / 2 }, () => battlements(k, 5, 8.3, 2.22, S.mud));
    opening(k, 0, 4.4, 2.36, 0.45, 1.2);
    if (k.fine) for (const x of [-1.4, 0, 1.4]) k.box(0.2, 0.2, 0.25, S.door, { x, y: 7, z: 2.36 });
  },
  gate(k, width) {
    for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.4) }, () => { k.box(2.1, 6.6, 3, S.mud, {}, 0.95); battlements(k, 2.1, 6.6, 1.1, S.mud); battlements(k, 2.1, 6.6, -1.1, S.mud); });
    k.box(width - 1.6, 1.3, 2.2, [S.mud, S.mudPale], { y: 4.6 }).box(width - 1.8, 0.3, 2.4, S.wood, { y: 4.35 }); battlements(k, width - 2.4, 5.9, 0.8, S.mud);
    k.box(1.7, 1.5, 0.08, TEAM, { y: 3.9, z: 1.25 });
  },
};
