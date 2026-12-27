/** How the peoples of dry land build: Keth in beams and white plaster under violet tiles, all the way up the slope, and Tamsi in white tents inside a ring of covered wagons. */
import type { Age, BuildingKind } from '../../../sim/types.ts';
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { framed } from './bell.ts';
import { chimney, drape, pane, pitched } from './parts.ts';
import { flag, pot, woodpile } from './reed.ts';

// ---------------------------------------------------------------- Keth

/** Two in three roofs are violet, the rest slate. */
const roof = (v: number): [number, number] => (v % 3 === 2 ? [S.slate, S.slateDark] : v % 3 ? [S.violetTile, S.violetTileDark] : [S.violetTilePale, S.violetTileDark]);

/** A narrow house on a stone foot, with a steep roof. Some have a porch on posts, for the view. */
function steepHouse(k: Kit, v: number, storeys: number, w = 3.9 + ((v * 7) % 5) * 0.24, d = 3.5 + (v % 3) * 0.2): number {
  const [tile, rib] = roof(v), low = 1.5, high = 1.75, rise = d * 0.74;
  k.box(w - 0.2, low, d - 0.2, v % 4 ? S.stone : S.stoneDark);
  let y = low;
  for (let i = 1; i < storeys; i++) { if (v % 4 === 3) k.box(w, high, d, S.lime, { y }); else framed(k, w, high, d, y, v + i); y += high; }
  pitched(k, w, d, rise, y - 0.03, tile, rib, S.plaster, 0, 0, 0.45);
  pane(k, w * 0.16, 0, d / 2 - 0.05, 0.85, 1.35, S.door); pane(k, -w * 0.24, 0.55, d / 2 - 0.05, 0.6, 0.6, v % 4 === 0 ? S.glow : S.door);
  chimney(k, w * (v % 2 ? 0.28 : -0.28), -d * 0.2, y + rise * 0.35, rise * 0.8, S.stoneDark, 0.5);
  if (v % 5 === 1) porch(k, w, d / 2, 1.5, low, tile);
  return y + rise;
}
/** Posts along the front that carry a strip of roof. */
function porch(k: Kit, w: number, z: number, deep: number, y: number, tile: number): void {
  const n = Math.max(2, Math.round(w / 1.6));
  for (let i = 0; i <= n; i++) k.drum(0.13, 0.11, y + 0.25, 6, S.lime, { x: -w / 2 + 0.2 + (i / n) * (w - 0.4), z: z + deep });
  k.box(w + 0.3, 0.14, deep + 0.5, tile, { y: y + 0.32, z: z + deep / 2 + 0.1, rx: 0.2 });
}

/** The long house over everything else, with columns down its whole front. */
function longHouse(k: Kit, grand: number): void {
  const w = 16.5, d = 7.4, low = 2.6 + grand * 0.5, high = 2.6;
  k.box(w + 2.4, 0.9, d + 5.4, S.stoneDark, { z: 0.9 }).box(w + 1.6, 0.4, d + 4.6, S.stone, { y: 0.9, z: 0.9 });
  k.box(w, low, d, S.lime, { y: 1.3 });
  let y = 1.3 + low;
  for (let i = 0; i < 1 + Math.floor(grand / 2); i++) { framed(k, w - 0.4, high, d - 0.3, y, 2 + i); y += high; }
  pitched(k, w, d, 5.4, y - 0.03, S.violetTile, S.violetTileDark, S.plaster, 0, 0, 0.7);
  k.group({ y: 1.3 }, () => porch(k, w, d / 2, 2.2, low, S.violetTilePale));
  for (const x of [-5.4, 0, 5.4]) pane(k, x, 1.3, d / 2 + 0.03, x ? 1.1 : 1.9, x ? 1.7 : 2.3, x ? S.glow : S.door);
  // A lookout on the ridge: they like to see who is coming.
  const t = y + 5.4 - 1.6;
  k.box(2.7, 2.6 + grand * 0.6, 2.7, S.lime, { y: t }).box(3.1, 0.25, 3.1, S.beam, { y: t + 2.5 + grand * 0.6 }).drum(2.3, 0, 2.7, 4, S.violetTile, { y: t + 2.7 + grand * 0.6, ry: Math.PI / 4 }).drum(0.1, 0, 1.4, 5, S.gold, { y: t + 5.2 + grand * 0.6 });
  for (const s of [-1, 1]) pane(k, s * 0.6, t + 1, 1.37, 0.7, 1, S.glow);
  chimney(k, -6.4, -1.4, y + 2.4, 4, S.stoneDark, 0.8); chimney(k, 6.4, -1.4, y + 2.4, 4, S.stoneDark, 0.8);
  drape(k, -3, 1.6, d / 2 + 0.12, 1.3, low - 0.8); drape(k, 3, 1.6, d / 2 + 0.12, 1.3, low - 0.8);
  flag(k, 9.2, 5.4, 7.6); woodpile(k, -9, 2.6, 1.4);
}

