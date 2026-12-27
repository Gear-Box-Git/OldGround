/** Signal Age: towers of blue glass round a mast that the whole land can hear. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { flight, hangar } from './flight.ts';
import { dish, drape, mast, pane, sides, silo } from './parts.ts';
import { flag } from './reed.ts';

/** A tower of glass between four pale corners. The floors are drawn by the material. */
function tower(k: Kit, w: number, h: number, d: number, v: number, x = 0, z = 0): void {
  k.box(w + 0.3, 0.7, d + 0.3, S.concreteShade, { x, z }).box(w, h, d, S.curtain, { x, z });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.4, h + 0.3, 0.4, S.concrete, { x: x + a * (w / 2 - 0.12), z: z + b * (d / 2 - 0.12) });
  k.box(w + 0.1, 0.35, d + 0.1, [S.concrete, S.curtain], { x, y: h, z }).box(w * 0.42, 0.8, d * 0.42, S.concrete, { x: x - w * 0.12, y: h + 0.35, z });
  if (v % 3 !== 1) mast(k, x - w * 0.12, z, h + 1, 1.6 + (v % 4) * 0.8);
  else if (k.fine) dish(k, x + w * 0.24, z + d * 0.2, h + 0.3, 0.6, v);
}
const container = (k: Kit, x: number, z: number, y: number, paint: number, ry = 0): void => { k.box(1.2, 1.1, 2.8, paint, { x, y, z, ry }); };
export const BOXES = [S.crane, S.copper, S.amber, S.violet, S.steel] as const;

