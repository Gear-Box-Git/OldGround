/** Reed Age: thatch, poles and smoke. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';

function hut(k: Kit, r = 2.9): void {
  k.drum(r * 0.78, r * 0.78, 1.15, 10, S.reedWall, { y: 0.15 });
  for (let i = 0; i < 6; i++) k.box(0.16, 1, 0.16, S.wood, { x: Math.sin(i * 1.047) * r * 0.88, z: Math.cos(i * 1.047) * r * 0.88 });
  k.box(0.9, 0.95, 0.15, S.door, { z: r * 0.78, y: 0.15 });
  k.drum(r * 1.12, r * 1.06, 0.28, 14, S.thatchDark, { y: 0.95 }).drum(r * 1.06, r * 0.5, 1.15, 14, S.thatch, { y: 1.22 }).drum(r * 0.5, 0.14, 0.78, 14, S.thatch, { y: 2.36 }).ball(0.17, S.thatchDark, { y: 3.15 });
}
const pot = (k: Kit, x: number, z: number, s = 1): void => { k.drum(0.3 * s, 0.42 * s, 0.4 * s, 7, S.mudDark, { x, z }).drum(0.42 * s, 0.2 * s, 0.35 * s, 7, S.mud, { x, z, y: 0.4 * s }); };
export const flag = (k: Kit, x: number, z: number, h: number): void => {
  const f = [[x, h, z], [x, h - 1.4, z], [x + 1.4, h - 1.5, z - 0.3], [x + 2.7, h - 1.2, z + 0.1], [x + 2.7, h + 0.1, z + 0.1], [x + 1.4, h - 0.1, z - 0.3]];
  k.box(0.18, h + 0.3, 0.18, S.wood, { x, z }).faces([f, [...f].reverse()], TEAM);
};

export const reed: AgeStyle = {
  hall(k) {
    k.box(11, 2.2, 5.4, S.reedWall).box(1.4, 1.9, 0.2, S.door, { z: 2.72 }).gable(11, 3.6, 5.4, S.thatch, S.thatchDark, { y: 2.1 }, 1.1);
    for (let i = 0; i <= 10; i++) for (const side of [-1, 1]) k.box(0.13, 0.12, 5.5, S.thatchDark, { x: -5.8 + i * 1.16, y: 3.75, z: side * 1.95, rx: side * 0.93 });
    for (const x of [-6.1, 6.1]) { k.box(0.24, 2.4, 0.24, S.woodDark, { x, y: 5.1, rx: 0.5, z: -0.2 }).box(0.24, 2.4, 0.24, S.woodDark, { x, y: 5.1, rx: -0.5, z: 0.2 }); }
    flag(k, 7.6, 3, 7.5);
    k.group({ z: 8.5 }, () => { for (let i = 0; i < 7; i++) k.ball(0.32, S.boulder, { x: Math.sin(i * 0.9) * 1, z: Math.cos(i * 0.9) * 1 }, 0.7, 3); k.drum(0.4, 0, 1, 5, S.glow, { y: 0.1 }); });
  },
  home: k => hut(k, 2.7),
  building(k, kind) {
    switch (kind) {
      case 'house': hut(k, 3.1); break;
      case 'granary': k.box(4.6, 0.3, 3.8, S.wood, { y: 1.1 }); for (const x of [-1.9, 1.9]) for (const z of [-1.5, 1.5]) k.box(0.25, 1.2, 0.25, S.woodDark, { x, z }); k.box(4.2, 1.9, 3.4, S.reedWall, { y: 1.35 }).gable(4.2, 1.8, 3.4, S.thatch, S.thatchDark, { y: 3.2 }, 0.6); break;
      case 'barracks': k.box(6.4, 1.8, 3.4, S.reedWall, { z: -1.6 }).gable(6.4, 1.9, 3.4, S.thatch, S.thatchDark, { y: 1.75, z: -1.6 }, 0.6); flag(k, -3.4, 1.6, 5); for (let i = 0; i < 5; i++) k.box(0.08, 2.3, 0.08, S.wood, { x: 0.6 + i * 0.5, z: 1.8, rx: -0.25 }); k.box(2.6, 0.12, 0.12, S.wood, { x: 1.6, y: 1.4, z: 1.45 }); break;
      case 'kiln': k.drum(2, 1.5, 1.6, 9, S.mudDark).drum(1.5, 0.6, 1.3, 9, S.mud, { y: 1.6 }).box(0.9, 0.9, 0.3, S.glow, { z: 1.75, rx: -0.2 }); pot(k, 2.5, 1.4); pot(k, 3, 0.4, 1.2); pot(k, -2.6, 1.2); break;
      case 'market': for (const x of [-2, 2]) { k.box(3.2, 0.8, 1.5, S.wood, { x }); for (const px of [-1.4, 1.4]) k.box(0.12, 2.6, 0.12, S.wood, { x: x + px, z: 0.9 }).box(0.12, 3.1, 0.12, S.wood, { x: x + px, z: -0.9 }); k.box(3.6, 0.12, 2.5, TEAM, { x, y: 2.75, rx: 0.2 }); pot(k, x - 0.8, 1.7, 0.8); } break;
      case 'well': k.drum(1.7, 1.6, 1.1, 10, [S.boulder, S.woodDark]).box(0.2, 3, 0.2, S.wood, { x: 1.8 }).box(0.2, 3, 0.2, S.wood, { x: -1.8 }).gable(4, 0.9, 1.6, S.thatch, S.thatchDark, { y: 2.9 }, 0.3); break;
      case 'shrine': k.drum(2.8, 2.6, 0.5, 10, S.boulder); for (let i = 0; i < 5; i++) { const a = i * 1.257; k.box(0.8, 2.4 + (i % 2) * 0.7, 0.6, S.stoneDark, { x: Math.sin(a) * 2, y: 0.4, z: Math.cos(a) * 2, ry: a }, 0.75); } k.drum(0.5, 0.25, 1.5, 6, S.gold, { y: 0.5 }); break;
      default: k.box(6, 1.9, 4, S.reedWall).gable(6, 1.9, 4, S.thatch, S.thatchDark, { y: 1.8 }, 0.6).box(2.4, 1.5, 0.2, S.door, { z: 2.05 });
    }
  },
  wall: null, tower: null,
};
