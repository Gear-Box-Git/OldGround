/** Bell Age: timber frames, steep roofs of tile and slate, round towers and one great bell. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { battlements } from './bronze.ts';
import { chimney, crown, drape, pane, pitched, sides } from './parts.ts';
import { flag, pot, woodpile } from './reed.ts';

/** Beams over plaster: posts, rails and a brace or two on each side. */
export function framed(k: Kit, w: number, h: number, d: number, y: number, v: number, x = 0, z = 0): void {
  k.box(w, h, d, S.plaster, { x, y, z });
  sides(k, w, d, (width, side) => {
    const t = 0.17, posts = Math.max(3, Math.round(width / 1.25));
    pane(k, 0, y, 0, width, t, S.beam); pane(k, 0, y + h - t, 0, width, t, S.beam);
    if (!k.fine) return;
    pane(k, 0, y + h * 0.45, 0, width, t * 0.8, S.beam);
    for (let i = 0; i <= posts; i++) pane(k, -width / 2 + t / 2 + (i / posts) * (width - t), y, 0.01, t, h, S.beam);
    for (let i = 0; i < posts; i++) if ((i + side + v) % 2 === 0) pane(k, -width / 2 + ((i + 0.5) / posts) * width, y + h * 0.5, 0.02, 0.52, h * 0.34, (v * 7 + side * 3 + i) % 6 === 0 ? S.glow : S.door);
  }, { x, z });
}

/** A gable end with beams in it, on the sides that face along x. */
function gableBeams(k: Kit, w: number, d: number, rise: number, y: number, x = 0, z = 0): void {
  if (k.fine) for (const s of [-1, 1]) k.group({ x: x + s * (w / 2 + 0.03), y, z, ry: (s * Math.PI) / 2 }, () => { pane(k, 0, 0, 0, 0.17, rise * 0.86, S.beam); pane(k, 0, rise * 0.4, 0, d * 0.56, 0.15, S.beam); });
}

export function house(k: Kit, w: number, d: number, storeys: number, v: number, slate: boolean, x = 0, z = 0): number {
  const low = 1.7, high = 1.85, rise = d * 0.62, tile = slate ? S.slate : v % 5 === 1 ? S.tilePale : S.tile, rib = slate ? S.slateDark : S.tileDark;
  k.box(w - 0.25, low, d - 0.25, v % 3 ? S.stone : S.plaster, { x, z });
  let y = low;
  // Each floor leans a little further over the street than the one below.
  for (let i = 1; i < storeys; i++) { framed(k, w + (i - 1) * 0.12, high, d + (i - 1) * 0.12, y, v + i, x, z); y += high; }
  pitched(k, w, d, rise, y - 0.03, tile, rib, S.plaster, x, z, 0.42); gableBeams(k, w, d, rise, y, x, z);
  pane(k, x + w * 0.16, 0, z + d / 2 - 0.09, 0.85, 1.4, S.door); pane(k, x - w * 0.24, 0.6, z + d / 2 - 0.09, 0.6, 0.65, v % 4 === 0 ? S.glow : S.door);
  chimney(k, x + w * (v % 2 ? 0.28 : -0.28), z - d * 0.2, y + rise * 0.35, rise * 0.85, v % 3 ? S.brick : S.stoneDark, 0.52);
  return y + rise;
}

