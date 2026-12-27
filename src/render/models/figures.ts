/**
 * People, horses, carts and boats. Each faces +z and stands on y = 0. One man is about 2 m tall here; the
 * layers draw people larger than life, as in the concept pictures, so they can be read from above.
 *
 * Legs and arms are limbs (Kit.limb): Pool.pose swings them. `walk` follows the stride, and `act` is the
 * working or fighting arm, where a positive angle brings the tool down to the front.
 */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import type { UnitKind } from '../../sim/types.ts';
import { STUFF as S } from '../palette.ts';

export const LOADS = ['hoe', 'axe', 'pick', 'sack', 'logs', 'clay', 'none'] as const;
/** What a worker carries: a tool on the shoulder, goods for the store, or nothing. */
export type LoadKind = (typeof LOADS)[number];

export const figure = (seed: number, near: (k: Kit) => void, far: (k: Kit) => void): BufferGeometry => {
  const a = new Kit(seed), b = new Kit(seed);
  a.vary = b.vary = 0; near(a); far(b);
  const g = a.geometry();
  // Both must swing, or neither: one shader draws the two.
  b.limb({ y: 0 }, () => {});
  g.userData.far = b.geometry();
  return g;
};

export function legs(k: Kit, colour: number = S.door): void {
  for (const side of [-1, 1]) k.limb({ y: 0.62, walk: side }, () => k.box(0.15, 0.62, 0.17, colour, { x: side * 0.13 }).box(0.16, 0.1, 0.28, S.woodDark, { x: side * 0.13, z: 0.05 }));
}

/** White smock, straw hat, sash in the owner's colour. */
export function worker(load: LoadKind = 'hoe'): BufferGeometry {
  return figure(1, k => {
    legs(k, S.skin);
    k.drum(0.42, 0.22, 0.98, 8, S.linen, { y: 0.28 }).drum(0.41, 0.375, 0.15, 8, TEAM, { y: 0.55 });
    k.ball(0.22, S.skin, { y: 1.4 }, 1, 5).drum(0.54, 0.3, 0.12, 10, S.straw, { y: 1.46 }).drum(0.3, 0.04, 0.24, 10, S.straw, { y: 1.58 });
    const arm = (side: number, draw?: () => void, walk = -side * 0.7): void => { k.limb({ y: 1.14, act: draw ? 1 : 0, walk: draw ? 0 : walk }, () => { k.box(0.13, 0.5, 0.14, S.linen, { x: side * 0.33, y: 0.7, rz: side * 0.12 }).ball(0.08, S.skin, { x: side * 0.38, y: 0.68 }, 1, 3); draw?.(); }); };
    if (load === 'sack') { arm(-1); arm(1); k.ball(0.33, S.sack, { y: 1.3, z: -0.36, rx: 0.3 }, 1.25, 5); return; }
    if (load === 'logs') { arm(-1); arm(1); for (const [x, y] of [[-0.12, 1.24], [0.12, 1.24], [0, 1.43]]) k.drum(0.12, 0.12, 1.9, 6, [S.trunk, S.straw], { x: x + 0.34, y: y + 0.12, z: -0.95, rx: Math.PI / 2 }); return; }
    if (load === 'clay') { arm(-1); arm(1); k.drum(0.24, 0.34, 0.36, 8, [S.thatchDark, S.clay], { y: 1.02, z: 0.48 }).ball(0.29, S.clay, { y: 1.38, z: 0.48 }, 0.5, 4); return; }
    arm(-1);
    if (load === 'none') { arm(1); return; }
    arm(1, () => {
      k.box(0.06, 1.75, 0.06, S.wood, { x: 0.42, y: 0.42, rx: -0.12 });
      if (load === 'hoe') k.box(0.1, 0.08, 0.5, S.woodDark, { x: 0.42, y: 2.1, z: 0.02 });
      else if (load === 'axe') k.box(0.06, 0.3, 0.32, S.iron, { x: 0.42, y: 1.88, z: -0.02 });
      else k.box(0.08, 0.09, 0.85, S.iron, { x: 0.42, y: 2.1, z: -0.2 });
    });
  }, k => k.drum(0.44, 0.24, 1.25, 5, S.linen).drum(0.46, 0.4, 0.2, 5, TEAM, { y: 0.45 }).drum(0.55, 0.04, 0.45, 6, S.straw, { y: 1.35 }));
}

