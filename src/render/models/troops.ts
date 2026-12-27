/**
 * Soldiers from the Bell Age on: pikes, handguns, rifles, gun crews, rocket teams, lancers and sappers.
 * All keep the coat of the owner's colour and the gold helmet of the first ages, so one army reads as one
 * army from the first spear to the last truck. Only the cut of the coat, the helmet and the weapon change.
 *
 * Firearms stand upright beside a man at rest, and come up level when `act` is 1.
 */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { figure, horse, legs, smallTrooper } from './figures.ts';

type Helmet = 'comb' | 'cap' | 'brim' | 'round';

function helmet(k: Kit, kind: Helmet, y: number): void {
  if (kind === 'comb') k.ball(0.25, S.gold, { y: y + 0.09 }, 0.95, 5).drum(0.36, 0.3, 0.07, 8, S.gold, { y }).box(0.05, 0.2, 0.44, S.gold, { y: y + 0.24 }, 0.6);
  else if (kind === 'cap') k.ball(0.26, S.gold, { y: y + 0.05 }, 1, 5).box(0.36, 0.04, 0.18, S.woodDark, { y: y - 0.01, z: 0.24 }).drum(0.05, 0, 0.2, 4, S.gold, { y: y + 0.28 }).drum(0.262, 0.262, 0.07, 8, TEAM, { y: y + 0.0 });
  else if (kind === 'brim') k.drum(0.38, 0.27, 0.1, 9, S.gold, { y }).ball(0.26, S.gold, { y: y + 0.08 }, 0.75, 5);
  else k.ball(0.29, S.gold, { y: y + 0.03 }, 0.9, 5).box(0.4, 0.07, 0.12, S.woodDark, { y: y - 0.02, z: 0.2 });
}

/** Coat, belts, face and helmet. */
function body(k: Kit, h: Helmet, seat = 0): void {
  k.drum(h === 'comb' ? 0.38 : 0.34, 0.25, 1.0, 8, TEAM, { y: seat + 0.26 });
  if (h === 'comb') k.drum(0.3, 0.27, 0.12, 8, S.linen, { y: seat + 1.14 });
  else k.box(0.62, 0.11, 0.5, S.door, { y: seat + 0.62 }).box(0.4, 0.42, 0.2, h === 'cap' ? S.door : S.olive, { y: seat + 0.78, z: -0.3 });
  if (h === 'cap') k.box(0.09, 0.8, 0.05, S.linen, { x: -0.02, y: seat + 0.52, z: 0.3, rz: 0.55, rx: -0.12 });
  k.ball(0.19, S.skin, { y: seat + 1.38 }, 1, 5);
  helmet(k, h, seat + 1.44);
}

/** Both arms and what they hold, turning about the shoulders. The weapon stands beside x = 0.34. */
const arms = (k: Kit, draw: () => void): void => { k.limb({ y: 1.12, z: 0.04, act: 1.5 }, () => { k.box(0.13, 0.52, 0.15, TEAM, { x: 0.36, y: 0.74, z: 0.06 }).box(0.13, 0.62, 0.14, TEAM, { x: -0.2, y: 0.98, z: 0.3, rz: -0.75 }).ball(0.08, S.skin, { x: 0.32, y: 0.74, z: 0.1 }, 1, 3); draw(); }); };

const LEGS: Record<Helmet, number> = { comb: S.door, cap: S.linen, brim: S.olive, round: S.oliveDark };

function foot(h: Helmet, hold: (k: Kit) => void, far: (k: Kit) => void): BufferGeometry {
  return figure(2, k => { legs(k, LEGS[h]); body(k, h); arms(k, () => hold(k)); }, k => { smallTrooper(k); k.limb({ y: 1.12, act: 1.5 }, () => far(k)); });
}
/** A stick of `long` metres, up the right side of a man, that weighs almost nothing to draw. */
const rod = (y: number, long: number, wide = 0.09, paint: number = S.woodDark) => (k: Kit): void => { k.box(wide, long, wide, paint, { x: 0.36, y }); };