export const bell: AgeStyle = {
  tall: 31, wallHigh: 7.4,
  hall(k) {
    const w = 6.4, h = 17.5, z = 4.6;
    k.box(17, 0.5, 18, S.stoneDark, { z: -0.6 });
    // The nave runs back from the tower, with buttresses down both sides.
    k.box(9, 6.6, 11.6, S.stone, { y: 0.4, z: -3.9 });
    k.group({ z: -3.9, ry: Math.PI / 2 }, () => pitched(k, 11.6, 9, 6.6, 7, S.slate, S.slateDark, S.stone, 0, 0, 0.5));
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { k.box(0.8, 5.4, 0.7, S.stoneDark, { x: s * 4.7, y: 0.4, z: -8.6 + i * 3.1 }, 0.8); if (i < 3) k.group({ x: s * 4.53, z: -7.05 + i * 3.1, ry: (s * Math.PI) / 2 }, () => pane(k, 0, 2, 0, 0.9, 3.2, S.glow)); }
    // The tower, in three stages, open at the top where the bell hangs.
    k.box(w + 0.7, 1.4, w + 0.7, S.stoneDark, { y: 0.4, z }).box(w, h - 6, w, S.lime, { y: 0.4, z });
    k.box(w + 0.5, 0.45, w + 0.5, S.stone, { y: 6.2, z }).box(w + 0.5, 0.45, w + 0.5, S.stone, { y: h - 5.8, z });
    for (const x of [-1, 1]) for (const q of [-1, 1]) k.box(1.5, 5.4, 1.5, S.lime, { x: x * (w / 2 - 0.75), y: h - 5.4, z: z + q * (w / 2 - 0.75) });
    k.box(w - 2.4, 5.2, w - 2.4, S.door, { y: h - 5.5, z }, 0.9);
    k.box(w, 1.2, w, S.lime, { y: h - 0.6, z }).box(w + 0.9, 0.5, w + 0.9, S.stone, { y: h + 0.5, z });
    for (const q of [-1, 1]) k.drum(1.05, 0.5, 1.7, 10, S.gold, { y: h - 4.7, z: z + q * (w / 2 - 0.55) }).drum(0.5, 0.2, 0.4, 10, S.gold, { y: h - 3, z: z + q * (w / 2 - 0.55) }).box(3.6, 0.25, 0.25, S.beam, { y: h - 2.55, z: z + q * (w / 2 - 0.55) });
    for (const x of [-1, 1]) k.group({ x: x * (w / 2 - 0.55), z, ry: Math.PI / 2 }, () => k.drum(1.05, 0.5, 1.7, 10, S.gold, { y: h - 4.7 }));
    sides(k, w, w, (_, side) => { pane(k, 0, 7.4, 0, 1.5, 3, S.door); if (side === 0) { pane(k, 0, 0.4, 0.4, 2.2, 3, S.door); drape(k, 0, 4, 0.12, 2.6, 1.7); } }, { z });
    k.drum((w + 0.9) * 0.71, 0, 10.4, 4, S.slate, { y: h + 1, z, ry: Math.PI / 4 }).drum(0.16, 0, 2.6, 5, S.gold, { y: h + 10.9, z });
    for (const x of [-1, 1]) for (const q of [-1, 1]) k.drum(0.85, 0, 3.6, 4, S.slateDark, { x: x * (w / 2), y: h + 1, z: z + q * (w / 2), ry: Math.PI / 4 });
  },
  home(k, v) {
    const w = 4.1 + ((v * 7) % 5) * 0.2, d = 3.7 + (v % 3) * 0.22, slate = v % 7 === 1 || v % 7 === 4 || v % 7 === 6, storeys = v % 5 === 0 ? 3 : 2;
    k.group({ ry: v % 3 === 2 ? Math.PI / 2 : 0 }, () => house(k, v % 3 === 2 ? 4 : w, d, storeys, v, slate));
    if (v % 6 === 3) woodpile(k, w / 2 - 0.4, d / 2 + 0.7, 1.4);
    else if (v % 6 === 5) k.box(w * 0.6, 0.1, 1.2, TEAM, { y: 1.75, z: d / 2 + 0.55, rx: 0.3 });
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': framed(k, 8, 3.2, 4.6, 0.5, 0, 0, -0.6); k.box(8.2, 0.5, 4.8, S.stoneDark, { z: -0.6 }); pitched(k, 8, 4.6, 3.9, 3.7, S.thatchDark, S.thatch, S.wood, 0, -0.6, 0.6); k.box(2.4, 2.8, 0.2, S.wood, { y: 0.3, z: 1.75 }); for (let i = 0; i < 5; i++) k.ball(0.48, S.sack, { x: 2.4 + (i % 3) * 0.7, y: 0.4 + (i > 2 ? 0.6 : 0), z: 2.7 }, 1.1, 5); break;
      case 'barracks': house(k, 8.4, 3.2, 3, 2, true, 0, -2.4); k.box(8.4, 0.15, 4.4, S.sack, { z: 1.8 }); for (let i = 0; i < 6; i++) k.box(0.08, 3.6, 0.08, S.beam, { x: -3.4 + i * 0.4, z: 1.2, rx: -0.2 }); for (const x of [1.2, 2.6]) k.drum(0.32, 0.32, 1.7, 8, S.straw, { x, z: 2.6 }).ball(0.26, S.sack, { x, y: 1.85, z: 2.6 }); flag(k, -3.9, 3.6, 5.8); flag(k, 2.6, 3.6, 5.8); break;
      case 'kiln': k.drum(2.2, 1.2, 4.8, 12, S.brick, { x: -1.5 }).drum(1.2, 0.95, 1.4, 12, [S.brickDark, S.ember], { x: -1.5, y: 4.8 }).box(1.2, 1.4, 0.4, S.glow, { x: -1.5, z: 1.95 }); house(k, 3.6, 3.6, 2, 4, false, 2.6, -0.6); for (let i = 0; i < 6; i++) k.box(0.9, 0.35, 0.5, S.clay, { x: 1.2 + (i % 2), y: Math.floor(i / 2) * 0.36, z: 2.6 }); break;
      case 'market': k.box(8.6, 0.3, 7, S.stone); for (let i = 0; i < 4; i++) for (const z of [-1.9, 1.9]) k.box(0.4, 2.6, 0.4, S.beam, { x: -3.6 + i * 2.4, y: 0.3, z }); framed(k, 7.8, 1.7, 4.4, 2.9, 1); pitched(k, 7.8, 4.4, 2.8, 4.6, S.tile, S.tileDark, S.plaster); for (const x of [-2.4, 0, 2.4]) { k.box(1.9, 0.12, 1.3, TEAM, { x, y: 2.2, z: 3, rx: 0.25 }).box(1.7, 0.8, 0.9, S.wood, { x, y: 0.3, z: 2.9 }); for (let i = 0; i < 3; i++) k.ball(0.22, [S.clay, S.straw, S.leafLight][i], { x: x - 0.5 + i * 0.5, y: 1.15, z: 2.95 }, 0.7, 4); } break;
      case 'well': k.box(5, 0.35, 5, S.stoneDark).drum(1.7, 1.6, 1, 12, [S.stone, 0x2a9aa0], { y: 0.35 }); for (const x of [-1.5, 1.5]) k.box(0.28, 3, 0.28, S.beam, { x, y: 0.35 }); k.drum(0.16, 0.16, 3, 6, S.beam, { x: -1.5, y: 2.6, rz: -Math.PI / 2 }).drum(0.34, 0.4, 0.55, 8, S.wood, { y: 1.5 }); pitched(k, 4, 3.2, 1.9, 3.3, S.slate, S.slateDark, S.wood); pot(k, 2.4, 1.9); break;
      case 'shrine': k.box(5, 4, 6, S.lime, { z: -0.6 }); k.group({ z: -0.6, ry: Math.PI / 2 }, () => pitched(k, 6, 5, 3.6, 4, S.slate, S.slateDark, S.lime)); pane(k, 0, 0, 2.44, 1.2, 2.1, S.door); k.drum(0.85, 0.85, 0.14, 14, [S.glow, S.glow], { y: 4.4, z: 2.34, rx: Math.PI / 2 }, false).box(1.3, 1.6, 1.3, S.lime, { y: 7, z: 1.4 }).drum(1.05, 0, 2.2, 4, S.gold, { y: 8.6, z: 1.4, ry: Math.PI / 4 }); break;
      case 'stable': house(k, 8, 3.4, 2, 6, false, 0, -1.9); for (let i = 0; i < 4; i++) pane(k, -2.9 + i * 1.7, 0, -0.1, 1.2, 1.55, S.door); for (let i = 0; i < 5; i++) k.box(0.16, 1.1, 0.16, S.wood, { x: -3.6 + i * 1.8, z: 3 }); k.box(7.4, 0.14, 0.14, S.wood, { y: 0.8, z: 3 }).box(1.6, 0.7, 0.8, S.straw, { x: 2.6, z: 1.6 }); break;
      case 'workshop': k.box(7.2, 3, 4.6, S.stone, { z: -1 }); pitched(k, 7.2, 4.6, 2.6, 3, S.slate, S.slateDark, S.plaster, 0, -1); pane(k, -1, 0, 1.36, 3.4, 2.5, S.door); pane(k, -1, 0.2, 1.4, 1.2, 1, S.glow); chimney(k, 2.7, -1.6, 3.4, 3.6, S.brick, 1); k.drum(0.34, 0.24, 3, 10, S.gunmetal, { x: 2.8, y: 0.5, z: 1.7, rx: Math.PI / 2 - 0.08 }); break;
      case 'dock': k.box(6.6, 2.4, 4, S.wood, { z: -1.6 }); pitched(k, 6.6, 4, 2.6, 2.4, S.slate, S.slateDark, S.wood, 0, -1.6); k.box(0.4, 6, 0.4, S.beam, { x: 3, z: 1.6 }).box(0.3, 0.3, 4.4, S.beam, { x: 3, y: 5.6, z: 2.6, rx: -0.2 }).box(1.1, 0.9, 1, S.scaffold, { x: -1.6, z: 2 }).drum(0.5, 0.5, 1, 9, [S.wood, S.scaffold], { x: 0.4, z: 2.2 }); break;
      default: house(k, 5, 4.2, 3, 5, true, -1.2); house(k, 3.6, 3.8, 2, 3, false, 2.9, 0.3);
    }
  },
  clutter(k, v) { if (v % 4 === 0) k.drum(0.45, 0.45, 0.95, 9, [S.wood, S.scaffold]).drum(0.45, 0.45, 0.95, 9, [S.wood, S.scaffold], { x: 0.9, z: 0.3 }).drum(0.42, 0.42, 0.9, 9, [S.wood, S.scaffold], { x: 0.45, y: 0.95, z: 0.1 }); else if (v % 4 === 1) woodpile(k, 0, 0, v); else if (v % 4 === 2) k.box(1.8, 0.35, 1, S.wood, { y: 0.4 }).drum(0.42, 0.42, 0.12, 9, S.woodDark, { x: 0.95, y: 0.42, rz: -Math.PI / 2 }, false).drum(0.42, 0.42, 0.12, 9, S.woodDark, { x: -1.05, y: 0.42, rz: -Math.PI / 2 }, false).ball(0.45, S.sack, { y: 0.95 }, 0.9, 5); else for (let i = 0; i < 3; i++) pot(k, Math.sin(i * 2 + v) * 0.6, Math.cos(i * 2 + v) * 0.6, 1); },
  wall(k, length) { k.box(length, 7.4, 1.9, S.stone, {}, 0.99).box(length, 0.3, 2.3, S.stoneDark, { y: 6.1 }); battlements(k, length, 7.4, 0.75, S.stone); if (k.fine) for (const x of [-0.28, 0.28]) pane(k, x * length, 3.2, 0.98, 0.18, 1.3, S.door); },
  tower(k) {
    k.drum(2.9, 2.6, 10.6, 16, S.stone).drum(2.6, 3.25, 0.9, 16, S.stoneDark, { y: 10.2 }).drum(3.25, 3.25, 0.9, 16, S.stone, { y: 11.1 });
    crown(k, 3, 12, 10, S.stone); k.drum(2.75, 2.7, 1.1, 14, S.lime, { y: 11.8 }).drum(3.05, 0, 5.8, 14, S.slate, { y: 12.8 }).drum(0.09, 0.05, 1.3, 5, S.gold, { y: 18.4 });
    for (const [y, a] of [[4, 0], [7.4, 0.5], [7.4, -0.6]]) k.group({ ry: a }, () => k.box(0.3, 1.2, 0.2, S.door, { y, z: 2.7 }));
  },
  gate(k, width) {
    for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.3) }, () => { k.drum(1.7, 1.55, 9, 12, S.stone).drum(1.55, 1.9, 0.6, 12, S.stoneDark, { y: 8.7 }); crown(k, 1.75, 9.3, 7, S.stone, 0.6); k.drum(1.75, 0, 3.4, 12, S.slate, { y: 9.6 }); });
    k.box(width - 1.8, 2.8, 2.4, S.stone, { y: 4.8 }).box(width - 1.8, 0.3, 2.7, S.stoneDark, { y: 4.6 }); battlements(k, width - 3.4, 7.6, 0.9, S.stone);
    if (k.fine) for (let i = 0; i < 6; i++) k.box(0.12, 0.8, 0.12, S.iron, { x: -1.5 + i * 0.6, y: 4, z: 0.6 });
    drape(k, 0, 5.1, 1.3, 1.9, 2);
  },
};