/** A run of the terrace wall: rough courses that lean in, with a coping, and buttresses. */
function terrace(k: Kit, length: number): void {
  k.box(length, 3, 1.7, S.stone, {}, 0.92).box(length + 0.05, 0.35, 1.9, S.stoneDark, { y: 3 });
  for (const x of [-0.25, 0.25]) k.box(0.9, 2.5, 1, S.stoneDark, { x: x * length, z: 0.95 }, 0.7);
  if (k.fine) for (let i = 0; i < 6; i++) k.box(0.9 + (i % 3) * 0.3, 0.5, 0.12, i % 2 ? S.stoneDark : S.lime, { x: ((i * 0.37) % 1 - 0.5) * length * 0.86, y: 0.5 + (i % 4) * 0.6, z: 0.86 - (i % 4) * 0.02 });
}
/** The way in: a stair between two posts with a little violet roof on each. */
function steps(k: Kit, width: number): void {
  for (const s of [-1, 1]) k.group({ x: s * (width / 2 - 0.7) }, () => { k.box(1.5, 4.4, 1.9, S.stone, {}, 0.94).drum(1.5, 0, 1.6, 4, S.violetTile, { y: 4.4, ry: Math.PI / 4 }); drape(k, 0, 1.4, 1.02, 0.8, 2.4); });
  for (let i = 0; i < 5; i++) k.box(width - 2.6, 0.24 * (5 - i), 0.55, i % 2 ? S.stone : S.stoneDark, { z: 0.4 + i * 0.55, y: -0.3 });
}

/** An age like everyone's, with their own houses, hall and roofs. In late ages every third house is new. */
export const kethFrom = (style: AgeStyle, age: Age): AgeStyle => ({
  ...style, tall: 18 + Math.min(4, age), footing: S.stoneDark,
  // No towers and no battlements: the town is held together by the wall of its highest terrace, and the houses look over it.
  ...(style.wall && { wallHigh: 3.4, tower: null, wall: (k: Kit, length: number) => terrace(k, length), gate: (k: Kit, width: number) => steps(k, width) }),
  hall: k => longHouse(k, Math.min(4, age)),
  home: (k, v) => { if (age > 3 && v % 3 === 0) style.home(k, v); else steepHouse(k, v, v % 4 === 0 ? 3 : 2); },
  building(k, kind) { if (kind !== 'house') { style.building(k, kind); return; } steepHouse(k, 1, 3, 4.6, 4); k.group({ x: 4.2, z: 1.4, ry: 0.4 }, () => steepHouse(k, 5, 2), 0.8); },
});

// ---------------------------------------------------------------- Tamsi