function trooper(k: Kit, seat = 0): void {
  k.drum(0.4, 0.23, 1.0, 8, TEAM, { y: seat + 0.24 }).drum(0.235, 0.2, 0.1, 8, S.gold, { y: seat + 1.2 });
  k.ball(0.2, S.skin, { y: seat + 1.38 }, 1, 5).ball(0.255, S.gold, { y: seat + 1.47 }, 0.9, 5).drum(0.05, 0, 0.16, 4, S.gold, { y: seat + 1.67 });
}

/** A war horse with a cloth on its back in the owner's colour, or a wild one with a coat of its own. */
export function horse(k: Kit, wild?: number): void {
  const coat = wild ?? S.horse;
  k.drum(0.32, 0.3, 1.6, 8, coat, { y: 1.12, z: -0.8, rx: Math.PI / 2 }).ball(0.34, coat, { y: 1.12, z: -0.72 }, 1, 5).ball(0.32, coat, { y: 1.12, z: 0.76 }, 1, 5);
  k.box(0.26, 0.95, 0.42, coat, { y: 1.18, z: 0.82, rx: 0.5 }, 0.75).box(0.24, 0.27, 0.66, coat, { y: 1.88, z: 1.42, rx: 0.42 }, 0.8).box(0.08, 0.85, 0.2, S.woodDark, { y: 1.34, z: 0.66, rx: 0.5 });
  for (const x of [-0.08, 0.08]) k.box(0.06, 0.16, 0.06, coat, { x, y: 2.12, z: 1.24 });
  k.box(0.1, 0.75, 0.12, S.woodDark, { y: 0.62, z: -1.12, rx: 0.2 });
  // Diagonal pairs move together.
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) k.limb({ y: 1, z: z * 0.66, walk: x * z * 0.85 }, () => k.box(0.16, 0.98, 0.19, coat, { x: x * 0.18, z: z * 0.66 }).box(0.17, 0.14, 0.2, S.woodDark, { x: x * 0.18, z: z * 0.66 }));
  if (wild === undefined) k.box(0.72, 0.07, 0.72, TEAM, { y: 1.42, z: -0.05 });
}

/** Seen from so far away that only colour, helmet and spear matter. */
export function smallTrooper(k: Kit, seat = 0): void { k.drum(0.42, 0.22, 1.25, 5, TEAM, { y: seat }).ball(0.27, S.gold, { y: seat + 1.42 }, 0.95, 3, 0, true); }

