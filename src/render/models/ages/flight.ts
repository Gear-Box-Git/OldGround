/** Flight Age: blocks of pale stone cut into steps, dark windows from top to bottom, and hangars. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { engine } from './engine.ts';
import { cornice, drape, mast, pane, sides, silo, stack, vault, windows } from './parts.ts';
import { flag } from './reed.ts';

/** A block with tall dark strips of window between its piers, and a smaller block on its roof. */
function block(k: Kit, w: number, h: number, d: number, v: number, wall: number, x = 0, z = 0, cap = true): void {
  k.box(w, h, d, wall, { x, z });
  if (v % 3 === 2) windows(k, w, d, { from: 0.9, rows: Math.floor((h - 1) / 1.5), rise: 1.5, wide: 0.55, high: 0.95, gap: 1.05, lit: 0.12, v, x, z });
  else sides(k, w, d, (width, side) => { const n = Math.max(2, Math.floor(width / 0.95)); for (let i = 0; i < n; i++) pane(k, (i - (n - 1) / 2) * (width / n), 0.9, 0, 0.42, h - 1.7, (v * 5 + side * 7 + i * 3) % 13 === 0 ? S.glow : S.pane); }, { x, z });
  cornice(k, w, d, h - 0.1, S.concrete, 0.18, 0.35, x, z);
  if (cap) { k.box(w * 0.62, 1.3, d * 0.6, wall, { x, y: h, z }); cornice(k, w * 0.62, d * 0.6, h + 1.3, S.concrete, 0.14, 0.24, x, z); if (k.fine && v % 4 === 1) silo(k, x + w * 0.3, z + d * 0.32, 0.42, 0.9, S.wood, S.slate, h + 0.2); }
}
const wallOf = (v: number): number => (v % 7 === 1 || v % 7 === 4 ? S.brick : v % 5 === 3 ? S.concreteShade : S.concrete);

export const hangar = (k: Kit, w: number, d: number, x = 0, z = 0): void => { k.group({ x, z, ry: Math.PI / 2 }, () => { k.box(d, 1.1, w, S.steel); vault(k, d, w, 1.1, S.steel, S.steelDark, 0, 0, 0.72, S.steelDark); }); pane(k, x, 0, z + d / 2 + 0.05, w * 0.72, 2.7, S.door); };

