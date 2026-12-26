/** Road Age: pale stone, columns and red tile. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { battlements } from './bronze.ts';
import { flag, pot } from './reed.ts';

function tiled(k: Kit, w: number, h: number, d: number, colour: number, x = 0, z = 0, y = 0, tile: number = S.tile): void {
  k.box(w, h, d, colour, { x, y, z });
  const roof = d * 0.36, over = 0.45, half = d / 2, slope = Math.atan2(roof, half), long = Math.hypot(roof, half) * (1 + over / (half + over)) * 0.985;
  k.gable(w, roof, d, tile, colour, { x, y: y + h - 0.05, z }, over);
  // Ribs of round tile run down both slopes, and a row of them covers the ridge.
  const n = k.fine ? Math.round(w / 0.8) : 0, drop = (over / (half + over)) * roof;
  for (let i = 0; i <= n && n; i++) for (const s of [-1, 1]) k.box(0.16, 0.13, long, S.tileDark, { x: x - w / 2 - 0.3 + (i / n) * (w + 0.6), y: y + h - 0.05 + (roof - drop) / 2 + 0.17, z: z + s * (half + over) / 2, rx: s * slope });
  k.box(w + over * 2, 0.2, 0.36, S.tileDark, { x, y: y + h + roof + 0.02, z });
}
const opening = (k: Kit, x: number, y: number, z: number, w = 0.55, h = 0.8): void => { k.box(w, h, 0.12, S.door, { x, y, z }); };
const columns = (k: Kit, n: number, w: number, h: number, y: number, z: number, r = 0.42): void => {
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i / (n - 1)) * w; k.drum(r, r * 0.86, h, 8, S.lime, { x, y, z }).box(r * 2.5, 0.25, r * 2.5, S.stone, { x, y: y + h - 0.2, z }); }
};

export const road: AgeStyle = {
  hall(k) {
    k.box(17, 0.6, 13, S.stone).box(16, 0.6, 12, S.lime, { y: 0.6 }).box(15, 0.5, 11, S.stone, { y: 1.2 });
    k.box(11.5, 5, 6.6, S.lime, { y: 1.7, z: -0.6 }).box(2, 3.9, 0.2, TEAM, { y: 1.7, z: 2.75 });
    columns(k, 8, 13.4, 5, 1.7, 4.6); columns(k, 8, 13.4, 5, 1.7, -4.6);
    for (const x of [-6.7, 6.7]) k.group({ x, ry: Math.PI / 2 }, () => columns(k, 4, 5.6, 5, 1.7, 0));
    k.box(14.6, 0.7, 10.4, S.stone, { y: 6.6 });
    tiled(k, 14.6, 0.2, 10.4, S.lime, 0, 0, 7.2);
    k.drum(0.3, 0, 1.9, 5, S.gold, { y: 10.8, x: 0 });
  },
  home(k, v) {
    const w = 4.3 + ((v * 7) % 5) * 0.26, d = 3.7 + (v % 3) * 0.25, tall = v % 4 === 0 || v % 7 === 2, h = tall ? 4.1 : 2.5 + (v % 3) * 0.2, wall = v % 3 === 0 ? S.canvas : v % 3 === 1 ? S.lime : S.limeShade, front = d / 2 + 0.03;
    tiled(k, w, h, d, wall, 0, 0, 0, v % 5 === 2 ? S.tilePale : S.tile);
    opening(k, w * 0.2, 0, front, 0.85, 1.5); opening(k, -w * 0.24, 1.2, front);
    if (tall) { opening(k, -w * 0.24, 3, front); opening(k, w * 0.24, 3, front); }
    if (k.fine) for (const s of [-1, 1]) k.box(0.12, 0.75, 0.55, v % 6 === 1 ? S.glow : S.door, { x: s * (w / 2 + 0.02), y: h - 1.3 });
    if (v % 5 === 0) { columns(k, 3, w * 0.75, 1.9, 0, front + 1.25, 0.17); k.box(w * 0.92, 0.18, 1.8, S.tile, { y: 1.98, z: front + 0.75, rx: 0.2 }); }
    else if (v % 5 === 3) k.box(w * 0.7, 0.1, 1.3, TEAM, { y: 1.85, z: front + 0.55, rx: 0.28 }).box(0.08, 1.7, 0.08, S.wood, { x: -w * 0.32, z: front + 1.1 }).box(0.08, 1.7, 0.08, S.wood, { x: w * 0.32, z: front + 1.1 });
    if (v % 6 === 4) k.box(0.55, 1.3, 0.55, S.limeShade, { x: w * 0.28, y: h + 0.5, z: -d * 0.22 });
    if (v % 3 === 1) { pot(k, w / 2 + 0.1, front + 0.4, 0.9); pot(k, w / 2 - 0.6, front + 0.5, 0.75); }
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': tiled(k, 7.6, 3, 4.4, S.lime, 0, -0.8); for (const x of [-2.5, 0, 2.5]) k.box(0.6, 3, 0.8, S.stone, { x, z: 1.6 }); opening(k, 1.2, 0, 1.45, 1.1, 1.9); k.drum(0.6, 0.6, 0.9, 7, S.straw, { x: -3, z: 2.8 }).drum(0.6, 0.6, 0.9, 7, S.straw, { x: -1.6, z: 3 }); break;
      case 'barracks': tiled(k, 8.4, 2.6, 2.8, S.lime, 0, -2.6); k.box(8.4, 0.15, 5, S.mud, { z: 1.3 }).box(1.4, 1, 4.6, S.stone, { x: -3.6, z: 1.2 }).box(1.4, 1, 4.6, S.stone, { x: 3.6, z: 1.2 }); flag(k, -3.6, 3.2, 5.4); flag(k, 2.6, 3.2, 5.4); break;
      case 'kiln': k.drum(2, 1.7, 2.4, 10, S.tileDark, { x: -1.4 }).drum(1.7, 0.6, 1.4, 10, S.tile, { x: -1.4, y: 2.4 }).box(0.9, 1, 0.3, S.glow, { x: -1.4, z: 1.85 }); tiled(k, 3.8, 2.2, 3.4, S.lime, 2.4, -0.6); break;
      case 'market': k.box(9, 0.3, 7, S.stone); columns(k, 6, 8, 2.8, 0.3, 2.6, 0.24); columns(k, 6, 8, 2.8, 0.3, -2.6, 0.24); tiled(k, 8.6, 0.2, 6, S.lime, 0, 0, 3); break;
      case 'well': k.box(5, 0.4, 5, S.stone).drum(1.8, 1.8, 0.9, 12, [S.lime, 0x2a9aa0], { y: 0.4 }).drum(0.4, 0.3, 2, 8, S.lime, { y: 0.4 }).ball(0.5, S.gold, { y: 2.7 }); break;
      case 'shrine': k.box(6, 0.7, 6, S.stone).drum(2.1, 2.1, 3, 14, S.lime, { y: 0.7 }); for (let i = 0; i < 9; i++) k.drum(0.22, 0.2, 3, 6, S.lime, { x: Math.sin(i * 0.698) * 2.6, y: 0.7, z: Math.cos(i * 0.698) * 2.6 }); k.drum(3.1, 3.1, 0.3, 14, S.stone, { y: 3.7 }).drum(3, 0.3, 1.5, 14, S.tile, { y: 4 }).ball(0.35, S.gold, { y: 5.7 }); break;
      case 'stable': tiled(k, 8, 2.3, 3.2, S.lime, 0, -1.8); for (let i = 0; i < 4; i++) k.box(1.3, 1.7, 0.2, S.door, { x: -2.8 + i * 1.9, z: -0.15 }); k.box(7.4, 0.14, 0.14, S.wood, { y: 0.8, z: 3 }); for (let i = 0; i < 5; i++) k.box(0.16, 1.1, 0.16, S.wood, { x: -3.6 + i * 1.8, z: 3 }); break;
      case 'workshop': tiled(k, 6.8, 3.2, 4.4, S.stone, 0, -0.9); k.box(3.6, 2.4, 0.2, S.door, { z: 1.35 }).box(4, 0.4, 0.4, S.wood, { y: 0.1, z: 2.8, ry: 0.2 }); break;
      default: tiled(k, 5.4, 4.2, 4.6, S.lime, -1); tiled(k, 3.4, 2.4, 4, S.canvas, 3); opening(k, -1, 0, 2.32, 0.9, 1.6); opening(k, -2.4, 2.6, 2.32); opening(k, 0.4, 2.6, 2.32);
    }
  },
  clutter(k, v) { if (v % 3 === 0) { k.drum(0.45, 0.45, 0.95, 9, [S.wood, S.scaffold]).drum(0.45, 0.45, 0.95, 9, [S.wood, S.scaffold], { x: 0.9, z: 0.3 }); } else if (v % 3 === 1) k.box(1.1, 0.7, 0.9, S.scaffold).box(0.8, 0.6, 0.8, S.wood, { x: 1, z: 0.3, ry: 0.4 }); else for (let i = 0; i < 3; i++) pot(k, Math.sin(i * 2 + v) * 0.6, Math.cos(i * 2 + v) * 0.6, 1); },
  wall(k, length) { k.box(length, 5.8, 1.9, S.stone).box(length, 0.25, 2.1, S.stoneDark, { y: 4.6 }); battlements(k, length, 5.8, 0.7, S.stone); },
  tower(k) {
    k.box(5, 9.2, 5, S.stone, {}, 0.97).box(5.6, 0.6, 5.6, [S.stoneDark, S.stone], { y: 9 });
    for (let i = 0; i < 4; i++) k.group({ ry: i * Math.PI / 2 }, () => battlements(k, 5.5, 9.6, 2.5, S.stone));
    opening(k, 0, 5.2, 2.46, 0.5, 1.4); opening(k, 0, 2, 2.5, 0.4, 0.9);
  },
  gate(k, width) {
    for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.4) }, () => { k.box(2.2, 7.4, 3.4, S.stone).box(2.6, 0.4, 3.8, S.stoneDark, { y: 7.2 }); battlements(k, 2.5, 7.6, 1.5, S.stone); battlements(k, 2.5, 7.6, -1.5, S.stone); });
    k.box(width - 1.6, 1.8, 2.4, S.stone, { y: 4.7 }).box(width - 1.6, 0.3, 2.7, S.stoneDark, { y: 4.5 }); battlements(k, width - 2.6, 6.5, 0.9, S.stone);
    k.box(1.8, 1.7, 0.08, TEAM, { y: 4.4, z: 1.4 });
  },
};