/** Soldiers of the first three ages. Those that came after are in troops.ts. */
export function soldier(kind: 'spears' | 'archers' | 'riders' | 'miners'): BufferGeometry {
  if (kind === 'riders') return figure(2, k => {
    horse(k); trooper(k, 1.18);
    k.limb({ y: 2.1, act: 1 }, () => {
      k.box(0.05, 2.7, 0.05, S.woodDark, { x: 0.42, y: 1.2 }).drum(0.07, 0, 0.3, 4, S.iron, { x: 0.42, y: 3.9 });
      k.cloth([[[0.42, 3.85, -0.02], [0.42, 3.4, -0.02], [0.42, 3.62, -0.8]]], TEAM);
    });
    for (const x of [-1, 1]) k.box(0.15, 0.6, 0.2, S.door, { x: x * 0.36, y: 0.92 });
  }, k => { k.box(0.55, 0.62, 1.9, S.horse, { y: 0.8 }).box(0.3, 0.9, 0.5, S.horse, { y: 1.2, z: 0.95, rx: 0.5 }).box(0.45, 0.8, 1.5, S.woodDark); smallTrooper(k, 1.3); k.box(0.07, 2.7, 0.07, S.woodDark, { x: 0.42, y: 1.3 }); });

  return figure(2, k => {
    legs(k); trooper(k);
    if (kind === 'archers') {
      // The bow stands to the left and comes up level when they shoot. The quiver rides on the back.
      k.limb({ y: 1.05, act: 0.35 }, () => {
        k.box(0.055, 0.5, 0.06, S.wood, { x: -0.36, y: 0.85, z: 0.44 }).box(0.05, 0.55, 0.055, S.wood, { x: -0.36, y: 1.33, z: 0.44, rx: -0.5 }).box(0.05, 0.55, 0.055, S.wood, { x: -0.36, y: 0.87, z: 0.44, rx: Math.PI + 0.5 });
        k.box(0.02, 1.4, 0.02, S.linen, { x: -0.36, y: 0.4, z: 0.19 }).box(0.13, 0.13, 0.5, TEAM, { x: -0.33, y: 1.02, z: 0.2 });
      });
      k.drum(0.1, 0.12, 0.62, 6, [S.door, S.linen], { x: 0.12, y: 0.8, z: -0.3, rx: -0.15 });
    } else if (kind === 'miners') {
      k.limb({ y: 1.1, act: 1 }, () => k.box(0.06, 1.5, 0.06, S.wood, { x: 0.4, y: 0.45 }).box(0.08, 0.1, 0.8, S.iron, { x: 0.4, y: 1.85 }));
    } else {
      k.limb({ y: 1.0, act: 1 }, () => k.box(0.055, 2.75, 0.055, S.woodDark, { x: 0.38, y: 0.1 }).drum(0.085, 0, 0.36, 4, S.iron, { x: 0.38, y: 2.8 }).ball(0.09, S.skin, { x: 0.38, y: 1.0 }, 1, 3));
      k.drum(0.36, 0.36, 0.07, 10, TEAM, { x: -0.2, y: 0.82, z: 0.36, rx: Math.PI / 2 }).drum(0.11, 0.05, 0.09, 8, S.gold, { x: -0.2, y: 0.82, z: 0.42, rx: Math.PI / 2 });
    }
  }, k => { smallTrooper(k); if (kind === 'archers') k.box(0.07, 1.4, 0.2, S.wood, { x: -0.36, y: 0.4, z: 0.35 }); else k.limb({ y: 1, act: 1 }, () => k.box(0.08, kind === 'spears' ? 2.9 : 1.6, 0.08, S.woodDark, { x: 0.38, y: 0.2 })); });
}

