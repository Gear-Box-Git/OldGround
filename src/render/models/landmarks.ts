/**
 * The landmarks, three for each age. Each stands on a round of ground 22 m across, faces
 * +z and is drawn so that it can be told from the others at a glance, by its outline alone.
 * They come out of the same few shapes as the towns and are all invented for this game.
 */
import type { BufferGeometry } from 'three';
import type { LandmarkKind } from '../../sim/data/landmarks.ts';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { flag, pot } from './ages/reed.ts';
import { scaffold } from './town.ts';

const TURN = Math.PI * 2;
const GLASS = 0x8fc4c4, GLASS_DARK = 0x5f9aa0, BRICK = 0x9c4a33, BRICK_DARK = 0x7d3828, STEEL = 0x5b6468, CONCRETE = 0xcdc8bc, CONCRETE_DARK = 0xb1ab9e, WHITE = 0xf0ece2, RED = 0xa93a22, RED_DARK = 0x8a2c1a, GRASS = 0x86a04a, ORE = 0x5a5250, WATER = 0x2ca4aa;
/** How far foundations go down, so nothing floats on a slope. */
const DEEP = 4.4;

/** Does something `n` times round a circle. The part faces outwards. */
function around(k: Kit, n: number, r: number, draw: (i: number) => void, from = 0, part = 1): void {
  for (let i = 0; i < n; i++) { const a = from + (i / (part < 1 ? n - 1 : n)) * TURN * part; k.group({ x: Math.sin(a) * r, z: Math.cos(a) * r, ry: a }, () => draw(i)); }
}
/** Round steps from the ground up to `h`, on a foundation. */
function steps(k: Kit, r: number, h: number, n: number, colour: number, sides = 28): void {
  k.drum(r, r, DEEP, sides, colour, { y: -DEEP });
  for (let i = 0; i < n; i++) k.drum(r - i * 0.55, r - i * 0.55, h / n + 0.01, sides, [i % 2 ? S.stoneDark : colour, colour], { y: (i / n) * h });
}
function slab(k: Kit, w: number, h: number, d: number, colour: number | [number, number]): void { k.box(w, DEEP + h, d, colour, { y: -DEEP }); }
/** A straight stair that climbs from z = `front` to z = `back`. */
function stair(k: Kit, w: number, h: number, front: number, back: number, n: number, colour: number, shade: number, y = 0): void {
  for (let i = 0; i < n; i++) k.box(w, ((i + 1) / n) * h, (front - back) / n + 0.02, [i % 2 ? shade : colour, colour], { y, z: front - ((i + 0.5) / n) * (front - back) });
}
const column = (k: Kit, h: number, r = 0.36, colour: number = S.stone): void => { k.box(r * 2.7, 0.24, r * 2.7, colour).drum(r, r * 0.84, h - 0.46, 10, colour, { y: 0.24 }).box(r * 2.5, 0.24, r * 2.5, colour, { y: h - 0.24 }); };
/** Teeth along the top of a wall that runs along x. */
const teeth = (k: Kit, length: number, y: number, z: number, colour: number, w = 0.8): void => { const n = Math.max(2, Math.round(length / (w * 1.9))); for (let i = 0; i < n; i++) k.box(w, 0.8, 0.6, colour, { x: ((i + 0.5) / n - 0.5) * length, y, z }); };
/** A dial with twelve marks and two hands, facing +z. */
function dial(k: Kit, r: number, y: number, z: number): void {
  k.drum(r + 0.3, r + 0.3, 0.3, 24, S.gold, { y, z: z - 0.05, rx: Math.PI / 2 }).drum(r, r, 0.3, 24, WHITE, { y, z: z + 0.05, rx: Math.PI / 2 });
  for (let i = 0; i < 12; i++) k.box(r * 0.07, r * 0.2, 0.08, S.door, { x: Math.sin((i / 12) * TURN) * r * 0.82, y: y + Math.cos((i / 12) * TURN) * r * 0.82, z: z + 0.36, rz: -(i / 12) * TURN });
  k.box(r * 0.1, r * 0.72, 0.08, S.door, { y, z: z + 0.42 }).box(r * 0.12, r * 0.5, 0.08, S.door, { y, z: z + 0.42, rz: -2.1 });
}
/** Half a barrel lying along x, open below: panes between ribs. `r` is its height and half its depth. */
function vault(k: Kit, w: number, r: number, y: number, pane: number, rib: number, bays: number, cuts = 9): void {
  const p = (j: number, R: number): [number, number] => [Math.sin((j / cuts) * Math.PI) * R + y, Math.cos((j / cuts) * Math.PI) * R];
  for (let i = 0; i < bays; i++) for (let j = 0; j < cuts; j++) {
    const x0 = -w / 2 + (i / bays) * w, x1 = x0 + w / bays, [y0, z0] = p(j, r), [y1, z1] = p(j + 1, r);
    k.faces([[[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]]], (i + j) % 3 ? pane : GLASS_DARK);
  }
  for (let i = 0; i <= bays; i++) for (let j = 0; j < cuts; j++) {
    const [y0, z0] = p(j + 0.5, r), a = ((j + 0.5) / cuts) * Math.PI;
    k.box(0.22, 0.24, (Math.PI * r) / cuts + 0.12, rib, { x: -w / 2 + (i / bays) * w, y: y0 - 0.1, z: z0, rx: Math.PI / 2 - a });
  }
  for (const s of [-1, 1]) {
    const fan = Array.from({ length: cuts + 1 }, (_, j) => { const [Y, Z] = p(j, r * 0.985); return [(s * w) / 2, Y, Z]; });
    k.faces([s > 0 ? fan : fan.reverse()], pane);
  }
}
function fire(k: Kit, y: number, s: number): void {
  k.ball(1.5 * s, S.ember, { y }, 0.4, 5, 0.1);
  for (const [x, z, h, r] of [[0, 0, 4.4, 1], [0.7, 0.4, 3, 0.7], [-0.7, 0.3, 3.3, 0.72], [0.1, -0.8, 2.9, 0.7]]) k.drum(r * s, 0, h * s, 7, x ? S.flame : S.glow, { x: x * s, y: y + 0.2, z: z * s });
}
const wheel = (k: Kit, r: number, at: { x: number; y: number; z: number }, colour = STEEL): void => { k.group(at, () => { hoop(k, 14, r, colour); for (let i = 0; i < 4; i++) k.group({ rz: (i / 4) * Math.PI }, () => k.box(0.14, r * 2, 0.14, colour, { y: -r })); }); };
/** A ring of short beams standing upright in the plane of x and y. */
function hoop(k: Kit, n: number, r: number, colour: number, thick = 0.28): void { for (let i = 0; i < n; i++) { const a = (i / n) * TURN; k.box((TURN * r) / n + 0.1, thick, thick * 1.3, colour, { x: Math.sin(a) * r, y: Math.cos(a) * r - thick / 2, rz: -a }); } }
const mast = (k: Kit, x: number, z: number, h: number): void => { k.group({ x, z }, () => flag(k, 0, 0, h)); };

