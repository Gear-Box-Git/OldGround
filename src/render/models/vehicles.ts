/**
 * Guns, trucks, tanks and trains. Each faces +z and stands on y = 0, at the size it is drawn. Wheels are
 * limbs that follow `walk`, and what is raised or lowered to fire follows `act`.
 */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { figure } from './figures.ts';

const LEVEL = Math.PI / 2;

/** A wheel with its middle at (x, y, z), turning as the thing rolls. */
function wheel(k: Kit, x: number, y: number, z: number, r: number, wide: number, tyre: number, hub: number, spokes = false): void {
  const out = x > 0 ? 1 : -1, n = k.fine ? 12 : 7;
  k.limb({ y, z, walk: 1 }, () => {
    k.drum(r, r, wide, n, [tyre, tyre], { x: x - out * wide / 2, y, z, rz: -out * LEVEL }, false);
    if (!k.fine) return;
    k.drum(r * (spokes ? 0.8 : 0.55), r * (spokes ? 0.8 : 0.5), 0.05, spokes ? 10 : 7, hub, { x: x + out * wide / 2, y, z, rz: -out * LEVEL }, false);
    if (spokes) for (const a of [0, LEVEL]) k.box(0.05, r * 1.7, 0.13, tyre, { x: x + out * (wide / 2 + 0.05), y: y - (a ? 0 : r * 0.85), z: z + (a ? r * 0.85 : 0), rx: -a });
    k.drum(r * 0.22, r * 0.16, 0.14, 6, S.gold, { x: x + out * wide / 2, y, z, rz: -out * LEVEL }, false);
  });
}

const both = (seed: number, draw: (k: Kit) => void): BufferGeometry => figure(seed, k => { k.vary = 0.03; k.limb({ y: 0 }, () => {}); draw(k); }, k => { k.fine = false; draw(k); });

/** A tube along +z, its end at z + long. */
const barrel = (k: Kit, r0: number, r1: number, long: number, paint: number, y: number, z: number, x = 0, sides = 10): Kit => k.drum(r0, r1, long, k.fine ? sides : 5, [paint, S.ember], { x, y, z, rx: LEVEL });

function truckBase(k: Kit, cab: number): void {
  k.box(1.9, 0.3, 6, S.gunmetal, { y: 0.75, z: -0.1 });
  // Bonnet, cab with its glass, and the front lamps.
  k.box(1.7, 0.95, 1.3, cab, { y: 0.95, z: 2.45 }, 0.92).box(2.1, 1.7, 1.35, cab, { y: 0.95, z: 1.25 }, 0.94);
  k.box(1.75, 0.62, 0.06, S.pane, { y: 1.85, z: 1.93, rx: -0.05 }).box(2.12, 0.55, 0.75, S.pane, { y: 1.85, z: 1.3 });
  if (k.fine) { for (const x of [-0.62, 0.62]) k.ball(0.17, S.glow, { x, y: 1.4, z: 3.12 }, 1, 4); k.box(1.0, 0.6, 0.06, S.gunmetal, { y: 1.05, z: 3.1 }).box(2.1, 0.2, 0.2, S.steelDark, { y: 0.7, z: 3.2 }); for (const x of [-1, 1]) k.box(0.42, 0.1, 1.25, cab, { x, y: 1.25, z: 2.35 }); }
  for (const x of [-1.05, 1.05]) for (const z of [2.3, -1.15, -2.35]) wheel(k, x, 0.58, z, 0.58, 0.36, S.rubber, S.steelDark);
}

function cannonCarriage(k: Kit, x: number, wood: number): void {
  for (const s of [-x, x]) k.box(0.2, 0.5, 3.4, wood, { x: s, y: 0.62, z: -1.0, rx: -0.2 });
  k.box(x * 2, 0.2, 0.5, wood, { y: 0.9, z: 0.1 }).box(x * 2, 0.2, 0.4, wood, { y: 0.35, z: -2.4 });
}

/** The shape of a hull seen from the side, given as [z, y] from front to back over the top, drawn between two sides. */
function hull(k: Kit, half: number, side: readonly (readonly [number, number])[], paint: number, top = 1): void {
  const lean = (y: number): number => half * (y > 1 ? top : 1), L = side.map(([z, y]) => [-lean(y), y, z]), R = side.map(([z, y]) => [lean(y), y, z]), polys: number[][][] = [];
  for (let i = 0; i < side.length; i++) { const j = (i + 1) % side.length; polys.push([L[i], R[i], R[j], L[j]]); }
  k.faces([...polys, R.slice().reverse(), L], paint);
}

