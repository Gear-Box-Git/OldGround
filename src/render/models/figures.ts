/** People, horses and carts. Each faces +z and stands on y = 0. One man is about 2 m tall. */
import type { BufferGeometry } from 'three';
import type { UnitKind } from '../../sim/types.ts';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';

/** White smock, straw hat, sash in the owner's colour, tool on the shoulder. */
export function worker(): BufferGeometry {
  const k = new Kit(1); k.vary = 0;
  k.drum(0.42, 0.2, 1.05, 7, S.linen, { y: 0.15 }).drum(0.44, 0.4, 0.16, 7, TEAM, { y: 0.5 });
  k.box(0.14, 0.2, 0.2, S.door, { x: 0.13 }).box(0.14, 0.2, 0.2, S.door, { x: -0.13 });
  k.ball(0.23, S.skin, { y: 1.34 }, 1, 4).drum(0.52, 0.05, 0.3, 8, S.straw, { y: 1.42 });
  k.box(0.06, 1.7, 0.06, S.wood, { x: 0.42, y: 0.4, rx: -0.15 }).box(0.09, 0.09, 0.5, S.woodDark, { x: 0.42, y: 2.05, z: -0.24 });
  return k.geometry();
}

function trooper(k: Kit, seat = 0): void {
  k.drum(0.4, 0.22, 1.05, 6, TEAM, { y: seat + 0.12 });
  k.ball(0.21, S.skin, { y: seat + 1.3 }, 1, 4).ball(0.26, S.gold, { y: seat + 1.4 }, 0.85, 4);
}

export function soldier(kind: UnitKind): BufferGeometry {
  const k = new Kit(2); k.vary = 0;
  if (kind === 'riders') {
    k.box(0.52, 0.6, 1.7, S.horse, { y: 0.75 }).box(0.3, 0.9, 0.4, S.horse, { y: 1.15, z: 0.85, rx: 0.45 }).box(0.27, 0.3, 0.7, S.horse, { y: 1.85, z: 1.3, rx: 0.3 });
    for (const [x, z] of [[-0.18, 0.65], [0.18, 0.65], [-0.18, -0.65], [0.18, -0.65]]) k.box(0.16, 0.8, 0.18, S.woodDark, { x, z });
    trooper(k, 1.15);
    k.box(0.05, 2.6, 0.05, S.wood, { x: 0.4, y: 1.4 }).faces([[[0.4, 3.9, 0], [0.4, 3.4, 0], [0.4, 3.65, -0.7]], [[0.4, 3.9, 0], [0.4, 3.65, -0.7], [0.4, 3.4, 0]]], TEAM);
  } else if (kind === 'miners' || kind === 'siege') {
    trooper(k);
    k.box(0.06, 1.4, 0.06, S.wood, { x: 0.4, y: 0.4 }).box(0.08, 0.1, 0.7, S.iron, { x: 0.4, y: 1.75, z: 0 });
  } else {
    trooper(k);
    if (kind === 'archers') {
      // A bow as three short staves.
      k.box(0.06, 0.6, 0.06, S.wood, { x: 0.42, y: 0.65, z: 0.24 }).box(0.06, 0.5, 0.06, S.wood, { x: 0.42, y: 1.2, z: 0.24, rx: -0.5 }).box(0.06, 0.5, 0.06, S.wood, { x: 0.42, y: 0.7, z: 0.24, rx: Math.PI + 0.5 });
      k.drum(0.1, 0.1, 0.6, 5, S.door, { x: -0.1, y: 0.75, z: -0.32 });
    } else {
      k.box(0.06, 2.5, 0.06, S.woodDark, { x: 0.4, y: 0.15 }).drum(0.09, 0, 0.35, 4, S.iron, { x: 0.4, y: 2.6 });
      k.drum(0.34, 0.34, 0.08, 8, TEAM, { x: -0.18, y: 0.8, z: 0.34, rx: Math.PI / 2 });
    }
  }
  return k.geometry();
}

export function banner(): BufferGeometry {
  const k = new Kit(3); k.vary = 0;
  const flag = [[0.05, 3.9, 0], [0.05, 3.0, 0], [0.75, 2.95, -0.18], [0.75, 3.85, -0.18]], tail = [[0.75, 3.85, -0.18], [0.75, 2.95, -0.18], [1.5, 3.05, 0.05], [1.5, 3.95, 0.05]];
  k.box(0.09, 4.1, 0.09, S.wood).faces([flag, tail, [...flag].reverse(), [...tail].reverse()], TEAM);
  return k.geometry();
}

export function ram(): BufferGeometry {
  const k = new Kit(5);
  k.box(2.2, 0.3, 5, S.wood, { y: 0.7 }).gable(5, 1.1, 2.2, S.wood, S.woodDark, { y: 2.1, ry: Math.PI / 2 }, 0.2);
  for (const x of [-0.95, 0.95]) for (const z of [-1.9, 1.9]) k.box(0.15, 1.4, 0.15, S.woodDark, { x, y: 0.8, z }).drum(0.6, 0.6, 0.2, 10, S.woodDark, { x: x * 1.25 + (x > 0 ? 0 : 0.2), y: 0.6, z, rz: -Math.PI / 2 });
  k.box(2.24, 0.12, 0.5, TEAM, { y: 3.1 }).drum(0.28, 0.28, 5.4, 7, S.wood, { y: 1.4, z: -2.2, rx: Math.PI / 2 }).drum(0.36, 0.2, 0.7, 7, S.iron, { y: 1.4, z: 3.1, rx: Math.PI / 2 });
  return k.geometry();
}

export function cart(): BufferGeometry {
  const k = new Kit(4); k.vary = 0.02;
  k.box(1.7, 0.45, 3, S.wood, { y: 0.65 });
  // Canvas over hoops, with a stripe of the owner's colour along the ridge.
  const arc = [[-0.92, 1.1], [-0.88, 1.9], [-0.42, 2.4], [0.42, 2.4], [0.88, 1.9], [0.92, 1.1]], polys: number[][][] = [], paint: number[] = [];
  for (let i = 0; i + 1 < arc.length; i++) {
    const [ax, ay] = arc[i], [bx, by] = arc[i + 1];
    polys.push([[ax, ay, -1.6], [ax, ay, 1.6], [bx, by, 1.6], [bx, by, -1.6]]); paint.push(i === 2 ? TEAM : S.canvas);
  }
  polys.push(arc.map(p => [p[0], p[1], 1.6]).reverse(), arc.map(p => [p[0], p[1], -1.6])); paint.push(S.limeShade, S.limeShade);
  k.faces(polys, paint);
  for (const x of [-1, 0.84]) for (const z of [-0.95, 0.95]) k.drum(0.55, 0.55, 0.16, 10, [S.woodDark, S.gold], { x, y: 0.55, z, rz: -Math.PI / 2 });
  return k.geometry();
}
