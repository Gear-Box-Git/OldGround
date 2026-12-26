/** Reed Age: thatch, poles and smoke. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';

/** A round hut under a wide straw roof whose edge is uneven, like cut straw. */
function hut(k: Kit, r = 2.9, v = 0): void {
  const straw = [S.thatch, S.thatchPale, S.thatch][v % 3], edge = r * 1.2, sides = 16;
  k.drum(r * 0.8, r * 0.8, 1.15, 12, S.reedWall, { y: 0.1 });
  for (let i = 0; i < 9; i++) k.box(0.17, 1.05, 0.17, S.wood, { x: Math.sin(i * 0.698) * r * 0.95, z: Math.cos(i * 0.698) * r * 0.95 });
  k.box(1, 1, 0.2, S.door, { z: r * 0.8, y: 0.1 });
  const ring = (r0: number, y: number, wild: number): number[][] => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2, w = Math.sin(i * 12.99 + v * 4.1) * wild;
    return [Math.sin(a) * r0 * (1 + w * 0.045), y + w * 0.09, Math.cos(a) * r0 * (1 + w * 0.045)];
  });
  const rings = [ring(edge * 0.93, 0.78, 1), ring(edge, 0.98, 1), ring(edge * 0.86, 1.62, 0.5), ring(edge * 0.55, 2.42, 0.4), ring(edge * 0.2, 3, 0.2), ring(edge * 0.07, 3.28, 0)];
  for (let j = 0; j + 1 < rings.length; j++) {
    const polys: number[][][] = [], round: number[][][] = [], up = j === 0 ? -0.6 : 0.9 + j * 0.25;
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides, p = [rings[j][i], rings[j][n], rings[j + 1][n], rings[j + 1][i]];
      polys.push(p); round.push(p.map(([x, , z]) => { const l = Math.hypot(x, z) || 1; return [x / l, up, z / l]; }));
    }
    k.faces(polys, j === 0 ? S.thatchDark : straw, {}, round);
  }
  k.ball(0.27, S.thatchDark, { y: 3.32 }, 0.9, 4);
}
export const pot = (k: Kit, x: number, z: number, s = 1, y = 0): void => { if (k.fine) k.drum(0.26 * s, 0.42 * s, 0.4 * s, 8, S.mudDark, { x, y, z }).drum(0.42 * s, 0.2 * s, 0.36 * s, 8, S.mud, { x, z, y: y + 0.4 * s }).drum(0.2 * s, 0.25 * s, 0.1 * s, 8, [S.mudDark, S.door], { x, z, y: y + 0.76 * s }); };
export const flag = (k: Kit, x: number, z: number, h: number): void => {
  const f = [[x, h, z], [x, h - 1.5, z], [x + 1.4, h - 1.65, z - 0.32], [x + 2.8, h - 1.35, z + 0.12], [x + 2.8, h + 0.12, z + 0.12], [x + 1.4, h - 0.12, z - 0.32]];
  k.drum(0.1, 0.08, h + 0.3, 6, S.wood, { x, z }).ball(0.15, S.gold, { x, y: h + 0.35, z }, 1, 4).cloth([f], TEAM);
};
/** Firewood, stacked. */
export const woodpile = (k: Kit, x: number, z: number, ry = 0): void => { k.group({ x, z, ry }, () => { for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) k.drum(0.2, 0.2, 1.7, 6, [S.trunk, S.straw], { x: (i - (3 - r) / 2) * 0.42, y: 0.2 + r * 0.36, z: -0.85, rx: Math.PI / 2 }, false); }); };
/** Fish or hides drying on a frame. */
const rack = (k: Kit, x: number, z: number, ry: number): void => { k.group({ x, z, ry }, () => { for (const s of [-1.3, 1.3]) k.box(0.12, 1.6, 0.12, S.wood, { x: s }); k.box(2.9, 0.1, 0.1, S.wood, { y: 1.5 }); for (let i = 0; i < 5; i++) k.box(0.34, 0.75, 0.05, i % 2 ? S.linen : S.sack, { x: -1 + i * 0.5, y: 0.72 }); }); };
const lookout = (k: Kit): void => {
  for (const x of [-0.9, 0.9]) for (const z of [-0.9, 0.9]) k.box(0.2, 3.6, 0.2, S.wood, { x, z });
  k.box(2.4, 0.2, 2.4, S.wood, { y: 2.5 }).box(2.3, 0.6, 0.12, S.reedWall, { y: 2.7, z: 1.1 }).box(2.3, 0.6, 0.12, S.reedWall, { y: 2.7, z: -1.1 }).box(0.12, 0.6, 2.3, S.reedWall, { x: 1.1, y: 2.7 });
  k.drum(1.95, 1.5, 0.45, 12, S.thatch, { y: 3.6 }).drum(1.5, 0.12, 0.95, 12, S.thatch, { y: 4.05 });
};