const MODELS: Record<LandmarkKind, (k: Kit) => void> = {
  // ---- Reed Age
  'first-fire'(k) {
    steps(k, 7.4, 1.5, 3, S.boulder, 18);
    // A ring of raised stones, some of them bridged.
    around(k, 14, 9.6, i => { const h = 3.2 + ((i * 7) % 5) * 0.32; k.box(1.7, h + DEEP, 1.1, i % 3 ? S.stone : S.stoneDark, { y: -DEEP, rz: ((i * 5) % 3 - 1) * 0.03 }, 0.84); });
    around(k, 7, 9.5, () => k.box(4.3, 0.7, 1.2, S.stoneDark, { y: 3.9 }), TURN / 28);
    for (let i = 0; i < 9; i++) k.box(0.42, 0.42, 4, S.trunk, { y: 1.5 + (i % 3) * 0.32, ry: i * 0.72 });
    fire(k, 2.4, 1.7);
    // Three tall poles lean together over it, with cloths in between.
    around(k, 3, 6.2, () => { k.box(0.4, 13.8, 0.4, S.wood, { y: 0.6, rx: -0.45 }).box(1.6, 2.4, 0.1, TEAM, { y: 6.1, z: -2.55, rx: -0.45 }); }, 0.5);
    around(k, 5, 5.6, i => pot(k, 0, 0, 1 + (i % 2) * 0.3, 1.2), 0.2);
  },
  'smoke-house'(k) {
    slab(k, 20, 0.3, 11, S.mudDark);
    for (const z of [-3.6, 3.6]) for (let i = 0; i < 10; i++) k.box(0.42, 2.8, 0.42, S.woodDark, { x: -8.2 + i * 1.82, y: 0.3, z });
    k.box(16.4, 2.3, 6.8, S.reedWall, { y: 0.3 }).gable(17.4, 7.2, 7.6, S.thatch, S.reedWall, { y: 2.6 }, 1.1);
    // A raised vent runs along the ridge, and smoke comes out all the way.
    for (let i = 0; i < 5; i++) k.box(0.3, 1.2, 1.3, S.wood, { x: -6.4 + i * 3.2, y: 8.9 });
    k.gable(14.6, 1.6, 2, S.thatchDark, S.woodDark, { y: 10 }, 0.4);
    k.box(17.2, 0.16, 0.9, TEAM, { y: 5.6, z: 3.65, rx: 1.02 }).box(17.2, 0.16, 0.9, TEAM, { y: 5.6, z: -3.65, rx: -1.02 });
    k.box(2, 2.4, 0.3, S.door, { y: 0.3, z: 3.45 });
    // Racks of split fish on both sides of the door.
    for (const x of [-5.8, 5.8]) { for (const s of [-2.4, 2.4]) k.box(0.2, 2.6, 0.2, S.wood, { x: x + s, y: 0, z: 6.8 }); for (const y of [1.5, 2.4]) { k.box(5.2, 0.12, 0.12, S.wood, { x, y, z: 6.8 }); for (let i = 0; i < 9; i++) k.box(0.3, 0.7, 0.08, i % 3 ? S.clay : S.tilePale, { x: x - 2.1 + i * 0.52, y: y - 0.72, z: 6.8 }, 0.4); } }
    for (const x of [-9.6, 9.6]) for (let i = 0; i < 5; i++) k.box(0.36, 0.36, 3, S.trunk, { x: x - Math.sign(x) * (i % 3) * 0.4, y: 0.3 + Math.floor(i / 3) * 0.36, z: -0.4 });
  },
  'reed-watch'(k) {
    k.drum(8.4, 7.2, DEEP + 1.2, 16, [S.mudDark, S.mud], { y: -DEEP });
    // Six long bundles of reeds lean inwards and carry three floors.
    around(k, 6, 5.6, () => { k.drum(0.62, 0.42, 16.6, 7, S.thatch, { y: 0.4, rx: -0.19 }); for (const y of [3, 6.4, 9.8, 13]) k.drum(0.66, 0.66, 0.3, 7, S.wood, { y, z: -(y - 0.4) * 0.19 }); });
    for (const [y, r] of [[4.6, 5.1], [9.4, 4.2]]) { k.drum(r, r, 0.36, 12, S.scaffold, { y }); around(k, 12, r - 0.1, () => k.box(0.14, 1.2, 0.14, S.wood, { y: y + 0.3 })); around(k, 12, r - 0.1, () => k.box(2.5 * (r / 5), 0.14, 0.14, S.wood, { y: y + 1.35 })); }
    // A basket at the top for the watchers, under a hat of thatch.
    k.drum(2.8, 4.1, 2.4, 12, [S.reedWall, S.scaffold], { y: 14.2 }).drum(4.15, 4.15, 0.36, 12, TEAM, { y: 16.2 });
    around(k, 6, 3.2, () => k.box(0.22, 2.6, 0.22, S.wood, { y: 16.5 }));
    k.drum(5, 0.35, 4, 12, S.thatch, { y: 18.8 }).drum(5.1, 4.5, 0.5, 12, S.thatchDark, { y: 18.5 }).ball(0.5, S.gold, { y: 23 });
    // A ladder up the front, and three huts below.
    for (const x of [-0.45, 0.45]) k.box(0.14, 9.6, 0.14, S.wood, { x, y: 0.6, z: 5.7, rx: -0.13 }); for (let i = 0; i < 16; i++) k.box(1, 0.12, 0.12, S.scaffold, { y: 1.2 + i * 0.56, z: 5.68 - i * 0.073 });
    around(k, 3, 8.2, () => k.drum(1.7, 1.6, 1.8, 10, S.reedWall, { y: 0.2 }).drum(2.1, 0.1, 1.9, 10, S.thatch, { y: 2 }), TURN / 6);
  },
  // ---- Bronze Age
  'stair-of-days'(k) {
    // Seven steps in seven colours, and one long stair up to a golden room.
    const paint = [S.mudDark, S.mud, S.lime, S.tileDark, S.mudPale, S.lime, S.mud];
    slab(k, 20.5, 0.2, 20.5, S.mudDark);
    for (let i = 0; i < 7; i++) { const w = 19 - i * 2.35; k.box(w, 2.05, w, [paint[i], S.mudPale], { y: 0.2 + i * 2, z: -0.4 }, 0.95); if (i % 2 === 0) k.box(w * 0.965, 0.3, w * 0.965, i === 2 ? TEAM : S.limeShade, { y: 1.7 + i * 2, z: -0.4 }); }
    stair(k, 3, 14.1, 10.2, 2, 26, S.lime, S.limeShade, 0.1);
    for (const x of [-1.9, 1.9]) k.group({ x }, () => stair(k, 0.7, 14.7, 10.4, 1.8, 13, S.mud, S.mudDark, 0.1));
    k.box(3.4, 2.8, 3.2, S.lime, { y: 14.2, z: -0.6 }).box(1.1, 1.9, 0.2, S.door, { y: 14.2, z: 1.05 }).box(4, 0.5, 3.8, S.gold, { y: 17, z: -0.6 }).drum(1.6, 0, 1.7, 4, S.gold, { y: 17.5, z: -0.6, ry: Math.PI / 4 });
    for (const x of [-7.6, 7.6]) mast(k, x, 9.2, 8);
  },
  'red-gate'(k) {
    slab(k, 21.5, 0.3, 10, S.mudDark);
    // Two towers and an arch in glazed red brick, with bands of blue-green and golden beasts.
    for (const s of [-1, 1]) {
      k.box(6.4, 14, 8, [RED, RED_DARK], { x: s * 7.2, y: 0.3 }, 0.94);
      for (const y of [3.6, 11.4]) k.box(6.3, 0.6, 7.9, TEAM, { x: s * 7.2, y }, 0.99);
      k.group({ x: s * 7.2 }, () => { for (const z of [-3.6, 3.6]) teeth(k, 6, 14.3, z, RED_DARK); for (const x of [-2.75, 2.75]) k.group({ x, ry: Math.PI / 2 }, () => teeth(k, 7, 14.3, 0, RED_DARK)); });
      for (let i = 0; i < 6; i++) { const x = s * 7.2 + (i % 2 ? 1.4 : -1.4), y = 5.2 + Math.floor(i / 2) * 2; k.box(1.5, 0.6, 0.2, S.gold, { x, y, z: 3.72 }).box(0.5, 0.5, 0.24, S.gold, { x: x + 0.75 * s, y: y + 0.45, z: 3.72 }); for (const f of [-0.55, 0.5]) k.box(0.2, 0.5, 0.2, S.gold, { x: x + f, y: y - 0.42, z: 3.72 }); }
    }
    k.box(8.2, 3.6, 6, [RED, RED_DARK], { y: 8.2 }).box(8.2, 0.6, 6.2, TEAM, { y: 8.4 }); teeth(k, 7.6, 11.8, 2.7, RED_DARK); teeth(k, 7.6, 11.8, -2.7, RED_DARK);
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; k.box(1.4, 0.8, 6.3, i % 2 ? S.gold : RED_DARK, { x: -Math.cos(a) * 3.6, y: 5 + Math.sin(a) * 3.3, rz: Math.PI / 2 - a }); }
    for (const s of [-1, 1]) k.box(2.8, 7.4, 0.3, S.woodDark, { x: s * 3, y: 0.3, z: 3.4, ry: s * 0.9 });
    k.box(6, 0.1, 5, S.limeShade, { y: 0.32, z: 6.4 });
  },
  'house-of-seals'(k) {
    slab(k, 20, 0.4, 17, S.mudDark);
    // A square of white rooms round a court, and in it a seal as tall as three men.
    for (const [w, d, x, z] of [[19, 3.6, 0, -6.2], [3.6, 12, -7.7, 1.2], [3.6, 12, 7.7, 1.2]]) { k.box(w, 4.6, d, [S.lime, S.limeShade], { x, y: 0.4, z }, 0.97).box(w * 0.98, 0.5, d * 0.98, TEAM, { x, y: 4.1, z }); k.group({ x, z }, () => { for (const s of [-1, 1]) teeth(k, w - 0.6, 5, s * (d / 2 - 0.4), S.limeShade, 0.6); }); }
    for (const x of [-7.7, 7.7]) for (const z of [-6.2, 6.6]) k.box(4.6, 7.6, 4.6, [S.mud, S.mudPale], { x, y: 0.4, z }, 0.9).box(4.3, 0.5, 4.3, S.gold, { x, y: 7.9, z });
    k.box(5.4, 1.2, 5.4, S.stoneDark, { y: 0.4, z: 0.6 }).drum(2.1, 2.1, 7.4, 18, [S.clay, S.gold], { y: 1.6, z: 0.6 }).drum(2.35, 2.35, 0.6, 18, S.gold, { y: 1.6, z: 0.6 }).drum(2.35, 2.35, 0.6, 18, S.gold, { y: 8.6, z: 0.6 }).drum(0.7, 0.7, 1.5, 10, S.gold, { y: 9.2, z: 0.6 });
    // Its pictures: men and beasts in a row, cut deep.
    k.group({ z: 0.6 }, () => around(k, 9, 2.12, i => { k.box(0.5, 1.7, 0.16, S.tileDark, { y: 3 }).ball(0.3, S.tileDark, { y: 5.1 }, 1, 4); if (i % 2) k.box(1, 0.5, 0.16, S.tileDark, { x: 0.2, y: 6.2 }).box(0.3, 0.7, 0.16, S.tileDark, { x: 0.6, y: 6.6 }); else k.drum(0.5, 0.5, 0.16, 10, S.tileDark, { y: 6.7, rx: Math.PI / 2 }); }));
    for (const x of [-3.4, 3.4]) for (let i = 0; i < 3; i++) pot(k, x + i * 0.5, 5 + i, 1.3, 0.4);
    mast(k, -5, 8.2, 7); mast(k, 5, 8.2, 7);
  },
  // ---- Road Age
  'hall-of-tides'(k) {
    steps(k, 10.8, 1.8, 4, S.stone, 40);
    // Three rounds of columns, each under a sea-green roof, and a dome of gold.
    let y = 1.8;
    for (const [r, h, n] of [[8.2, 4.8, 18], [6.3, 4.4, 14], [4.4, 3.5, 11]]) {
      k.drum(r - 1.3, r - 1.3, h, 28, S.lime, { y });
      k.group({ y }, () => { around(k, n, r - 0.35, () => column(k, h, 0.36)); around(k, n, r - 1.32, i => { if (i % 2 === 0) k.box(0.75, h * 0.66, 0.2, S.door, { y: h * 0.1 }); }); });
      y += h;
      k.drum(r + 0.3, r + 0.3, 0.55, 40, S.stone, { y }).drum(r - 0.1, r - 1.6, 0.5, 40, TEAM, { y: y + 0.55 });
      y += 0.85;
    }
    k.drum(3, 3, 0.7, 28, S.stone, { y }).ball(2.8, S.gold, { y: y + 0.5 }, 0.95, 12).drum(0.34, 0, 2.6, 8, S.gold, { y: y + 2.9 });
  },
  'mile-stones'(k) {
    steps(k, 10.6, 0.7, 2, S.stone, 36);
    // Eight roads leave the golden pillar, and a stone stands for every mile.
    around(k, 8, 5.6, () => k.box(1.5, 0.1, 9, S.stoneDark, { y: 0.7 }));
    around(k, 8, 0, () => { for (let i = 0; i < 4; i++) for (const x of [-1.25, 1.25]) k.box(0.55, 1.7 - i * 0.12, 0.55, i % 2 ? S.stone : S.lime, { x: x + (x > 0 ? 0.1 : -0.1) * i, y: 0.7, z: 4.3 + i * 1.65 }, 0.7); });
    around(k, 24, 9.4, i => k.box(0.8, 2.2 + (i % 3) * 0.5, 0.6, i % 2 ? S.lime : S.stone, { y: 0.7 }, 0.75), TURN / 48);
    k.drum(3, 2.8, 1.2, 8, S.stone, { y: 0.7 }).box(3.4, 2.6, 3.4, S.lime, { y: 1.9 }).box(3.9, 0.5, 3.9, S.stone, { y: 4.5 });
    k.drum(1.25, 1.05, 11, 16, S.stone, { y: 5 });
    // The names of towns wind up it on a band.
    for (let i = 0; i < 44; i++) { const a = i * 0.42; k.box(0.62, 0.5, 0.12, i % 6 === 5 ? S.gold : TEAM, { x: Math.sin(a) * (1.24 - i * 0.0043), y: 5.4 + i * 0.225, z: Math.cos(a) * (1.24 - i * 0.0043), ry: a, rz: 0.18 }); }
    k.drum(1.1, 1.8, 0.8, 12, S.gold, { y: 16 }).ball(1.5, S.gold, { y: 18.2 }, 1, 9).drum(0.2, 0, 1.6, 6, S.gold, { y: 19.5 });
  },
  'open-stage'(k) {
    k.drum(10.8, 10.8, DEEP + 0.3, 36, S.stoneDark, { y: -DEEP });
    // Seats rise in a half round, and the stage stands across it.
    const rows = 8, parts = 20;
    for (let r = 0; r < rows; r++) for (let i = 0; i < parts; i++) {
      const a = Math.PI / 2 + ((i + 0.5) / parts) * Math.PI, R = 4 + r * 0.86, aisle = i % 5 === 0;
      k.box((Math.PI * (R + 0.4)) / parts + 0.06, 0.3 + (r + 1) * 0.82, 0.88, [r % 2 ? S.stoneDark : S.stone, aisle ? S.stoneDark : r === 3 ? TEAM : S.lime], { x: Math.sin(a) * R, z: Math.cos(a) * R, ry: a });
    }
    for (let i = 0; i <= 14; i++) { const a = Math.PI / 2 + (i / 14) * Math.PI; k.group({ x: Math.sin(a) * 10.5, z: Math.cos(a) * 10.5, ry: a }, () => k.box(0.9, 8.4, 0.8, S.stone).box(2.4, 0.6, 1, S.stone, { y: 8.4 })); }
    k.drum(3.4, 3.4, 0.1, 24, S.sack, { y: 0.32 }).box(15.4, 1.2, 4.2, [S.stone, S.scaffold], { y: 0.2, z: 5.2 });
    k.box(15.4, 5.6, 1, S.tilePale, { y: 1.4, z: 7.2 }).box(16, 0.6, 2.4, S.stone, { y: 7, z: 6.6 }).gable(6, 1.8, 2.6, S.tile, S.lime, { y: 7.6, z: 6.6 }, 0.3);
    for (let i = 0; i < 8; i++) k.group({ x: -7 + i * 2, y: 1.4, z: 5.7 }, () => column(k, 5.6, 0.3));
    for (const x of [-4, 0, 4]) k.box(1.5, 3.4, 0.2, x ? S.door : TEAM, { x, y: 1.4, z: 6.64 }).box(1.5, 3.4, 0.2, x ? S.door : TEAM, { x, y: 1.4, z: 7.76 });
    for (const x of [-6.4, 6.4]) k.drum(0.4, 0.4, 1, 8, S.stone, { x, y: 7.6, z: 6.6 }).ball(0.6, S.gold, { x, y: 9.1, z: 6.6 }, 1.3, 5);
  },
  // ---- Bell Age
  'great-bell'(k) {
    slab(k, 14, 0.5, 14, S.stoneDark); k.box(12.6, 0.6, 12.6, S.stone, { y: 0.5 });
    // Four piers and four arches hold up one bell, the size of a house.
    for (const x of [-4.4, 4.4]) for (const z of [-4.4, 4.4]) { k.box(3, 15, 3, S.stone, { x, y: 1.1, z }, 0.93); for (const y of [5, 10]) k.box(3.1, 0.4, 3.1, S.stoneDark, { x, y, z }); k.box(1.2, 5, 1.2, S.stoneDark, { x: x * 1.42, y: 0, z: z * 1.42 }, 0.5).drum(1.2, 0, 3.6, 4, S.slate, { x, y: 19, z, ry: Math.PI / 4 }); }
    for (const r of [0, 1, 2, 3]) k.group({ ry: (r * Math.PI) / 2 }, () => { for (let i = 0; i < 7; i++) { const a = ((i + 0.5) / 7) * Math.PI; k.box(1.9, 0.9, 1.8, S.stone, { x: -Math.cos(a) * 3.2, y: 12 + Math.sin(a) * 2.9, z: 4.4, rz: Math.PI / 2 - a }); } k.box(11.4, 3, 2, S.stone, { y: 15.6, z: 4.4 }).box(11.8, 0.5, 2.6, S.stoneDark, { y: 18.4, z: 4.4 }).box(1.7, 4.6, 0.12, TEAM, { x: 4.4, y: 6, z: 5.96 }); });
    k.drum(6.6, 0.3, 8, 4, S.slate, { y: 18.8, ry: Math.PI / 4 }).ball(0.6, S.gold, { y: 27.2 }).box(9, 0.8, 0.8, S.woodDark, { y: 14.4 });
    k.drum(3, 2.35, 1.1, 20, S.gold, { y: 5.6 }).drum(2.35, 1.75, 4.4, 20, S.gold, { y: 6.7 }).ball(1.75, S.gold, { y: 11.1 }, 0.8, 9).box(0.7, 2.6, 0.7, S.iron, { y: 11.9 }).ball(0.8, S.iron, { y: 5.2 }, 1, 6);
    stair(k, 4, 1.1, 8.4, 6.2, 4, S.stone, S.stoneDark);
  },
  'house-of-maps'(k) {
    steps(k, 9.4, 0.9, 2, S.stone, 24);
    k.drum(6.2, 6, 7.4, 16, S.lime, { y: 0.9 });
    around(k, 16, 6.1, () => { k.box(0.34, 7.4, 0.3, S.woodDark, { y: 0.9 }); }, TURN / 32);
    around(k, 16, 6.05, i => { k.box(1.1, 1.9, 0.2, i ? S.glow : S.door, { y: 1.7 }).box(1.1, 1.7, 0.2, S.glow, { y: 5.1 }).box(2.4, 0.24, 0.24, S.woodDark, { y: 4.3 }); });
    k.drum(6.8, 6.8, 0.5, 24, S.woodDark, { y: 8.2 }).ball(6.4, S.slate, { y: 8.4 }, 0.72, 12).drum(1.7, 1.6, 1.3, 12, S.lime, { y: 12.6 });
    // Four wings point where the winds come from.
    around(k, 4, 7.4, () => { k.box(3.8, 4.2, 4.6, S.lime, { y: -0.4 }); for (const x of [-1.8, 0, 1.8]) k.box(0.3, 4.2, 0.2, S.woodDark, { x, y: -0.4, z: 2.25 }); k.group({ y: 3.8, ry: Math.PI / 2 }, () => k.gable(4.8, 2.6, 3.9, S.tile, S.lime, {}, 0.4)); k.box(1.2, 2, 0.24, TEAM, { x: 0.9, y: 0.6, z: 2.3 }).box(1.2, 2, 0.24, S.door, { x: -0.9, y: 0.4, z: 2.3 }); }, Math.PI / 4);
    // The world in rings of gold, held up for all to see.
    k.group({ y: 17.2 }, () => { k.ball(1.7, TEAM, {}, 1, 9); for (const [rx, ry] of [[0, 0], [0, Math.PI / 2], [Math.PI / 2, 0], [0.9, 0.4]]) k.group({ rx, ry }, () => hoop(k, 22, 2.9, S.gold, 0.22)); });
    k.drum(0.5, 0.3, 1.2, 8, S.gold, { y: 13.6 });
  },
  'gun-court'(k) {
    // A star of low thick walls, with a gun on every point.
    const star = (r: number, h: number, y: number, side: number, top: number): void => {
      const p = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TURN, R = i % 2 ? r * 0.66 : r; return [Math.sin(a) * R, Math.cos(a) * R]; }), q = p.map(([x, z]) => [x * 0.93, z * 0.93]);
      p.forEach((_, i) => { const [x, z] = p[i], j = (i + 1) % 12; k.faces([[[x, y, z], [p[j][0], y, p[j][1]], [q[j][0], y + h, q[j][1]], [q[i][0], y + h, q[i][1]]]], side); k.faces([[[q[i][0], y + h, q[i][1]], [q[j][0], y + h, q[j][1]], [0, y + h, 0]]], top); });
    };
    star(11.6, DEEP + 3.4, -DEEP, S.stone, S.stoneDark); star(10.5, 0.5, 3.4, S.stoneDark, S.stone);
    k.drum(4.9, 4.9, 0.2, 6, S.sack, { y: 3.85 });
    around(k, 6, 7.6, i => { k.box(1.3, 0.5, 2, S.wood, { y: 3.9 }); for (const x of [-0.75, 0.75]) k.drum(0.62, 0.62, 0.16, 10, S.woodDark, { x: x + (x < 0 ? -0.08 : 0.08), y: 4.4, z: 0.2, rz: -Math.PI / 2 }, false); k.drum(0.46, 0.3, 3.6, 10, i % 2 ? S.iron : S.gold, { y: 4.8, z: -0.8, rx: Math.PI / 2 - 0.16 }).drum(0.4, 0.4, 0.3, 10, S.iron, { y: 5.35, z: 2.5, rx: Math.PI / 2 - 0.16 }); });
    around(k, 6, 5.1, () => { for (const [x, z, y] of [[-0.4, -0.3, 0], [0.4, -0.3, 0], [0, 0.4, 0], [0, 0, 0.62]]) k.ball(0.4, S.iron, { x: x + 1.6, y: 4.4 + y, z }, 1, 5); }, 0.3);
    // The master gunner's tower.
    k.box(4.6, 7, 4.6, S.stone, { y: 3.9 }, 0.92); for (const r of [0, 1, 2, 3]) k.group({ ry: (r * Math.PI) / 2 }, () => { teeth(k, 4.6, 10.9, 2.2, S.stoneDark, 0.7); k.box(0.8, 1.3, 0.2, S.door, { y: 7.4, z: 2.2 }); });
    k.box(4.9, 0.5, 4.9, S.stoneDark, { y: 10.5 }).drum(3, 0, 4.6, 4, S.slate, { y: 11, ry: Math.PI / 4 }).box(1.4, 2.4, 0.2, S.woodDark, { y: 3.9, z: 2.34 }).box(1.3, 3, 0.12, TEAM, { x: 1.2, y: 7.2, z: 2.3 }).box(1.3, 3, 0.12, TEAM, { x: -1.2, y: 7.2, z: 2.3 });
    mast(k, 0, -3.4, 13);
  },
  // ---- Engine Age
  'glass-market'(k) {
    slab(k, 21.5, 0.5, 13, S.stoneDark);
    for (const z of [-5.4, 5.4]) { k.box(20, 3.4, 0.7, BRICK, { y: 0.5, z }); for (let i = 0; i < 9; i++) k.box(1.3, 2, 0.8, i % 4 === 0 ? S.door : S.glow, { x: -8.8 + i * 2.2, y: 1, z }); k.box(20.4, 0.4, 1, S.stone, { y: 3.8, z }); }
    vault(k, 19.6, 5.2, 4, GLASS, STEEL, 9);
    // A second vault runs across, higher than the first.
    k.group({ ry: Math.PI / 2 }, () => { for (const s of [-1, 1]) k.box(0.8, 6.4, 8.4, BRICK, { x: s * 7.4, y: 0.5 }).box(1, 0.4, 8.8, S.stone, { x: s * 7.4, y: 6.8 }).box(0.9, 4.2, 3.6, S.door, { x: s * 7.4, y: 0.5 }).box(0.95, 0.9, 5.4, TEAM, { x: s * 7.4, y: 5.2 }); vault(k, 15.2, 4, 7, GLASS, STEEL, 7); });
    k.drum(1.7, 1.7, 1.6, 12, GLASS, { y: 10.8 }).drum(2, 0.2, 1.7, 12, TEAM, { y: 12.4 }).drum(0.12, 0.1, 3, 6, S.gold, { y: 14 });
    for (const x of [-9.4, 9.4]) for (const z of [-5.4, 5.4]) k.box(1.8, 6, 1.8, BRICK_DARK, { x, y: 0.5, z }).drum(1.4, 0, 1.8, 4, S.slate, { x, y: 6.5, z, ry: Math.PI / 4 });
    for (let i = 0; i < 4; i++) k.box(2.2, 0.14, 1.6, i % 2 ? S.linen : TEAM, { x: -7.5 + i * 5, y: 2.3, z: 7.2, rx: 0.2 }).box(1.9, 0.9, 1, S.scaffold, { x: -7.5 + i * 5, y: 0, z: 7.3 });
  },
  'deep-shaft'(k) {
    slab(k, 20, 0.4, 16, S.stoneDark);
    // A steel frame stands over the hole, with its wheels against the sky.
    for (const x of [-1.9, 1.9]) { for (const z of [-2.2, 2.2]) k.box(0.5, 17, 0.5, STEEL, { x: x * 1.5 - 3, y: 0.4, z: z * 1.1, rz: x > 0 ? 0.06 : -0.06 }); k.box(0.5, 20, 0.5, STEEL, { x: x - 3, y: 0.2, z: 9.2, rx: -0.56 }); }
    for (let i = 0; i < 6; i++) { const y = 2.6 + i * 2.6; for (const z of [-2.4, 2.4]) k.box(5.4, 0.26, 0.26, STEEL, { x: -3, y, z }).box(6, 0.2, 0.2, STEEL, { x: -3, y: y - 1.3, z, rz: i % 2 ? 0.45 : -0.45 }); for (const x of [-5.6, -0.4]) k.box(0.26, 0.26, 5, STEEL, { x, y }); }
    k.box(6.4, 0.5, 6, S.wood, { x: -3, y: 17 }).box(5.6, 0.16, 5.4, TEAM, { x: -3, y: 21.6 }); for (const x of [-5.5, -0.5]) for (const z of [-2.4, 2.4]) k.box(0.26, 4.2, 0.26, STEEL, { x, y: 17.4, z });
    k.group({ ry: Math.PI / 2 }, () => { for (const z of [-4.3, -1.7]) wheel(k, 1.9, { x: 0, y: 19.4, z }); });
    k.box(4.6, 0.3, 4.2, S.ember, { x: -3, y: 0.42 });
    // The engine house and its chimney.
    k.box(6.6, 6.4, 9, BRICK, { x: 5.6, y: 0.4, z: -1.6 }); k.group({ x: 5.6, y: 6.8, z: -1.6, ry: Math.PI / 2 }, () => k.gable(9.2, 2.8, 6.8, S.slate, BRICK, {}, 0.5));
    for (let i = 0; i < 3; i++) k.box(1.3, 3, 0.2, S.glow, { x: 3.8 + i * 1.8, y: 1.6, z: 2.94 }).box(0.2, 3, 1.3, S.glow, { x: 2.26, y: 1.6, z: -4.4 + i * 2.6 });
    k.box(2.6, 3, 2.6, BRICK_DARK, { x: 7.4, y: 0.4, z: -7 }).drum(1.1, 0.8, 16, 12, BRICK_DARK, { x: 7.4, y: 3, z: -7 }).drum(1, 1, 0.8, 12, S.stone, { x: 7.4, y: 18.4, z: -7 });
    for (const [x, z, r] of [[-7.6, 5.2, 2.2], [-8.2, -5, 2.4], [2.6, 6.6, 1.5]]) k.ball(r, ORE, { x, y: 0.4, z }, 0.8, 5, 0.12);
    for (let i = 0; i < 3; i++) k.box(1.2, 0.8, 1.6, STEEL, { x: 5.4 + i * 1.5, y: 0.6, z: 5.4 }, 1.15).ball(0.7, S.gold, { x: 5.4 + i * 1.5, y: 1.4, z: 5.4 }, 0.5, 4, 0.1);
  },
  'clock-works'(k) {
    slab(k, 20.6, 0.4, 14, S.stoneDark);
    // A saw-toothed works on either side of a tower with four great dials.
    for (const s of [-1, 1]) {
      k.box(7.2, 5.4, 11.6, BRICK, { x: s * 6.6, y: 0.4 });
      for (let i = 0; i < 4; i++) { const z = 4.35 - i * 2.9, x0 = s * 6.6 - 3.7, x1 = s * 6.6 + 3.7; k.faces([[[x0, 5.8, z + 1.45], [x1, 5.8, z + 1.45], [x1, 8.2, z + 1.2], [x0, 8.2, z + 1.2]]], S.glow).faces([[[x0, 8.2, z + 1.2], [x1, 8.2, z + 1.2], [x1, 5.8, z - 1.45], [x0, 5.8, z - 1.45]]], S.slate).faces([[[x1, 5.8, z + 1.45], [x1, 5.8, z - 1.45], [x1, 8.2, z + 1.2]], [[x0, 5.8, z - 1.45], [x0, 5.8, z + 1.45], [x0, 8.2, z + 1.2]]], BRICK_DARK); }
      for (let i = 0; i < 3; i++) k.box(1.3, 2.8, 0.2, S.glow, { x: s * (4.5 + i * 2.1), y: 1.6, z: 5.8 });
      k.drum(0.8, 0.6, 13, 10, BRICK_DARK, { x: s * 9, y: 0.4, z: -5 }).drum(0.8, 0.8, 0.5, 10, S.stone, { x: s * 9, y: 13.2, z: -5 });
    }
    k.box(6.6, 17, 6.6, BRICK, { y: 0.4 }, 0.96).box(7, 0.6, 7, S.stone, { y: 9.4 }).box(7.2, 0.7, 7.2, S.stone, { y: 17.2 });
    for (const r of [0, 1, 2, 3]) k.group({ ry: (r * Math.PI) / 2 }, () => dial(k, 2.5, 13.4, 3.2));
    k.box(5.6, 1.4, 5.6, TEAM, { y: 17.9 }, 0.86).drum(3.4, 0.2, 5, 4, S.slate, { y: 19.3, ry: Math.PI / 4 }).ball(0.45, S.gold, { y: 24.5 });
    k.box(2.6, 4, 0.3, S.door, { y: 0.4, z: 3.3 });
    // The works show on the front: three wheels that drive each other.
    for (const [x, y, r, c] of [[-2.5, 6.9, 1.35, S.gold], [0, 7.5, 1.05, STEEL], [2.3, 6.8, 1.25, S.gold]]) { k.drum(r * 0.86, r * 0.86, 0.3, 18, c, { x, y, z: 3.2, rx: Math.PI / 2 }).drum(r * 0.3, r * 0.3, 0.2, 8, S.iron, { x, y, z: 3.5, rx: Math.PI / 2 }); for (let i = 0; i < 12; i++) k.box(0.28, 0.34, 0.3, c, { x: x + Math.sin((i / 12) * TURN) * r * 0.9, y: y + Math.cos((i / 12) * TURN) * r * 0.9 - 0.17, z: 3.35, rz: -(i / 12) * TURN }); }
  },
  // ---- Wing Age
  'sky-harbour'(k) {
    slab(k, 21, 0.3, 17, [CONCRETE_DARK, CONCRETE]);
    // An arched shed for aircraft, and an airship moored to a mast.
    k.group({ x: 3.6, z: -3.4 }, () => { vault(k, 12.6, 4.6, 0.8, CONCRETE, STEEL, 6); k.box(12.8, 0.8, 9.4, CONCRETE_DARK, { y: 0.1 }).box(0.24, 3.8, 6, S.door, { x: -6.35, y: 0.8 }).box(0.3, 0.8, 7.4, TEAM, { x: -6.35, y: 4.3 }); });
    k.box(3, 8, 3, WHITE, { x: 8.4, y: 0.3, z: 5 }).drum(2.6, 2.9, 2.2, 8, GLASS_DARK, { x: 8.4, y: 8.3, z: 5 }).drum(3.2, 3.2, 0.4, 8, WHITE, { x: 8.4, y: 10.5, z: 5 }).drum(0.1, 0.06, 3.6, 5, STEEL, { x: 8.4, y: 10.9, z: 5 });
    for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]]) k.box(0.2, 14, 0.2, STEEL, { x: -8.6 + x, y: 0.3, z: 4.6 + z, rz: x * 0.065, rx: -z * 0.065 }); for (let i = 0; i < 5; i++) k.box(1.9 - i * 0.3, 0.14, 1.9 - i * 0.3, STEEL, { x: -8.6, y: 2.4 + i * 2.6, z: 4.6 }); k.drum(0.5, 0.2, 1, 8, S.gold, { x: -8.6, y: 14.2, z: 4.6 });
    k.group({ x: -0.6, y: 15.4, z: 4.6 }, () => {
      const rib = [[-7.6, 0.3], [-6.6, 1.35], [-4.4, 2.2], [-1, 2.55], [2.4, 2.2], [5.2, 1.4], [7.4, 0.25]];
      for (let i = 0; i + 1 < rib.length; i++) k.drum(rib[i][1], rib[i + 1][1], rib[i + 1][0] - rib[i][0], 14, i === 2 || i === 3 ? TEAM : S.canvas, { x: rib[i][0], rz: -Math.PI / 2 }, true);
      for (let i = 0; i < 4; i++) k.group({ x: 6, rx: (i * Math.PI) / 2 }, () => k.box(1.9, 1.9, 0.16, TEAM, { y: 0.8 }, 0.7));
      k.box(3.4, 1, 1.2, S.wood, { x: -1.4, y: -3.4 }).box(3, 0.4, 1.24, S.glow, { x: -1.4, y: -3 }); for (const x of [-2.6, -0.2]) k.box(0.1, 1, 0.1, STEEL, { x, y: -2.7 });
    });
    // One small aeroplane waits in front.
    k.group({ x: -2.4, y: 1.2, z: 1.8, ry: 0.9 }, () => k.drum(0.5, 0.24, 4.4, 8, S.canvas, { z: 1.4, rx: -Math.PI / 2 }).box(6, 0.14, 1.2, TEAM, { y: 0.9, z: 0.6 }).box(6, 0.14, 1.2, TEAM, { y: -0.3, z: 0.6 }).box(2, 0.1, 0.7, TEAM, { z: -2.8 }).box(0.1, 1, 0.7, TEAM, { z: -2.8 }).box(0.16, 1.9, 0.1, S.wood, { y: -0.95, z: 1.6 }));
  },
  'tower-of-records'(k) {
    slab(k, 15, 0.6, 15, S.stoneDark);
    // Set back floor by floor, with windows from foot to crown.
    let y = 0.6;
    for (const [w, h] of [[12.4, 6], [9.6, 7], [7.2, 7.4], [5, 5]]) {
      k.box(w, h, w, [S.stone, S.stoneDark], { y }).box(w + 0.3, 0.4, w + 0.3, S.gold, { y: y + h - 0.2 });
      const n = Math.round(w / 1.7);
      for (const r of [0, 1, 2, 3]) k.group({ ry: (r * Math.PI) / 2, y }, () => { for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (w - 0.8); k.box(0.62, h - 1.5, 0.12, S.slate, { x, y: 0.7, z: w / 2 }); if (i % 2 === 0) k.box(0.62, 0.8, 0.14, S.glow, { x, y: 1.4 + ((i * 3 + r) % 4) * h * 0.17, z: w / 2 }); } for (const s of [-1, 1]) k.box(0.5, h + 0.9, 0.3, S.lime, { x: s * (w / 2 - 0.3), z: w / 2 }); });
      y += h + 0.2;
    }
    k.drum(2.6, 1.6, 2.4, 8, TEAM, { y }).drum(1.5, 0.12, 5, 8, S.gold, { y: y + 2.4 });
    k.box(3.4, 4.6, 0.5, S.gold, { y: 0.6, z: 6.2 }).box(2.6, 4, 0.6, S.door, { y: 0.6, z: 6.24 }); stair(k, 6, 0.6, 9.4, 7.4, 3, S.stone, S.stoneDark);
    for (const x of [-4.6, 4.6]) { k.box(1.6, 3, 0.16, TEAM, { x, y: 3, z: 6.4 }); k.box(1.6, 1.4, 1.6, S.stone, { x: x * 1.25, z: 8.6 }).ball(0.9, S.gold, { x: x * 1.25, y: 2.2, z: 8.6 }, 1, 6); }
  },
  'great-dam'(k) {
    k.drum(11, 11, DEEP + 0.2, 36, [CONCRETE_DARK, S.stoneDark], { y: -DEEP });
    // A curved wall between two banks holds back a lake.
    const n = 16, R = 10.4;
    k.drum(10.7, 10.7, 6.6, 36, [S.boulder, WATER], { y: 0.2 });
    for (let i = 0; i < n; i++) { const a = -1.15 + ((i + 0.5) / n) * 2.3, w = (2.3 * (R + 0.4)) / n + 0.1; k.group({ x: Math.sin(a) * (R - 2.2), z: Math.cos(a) * (R - 2.2), ry: a }, () => { k.box(w, 8.8, 4.6, [i % 2 ? CONCRETE : CONCRETE_DARK, CONCRETE], {}, 1); k.faces([[[-w / 2, 0, 4.6], [w / 2, 0, 4.6], [w / 2, 8.6, 2.2], [-w / 2, 8.6, 2.2]]], i % 2 ? CONCRETE : CONCRETE_DARK); k.box(w, 0.8, 0.3, CONCRETE, { y: 8.8, z: 2.2 }).box(w, 0.8, 0.3, CONCRETE, { y: 8.8, z: -2.1 }); if (i % 4 === 1 || i % 4 === 2) k.faces([[[-w * 0.42, 0.1, 4.75], [w * 0.42, 0.1, 4.75], [w * 0.42, 7.4, 2.7], [-w * 0.42, 7.4, 2.7]]], S.linen); }); }
    for (const s of [-1, 1]) { k.ball(4.6, S.boulder, { x: s * 9, y: 1.4, z: 2.2 }, 1.25, 6, 0.12).ball(3.4, S.leaf, { x: s * 8.6, y: 5.2, z: -1.6 }, 0.6, 5, 0.1); k.group({ x: s * 6.2, y: 8.8, z: 5.7, ry: s * 0.83 }, () => k.box(2.8, 4.6, 3.4, WHITE).box(3.2, 0.4, 3.8, TEAM, { y: 4.6 }).box(1, 2, 0.2, S.glow, { y: 1.4, z: 1.7 })); }
    // Lines carry its power away.
    for (const x of [-7.4, 7.4]) k.group({ x, y: 6, z: -6 }, () => { for (const s of [-1, 1]) k.box(0.22, 9, 0.22, STEEL, { x: s * 0.8, rz: s * 0.09 }); for (const y of [6, 7.6]) k.box(4.4, 0.18, 0.18, STEEL, { y }); for (const s of [-2, 2]) k.drum(0.16, 0.16, 0.7, 6, S.gold, { x: s, y: 5.3 }); });
  },
  // ---- Deep Age
  'world-clock'(k) {
    steps(k, 10.6, 1.2, 2, WHITE, 40);
    k.drum(8.4, 8.4, 0.16, 40, WATER, { y: 1.2 }); around(k, 12, 9.1, i => k.box(i % 3 ? 0.5 : 1, 1 + (i % 3 ? 0 : 1.2), 0.7, i % 3 ? CONCRETE : S.gold, { y: 1.2 }));
    k.drum(3, 1.2, 3, 16, WHITE, { y: 1.2 });
    // One great ring stands on edge, another turns inside it, and the world hangs in the middle.
    k.group({ y: 12.6, ry: 0.5 }, () => { hoop(k, 40, 8.6, WHITE, 0.9); hoop(k, 40, 7.95, S.gold, 0.3); for (let i = 0; i < 12; i++) k.box(0.5, 1.3, 0.5, TEAM, { x: Math.sin((i / 12) * TURN) * 7.3, y: Math.cos((i / 12) * TURN) * 7.3 - 0.65 }); });
    k.group({ y: 12.6, ry: 1.9, rx: 0.5 }, () => hoop(k, 34, 5.6, TEAM, 0.55));
    k.ball(3.1, GLASS_DARK, { y: 12.6 }, 1, 12); for (const [a, b, r] of [[0.4, 0.3, 1.5], [1.5, -0.4, 1.3], [2.6, 0.6, 1.6], [3.8, -0.2, 1.5], [5.1, 0.35, 1.4]]) k.ball(r, S.leaf, { x: Math.sin(a) * Math.cos(b) * 2.1, y: 12.6 + Math.sin(b) * 2.1, z: Math.cos(a) * Math.cos(b) * 2.1 }, 1, 6);
    k.drum(0.2, 0.2, 9, 8, S.gold, { y: 4 });
  },
  'listening-field'(k) {
    slab(k, 20.5, 0.3, 18, [CONCRETE_DARK, GRASS]);
    const dish = (r: number, h: number, turn: number, tip: number): void => {
      k.drum(r * 0.4, r * 0.24, h, 10, WHITE).box(r * 0.5, r * 0.5, r * 0.5, STEEL, { y: h - 0.1 });
      k.group({ y: h + r * 0.36, ry: turn, rx: tip }, () => {
        // A bowl in rings, open towards +y.
        const cuts = 5, sides = 20, at = (i: number, j: number): number[] => { const q = (i / cuts) * r, a = (j / sides) * TURN; return [Math.sin(a) * q, (q * q) / (r * 1.75), Math.cos(a) * q]; };
        for (let i = 0; i < cuts; i++) for (let j = 0; j < sides; j++) { const f = i ? [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] : [at(0, 0), at(1, j), at(1, j + 1)]; k.faces([f], i === cuts - 1 ? TEAM : WHITE).faces([[...f].reverse().map(([x, y, z]) => [x, y - 0.12, z])], CONCRETE_DARK); }
        for (let n = 0; n < 3; n++) k.group({ ry: (n / 3) * TURN }, () => k.box(0.14, r * 1.02, 0.14, STEEL, { z: r * 0.72, y: r * 0.3, rx: -0.82 })); k.drum(0.3, 0.5, 0.8, 8, S.gold, { y: r * 0.92 });
      });
    };
    k.group({ z: -2.6 }, () => dish(6.6, 8.4, 0.4, 0.62));
    for (const [x, z] of [[-7.4, 5.4], [-2.4, 6.6], [2.8, 6.6], [7.6, 5.4]]) k.group({ x, z, y: 0.2 }, () => dish(2.2, 2.4, 0.4, 0.62));
    k.box(4.4, 2.6, 3.4, WHITE, { x: 7.4, y: 0.3, z: -5 }).box(4.6, 0.3, 3.6, TEAM, { x: 7.4, y: 2.9, z: -5 }).box(3.4, 0.9, 0.2, GLASS_DARK, { x: 7.4, y: 1.4, z: -3.3 });
  },
  'common-hall'(k) {
    steps(k, 10.8, 0.9, 3, CONCRETE, 40);
    // Glass all round, under a roof like a leaf, with a garden on it and everyone's flags before it.
    k.drum(7.4, 7.4, 5, 32, GLASS, { y: 0.9 }); around(k, 32, 7.45, () => k.box(0.16, 5, 0.16, WHITE, { y: 0.9 })); k.drum(7.5, 7.5, 0.4, 32, WHITE, { y: 3.2 });
    around(k, 16, 9, () => k.box(0.5, 6.6, 0.5, WHITE, { y: 0.8, rx: 0.1 }));
    k.drum(9.4, 10.2, 0.7, 40, WHITE, { y: 5.9 }).drum(10.1, 8.4, 0.9, 40, [TEAM, GRASS], { y: 6.6 }).drum(8.2, 4.6, 1.7, 32, GRASS, { y: 7.4 });
    k.drum(4.4, 4, 2.6, 24, GLASS_DARK, { y: 9 }).drum(4.7, 4.7, 0.4, 24, WHITE, { y: 11.4 }).ball(4.2, GLASS, { y: 11.7 }, 0.62, 10).drum(0.3, 0, 3.4, 8, S.gold, { y: 14.2 });
    around(k, 9, 6.5, i => k.drum(0.16, 0.12, 0.9, 5, S.trunk, { y: 8 }).ball(0.95, i % 2 ? S.leaf : S.leafLight, { y: 9.5 }, 0.9, 5, 0.08), 0.2);
    k.box(3.6, 3, 0.4, S.door, { y: 0.9, z: 7.3 }).box(4.4, 0.3, 2.4, WHITE, { y: 4, z: 8.2 });
    for (const x of [-6.4, -4.4, 4.4, 6.4]) mast(k, x, 8.4 - Math.abs(x) * 0.1 + 0.6, 7.5);
  },
};