/** Cloth starts at the pole and waves more towards its loose end, so it is cut into strips. */
/** `standing` troops carry one with a gold bar across the top and a fringe. `sign` is painted on it, and says from afar what marches under it. */
export function banner(standing = false, sign: UnitKind | null = null): BufferGeometry {
  const k = new Kit(3), cuts = 6, wide = 1.75; k.vary = 0;
  k.drum(0.055, 0.045, 4.2, 6, S.wood).ball(0.11, S.gold, { y: 4.25 }, 1, 4);
  for (let i = 0; i < cuts; i++) {
    const a = 0.05 + (i / cuts) * wide, b = 0.05 + ((i + 1) / cuts) * wide;
    k.cloth([[[a, 4.05, 0], [a, 3.0, 0], [b, 3.0, 0], [b, 4.05, 0]]], TEAM);
    if (standing) for (const y of [3.98, 2.86]) k.cloth([[[a, y + 0.14, 0], [a, y, 0], [b, y, 0], [b, y + 0.14, 0]]], S.gold);
  }
  // A sign for the trade of the company, in linen on both sides of the cloth.
  const at = wide * 0.5 + 0.05, bar = (x: number, y: number, x2: number, y2: number, thick = 0.11): void => {
    const dx = x2 - x, dy = y2 - y, l = Math.hypot(dx, dy), ox = (-dy / l) * thick * 0.5, oy = (dx / l) * thick * 0.5;
    for (const z of [-0.03, 0.03]) k.cloth([[[at + x + ox, 3.52 + y + oy, z], [at + x - ox, 3.52 + y - oy, z], [at + x2 - ox, 3.52 + y2 - oy, z], [at + x2 + ox, 3.52 + y2 + oy, z]]], S.linen);
  };
  const path = (points: [number, number][], thick?: number): void => points.slice(1).forEach(([x, y], i) => bar(points[i][0], points[i][1], x, y, thick));
  if (sign === 'spears') { bar(0, -0.36, 0, 0.2); path([[-0.17, 0.1], [0, 0.38], [0.17, 0.1]], 0.13); }
  else if (sign === 'archers') { path([[-0.12, -0.36], [0.14, -0.2], [0.22, 0], [0.14, 0.2], [-0.12, 0.36]]); bar(-0.12, -0.36, -0.12, 0.36, 0.05); bar(-0.38, 0, 0.42, 0, 0.09); }
  else if (sign === 'riders') path([[-0.2, -0.34], [-0.3, 0.02], [-0.18, 0.28], [0, 0.36], [0.18, 0.28], [0.3, 0.02], [0.2, -0.34]], 0.14);
  else if (sign === 'siege') { path([0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => [Math.sin(i * 0.785) * 0.33, Math.cos(i * 0.785) * 0.33])); bar(-0.3, 0, 0.3, 0, 0.08); bar(0, -0.3, 0, 0.3, 0.08); }
  else if (sign === 'miners') { bar(0, -0.38, 0, 0.26); path([[-0.36, 0.08], [-0.16, 0.27], [0.16, 0.27], [0.36, 0.08]], 0.12); }
  return k.geometry();
}

export function ram(): BufferGeometry {
  const k = new Kit(5);
  k.box(2.2, 0.3, 5, S.wood, { y: 0.7 }).gable(5, 1.1, 2.2, S.wood, S.woodDark, { y: 2.1, ry: Math.PI / 2 }, 0.2);
  for (const x of [-0.95, 0.95]) for (const z of [-1.9, 1.9]) {
    k.box(0.15, 1.4, 0.15, S.woodDark, { x, y: 0.8, z });
    k.limb({ y: 0.6, z, walk: 1 }, () => k.drum(0.6, 0.6, 0.2, 10, [S.woodDark, S.wood], { x: x * 1.25 + (x > 0 ? 0 : 0.2), y: 0.6, z, rz: -Math.PI / 2 }, false).box(0.06, 0.95, 0.12, S.gold, { x: x * 1.38, y: 0.12, z }));
  }
  k.box(2.3, 0.1, 0.9, TEAM, { y: 3.12 });
  // The beam hangs from the roof, so it swings from high up.
  k.limb({ y: 9, act: 1 }, () => k.drum(0.28, 0.28, 5.4, 8, S.trunk, { y: 1.4, z: -2.2, rx: Math.PI / 2 }).drum(0.38, 0.2, 0.7, 8, S.iron, { y: 1.4, z: 3.1, rx: Math.PI / 2 }));
  return k.geometry();
}