export const signal: AgeStyle = {
  tall: 48, wallHigh: 2.6, footing: S.concreteDark,
  hall(k) {
    k.drum(9.4, 9, 0.7, 28, S.concreteShade).drum(6.6, 5.2, 2.6, 24, S.concrete, { y: 0.7 }).drum(5.4, 5.4, 0.5, 24, S.curtain, { y: 3.2 });
    // A slim shaft, a wide room of glass near the top, and a needle.
    k.drum(2.1, 1.35, 25, 18, S.concrete, { y: 3.4 });
    k.drum(1.4, 5.6, 1.5, 28, S.concreteShade, { y: 27 }).drum(5.7, 6, 0.4, 28, TEAM, { y: 28.5 }).drum(6, 5.8, 2.1, 28, S.curtain, { y: 28.9 }).drum(6.1, 1.5, 2.4, 28, S.lime, { y: 31 }).drum(1.3, 1, 1.6, 14, S.concrete, { y: 33.3 });
    k.drum(0.42, 0.08, 13, 8, S.steel, { y: 34.8 }).ball(0.3, S.crane, { y: 47.6 }, 1, 4);
    for (const y of [37, 39.4]) k.drum(0.7, 0.7, 0.24, 8, S.steelDark, { y });
    for (let i = 0; i < 3; i++) k.group({ ry: i * 2.1 + 0.5 }, () => k.box(0.8, 5, 4.4, S.concrete, { z: 4.2, y: 0.6 }, 0.5));
    pane(k, 0, 0.7, 6.5, 2.4, 2, S.glow); drape(k, 0, 3, 6.1, 3, 1.2); dish(k, 6.4, 4.4, 0.7, 1.5, 0.6); dish(k, -6.6, 4, 0.7, 1.2, -0.4);
  },
  home(k, v) {
    // About a third of the city is still stone and brick.
    if (v % 3 === 1) { flight.home(k, v); return; }
    const w = 2.9 + ((v * 7) % 4) * 0.22, tall = v % 6 === 0 ? 16.5 : v % 6 === 5 ? 5.5 : 9 + ((v * 5) % 6) * 1.1;
    tower(k, w, tall, w * (0.92 + (v % 3) * 0.06), v);
  },
  building(k, kind) {
    switch (kind) {
      case 'granary': for (const [x, z] of [[-2.5, -1.4], [0.3, -1.4], [-1.1, 1.1]]) silo(k, x, z, 1.25, 6.4, S.steel, S.concrete); k.box(2.6, 8.6, 2.2, S.concrete, { x: 3.2, z: -1.4 }).box(0.6, 0.5, 5.4, S.steelDark, { x: 1.4, y: 6.8, z: -0.4, ry: 1.2 }).box(3.4, 2, 2.4, S.concreteShade, { x: 2.8, z: 1.7 }); pane(k, 2.8, 0, 2.94, 1.8, 1.6, S.door); break;
      case 'barracks': k.box(8.4, 3.8, 3, S.concreteShade, { z: -2.5 }); sides(k, 8.4, 3, w => { for (const y of [0.8, 2.4]) pane(k, 0, y, 0, w - 0.8, 0.8, S.pane); }, { z: -2.5 }); k.box(8.4, 0.12, 5, S.asphalt, { z: 1.6 }).drum(1.7, 1.7, 0.04, 18, S.concrete, { x: -1.8, y: 0.12, z: 1.7 }).drum(1.4, 1.4, 0.05, 18, S.asphalt, { x: -1.8, y: 0.13, z: 1.7 }); k.box(1.8, 0.9, 3, S.olive, { x: 2.2, y: 0.5, z: 1.6 }).box(1.7, 1.2, 1.9, TEAM, { x: 2.2, y: 1.4, z: 1.1 }); for (const q of [0.7, 2.6]) k.drum(0.45, 0.45, 2, 9, S.rubber, { x: 1.2, y: 0.45, z: q, rz: -Math.PI / 2 }, false); flag(k, -3.8, 3, 6.4); break;
      case 'kiln': k.box(5.6, 3.6, 5, S.steel, { x: 1, z: -0.5 }).box(5.7, 0.7, 5.1, TEAM, { x: 1, y: 2.6, z: -0.5 }); for (const z of [-2, 0.6]) k.drum(0.75, 0.6, 9, 12, S.concrete, { x: -3, z }).drum(0.68, 0.68, 0.9, 12, S.crane, { x: -3, y: 7.4, z }); pane(k, 0.4, 0, 2.06, 2.4, 2.2, S.glow); for (let i = 0; i < 6; i++) k.box(1, 0.45, 0.6, S.concreteShade, { x: 0.4 + (i % 3) * 1.1, y: Math.floor(i / 3) * 0.46, z: 3.2 }); break;
      case 'market': k.box(8.6, 0.25, 7, S.concreteShade).box(7.8, 3.6, 4.6, S.curtain, { z: -0.9 }).box(8.4, 0.4, 5.2, S.concrete, { y: 3.6, z: -0.9 }); pane(k, 0, 0.3, 1.45, 6.6, 1.7, S.glow); k.box(6, 1.1, 0.25, TEAM, { y: 4, z: 1.4 }); for (const x of [-2.6, 0, 2.6]) k.drum(0.06, 0.06, 1.9, 5, S.steel, { x, y: 0.2, z: 2.7 }).drum(1.1, 0.1, 0.5, 8, x ? TEAM : S.canvas, { x, y: 2, z: 2.7 }, false); break;
      case 'well': k.box(4.8, 0.3, 4.8, S.concreteShade).drum(0.8, 0.5, 6.4, 14, S.concrete, { y: 0.3 }).drum(0.6, 2.4, 1.5, 18, S.concrete, { y: 6.4 }).drum(2.4, 2.4, 1.1, 18, S.curtain, { y: 7.9 }).drum(2.5, 0.5, 0.8, 18, S.lime, { y: 9 }); k.drum(1.9, 1.9, 0.3, 14, [S.concrete, 0x2a9aa0], { y: 0.3 }); break;
      case 'shrine': k.box(6, 0.5, 6.4, S.concreteShade).drum(3, 0.3, 8.4, 4, S.lime, { y: 0.5, z: -0.5, ry: Math.PI / 4 }).drum(0.28, 0.04, 2.6, 6, S.gold, { y: 8.6, z: -0.5 }); k.group({ y: 0.5, z: 1.3, rx: -0.24 }, () => pane(k, 0, 0, 0.35, 1.2, 4.4, S.glow)); k.ball(0.6, S.gold, { x: 2.1, y: 1.1, z: 2.3 }, 1, 6).ball(0.6, S.gold, { x: -2.1, y: 1.1, z: 2.3 }, 1, 6); break;
      case 'stable': k.box(8.4, 3.4, 4.4, S.oliveDark, { z: -1.5 }).box(8.6, 0.4, 4.6, S.concrete, { y: 3.3, z: -1.5 }); for (let i = 0; i < 3; i++) pane(k, -2.7 + i * 2.7, 0, 0.74, 2.2, 2.6, i === 1 ? S.door : S.steelDark); k.box(8.4, 0.12, 3.4, S.asphalt, { z: 2.3 }); silo(k, 3.3, 2.8, 0.55, 1.2, S.crane, S.concrete); break;
      case 'workshop': k.box(7.4, 4, 4.8, S.concreteShade, { z: -0.9 }).box(7.6, 0.7, 5, S.steelDark, { y: 3.9, z: -0.9 }); pane(k, -1.2, 0, 1.55, 3.2, 3.1, S.door); pane(k, 2.2, 1.4, 1.55, 1.7, 1.3, S.glow); k.box(1.6, 0.8, 2.6, S.olive, { x: 2.6, y: 0.4, z: 2.8 }); k.group({ x: 2.6, y: 1.5, z: 2.6, rx: -0.6 }, () => { for (const x of [-0.45, 0, 0.45]) k.drum(0.19, 0.19, 2.6, 7, [S.oliveDark, S.crane], { x, z: -1.2, rx: Math.PI / 2 }); }); break;
      case 'factory': k.box(8.8, 4.4, 6, S.steel, { z: -0.6 }).box(8.9, 0.8, 6.1, TEAM, { y: 3.2, z: -0.6 }).box(9, 0.35, 6.2, S.concrete, { y: 4.4, z: -0.6 }); for (const x of [-2.8, -0.6, 1.6]) k.drum(0.7, 0.55, 1.3, 10, S.steelDark, { x, y: 4.7, z: -1.6 }); k.drum(0.85, 0.65, 11, 12, S.concrete, { x: 3.4, z: -3 }).drum(0.74, 0.74, 1, 12, S.crane, { x: 3.4, y: 9.4, z: -3 }); for (const x of [-2.6, 0.2]) pane(k, x, 0, 2.46, 2, 2.4, S.door); container(k, 3.4, 3, 0, BOXES[0]); container(k, 2, 3.2, 0, BOXES[1]); break;
      case 'airfield': hangar(k, 5.2, 4.6, -1.6, -1.4); hangar(k, 3.6, 4.2, 2.9, -1.6); k.box(8.8, 0.12, 4.4, S.asphalt, { z: 2.4 }); for (let i = 0; i < 4; i++) k.box(1.1, 0.03, 0.2, S.concrete, { x: -3.2 + i * 2.1, y: 0.13, z: 2.6 }); k.drum(0.7, 0.55, 6.6, 12, S.concrete, { x: 4, z: 1.5 }).drum(0.9, 1.6, 1.4, 12, S.curtain, { x: 4, y: 6.4, z: 1.5 }).drum(1.7, 1.5, 0.3, 12, TEAM, { x: 4, y: 7.8, z: 1.5 }); dish(k, 4, 1.5, 8.1, 0.8, 0.5); break;
      case 'dock': k.box(6.4, 3.4, 3.4, S.steel, { z: -2.2 }).box(6.5, 0.6, 3.5, TEAM, { y: 2.6, z: -2.2 }); for (const x of [2.2, 3.8]) for (const z of [0.6, 2.8]) k.box(0.3, 8, 0.3, S.crane, { x, z }); k.box(0.5, 0.5, 8, S.crane, { x: 3, y: 8, z: 1.4 }); [[-2.6, 1.6, 0], [-1.2, 1.6, 0], [0.2, 1.6, 0], [-1.9, 1.6, 1.1], [-0.5, 1.6, 1.1]].forEach(([x, z, y], i) => container(k, x, z, y, BOXES[i % 5])); break;
      default: tower(k, 3.8, 13.5, 3.8, 0, -2); tower(k, 3.2, 8.4, 3.4, 1, 2.4, 0.2);
    }
  },
  clutter(k, v) { if (v % 3 === 0) k.box(1.5, 0.7, 3, v % 2 ? TEAM : S.canvas, { y: 0.35 }).box(1.35, 0.55, 1.6, S.pane, { y: 1.05, z: -0.1 }, 0.82); else flight.clutter(k, v); },
  // A low barrier with a fence of light on top. Nobody has climbed one in years, so what guards it looks outwards.
  wall(k, length) { k.box(length, 2.2, 1.8, S.concrete, {}, 0.8).box(length, 0.4, 1.5, TEAM, { y: 1.3 }, 0.98); const n = k.fine ? Math.round(length / 1.8) : 2; for (let i = 0; i <= n; i++) k.box(0.12, 1.5, 0.12, S.steelDark, { x: -length / 2 + (i / n) * length, y: 2.2 }); for (const y of [2.7, 3.4]) k.box(length, 0.09, 0.09, S.screen, { y }); },
  tower(k) {
    k.drum(2.6, 2.3, 3.2, 8, S.concrete, {}, false).drum(2.4, 2.4, 0.4, 8, TEAM, { y: 2.2 }, false).drum(1.5, 1.3, 0.7, 10, S.steelDark, { y: 3.2 });
    k.box(1.9, 1.1, 1.5, S.steel, { y: 3.9 }); for (const x of [-0.62, 0.62]) for (const y of [4.2, 4.7]) k.drum(0.17, 0.17, 1.9, 7, [S.steel, S.crane], { x, y, z: -0.2, rx: Math.PI / 2 - 0.35 });
    dish(k, 0, -1.2, 3.8, 0.9, 0);
  },
  gate(k, width) {
    for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.6) }, () => k.box(2, 4, 2.8, S.concrete).box(2.1, 1.2, 2.9, S.curtain, { y: 1.8 }).box(2.4, 0.3, 3.2, TEAM, { y: 4 }));
    k.box(width - 1, 0.5, 1.2, S.concrete, { y: 4.4 }).box(width - 2.8, 0.2, 0.2, S.crane, { y: 1.3, z: 1 });
  },
};