export const reed: AgeStyle = {
  hall(k) {
    const w = 12, h = 3.8, d = 6;
    k.box(w - 0.8, 2.1, d - 0.5, S.reedWall).box(1.6, 1.7, 0.2, S.door, { z: d / 2 - 0.2 });
    for (let i = 0; i <= 8; i++) for (const z of [-1, 1]) k.box(0.2, 1.9, 0.2, S.wood, { x: -w / 2 + 0.6 + i * ((w - 1.2) / 8), z: z * (d / 2 + 0.55) });
    k.gable(w, h, d, S.thatch, S.thatchDark, { y: 1.95 }, 1.15);
    // Poles that hold the straw down, following the slope of the roof.
    const over = 1.15, slope = Math.atan2(h, d / 2), long = Math.hypot(h, d / 2) * (1 + over / (d / 2 + over)) * 0.99;
    for (let i = 0; i <= 13; i++) for (const s of [-1, 1]) k.box(0.13, 0.13, long, S.thatchDark, { x: -w / 2 - 0.9 + (i / 13) * (w + 1.8), y: 1.95 + h / 2 + 0.03, z: s * (d / 4 + 0.28), rx: s * slope });
    k.drum(0.28, 0.28, w + 2.5, 8, S.thatchDark, { x: -(w + 2.5) / 2, y: 1.95 + h + 0.18, rz: -Math.PI / 2 });
    for (const x of [-7.05, 7.05]) for (const s of [-1, 1]) k.box(0.24, 2.6, 0.2, S.woodDark, { x, y: 1.95 + h - 0.75, z: -s * 0.55, rx: s * 0.6 });
    flag(k, 8.4, 3, 7.5);
    k.group({ z: 8.8 }, () => { for (let i = 0; i < 9; i++) k.ball(0.32, S.boulder, { x: Math.sin(i * 0.698) * 1.05, z: Math.cos(i * 0.698) * 1.05, ry: i }, 0.75, 4, 0.1); for (let i = 0; i < 3; i++) k.drum(0.13, 0.1, 1.3, 5, S.ember, { x: Math.sin(i * 2.1) * 0.5, z: Math.cos(i * 2.1) * 0.5, y: 0.1, rx: -Math.cos(i * 2.1) * 0.7, rz: Math.sin(i * 2.1) * 0.7 }); });
    if (k.fine) { rack(k, -7.6, 6.2, 0.7); woodpile(k, 5.6, 5.4, 1.2); pot(k, 3.2, 4.3, 1.1); pot(k, 4, 4.6, 0.9); pot(k, -3.4, 4.4, 1.2); }
  },
  home(k, v) {
    if (v % 11 === 7) { lookout(k); return; }
    hut(k, 2.75 + (v % 3) * 0.18, v);
    if (v % 3 === 1) woodpile(k, 3.6, 1.8, v); else if (v % 3 === 2) { pot(k, 2.6, 2.4); pot(k, 3.2, 1.9, 0.8); }
    if (k.fine && v % 5 === 3) rack(k, -3.4, 2.6, 0.9);
  },
  building(k, kind) {
    switch (kind) {
      case 'house': hut(k, 3.1); k.group({ x: 3.6, z: 1.6 }, () => hut(k, 2.6, 1), 0.72); break;
      case 'granary': k.box(4.8, 0.3, 4, S.wood, { y: 1.1 }); for (const x of [-1.9, 0, 1.9]) for (const z of [-1.5, 1.5]) k.box(0.25, 1.2, 0.25, S.woodDark, { x, z }); k.box(4.2, 1.9, 3.4, S.reedWall, { y: 1.35 }).gable(4.2, 2, 3.4, S.thatch, S.thatchDark, { y: 3.2 }, 0.75).box(1, 1.2, 0.12, S.door, { y: 1.4, z: 1.72 }); for (let i = 0; i < 5; i++) k.box(1, 0.1, 0.1, S.wood, { y: 0.2 + i * 0.25, z: 2.7 - i * 0.18 }); for (const [x, z] of [[-3, 1.6], [-3.1, 0.6], [3, 1.4]]) k.ball(0.5, S.sack, { x, y: 0.4, z }, 1.1, 5); break;
      case 'barracks': k.box(6.4, 1.8, 3.4, S.reedWall, { z: -1.8 }).gable(6.4, 2.1, 3.4, S.thatch, S.thatchDark, { y: 1.75, z: -1.8 }, 0.8).box(1.1, 1.4, 0.15, S.door, { z: -0.05 }); flag(k, -3.8, 1.4, 5.4); for (let i = 0; i < 6; i++) k.box(0.08, 2.4, 0.08, S.wood, { x: 0.4 + i * 0.45, z: 2, rx: -0.25 }).drum(0.09, 0, 0.3, 4, S.iron, { x: 0.4 + i * 0.45, y: 2.32, z: 1.42, rx: -0.25 }); k.box(2.8, 0.12, 0.12, S.wood, { x: 1.5, y: 1.4, z: 1.62 }); for (const x of [-2.4, -1.2]) k.drum(0.5, 0.5, 0.1, 10, TEAM, { x, y: 0.5, z: 2.2, rx: 1.2 }); break;
      case 'kiln': k.drum(2, 1.6, 1.5, 12, S.mudDark).drum(1.6, 0.6, 1.4, 12, S.mud, { y: 1.5 }).drum(0.5, 0.5, 0.3, 8, [S.mudDark, S.ember], { y: 2.85 }).box(0.9, 0.9, 0.3, S.glow, { z: 1.8, rx: -0.15 }); woodpile(k, -2.8, -0.6, 0.3); pot(k, 2.5, 1.4); pot(k, 3, 0.4, 1.2); pot(k, 2.2, 2.3, 0.9); pot(k, -2.4, 1.6); break;
      case 'market': for (const x of [-2, 2]) { k.box(3.2, 0.8, 1.5, S.wood, { x }); for (const px of [-1.4, 1.4]) k.box(0.12, 2.6, 0.12, S.wood, { x: x + px, z: 0.9 }).box(0.12, 3.1, 0.12, S.wood, { x: x + px, z: -0.9 }); k.box(3.6, 0.1, 2.5, TEAM, { x, y: 2.75, rx: 0.2 }); for (let i = 0; i < 4; i++) k.ball(0.24, [S.clay, S.straw, S.leafLight, S.sack][i], { x: x - 1.1 + i * 0.72, y: 0.92, z: 0.1 }, 0.7, 4); pot(k, x - 0.8, 1.7, 0.8); pot(k, x + 0.6, 1.8, 0.95); } break;
      case 'well': k.drum(1.7, 1.6, 1.1, 12, [S.boulder, S.woodDark]).box(0.2, 3, 0.2, S.wood, { x: 1.8 }).box(0.2, 3, 0.2, S.wood, { x: -1.8 }).drum(0.12, 0.12, 3.6, 6, S.wood, { x: -1.8, y: 2.3, rz: -Math.PI / 2 }).gable(4, 1.1, 1.8, S.thatch, S.thatchDark, { y: 2.9 }, 0.4).drum(0.3, 0.36, 0.5, 8, S.wood, { y: 1.35 }); pot(k, 2.4, 1.4); pot(k, 2.9, 0.7, 1.1); break;
      case 'shrine': k.drum(2.9, 2.7, 0.5, 14, S.boulder); for (let i = 0; i < 7; i++) { const a = i * 0.898; k.box(0.85, 2.3 + (i % 3) * 0.5, 0.6, S.stoneDark, { x: Math.sin(a) * 2.2, y: 0.4, z: Math.cos(a) * 2.2, ry: a }, 0.75); } k.drum(0.55, 0.25, 1.7, 8, S.gold, { y: 0.5 }).ball(0.3, S.glow, { y: 2.35 }, 1, 4); break;
      default: k.box(6, 1.9, 4, S.reedWall).gable(6, 2.1, 4, S.thatch, S.thatchDark, { y: 1.8 }, 0.75).box(2.4, 1.5, 0.2, S.door, { z: 2.05 }); woodpile(k, 3.9, 1.6, 0.2);
    }
  },
  clutter(k, v) { if (v % 4 === 0) rack(k, 0, 0, v); else if (v % 4 === 1) woodpile(k, 0, 0, v); else for (let i = 0; i < 3; i++) pot(k, Math.sin(i * 2 + v) * 0.6, Math.cos(i * 2 + v) * 0.6, 0.8 + (i % 2) * 0.3); },
  wall: null, tower: null, gate: null,
};