/** A covered wagon along x: about 6 m long, its team's stripe along the ridge. */
export function wagon(k: Kit, open = false, late = false): void {
  const L = 5.6, W = 2.3, deck = 1.15, sides = k.fine ? 9 : 5, bows = k.fine ? 5 : 1;
  for (const x of [-1.75, 1.75]) for (const s of [-1, 1]) {
    const r = late ? 0.55 : x < 0 ? 0.78 : 0.68, z = s * (W / 2 + 0.16);
    k.group({ x, y: r, z: z - 0.08, rx: Math.PI / 2 }, () => { k.drum(r, r, 0.16, 12, late ? S.rubber : S.woodDark, { y: -0.08 }, true).drum(r * 0.24, r * 0.24, 0.3, 8, S.wood, { y: -0.15 }); if (k.fine && !late) for (let i = 0; i < 4; i++) k.box(r * 1.6, 0.2, 0.09, S.scaffold, { y: -0.1, ry: (i / 4) * Math.PI }); });
  }
  k.box(L, 0.22, W * 0.8, S.woodDark, { y: deck - 0.35 }).box(L, 0.75, W, late ? S.oliveDark : S.wood, { y: deck - 0.13 }, 1.03);
  if (k.fine) k.box(L + 0.1, 0.12, W + 0.12, S.scaffold, { y: deck + 0.5 });
  if (open) return;
  // Canvas over hoops, higher at the ends, and the stripe down the middle of it.
  const ring = (u: number): [number, number][] => { const h = 1.75 + (u * u) * 0.34; return Array.from({ length: sides + 1 }, (_, i) => { const a = (i / sides) * Math.PI; return [deck + 0.55 + Math.sin(a) ** 0.8 * h, Math.cos(a) * (W / 2 + 0.06)]; }); };
  const polys: number[][][] = [], paint: number[] = [];
  for (let b = 0; b < bows; b++) {
    const u0 = (b / bows) * 2 - 1, u1 = ((b + 1) / bows) * 2 - 1, p = ring(u0), q = ring(u1), x0 = u0 * (L / 2 + 0.15), x1 = u1 * (L / 2 + 0.15);
    for (let i = 0; i < sides; i++) { polys.push([[x0, ...p[i]], [x1, ...q[i]], [x1, ...q[i + 1]], [x0, ...p[i + 1]]]); paint.push(i === (sides - 1) / 2 ? TEAM : S.canvas); }
  }
  k.faces(polys, paint);
  for (const s of [-1, 1]) { const r = ring(s), x = s * (L / 2 - 0.1), end = r.map(([y, z]) => [x, y, z]); k.faces([s > 0 ? [...end].reverse() : end], S.sack); }
}

/** A round tent: canvas walls and a cone, with a dark cap where the smoke goes out. */
function tent(k: Kit, r: number, wall: number, rise: number, big = false): void {
  const n = big ? 20 : 12;
  k.drum(r, r * 0.97, wall, n, S.canvas).drum(r * 1.05, r * 0.14, rise, n, big ? S.linen : S.canvas, { y: wall }).drum(r * 0.2, r * 0.05, r * 0.16, 8, S.ember, { y: wall + rise * 0.91 });
  if (k.fine) for (let i = 0; i < n; i += big ? 1 : 2) { const a = ((i + 0.5) / n) * Math.PI * 2, l = Math.hypot(r * 0.91, rise); k.group({ ry: a }, () => k.box(0.07, l, 0.06, S.sack, { y: wall + 0.02, z: r * 1.05, rx: -Math.atan2(r * 0.91, rise) })); }
  k.drum(r * 1.055, r * 1.02, wall * 0.2, n, TEAM, { y: wall * 0.84 });
  k.box(big ? 2.2 : 0.95, wall * 0.92, 0.2, S.wood, { z: r * 0.985 }).box(big ? 1.6 : 0.65, wall * 0.84, 0.24, S.door, { z: r * 0.99 });
}
const fire = (k: Kit, x: number, z: number): void => { k.group({ x, z }, () => { for (let i = 0; i < 8; i++) k.ball(0.28, S.boulder, { x: Math.sin(i * 0.785) * 0.95, z: Math.cos(i * 0.785) * 0.95 }, 0.75, 3, 0.1); for (let i = 0; i < 3; i++) k.drum(0.12, 0.08, 1.2, 5, S.ember, { x: Math.sin(i * 2.1) * 0.45, z: Math.cos(i * 2.1) * 0.45, rx: -Math.cos(i * 2.1) * 0.7, rz: Math.sin(i * 2.1) * 0.7 }); k.drum(0.4, 0, 1, 6, S.flame, { y: 0.1 }); }); };
/** A rail to tie horses to. */
const rail = (k: Kit, x: number, z: number, w: number): void => { for (const s of [-1, 0, 1]) k.box(0.16, 1.2, 0.16, S.wood, { x: x + (s * w) / 2, z }); k.box(w + 0.4, 0.14, 0.14, S.scaffold, { x, y: 1, z }); };

