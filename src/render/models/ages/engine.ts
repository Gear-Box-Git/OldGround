/** Engine Age: red brick, slate, tall chimneys and halls roofed with glass. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { bell } from './bell.ts';
import { battlements } from './bronze.ts';
import { chimney, cornice, crown, drape, hipped, pane, pitched, silo, sides, stack, vault, windows } from './parts.ts';
import { flag } from './reed.ts';

/** A brick house of several floors under a low slate roof. */
function terrace(k: Kit, w: number, d: number, floors: number, v: number, wall: number, x = 0, z = 0): void {
  const h = 0.5 + floors * 1.55;
  k.box(w, h, d, wall, { x, z });
  windows(k, w, d, { from: 0.55, rows: floors, rise: 1.55, wide: 0.5, high: 0.9, gap: 1.05, lit: 0.16, v, x, z, door: true });
  cornice(k, w, d, h - 0.05, S.limeShade, 0.24, 0.3, x, z);
  hipped(k, w, d, 1.25, h + 0.22, v % 4 === 1 ? S.slateDark : S.slate, x, z, 0.18);
  chimney(k, x + w * 0.3, z - d * 0.18, h + 0.5, 1.7, S.brickDark, 0.55);
  if (v % 2) chimney(k, x - w * 0.32, z + d * 0.12, h + 0.5, 1.5, S.brickDark, 0.55);
}

/** A long works hall: brick below, a saw of glass and slate above. */
function shed(k: Kit, w: number, h: number, d: number, x = 0, z = 0, teeth = 3): void {
  k.box(w, h, d, S.brick, { x, z }); cornice(k, w, d, h - 0.1, S.limeShade, 0.15, 0.22, x, z);
  sides(k, w, d, width => { const n = Math.max(2, Math.floor(width / 1.5)); for (let i = 0; i < n; i++) pane(k, (i - (n - 1) / 2) * (width / n), h * 0.3, 0, 0.8, h * 0.5, S.glow); }, { x, z });
  const step = w / teeth;
  for (let i = 0; i < teeth; i++) { const a = x - w / 2 + i * step, b = a + step, y = h + 0.1, t = y + step * 0.55, f = z + d / 2, r = z - d / 2; k.faces([[[a, y, f], [b, y, f], [a, t, f]], [[b, y, r], [a, y, r], [a, t, r]], [[a, y, r], [a, y, f], [a, t, f], [a, t, r]], [[b, y, f], [b, y, r], [a, t, r], [a, t, f]]], [S.brickDark, S.brickDark, S.skylight, S.slate]); }
}
const barrel = (k: Kit, x: number, z: number, y = 0): void => { k.drum(0.42, 0.42, 1, 10, [S.steelDark, S.gunmetal], { x, y, z }); };

