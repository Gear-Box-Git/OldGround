/** Bronze Age: mud brick, lime wash, flat roofs and awnings. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { flag } from './reed.ts';

function block(k: Kit, w: number, h: number, d: number, colour: number, x = 0, y = 0, z = 0): void {
  const dark = colour === S.lime ? S.limeShade : S.mudDark, t = 0.28;
  k.box(w, h, d, [colour, dark], { x, y, z }, 0.95);
  // A low parapet round the roof.
  const W = w * 0.95, D = d * 0.95;
  for (const s of [-1, 1]) k.box(W, 0.45, t, colour, { x, y: y + h, z: z + s * (D / 2 - t / 2) }).box(t, 0.45, D, colour, { x: x + s * (W / 2 - t / 2), y: y + h, z });
}
const opening = (k: Kit, x: number, y: number, z: number, w = 0.55, h = 0.7): void => { k.box(w, h, 0.14, S.door, { x, y, z }); };
function awning(k: Kit, x: number, y: number, z: number): void {
  for (const px of [-1, 1]) for (const pz of [-0.8, 0.8]) k.box(0.09, 1.3, 0.09, S.wood, { x: x + px, y, z: z + pz });
  k.box(2.5, 0.1, 2.1, TEAM, { x, y: y + 1.3, z, rz: 0.07 });
}
function battlements(k: Kit, length: number, y: number, z: number, colour: number): void {
  const n = Math.max(2, Math.round(length / 1.25));
  for (let i = 0; i < n; i++) k.box(0.62, 0.62, 0.45, colour, { x: -length / 2 + ((i + 0.5) / n) * length, y, z });
}
export { battlements };

export const bronze: AgeStyle = {
  hall(k) {
    k.box(15, 2.6, 12, [S.mud, S.mudDark], {}, 0.93).box(11.4, 2.6, 9, [S.mud, S.mudDark], { y: 2.6, z: -0.6 }, 0.93).box(7.6, 2.4, 6, [S.mud, S.mudDark], { y: 5.2, z: -1.1 }, 0.93);
    k.box(4.4, 2.9, 3.6, S.lime, { y: 7.6, z: -1.3 }).box(5.2, 0.5, 4.4, S.gold, { y: 10.4, z: -1.3 }).box(1.1, 1.8, 0.2, S.door, { y: 7.6, z: 0.55 });
    for (let i = 0; i < 13; i++) k.box(2.3, 0.62, 0.72, i % 2 ? S.lime : S.limeShade, { y: i * 0.585, z: 7.4 - i * 0.6 });
    flag(k, -4.6, 6.6, 7); flag(k, 3.4, 6.6, 7);
  },
  home(k, v) {
    const colour = v % 4 === 1 ? S.lime : v % 3 ? S.mud : 0xcf9a68, w = 4.6 + (v % 3) * 0.6, h = 2.7 + (v % 2) * 0.8;
    block(k, w, h, 4.4, colour);
    opening(k, 0.9, 0, 2.2, 0.8, 1.5); opening(k, -1, 1.5, 2.18);
    if (v % 5 < 2) block(k, 2.2, 1.5, 2.2, colour, -0.9, h, -0.8);
    if (v % 3 === 0) awning(k, 0.7, h, 0.4);
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': for (const x of [-2.1, 2.1]) k.drum(1.95, 1.8, 2.6, 12, S.mud, { x }).drum(1.8, 1.1, 1.3, 12, S.mud, { x, y: 2.6 }).drum(1.1, 0.2, 0.6, 12, S.mudDark, { x, y: 3.9 }).box(0.8, 1.2, 0.3, S.door, { x, z: 1.85 }); break;
      case 'barracks': block(k, 8, 2.4, 2.6, S.mud, 0, 0, -2.4); k.box(8, 0.2, 5, S.mudDark, { z: 1.2 }).box(3, 0.08, 1.2, TEAM, { y: 0.2, z: 1.4 }); flag(k, -3.8, 2.6, 5.4); flag(k, 2.4, 2.6, 5.4); for (const x of [-2.4, 0, 2.4]) opening(k, x, 0, -1.05, 0.9, 1.6); break;
      case 'kiln': k.drum(2.8, 1.5, 4.4, 4, S.mudDark, { ry: Math.PI / 4 }).box(1.4, 1.1, 0.4, S.glow, { z: 1.9 }).drum(0.7, 0.6, 1, 8, S.mud, { y: 4.4 }); block(k, 2.4, 1.8, 2.4, S.mud, 3.1, 0, 0.4); break;
      case 'market': k.box(8, 0.25, 6, S.limeShade); for (const x of [-2.6, 0, 2.6]) { awning(k, x, 0.8, 0.2); k.box(1.9, 0.9, 1.1, S.wood, { x, y: 0.2, z: 0.2 }); } break;
      case 'well': k.box(4.4, 0.4, 4.4, S.lime).drum(1.3, 1.2, 1.1, 10, [S.lime, S.woodDark], { y: 0.4 }); awning(k, 0, 1.6, 0); break;
      case 'shrine': block(k, 5, 1.4, 4.6, S.lime); block(k, 3, 2.6, 2.8, S.lime, 0, 1.4, -0.4); k.drum(0.9, 0, 1.2, 4, S.gold, { y: 4.4, z: -0.4, ry: Math.PI / 4 }); opening(k, 0, 1.4, 1.05, 0.9, 1.7); break;
      case 'stable': block(k, 7.6, 2.4, 3, S.mud, 0, 0, -1.8); for (let i = 0; i < 3; i++) k.box(1.6, 1.7, 0.2, S.door, { x: -2.4 + i * 2.4, z: -0.3 }); for (let i = 0; i < 5; i++) k.box(0.16, 1.1, 0.16, S.wood, { x: -3.6 + i * 1.8, z: 3 }); k.box(7.4, 0.14, 0.14, S.wood, { y: 0.8, z: 3 }); break;
      case 'workshop': block(k, 6.6, 3, 4, S.mudDark, 0, 0, -1); k.box(3.6, 2.2, 0.2, S.door, { z: 1.05 }).box(4, 0.4, 0.4, S.wood, { y: 0.1, z: 2.4, ry: 0.2 }).box(4, 0.4, 0.4, S.wood, { y: 0.4, z: 2.8, ry: -0.1 }); break;
      default: this.home(k, kind === 'house' ? 3 : 0); block(k, 2.6, 2.2, 3, S.lime, 3, 0, -0.4);
    }
  },
  wall(k, length) { k.box(length, 5, 1.5, S.mud, {}, 0.99); battlements(k, length, 5, 0.52, S.mud); },
  tower(k) {
    k.box(4.4, 7.6, 4.4, S.mud, {}, 0.94).box(4.5, 0.5, 4.5, S.mudDark, { y: 7.4 });
    for (let i = 0; i < 4; i++) k.group({ ry: i * Math.PI / 2 }, () => battlements(k, 4.4, 7.8, 1.95, S.mud));
    opening(k, 0, 4.2, 2.1, 0.4, 1.1);
  },
};