export function cart(): BufferGeometry {
  const build = (k: Kit, fine: boolean): Kit => k.group({}, () => {
    k.box(1.7, 0.45, 3, S.wood, { y: 0.65 });
    // Canvas over hoops, with a stripe of the owner's colour along the ridge.
    const arc = [[-0.92, 1.1], [-0.88, 1.9], [-0.42, 2.4], [0.42, 2.4], [0.88, 1.9], [0.92, 1.1]], polys: number[][][] = [], paint: number[] = [];
    for (let i = 0; i + 1 < arc.length; i++) {
      const [ax, ay] = arc[i], [bx, by] = arc[i + 1];
      polys.push([[ax, ay, -1.6], [ax, ay, 1.6], [bx, by, 1.6], [bx, by, -1.6]]); paint.push(i === 2 ? TEAM : S.canvas);
    }
    polys.push(arc.map(p => [p[0], p[1], 1.6]).reverse(), arc.map(p => [p[0], p[1], -1.6])); paint.push(S.limeShade, S.limeShade);
    k.faces(polys, paint);
    if (fine) k.box(0.9, 0.7, 0.06, S.door, { y: 1.2, z: 1.6 }).box(0.1, 0.1, 1.3, S.wood, { x: 0.45, y: 0.75, z: 2 }).box(0.1, 0.1, 1.3, S.wood, { x: -0.45, y: 0.75, z: 2 });
    for (const x of [-1, 0.84]) for (const z of [-0.95, 0.95]) {
      k.drum(0.58, 0.58, 0.16, fine ? 12 : 6, [S.woodDark, S.wood], { x, y: 0.58, z, rz: -Math.PI / 2 }, false);
      if (fine) k.drum(0.2, 0.17, 0.08, 8, [S.gold, S.gold], x > 0 ? { x: x + 0.16, y: 0.58, z, rz: -Math.PI / 2 } : { x, y: 0.58, z, rz: Math.PI / 2 }, false);
    }
  }, 1.22);
  const near = new Kit(4), far = new Kit(4);
  near.vary = far.vary = 0.02; build(near, true); build(far, false);
  const g = near.geometry(); g.userData.far = far.geometry();
  return g;
}

/** A river boat about 9 m long, with a square sail. Its water line is y = 0. */
export function boat(): BufferGeometry {
  const k = new Kit(6), deck = 0.75, ribs = [[-4.4, 0.35, 1.55], [-3.2, 1.05, 1.05], [-1, 1.35, 0.8], [1.4, 1.25, 0.8], [3.2, 0.8, 1.1], [4.8, 0.08, 1.75]];
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [z0, w0, h0] = ribs[i], [z1, w1, h1] = ribs[i + 1], end = i === 0 || i === ribs.length - 2, hull = end ? S.woodDark : TEAM;
    for (const s of [-1, 1]) {
      const side = [[s * w0 * 0.55, -0.5, z0], [s * w1 * 0.55, -0.5, z1], [s * w1, h1, z1], [s * w0, h0, z0]], inner = [[s * w0, h0, z0], [s * w1, h1, z1], [s * w1 * 0.9, deck - 0.2, z1], [s * w0 * 0.9, deck - 0.2, z0]];
      k.faces([s > 0 ? [...side].reverse() : side, s > 0 ? [...inner].reverse() : inner], [hull, S.wood]);
    }
    k.faces([[[-w0 * 0.9, deck - 0.2, z0], [-w1 * 0.9, deck - 0.2, z1], [w1 * 0.9, deck - 0.2, z1], [w0 * 0.9, deck - 0.2, z0]]], S.wood);
  }
  k.faces([[[-0.35, 1.55, -4.4], [0.35, 1.55, -4.4], [0.19, -0.5, -4.4], [-0.19, -0.5, -4.4]]], S.woodDark);
  k.drum(0.11, 0.08, 6.2, 6, S.wood, { y: 0.4, z: 0.3 }).box(4.9, 0.13, 0.13, S.woodDark, { y: 6, z: 0.42 });
  // The sail bellies forward, in three stripes.
  const rows = 4, sail = (u: number, v: number): number[] => [u * 2.2, 5.95 - v * 3.7, 0.5 + Math.sin(v * Math.PI * 0.85) * 0.95 * (1 - u * u * 0.35)];
  for (const [a, b, paint] of [[-1, -0.34, S.canvas], [-0.34, 0.34, TEAM], [0.34, 1, S.canvas]] as const) for (let r = 0; r < rows; r++) {
    k.cloth([[sail(a, r / rows), sail(a, (r + 1) / rows), sail(b, (r + 1) / rows), sail(b, r / rows)]], paint);
  }
  k.box(0.9, 0.55, 0.9, S.straw, { y: deck - 0.2, z: -1.6, ry: 0.2 }).drum(0.3, 0.36, 0.6, 8, S.clay, { x: 0.5, y: deck - 0.2, z: -2.5 }).drum(0.3, 0.36, 0.6, 8, S.clay, { x: -0.3, y: deck - 0.2, z: -2.7 });
  return k.geometry();
}