const FLAT = 0.4;
const tops = new Map<LandmarkKind, number>();
function draw(kind: LandmarkKind, ceiling: number): Kit { const k = new Kit(kind.length * 97 + 5); k.vary = 0.035; k.grounded = 0.12; k.ceiling = ceiling; MODELS[kind](k); return k; }
/** Metres from the ground to the top of a finished landmark. */
export function topOf(kind: LandmarkKind): number {
  let top = tops.get(kind);
  if (top === undefined) { const g = draw(kind, Infinity).geometry(); g.computeBoundingBox(); top = g.boundingBox!.max.y; g.dispose(); tops.set(kind, top); }
  return top;
}

/** How many pictures a landmark goes through while it rises. */
export const RISES = 24;
/** A landmark that has come this far, from 0 to 1, with its scaffolds, its crane and the stones that wait. */
export function landmark(kind: LandmarkKind, progress: number): BufferGeometry {
  if (progress >= 1) return draw(kind, Infinity).geometry();
  const top = topOf(kind), high = FLAT + (Math.floor(progress * RISES) / RISES) * top, k = draw(kind, high);
  k.ceiling = Infinity;
  // Scaffolds keep a little ahead of the walls.
  const reach = Math.min(top * 0.85, high + 2.6);
  for (const [x, z, w, d] of [[-8.6, 6.4, 4.4, 3], [8.8, 3, 4.6, 3.2]]) k.group({ x, y: -0.4, z }, () => scaffold(k, w, d, reach + 0.4));
  const up = Math.min(top + 3, high + 8);
  k.box(0.8, up + DEEP, 0.8, S.wood, { x: 10.6, y: -DEEP, z: -4 }).box(12.5, 0.6, 0.6, S.wood, { x: 6.8, y: up - 0.4, z: -4, ry: -0.25 }).box(5, 0.34, 0.34, S.wood, { x: 9.2, y: up - 3.2, z: -3.7, rz: -0.72 });
  k.box(0.1, 4.4, 0.1, S.ember, { x: 1.3, y: up - 4.8, z: -5.4 }).box(1.5, 1, 1.2, S.stone, { x: 1.3, y: up - 5.8, z: -5.4 });
  const left = Math.ceil((1 - progress) * 9);
  for (let i = 0; i < left; i++) k.box(1.7, 1.15, 1.3, i % 3 ? S.stone : S.stoneDark, { x: 3 + (i % 4) * 2.1, y: i < 8 ? -0.3 : 0.85, z: 12.6 + Math.floor((i % 8) / 4) * 1.8, ry: ((i * 7) % 5 - 2) * 0.05 });
  for (let i = 0; i < Math.ceil(left / 2); i++) k.drum(0.26, 0.26, 4.6, 6, [S.trunk, S.straw], { x: -9 + i * 0.6, y: 0.1, z: 14.6, rx: -Math.PI / 2 });
  return k.geometry();
}