export const flight: AgeStyle = {
  tall: 36, wallHigh: 3.4, footing: S.concreteDark,
  hall(k) {
    // Four blocks, one on the other, each smaller than the last.
    const tiers = [[16, 5.6, 14], [12, 8, 10.4], [8.4, 7.4, 7.4], [5, 4.6, 4.6]];
    let y = 0;
    for (const [w, h, d] of tiers) {
      k.box(w, h, d, S.concrete, { y }); cornice(k, w, d, y + h - 0.1, S.lime, 0.28, 0.42);
      const at = y; sides(k, w, d, width => { const n = Math.max(3, Math.round(width / 1.35)); for (let i = 0; i < n; i++) pane(k, (i - (n - 1) / 2) * ((width - 0.6) / n), at + 0.9, 0, 0.6, h - 1.8, (i * 7 + at) % 11 < 1 ? S.glow : S.pane); });
      y += h + 0.2;
    }
    k.drum(1.5, 0, 7.6, 8, S.gold, { y, ry: Math.PI / 8 }, false).box(3, 0.6, 3, S.lime, { y: y - 0.1 });
    k.box(3.6, 3.8, 0.7, S.lime, { z: 7.1 }); pane(k, 0, 0, 7.5, 1.8, 2.8, S.door); drape(k, 0, 4, 7.2, 3, 3.6);
    for (const x of [-7, 7]) flag(k, x, 7.6, 7);
  },
  home(k, v) {
    if (v % 9 === 4) { engine.home(k, v); return; }
    const w = 3.3 + ((v * 7) % 5) * 0.2, d = 3.2 + (v % 3) * 0.24;
    block(k, w, 5.4 + ((v * 5) % 7) * 0.95, d, v, wallOf(v));
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': for (const x of [-2.7, -0.9, 0.9, 2.7]) silo(k, x, -1.2, 0.95, 7.4, S.concrete, S.concreteShade); k.box(7.6, 1.4, 1.8, S.concreteShade, { y: 7.6, z: -1.2 }).box(2.2, 9.6, 2.2, S.concrete, { x: 3.6, z: -1.2 }).box(6, 2.2, 2.6, S.concreteShade, { x: -0.6, z: 1.5 }); pane(k, -1.6, 0, 2.84, 1.6, 1.7, S.door); pane(k, 0.8, 0, 2.84, 1.6, 1.7, S.door); break;
      case 'barracks': block(k, 8.4, 4.6, 3, 2, S.concreteShade, 0, -2.5, false); k.box(8.4, 0.14, 4.8, S.asphalt, { z: 1.7 }); for (const x of [-2.6, 0]) { k.box(1.7, 0.9, 2.6, S.olive, { x, y: 0.5, z: 2 }).box(1.6, 0.7, 0.9, S.oliveDark, { x, y: 1.4, z: 2.6 }); for (const q of [1.2, 2.9]) k.drum(0.45, 0.45, 2, 9, S.rubber, { x: x - 1, y: 0.45, z: q, rz: -Math.PI / 2 }, false); } flag(k, 3.2, 3.2, 6.4); break;
      case 'kiln': k.box(6.4, 3.4, 4.6, S.brick, { x: 0.6, z: -0.6 }); cornice(k, 6.4, 4.6, 3.3, S.concrete, 0.2, 0.3, 0.6, -0.6); sides(k, 6.4, 4.6, w => { for (const x of [-0.32, 0, 0.32]) pane(k, x * w, 0.8, 0, 1, 1.9, S.glow); }, { x: 0.6, z: -0.6 }); stack(k, -3.4, -1.8, 11, 0.7); stack(k, -3.4, 0.6, 9.6, 0.7); for (let i = 0; i < 8; i++) k.box(1, 0.45, 0.5, S.concreteShade, { x: -0.4 + (i % 3) * 1.1, y: Math.floor(i / 3) * 0.46, z: 2.8 }); break;
      case 'market': k.box(8.6, 0.25, 7, S.concreteDark).box(7.8, 4.6, 4.4, S.concrete, { z: -1 }); cornice(k, 7.8, 4.4, 4.5, S.lime, 0.25, 0.4, 0, -1); pane(k, 0, 0.5, 1.25, 7, 1.7, S.glow); for (let i = 0; i < 6; i++) pane(k, -3.2 + i * 1.28, 2.8, 1.25, 0.7, 1.2, S.pane); k.box(7.6, 0.16, 1.7, TEAM, { y: 2.3, z: 1.9, rx: 0.2 }).box(1.5, 0.8, 0.8, S.wood, { x: -2, y: 0.2, z: 3 }).box(1.5, 0.8, 0.8, S.wood, { x: 1.2, y: 0.2, z: 3 }); break;
      case 'well': k.box(4.8, 0.3, 4.8, S.concreteDark); for (let i = 0; i < 6; i++) { const a = i * 1.047; k.box(0.24, 6, 0.24, S.steelDark, { x: Math.sin(a) * 1.7, z: Math.cos(a) * 1.7 }); } k.drum(0.4, 0.4, 6, 8, S.steel).drum(0.6, 2.2, 1.1, 16, S.steel, { y: 5.6 }).drum(2.2, 2.2, 1.9, 16, S.concrete, { y: 6.7 }).drum(2.3, 0.2, 1.1, 16, TEAM, { y: 8.6 }); break;
      case 'shrine': k.box(6, 0.6, 6.4, S.concreteShade).box(4.6, 5.2, 4.8, S.lime, { y: 0.6, z: -0.6 }); for (const x of [-1.9, -0.7, 0.7, 1.9]) k.box(0.5, 4.8, 0.5, S.concrete, { x, y: 0.6, z: 2.3 }); k.box(5.2, 0.5, 6, S.concrete, { y: 5.6, z: 0 }); pane(k, 0, 0.6, 1.84, 1.3, 2.8, S.door); k.drum(1.7, 1.7, 1, 16, S.lime, { y: 6.1, z: -0.6 }).ball(1.65, S.gold, { y: 7.1, z: -0.6 }, 0.95, 8); break;
      case 'stable': k.box(8.2, 3, 4, S.brick, { z: -1.6 }); cornice(k, 8.2, 4, 2.9, S.concrete, 0.2, 0.3, 0, -1.6); for (let i = 0; i < 3; i++) pane(k, -2.6 + i * 2.6, 0, 0.44, 2, 2.3, S.steelDark); k.box(8.2, 0.12, 3.4, S.asphalt, { z: 2.1 }).drum(0.35, 0.35, 1, 8, S.crane, { x: 3.4, z: 2.8 }).drum(0.35, 0.35, 1, 8, S.crane, { x: 2.6, z: 3 }); break;
      case 'workshop': k.box(7.4, 3.6, 4.8, S.concreteShade, { z: -0.9 }); vault(k, 7.4, 4.8, 3.6, S.steel, S.steelDark, 0, -0.9, 0.55, S.concreteShade); pane(k, -1.2, 0, 1.55, 3, 2.9, S.door); pane(k, 2.2, 1, 1.55, 1.6, 1.4, S.glow); k.box(1.5, 0.6, 2.6, S.olive, { x: 2.6, y: 0.4, z: 2.7 }).drum(0.24, 0.16, 3.2, 10, S.gunmetal, { x: 2.6, y: 1.1, z: 2, rx: Math.PI / 2 - 0.35 }); break;
      case 'factory': k.box(8.6, 4.8, 5.8, S.concrete, { z: -0.6 }); cornice(k, 8.6, 5.8, 4.7, S.lime, 0.2, 0.35, 0, -0.6); sides(k, 8.6, 5.8, w => { for (const y of [0.9, 2.9]) pane(k, 0, y, 0, w - 1, 1.2, S.glow); }, { z: -0.6 }); for (const x of [-2.8, 0, 2.8]) k.box(2, 1, 4.6, S.skylight, { x, y: 5, z: -0.6 }, 0.7); stack(k, -3.6, -3.4, 13, 0.7); k.box(3, 2.4, 1.3, S.concreteShade, { x: 1.4, z: 2.7 }); drape(k, -2, 3, 2.36, 2, 1.6); break;
      case 'airfield': hangar(k, 5, 4.6, -1.7, -1.4); hangar(k, 3.6, 4.2, 2.8, -1.6); k.box(8.8, 0.12, 4.4, S.asphalt, { z: 2.4 }); for (let i = 0; i < 4; i++) k.box(1.1, 0.03, 0.2, S.concrete, { x: -3.2 + i * 2.1, y: 0.13, z: 2.6 }); k.box(1.4, 5.4, 1.4, S.concrete, { x: 4, z: 1.4 }).drum(1.1, 1.35, 1.3, 8, S.curtain, { x: 4, y: 5.4, z: 1.4 }, false).drum(1.5, 1.4, 0.25, 8, TEAM, { x: 4, y: 6.7, z: 1.4 }, false); mast(k, 4, 1.4, 6.9, 2); break;
      case 'dock': k.box(7, 3.8, 4, S.concreteShade, { z: -1.7 }); cornice(k, 7, 4, 3.7, S.concrete, 0.2, 0.3, 0, -1.7); for (const x of [-2.2, 0, 2.2]) pane(k, x, 0, 0.34, 1.6, 2.6, S.door); k.box(0.8, 7.6, 0.8, S.crane, { x: 3, z: 2 }, 0.7).box(0.4, 0.4, 6, S.crane, { x: 3, y: 7.2, z: 2.4 }).box(1.3, 1.1, 1.1, S.scaffold, { x: -1.6, z: 2.4 }); break;
      default: block(k, 4.2, 9.4, 4.2, 3, S.concrete, -1.9, -0.2); block(k, 3.4, 6.6, 3.6, 4, S.brick, 2.6, 0.2);
    }
  },
  clutter(k, v) { if (v % 3 === 0) k.box(1.5, 0.75, 3, [S.gunmetal, S.ember][v % 2], { y: 0.35 }).box(1.35, 0.6, 1.5, S.pane, { y: 1.1, z: -0.2 }, 0.85); else if (v % 3 === 1) k.drum(0.1, 0.07, 3.6, 6, S.gunmetal).ball(0.34, S.glow, { y: 3.8 }, 1, 5); else k.drum(0.9, 0.9, 0.45, 10, [S.concreteShade, S.leafDark]).ball(0.8, S.leaf, { y: 1.05 }, 0.9, 5); },
  // Guns made high walls useless, so these are low, thick and sloped.
  wall(k, length) { k.box(length, 3.4, 2.8, S.concreteShade, {}, 0.97).box(length, 0.45, 2.2, S.concrete, { y: 3.3 }); if (k.fine) for (let i = 0; i < 3; i++) k.box(1.3, 0.3, 0.3, S.door, { x: (i - 1) * length * 0.31, y: 2.3, z: 1.3 }); },
  tower(k) {
    k.drum(3.4, 3, 3.8, 10, S.concreteShade, {}, false).drum(3.2, 2.9, 0.7, 10, S.concrete, { y: 3.8 }, false).box(4.6, 0.5, 0.5, S.door, { y: 2.6, z: 2.8 });
    // Two barrels point at the sky.
    k.drum(1.1, 0.9, 0.8, 10, S.gunmetal, { y: 4.5 }); for (const x of [-0.3, 0.3]) k.drum(0.13, 0.09, 3.6, 6, S.gunmetal, { x, y: 5, z: 0.1, rx: 0.8 });
  },
  gate(k, width) {
    for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.6) }, () => k.box(2.4, 5, 3.6, S.concrete, {}, 0.95).box(2.7, 0.4, 3.9, S.lime, { y: 4.9 }).box(1.3, 0.35, 0.2, S.door, { y: 3.3, z: 1.72 }));
    k.box(width - 2.8, 0.22, 0.22, S.crane, { y: 1.5, z: 1.2 });
    for (const s of [-1, 1]) drape(k, s * (width / 2 - 0.6), 1, 1.85, 1.1, 1.9);
  },
};