export const engine: AgeStyle = {
  tall: 21, wallHigh: 6.2, footing: S.brickDark,
  hall(k) {
    k.box(18.5, 0.4, 12, S.stoneDark);
    k.box(12.4, 5.6, 8, S.brick, { x: -0.9, y: 0.4 }); cornice(k, 12.4, 8, 5.8, S.limeShade, 0.3, 0.35, -0.9);
    sides(k, 12.4, 8, width => { const n = Math.round(width / 1.55); for (let i = 0; i < n; i++) pane(k, (i - (n - 1) / 2) * 1.5, 1.4, 0, 0.95, 3.6, S.glow); }, { x: -0.9 });
    vault(k, 12.4, 8.2, 6.1, S.skylight, S.copperDark, -0.9, 0, 0.92);
    // The clock tower at the corner, under a copper roof.
    const x = 7, z = 1.4;
    k.box(4.4, 10.4, 4.4, S.brick, { x, z }).box(4.9, 0.5, 4.9, S.limeShade, { x, y: 6.4, z }).box(5.1, 0.55, 5.1, S.limeShade, { x, y: 10.3, z });
    sides(k, 4.4, 4.4, (_, side) => { k.drum(1.42, 1.42, 0.12, 18, [S.gold, S.canvas], { y: 8.6, rx: Math.PI / 2 }, false); pane(k, 0, 8.6, 0.16, 0.16, 1, S.ember); k.box(0.7, 0.16, 0.02, S.ember, { x: 0.3, y: 8.55, z: 0.15 }); if (side === 0) { pane(k, 0, 0.4, 0.02, 1.7, 2.5, S.door); drape(k, 0, 3.6, 0.1, 1.9, 2.3); } }, { x, z });
    k.drum(3.5, 0, 4.4, 4, S.copper, { x, y: 10.8, z, ry: Math.PI / 4 }).drum(0.1, 0.04, 1.8, 5, S.gold, { x, y: 15 , z });
    stack(k, -8.1, -1.8, 20); stack(k, -8.1, 1.4, 17.5);
  },
  home(k, v) {
    // Some of the last age's houses still stand among the new ones.
    if (v % 7 === 3) { bell.home(k, v); return; }
    const w = 3.7 + ((v * 7) % 5) * 0.2, d = 3.6 + (v % 3) * 0.2;
    terrace(k, w, d, v % 5 === 0 ? 4 : v % 3 === 1 ? 2 : 3, v, v % 11 === 5 ? S.plaster : v % 4 === 2 ? S.brickPale : S.brick);
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': for (const x of [-2.6, 0, 2.6]) silo(k, x, -1, 1.35, 6, S.brickPale, S.slate); k.box(7.6, 1.4, 2.4, S.brick, { y: 6.6, z: -1 }); pitched(k, 7.6, 2.4, 1.1, 8, S.slate, S.slateDark, S.brick, 0, -1, 0.3); k.box(5, 1.2, 1.6, S.stoneDark, { z: 1.7 }).ball(0.5, S.sack, { x: -1, y: 1.6, z: 1.7 }, 1.1, 5).ball(0.5, S.sack, { x: 0, y: 1.6, z: 1.8 }, 1.1, 5); break;
      case 'barracks': terrace(k, 8.4, 3, 3, 4, S.brick, 0, -2.5); k.box(8.4, 0.14, 4.6, S.sack, { z: 1.7 }); for (let i = 0; i < 3; i++) k.group({ x: -2.6 + i * 1.5, z: 1.8 }, () => { for (let j = 0; j < 4; j++) { const a = j * 1.57; k.box(0.06, 1.9, 0.06, S.beam, { x: Math.sin(a) * 0.35, z: Math.cos(a) * 0.35, rx: -Math.cos(a) * 0.25, rz: Math.sin(a) * 0.25 }); } }); flag(k, 3, 3.4, 6); flag(k, -3.9, 3.4, 6); break;
      case 'kiln': shed(k, 5, 2.8, 5, 1.6, -0.4, 2); k.drum(1.9, 1.1, 5.4, 12, S.brickDark, { x: -2.6, z: 0.6 }).box(1.1, 1.3, 0.4, S.glow, { x: -2.6, z: 2.35 }); stack(k, -2.6, -2.6, 9.5, 0.6); for (let i = 0; i < 8; i++) k.box(0.9, 0.4, 0.5, S.brick, { x: 0.6 + (i % 3), y: Math.floor(i / 3) * 0.4, z: 3.1 }); break;
      case 'market': k.box(8.8, 0.3, 7, S.stoneDark); k.box(8, 2.8, 4.6, S.copperDark, { y: 0.3, z: -0.8 }); sides(k, 8, 4.6, w => { const n = Math.round(w / 1.3); for (let i = 0; i < n; i++) pane(k, (i - (n - 1) / 2) * 1.3, 0.8, 0, 0.95, 1.9, S.glow); }, { z: -0.8 }); vault(k, 8.2, 4.8, 3.2, S.skylight, S.copperDark, 0, -0.8, 0.7, S.copperDark); for (const x of [-2.6, 0, 2.6]) k.box(2, 0.12, 1.5, TEAM, { x, y: 2.1, z: 2.7, rx: 0.28 }).box(1.7, 0.8, 0.8, S.wood, { x, y: 0.3, z: 2.7 }); break;
      case 'well': k.box(4.8, 0.3, 4.8, S.stoneDark); for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) k.box(0.3, 5, 0.3, S.gunmetal, { x, y: 0.2, z }, 0.9); k.box(3.5, 0.2, 3.5, S.gunmetal, { y: 5 }); silo(k, 0, 0, 1.95, 2.7, S.wood, S.slate, 5.2); k.box(0.4, 1.2, 0.4, S.copper, { x: 0, y: 0.3, z: 2 }); break;
      case 'shrine': k.box(5, 4.4, 5.8, S.brickPale, { z: -0.6 }); k.group({ z: -0.6, ry: Math.PI / 2 }, () => pitched(k, 5.8, 5, 3, 4.4, S.slate, S.slateDark, S.brickPale)); pane(k, 0, 0, 2.34, 1.3, 2.1, S.door); k.drum(1, 1, 0.12, 14, [S.limeShade, S.glow], { y: 4.4, z: 2.28, rx: Math.PI / 2 }, false).box(1.7, 3.4, 1.7, S.brickPale, { y: 6, z: -2 }).drum(1.1, 0.9, 0.6, 12, S.limeShade, { y: 9.4, z: -2 }).ball(1, S.gold, { y: 10, z: -2 }, 1.05, 7).drum(0.08, 0.03, 1.2, 4, S.gold, { y: 11, z: -2 }); break;
      case 'stable': shed(k, 8, 2.8, 3.8, 0, -1.8, 4); for (let i = 0; i < 4; i++) pane(k, -3 + i * 2, 0, 0.14, 1.5, 2, S.door); for (let i = 0; i < 5; i++) k.box(0.14, 1.1, 0.14, S.gunmetal, { x: -3.6 + i * 1.8, z: 3 }); k.box(7.4, 0.1, 0.1, S.gunmetal, { y: 0.9, z: 3 }).box(7.4, 0.1, 0.1, S.gunmetal, { y: 0.5, z: 3 }); break;
      case 'workshop': shed(k, 7, 3.4, 4.8, 0, -0.9, 3); pane(k, -1, 0, 1.54, 2.8, 2.7, S.door); stack(k, 3, -3, 10, 0.6); k.box(1.4, 0.5, 2.8, S.olive, { x: 2.4, y: 0.4, z: 2.6 }).drum(0.28, 0.18, 3, 10, S.gunmetal, { x: 2.4, y: 1, z: 1.9, rx: Math.PI / 2 - 0.2 }); break;
      case 'factory': shed(k, 8.4, 4, 6, 0, -0.4, 4); stack(k, -3, -3.1, 13.5, 0.75); stack(k, 0.4, -3.1, 12, 0.75); pane(k, 0.6, 0, 2.64, 2.6, 2.8, S.door); drape(k, 0.6, 3, 2.7, 2.6, 0.7); barrel(k, -3.4, 3.3); barrel(k, -2.4, 3.5); k.box(1.2, 1, 1, S.scaffold, { x: 3.2, z: 3.4, ry: 0.2 }); break;
      case 'dock': k.box(6.8, 3.2, 4, S.brick, { z: -1.6 }); hipped(k, 6.8, 4, 1.4, 3.2, S.slate, 0, -1.6); sides(k, 6.8, 4, w => { for (const x of [-0.3, 0, 0.3]) pane(k, x * w, 0.6, 0, 0.9, 1.9, S.door); }, { z: -1.6 }); k.box(0.7, 6.4, 0.7, S.gunmetal, { x: 2.8, z: 2 }, 0.6).box(0.35, 0.35, 5, S.gunmetal, { x: 2.8, y: 6, z: 2.8, rx: -0.3 }).box(1.2, 1, 1, S.scaffold, { x: -1.6, z: 2.4 }); barrel(k, 0.2, 2.6); break;
      default: terrace(k, 4.4, 4.4, 4, 2, S.brick, -1.8); terrace(k, 3.4, 3.8, 3, 5, S.brickPale, 2.6, 0.2);
    }
  },
  clutter(k, v) { if (v % 3 === 0) { barrel(k, 0, 0); barrel(k, 0.95, 0.3); if (v % 2) barrel(k, 0.45, 0.1, 1); } else if (v % 3 === 1) k.box(1.2, 0.9, 0.9, S.scaffold).box(0.9, 0.7, 0.8, S.wood, { x: 1.2, z: 0.2, ry: 0.4 }).box(0.8, 0.6, 0.7, S.wood, { x: 0.2, y: 0.9, ry: 0.3 }); else k.drum(0.14, 0.09, 3.2, 6, S.gunmetal).box(0.45, 0.6, 0.45, S.glow, { y: 3.2 }).drum(0.4, 0, 0.35, 4, S.gunmetal, { y: 3.8, ry: Math.PI / 4 }); },
  wall(k, length) { k.box(length, 6.2, 2, S.brick, {}, 0.99).box(length, 0.35, 2.4, S.brickDark, { y: 5.1 }); battlements(k, length, 6.2, 0.75, S.brick); if (k.fine) for (let i = 0; i < 3; i++) k.box(0.7, 4.8, 0.4, S.brickDark, { x: (i - 1) * length * 0.36, z: 1.05 }); },
  tower(k) {
    k.drum(2.9, 2.55, 9, 16, S.brick).drum(2.55, 3.3, 1, 16, S.brickDark, { y: 8.7 }).drum(3.3, 3.3, 0.9, 16, [S.brick, S.stoneDark], { y: 9.7 }); crown(k, 3.05, 10.6, 10, S.brick, 0.8);
    for (const [y, a] of [[3.4, 0], [6.4, 0.6], [6.4, -0.6]]) k.group({ ry: a }, () => k.box(0.4, 1.1, 0.2, S.door, { y, z: 2.65 }));
    // A gun looks out over the edge.
    k.drum(0.26, 0.18, 2.6, 8, S.gunmetal, { y: 11, z: 1.5, rx: Math.PI / 2 }).box(0.8, 0.6, 1, S.gunmetal, { y: 10.6, z: 1.2 });
  },
  gate(k, width) {
    for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.4) }, () => { k.box(2.4, 7.8, 3.4, S.brick).box(2.9, 0.45, 3.9, S.limeShade, { y: 7.5 }); battlements(k, 2.7, 7.9, 1.6, S.brick); battlements(k, 2.7, 7.9, -1.6, S.brick); });
    k.box(width - 1.8, 1.8, 2.4, S.brick, { y: 4.9 }).box(width - 1.8, 0.35, 2.8, S.limeShade, { y: 4.6 }); battlements(k, width - 3, 6.7, 0.9, S.brick);
    drape(k, 0, 4.7, 1.45, 2, 1.8);
  },
};