/** Each building is a tent and whatever stands before it, or an open wagon full of it. */
function pitch(k: Kit, kind: BuildingKind): boolean {
  const small = (x = 0, z = -0.8, r = 2.5): void => { k.group({ x, z }, () => tent(k, r, 1.5, 2.3)); };
  switch (kind) {
    case 'house': small(-1.6, -1, 2.4); k.group({ x: 2.3, z: 0.8, ry: 0.3 }, () => tent(k, 2, 1.4, 1.9)); break;
    case 'granary': k.group({ z: -1 }, () => { wagon(k, true); for (let i = 0; i < 9; i++) k.ball(0.55, S.sack, { x: -2 + (i % 5) * 1, y: 1.95 + (i > 4 ? 0.6 : 0), z: (i % 2) * 0.8 - 0.4 + 0 }, 0.8, 4); }); for (const [x, z] of [[-2.6, 1.8], [-1.6, 2], [-2.1, 2.7]]) k.ball(0.5, S.sack, { x, y: 0.4, z }, 1, 4); for (const x of [1.4, 2.8]) k.drum(0.75, 0.75, 1.2, 10, [S.thatchDark, S.straw], { x, z: 2.2 }); break;
    case 'barracks': small(-1.2); k.box(3.2, 0.12, 0.12, S.wood, { x: 2, y: 1.3, z: 1.6 }); for (let i = 0; i < 6; i++) k.box(0.08, 2.7, 0.08, S.woodDark, { x: 0.7 + i * 0.52, z: 1.75, rx: -0.12 }); for (const x of [-3, -1.8]) k.group({ x, y: 0.8, z: 2.4, rx: -0.3 }, () => k.drum(0.6, 0.55, 0.12, 12, [TEAM, S.gold], { rx: Math.PI / 2 })); flag(k, 3.7, -0.6, 5.4); break;
    case 'kiln': k.group({ x: -0.8, z: -0.6 }, () => { k.drum(1.9, 1.5, 1.7, 12, S.clay).drum(1.5, 0.6, 1.3, 12, S.mudDark, { y: 1.7 }).drum(0.6, 0.5, 1, 10, [S.mudDark, S.ember], { y: 2.9 }).box(1, 1, 0.3, S.flame, { z: 1.7 }); }); woodpile(k, 2.6, -0.8, 0.3); for (let i = 0; i < 4; i++) pot(k, 1.4 + i * 0.8, 1.9 + (i % 2) * 0.7, 1); break;
    case 'market': for (const x of [-2.1, 2.1]) k.group({ x }, () => { for (const a of [-1.4, 1.4]) for (const z of [-1.2, 1.2]) k.box(0.12, 2.3, 0.12, S.wood, { x: a, z }); k.box(3.2, 0.1, 1.7, x < 0 ? TEAM : S.canvas, { y: 2.35, z: 0.8, rx: 0.28 }).box(3.2, 0.1, 1.7, x < 0 ? S.canvas : TEAM, { y: 2.35, z: -0.8, rx: -0.28 }).box(2.7, 0.9, 1, S.scaffold, { z: 0.7 }); for (let i = 0; i < 4; i++) k.ball(0.26, [S.tile, S.straw, S.leaf, S.clay][i], { x: -1 + i * 0.66, y: 1.05, z: 0.7 }, 0.8, 4); }); break;
    case 'well': k.drum(1.3, 1.2, 1, 12, [S.stone, S.ember]); for (const x of [-1.35, 1.35]) k.box(0.2, 2.7, 0.2, S.wood, { x }); k.drum(0.12, 0.12, 2.9, 6, S.wood, { x: 1.45, y: 2.4, rz: Math.PI / 2 }).gable(3, 0.9, 1.7, S.canvas, S.sack, { y: 2.7 }, 0.2); k.box(2.6, 0.5, 0.8, S.wood, { x: 2.9, z: 1.7, ry: 0.3 }); break;
    case 'shrine': for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; if (i) k.box(0.7, 1.5 + (i % 3) * 0.5, 0.5, i % 2 ? S.stone : S.stoneDark, { x: Math.sin(a) * 2.8, z: Math.cos(a) * 2.8, ry: a }, 0.75); } k.drum(0.12, 0.08, 5.6, 6, S.wood).ball(0.24, S.gold, { y: 5.7 }, 1, 4); for (let i = 0; i < 4; i++) k.cloth([[[0, 5.2 - i * 0.9, 0], [0, 4.6 - i * 0.9, 0], [i % 2 ? 1.4 : -1.4, 4.7 - i * 0.9, 0.3]]], i % 2 ? TEAM : S.linen); fire(k, 0, 1.3); break;
    case 'stable': rail(k, 0, 0.4, 6); rail(k, 0, -2, 6); for (let i = 0; i < 3; i++) k.ball(0.85, S.straw, { x: -2.4 + i * 2.3, y: 0.35, z: -3 }, 0.75, 5); k.group({ x: 3.1, z: 2.2 }, () => tent(k, 1.5, 1.2, 1.5)); k.box(2.2, 0.5, 0.7, S.wood, { x: -1.6, z: 1.6 }); break;
    case 'workshop': small(-1.6, -1.2, 2.3); k.group({ x: 1.8, z: 1.2, ry: 0.5 }, () => wagon(k, true), 0.8); k.group({ x: -1.8, z: 2.4 }, () => { k.drum(0.8, 0.8, 0.16, 12, S.woodDark, { y: 0.85, rx: Math.PI / 2 }).box(1.4, 0.7, 0.7, S.wood, { x: 1.4 }); }); break;
    default: return false;
  }
  return true;
}