export const TROOPS = {
  pike: () => figure(2, k => {
    legs(k); body(k, 'comb');
    k.box(0.62, 0.55, 0.52, S.steel, { y: 0.66 }, 0.86);
    k.limb({ y: 1.0, act: 1 }, () => k.box(0.055, 4.3, 0.055, S.woodDark, { x: 0.38, y: 0.05 }).drum(0.075, 0, 0.42, 4, S.iron, { x: 0.38, y: 4.3 }).ball(0.09, S.skin, { x: 0.38, y: 1.0 }, 1, 3).box(0.13, 0.5, 0.14, TEAM, { x: 0.36, y: 0.8, rx: -0.3 }));
  }, k => { smallTrooper(k); k.limb({ y: 1, act: 1 }, () => k.box(0.08, 4.6, 0.08, S.woodDark, { x: 0.38, y: 0.1 })); }),

  handgun: () => foot('comb', k => k.box(0.1, 0.6, 0.15, S.wood, { x: 0.32, y: 0.5 }).box(0.07, 1.25, 0.08, S.gunmetal, { x: 0.32, y: 1.02, z: 0.02 }).box(0.09, 0.8, 0.09, S.wood, { x: 0.32, y: 0.95, z: -0.03 }), rod(0.5, 1.8)),

  rifle: () => foot('cap', k => k.box(0.09, 0.5, 0.15, S.wood, { x: 0.32, y: 0.5 }).box(0.09, 0.8, 0.1, S.wood, { x: 0.32, y: 0.95 }).box(0.055, 1.05, 0.06, S.gunmetal, { x: 0.32, y: 1.0, z: 0.05 }).drum(0.035, 0, 0.42, 4, S.steel, { x: 0.32, y: 2.04, z: 0.05 }), rod(0.5, 1.95)),

  /** The rifle company that rides in trucks. */
  motor: () => foot('round', k => k.box(0.08, 0.4, 0.15, S.door, { x: 0.32, y: 0.62 }).box(0.1, 0.55, 0.13, S.gunmetal, { x: 0.32, y: 0.98 }).box(0.05, 0.5, 0.05, S.gunmetal, { x: 0.32, y: 1.5 }).box(0.07, 0.12, 0.32, S.gunmetal, { x: 0.32, y: 1.08, z: 0.2 }), rod(0.6, 1.4, 0.1, S.gunmetal)),

  rocket: () => foot('round', k => k.drum(0.11, 0.11, 1.75, 7, [S.olive, S.ember], { x: 0.32, y: 0.45 }).drum(0.12, 0.17, 0.2, 7, S.oliveDark, { x: 0.32, y: 0.3 }).drum(0.14, 0.02, 0.4, 7, S.crane, { x: 0.32, y: 2.2 }), rod(0.4, 2.1, 0.2, S.olive)),

  sapper: () => figure(2, k => {
    legs(k); body(k, 'cap');
    k.limb({ y: 1.1, act: 1 }, () => k.box(0.06, 1.35, 0.06, S.wood, { x: 0.4, y: 0.5 }).box(0.3, 0.42, 0.06, S.iron, { x: 0.4, y: 1.8 }));
    k.drum(0.16, 0.16, 0.42, 7, [S.wood, S.woodDark], { y: 0.86, z: -0.5, x: -0.02 });
  }, k => { smallTrooper(k); k.limb({ y: 1.1, act: 1 }, () => k.box(0.08, 1.7, 0.08, S.wood, { x: 0.4, y: 0.5 })); }),

  /** Serves a gun with a rammer in his hands. */
  gunner: () => figure(2, k => {
    legs(k); body(k, 'comb');
    k.limb({ y: 1.1, act: 1 }, () => k.box(0.055, 1.9, 0.055, S.wood, { x: 0.38, y: 0.4 }).drum(0.1, 0.1, 0.3, 6, S.linen, { x: 0.38, y: 2.2 }).box(0.13, 0.5, 0.14, TEAM, { x: 0.36, y: 0.76 }));
  }, smallTrooper),

  /** Kneels, or carries shells, beside a later gun. */
  loader: (h: Helmet = 'brim') => figure(2, k => { legs(k, LEGS[h]); body(k, h); k.limb({ y: 1.12, act: 0.5, walk: 0.3 }, () => { for (const x of [-0.32, 0.32]) k.box(0.13, 0.5, 0.15, TEAM, { x, y: 0.72, z: 0.1, rx: -0.5 }); k.drum(0.1, 0.03, 0.62, 6, S.amber, { x: -0.3, y: 0.78, z: 0.34, rz: -Math.PI / 2 }); }); }, smallTrooper),

  lancer: () => figure(2, k => {
    horse(k); body(k, 'comb', 1.18);
    k.box(0.6, 0.5, 0.5, S.steel, { y: 1.86 }, 0.86).drum(0.06, 0.13, 0.42, 5, TEAM, { y: 2.92, z: -0.16, rx: -0.4 });
    k.limb({ y: 2.1, act: 1 }, () => {
      k.box(0.055, 3.5, 0.055, S.woodDark, { x: 0.42, y: 1.0 }).drum(0.075, 0, 0.36, 4, S.iron, { x: 0.42, y: 4.5 });
      k.cloth([[[0.42, 4.4, -0.02], [0.42, 3.86, -0.02], [0.42, 4.13, -0.95]]], TEAM);
    });
    for (const x of [-1, 1]) k.box(0.16, 0.6, 0.2, S.door, { x: x * 0.36, y: 0.92 });
    // Armour on the horse's chest, and its bridle.
    k.box(0.6, 0.5, 0.12, TEAM, { y: 1.0, z: 1.06 });
  }, k => { k.box(0.55, 0.62, 1.9, S.horse, { y: 0.8 }).box(0.3, 0.9, 0.5, S.horse, { y: 1.2, z: 0.95, rx: 0.5 }).box(0.45, 0.8, 1.5, S.woodDark); smallTrooper(k, 1.3); k.box(0.07, 3.4, 0.07, S.woodDark, { x: 0.42, y: 1.1 }); }),
} as const;