export const VEHICLES = {
  /** The bronze-hubbed gun of the battle picture. */
  cannon: () => both(5, k => {
    cannonCarriage(k, 0.36, S.wood);
    k.limb({ y: 1.25, act: 1 }, () => { barrel(k, 0.36, 0.23, 3.5, S.gunmetal, 1.25, -0.9); barrel(k, 0.29, 0.31, 0.3, S.gunmetal, 1.25, 2.5); if (k.fine) { barrel(k, 0.39, 0.39, 0.16, S.gunmetal, 1.25, -0.4); barrel(k, 0.33, 0.33, 0.14, S.gunmetal, 1.25, 0.9); k.ball(0.19, S.gunmetal, { y: 1.25, z: -1.05 }, 1, 4); } });
    k.box(0.78, 0.1, 0.5, TEAM, { y: 1.05, z: -1.35, rx: -0.2 });
    for (const x of [-0.86, 0.86]) wheel(k, x, 0.98, 0.1, 0.98, 0.2, S.woodDark, S.wood, true);
  }),

  /** A long steel gun behind a shield. */
  heavy: () => both(5, k => {
    for (const s of [-1, 1]) k.box(0.3, 0.32, 4.2, S.oliveDark, { x: s * 0.62, y: 0.42, z: -2.1, ry: s * 0.2, rx: -0.08 });
    k.box(1.7, 0.6, 1.2, S.olive, { y: 0.95 });
    k.limb({ y: 1.7, z: -0.2, act: 1 }, () => { barrel(k, 0.38, 0.34, 1.9, S.gunmetal, 1.7, -1.6); barrel(k, 0.27, 0.17, 4.2, S.gunmetal, 1.7, 0.2); barrel(k, 0.25, 0.25, 0.4, S.gunmetal, 1.7, 4.2); if (k.fine) barrel(k, 0.17, 0.17, 2.2, S.olive, 2.1, -0.6, 0, 7); });
    k.box(2.7, 1.5, 0.12, S.olive, { y: 0.8, z: 0.75, rx: -0.12 }).box(2.72, 0.34, 0.14, TEAM, { y: 1.86, z: 0.63, rx: -0.12 });
    for (const x of [-1.2, 1.2]) wheel(k, x, 0.92, 0.1, 0.92, 0.26, S.rubber, S.oliveDark, true);
  }),

  /** A quick gun on small wheels, with a plate in front of the man who fires it. */
  machine: () => both(5, k => {
    k.box(0.14, 0.14, 1.9, S.oliveDark, { y: 0.4, z: -0.85, rx: -0.18 }).box(0.8, 0.16, 0.3, S.oliveDark, { y: 0.4 });
    k.limb({ y: 0.95, act: 1 }, () => { barrel(k, 0.15, 0.15, 1.15, S.olive, 0.95, 0.1, 0, 8); barrel(k, 0.06, 0.06, 0.4, S.gunmetal, 0.95, 1.2, 0, 5); k.box(0.2, 0.28, 0.75, S.gunmetal, { y: 0.82, z: -0.3 }); });
    k.box(1.15, 0.85, 0.07, S.olive, { y: 0.55, z: 0.32, rx: -0.15 }).box(1.17, 0.2, 0.09, TEAM, { y: 1.18, z: 0.23, rx: -0.15 });
    for (const x of [-0.5, 0.5]) wheel(k, x, 0.4, 0, 0.4, 0.13, S.woodDark, S.oliveDark);
  }),

  truck: () => both(4, k => {
    truckBase(k, S.olive);
    k.box(2.3, 0.7, 3.7, S.oliveDark, { y: 1.05, z: -1.35 });
    // Canvas over hoops, in the owner's colour.
    const arc = [[-1.15, 1.75], [-1.12, 2.6], [-0.7, 3.05], [0.7, 3.05], [1.12, 2.6], [1.15, 1.75]], polys: number[][][] = [];
    for (let i = 0; i + 1 < arc.length; i++) { const [a, b] = arc[i], [c, d] = arc[i + 1]; polys.push([[a, b, -3.2], [a, b, 0.5], [c, d, 0.5], [c, d, -3.2]]); }
    k.faces([...polys, arc.map(p => [p[0], p[1], 0.5]).reverse()], TEAM).faces([arc.map(p => [p[0], p[1], -3.2])], S.ember);
    if (k.fine) for (const z of [-3.1, -1.9, -0.7, 0.4]) k.box(2.34, 0.08, 0.08, S.oliveDark, { y: 2.5, z });
  }),

  rockets: () => both(4, k => {
    truckBase(k, S.olive);
    k.box(2.2, 0.35, 3.8, S.oliveDark, { y: 1.05, z: -1.3 }).box(2.14, 0.3, 1.38, TEAM, { y: 2.56, z: 1.25 });
    // The rack lies flat on the road and rises to fire.
    k.limb({ y: 1.5, z: -2.6, act: -1 }, () => {
      k.box(2.1, 0.16, 3.6, S.oliveDark, { y: 1.5, z: -1.2 });
      for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.5, y = 1.9 + r * 0.5; k.drum(0.23, 0.23, 3.7, k.fine ? 7 : 4, [S.olive, S.ember], { x, y, z: -3, rx: LEVEL }); if (k.fine) k.drum(0.17, 0.02, 0.42, 6, S.crane, { x, y, z: 0.62, rx: LEVEL }); }
      k.box(2.16, 0.24, 0.3, TEAM, { y: 2.6, z: -1.2 });
    });
  }),

  /** A car of plates with a small turret, which is a model of its own. */
  car: () => both(4, k => {
    hull(k, 1.05, [[2.5, 0.85], [2.6, 1.25], [1.1, 1.55], [0.75, 2.0], [-1.5, 2.0], [-2.3, 1.5], [-2.4, 0.85]], S.olive, 0.82);
    k.box(2.24, 0.3, 4.2, TEAM, { y: 1.12, z: -0.1 }).box(1.2, 0.2, 0.07, S.pane, { y: 1.66, z: 1.02, rx: -0.6 });
    if (k.fine) { for (const x of [-0.7, 0.7]) k.ball(0.15, S.glow, { x, y: 1.35, z: 2.45 }, 1, 4); k.box(0.5, 0.5, 0.3, S.rubber, { y: 1.3, z: -2.45 }); mast(k, -0.6, -1.2, 2, 2.2); }
    for (const x of [-1.12, 1.12]) for (const z of [1.55, -1.5]) wheel(k, x, 0.62, z, 0.62, 0.36, S.rubber, S.oliveDark);
  }),
  carTurret: () => both(4, k => { k.drum(0.85, 0.65, 0.65, k.fine ? 9 : 6, [S.olive, TEAM], {}, false); barrel(k, 0.08, 0.06, 1.7, S.gunmetal, 0.36, 0.6, 0.15, 6); barrel(k, 0.06, 0.06, 1.1, S.gunmetal, 0.36, 0.6, -0.2, 5); }),

  tank: () => both(4, k => {
    // Tracks: a long loop on each side, with its wheels, under a skirt.
    for (const s of [-1, 1]) k.group({ x: s * 1.42 }, () => {
      hull(k, 0.36, [[3.1, 0.75], [2.7, 1.18], [-2.75, 1.18], [-3.15, 0.75], [-2.5, 0.02], [2.3, 0.02]], S.rubber);
      if (k.fine) { for (let i = 0; i < 6; i++) k.drum(0.36, 0.3, 0.1, 9, [S.oliveDark, S.oliveDark], { x: s * 0.34, y: 0.42, z: -2.1 + i * 0.82, rz: -s * LEVEL }, false); for (let i = 0; i < 9; i++) k.box(0.74, 0.07, 0.14, S.gunmetal, { y: 1.17, z: -2.6 + i * 0.64 }); }
      k.box(0.8, 0.12, 5.7, S.olive, { y: 1.24, z: -0.05 }).box(0.08, 0.34, 5, S.olive, { x: s * 0.4, y: 0.92 });
    });
    hull(k, 1.1, [[2.75, 0.75], [2.95, 1.0], [1.55, 1.68], [-2.7, 1.68], [-2.95, 1.1], [-2.7, 0.5], [2.2, 0.5]], S.olive);
    if (k.fine) { k.box(1.5, 0.08, 1.2, S.oliveDark, { y: 1.68, z: -2 }); for (const x of [-0.85, 0.85]) k.box(0.5, 0.36, 0.7, S.oliveDark, { x: x * 1.6, y: 1.36, z: -2.2 }).ball(0.13, S.glow, { x, y: 1.42, z: 2.35 }, 1, 4); }
  }),
  /** Turns by itself, so it keeps its eye on the enemy. A square on its roof shows whose it is from above. */
  tankTurret: () => both(4, k => {
    k.drum(1.1, 1.1, 0.12, 10, S.oliveDark);
    hull(k, 1.12, [[1.25, 0.2], [1.35, 0.5], [0.95, 1.02], [-1.3, 1.02], [-1.65, 0.75], [-1.5, 0.12], [0.9, 0.12]], S.olive, 0.74);
    k.box(1.35, 0.09, 1.7, TEAM, { y: 1.02, z: -0.2 }).box(0.75, 0.42, 0.5, S.oliveDark, { y: 0.36, z: 1.2 });
    barrel(k, 0.15, 0.12, 3.9, S.gunmetal, 0.56, 1.3, 0, 8); barrel(k, 0.19, 0.19, 0.55, S.gunmetal, 0.56, 4.8, 0, 8);
    if (k.fine) { k.drum(0.34, 0.3, 0.2, 8, S.oliveDark, { x: 0.32, y: 1.08, z: -0.5 }); mast(k, -0.6, -1.1, 1, 2.4); }
  }),

  /** Pulls the wagons on rails. */
  engine: () => both(4, k => {
    k.box(1.9, 0.35, 6.4, S.gunmetal, { y: 0.8 });
    barrel(k, 0.86, 0.86, 4.1, S.gunmetal, 1.95, -0.9, 0, 14); barrel(k, 0.9, 0.9, 0.5, S.gunmetal, 1.95, 2.9, 0, 14);
    if (k.fine) for (const z of [-0.2, 1, 2.2]) barrel(k, 0.89, 0.89, 0.12, S.gold, 1.95, z, 0, 14);
    k.box(2.1, 2.1, 1.9, TEAM, { y: 1.1, z: -2.1 }).box(2.4, 0.18, 2.3, S.gunmetal, { y: 3.2, z: -2.1 }).box(2.12, 0.65, 1, S.pane, { y: 2.2, z: -2 });
    k.drum(0.3, 0.46, 1.25, 9, [S.gunmetal, S.ember], { y: 2.7, z: 2.6 }).ball(0.42, S.gold, { y: 2.75, z: 0.9 }, 0.9, 5).box(2.1, 0.5, 0.3, S.crane, { y: 0.6, z: 3.3 }).ball(0.24, S.glow, { y: 2.55, z: 3.35 }, 1, 4);
    for (const x of [-0.95, 0.95]) { for (const z of [-1.7, -0.1, 1.5]) wheel(k, x, 0.72, z, 0.72, 0.2, S.gunmetal, S.crane, true); wheel(k, x, 0.45, 2.7, 0.45, 0.2, S.gunmetal, S.crane); }
  }),
  wagon: () => both(4, k => {
    k.box(1.9, 0.3, 5.4, S.gunmetal, { y: 0.7 }).box(2.2, 1.5, 5.1, TEAM, { y: 1 }).box(1.9, 0.12, 4.8, S.ember, { y: 2.42 });
    if (k.fine) for (const z of [-2.3, -1.15, 0, 1.15, 2.3]) for (const x of [-1.12, 1.12]) k.box(0.08, 1.5, 0.14, S.gunmetal, { x, y: 1, z });
    for (const [x, z] of [[-0.3, -1.4], [0.4, -0.2], [-0.2, 1.3]]) k.ball(0.95, S.sack, { x, y: 2.4, z }, 0.55, 5, 0.1);
    for (const x of [-0.95, 0.95]) for (const z of [-1.7, 1.7]) wheel(k, x, 0.48, z, 0.48, 0.2, S.gunmetal, S.steelDark);
  }),
  /** A steam engine that goes by road, before there were trucks, with its trailer. */
  traction: () => both(4, k => {
    barrel(k, 0.62, 0.62, 2.7, S.gunmetal, 1.6, 0.4, 0, 12); k.box(1.7, 1.2, 1.7, TEAM, { y: 0.9, z: -0.3 }).box(2.1, 0.14, 4.1, TEAM, { y: 3.2, z: 0.6 });
    for (const x of [-0.85, 0.85]) for (const z of [-1.1, 2.3]) k.box(0.09, 1.6, 0.09, S.gold, { x, y: 1.6, z });
    k.drum(0.2, 0.3, 1.9, 8, [S.gunmetal, S.ember], { y: 2.1, z: 2.75 });
    for (const x of [-1.1, 1.1]) { wheel(k, x, 0.95, -0.4, 0.95, 0.36, S.gunmetal, S.crane, true); wheel(k, x * 0.85, 0.55, 2.5, 0.55, 0.26, S.gunmetal, S.crane, true); }
    k.group({ z: -3.9 }, () => { k.box(1.9, 0.9, 3.2, S.wood, { y: 0.8 }).box(0.16, 0.16, 1.3, S.gunmetal, { y: 0.8, z: 2 }); for (const [x, z] of [[-0.4, -0.8], [0.4, 0.1], [-0.2, 0.9]]) k.ball(0.72, S.sack, { x, y: 1.75, z }, 0.7, 5); for (const x of [-1, 1]) for (const z of [-1, 1]) wheel(k, x, 0.55, z, 0.55, 0.18, S.woodDark, S.wood, true); });
  }),
} as const;

function mast(k: Kit, x: number, z: number, y: number, h: number): void { k.drum(0.035, 0.015, h, 4, S.gunmetal, { x, y, z, rx: -0.12 }); }