/** The camp keeps its shape through the ages. What it stands on changes: from the Engine Age the wagons run on rubber. */
export const tamsiFrom = (style: AgeStyle, age: Age): AgeStyle => {
  const late = age > 3;
  return {
    tall: 12 + age, wallHigh: 4,
    hall(k) {
      const r = 6.2 + Math.min(3, age) * 0.35;
      tent(k, r, 3, 5 + age * 0.5, true);
      if (age > 1) for (const s of [-1, 1]) k.group({ x: s * (r + 0.6), z: -3 }, () => tent(k, 2.4, 2, 2.4));
      flag(k, 7.9, 4.6, 8.6); fire(k, -3.4, 9.3); if (late) k.box(2.6, 1.5, 1.5, S.steelDark, { x: -8, z: 3 }).drum(0.14, 0.1, 9, 5, S.steel, { x: -8, z: 3, y: 1.4 });
    },
    home(k, v) {
      if (v % 7 === 5) { rail(k, 0, 0, 3.4); k.ball(0.7, S.straw, { x: 0.6, y: 0.3, z: -1.2 }, 0.75, 4); return; }
      tent(k, 1.75 + (v % 3) * 0.2, 1.25, 1.6 + (v % 2) * 0.3);
      if (v % 4 === 1) pot(k, 2.2, 1.5, 0.9); else if (v % 4 === 2) woodpile(k, 2.7, 0.6, v);
    },
    building(k, kind) { if (!pitch(k, kind)) style.building(k, kind); },
    clutter(k, v) { if (v % 4 === 0) fire(k, 0, 0); else if (v % 4 === 1) for (const [x, z] of [[0, 0], [0.8, 0.3], [0.3, 0.8]]) k.ball(0.42, S.sack, { x, y: 0.32, z }, 0.9, 4); else if (v % 4 === 2) { pot(k, 0, 0); pot(k, 0.7, 0.4, 0.8); } else k.drum(0.45, 0.45, 0.9, 9, [S.wood, S.scaffold]); },
    // The ring is their wall: one wagon to each run of it.
    wall: k => k.group({ z: 0.2 }, () => wagon(k, false, late), 1.08),
    tower: null,
    gate(k, width) { for (const s of [-1, 1]) { k.drum(0.13, 0.09, 4.6, 6, S.wood, { x: s * (width / 2 - 0.6) }).ball(0.2, S.gold, { x: s * (width / 2 - 0.6), y: 4.6 }, 1, 4).cloth([[[s * (width / 2 - 0.6), 4.4, 0], [s * (width / 2 - 0.6), 3.4, 0], [s * (width / 2 - 2), 3.9, 0.1]]], TEAM); } },
  };
};
