import type { BufferGeometry } from 'three';
import { Kit } from '../kit.ts';
import { STUFF as S } from '../palette.ts';

/** Adds the cheaper model that Pool.show draws far away. */
const withFar = (near: Kit, far: Kit): BufferGeometry => { const g = near.geometry(); g.userData.far = far.geometry(); return g; };

/** A broadleaf tree about 6 m tall: a short trunk under a few big rough lumps of leaves, darker below. Variants differ in crown and shade. */
export function tree(variant: number): BufferGeometry {
  const k = new Kit(variant * 97 + 5), leaf = [S.leaf, S.leafDark, S.leafLight][variant % 3], far = new Kit(variant * 97 + 5);
  k.drum(0.32, 0.2, 2.3, 5, S.trunk); far.drum(0.32, 0.22, 2.3, 3, S.trunk);
  k.vary = far.vary = 0.07; k.shade = far.shade = [1.5, 5.2, 0.34];
  // One tall lump, and three to five round it at different heights.
  const lumps: [number, number, number, number][] = [[0, 4.35, 0, 1.7]], n = 3 + (variant % 3);
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + variant * 1.3 + k.random() * 0.5, r = 1.15 + k.random() * 0.35; lumps.push([Math.sin(a) * r, 2.95 + (i % 2) * 0.75 + k.random() * 0.35, Math.cos(a) * r, 1.15 + k.random() * 0.3]); }
  lumps.forEach(([x, y, z, r], i) => { k.ball(r, leaf, { x, y, z, ry: i * 1.7 }, 0.94, 5, 0.055, true); if (i < 4) far.ball(r * 1.04, leaf, { x, y, z, ry: i * 1.7 }, 0.94, 3); });
  return withFar(k, far);
}
export function cypress(): BufferGeometry {
  const k = new Kit(3), far = new Kit(3); k.vary = far.vary = 0.08;
  k.drum(0.22, 0.2, 0.8, 5, S.trunk).ball(0.95, S.cypress, { y: 3.6 }, 3.1, 6);
  far.ball(1, S.cypress, { y: 3.5 }, 3.2, 3);
  return withFar(k, far);
}
export function palm(): BufferGeometry {
  const k = new Kit(9), far = new Kit(9), leaves = (to: Kit, n: number): void => { for (let i = 0; i < n; i++) {
    const c = i % 2 ? S.leaf : S.leafDark;
    to.group({ x: 0.24, y: 4.6, ry: (i / n) * 6.283 }, () => to.faces([[[0, 0, -0.1], [0, 0.35, 1.2], [0.42, 0.1, 1.2]], [[0, 0.35, 1.2], [0, -0.5, 2.8], [0.42, 0.1, 1.2]], [[0, 0, -0.1], [-0.42, 0.1, 1.2], [0, 0.35, 1.2]], [[0, 0.35, 1.2], [-0.42, 0.1, 1.2], [0, -0.5, 2.8]]], c));
  } };
  k.drum(0.28, 0.2, 2.6, 6, S.trunk, { rz: -0.08 }).drum(0.2, 0.17, 2.2, 6, S.trunk, { x: 0.2, y: 2.5, rz: -0.02 });
  leaves(k, 11); far.drum(0.25, 0.17, 4.6, 3, S.trunk, { rz: -0.05 }); leaves(far, 6);
  return withFar(k, far);
}
export function boulder(variant: number): BufferGeometry {
  const k = new Kit(variant + 40), far = new Kit(variant + 40); k.vary = far.vary = 0.1;
  for (const [to, detail] of [[k, 4], [far, 3]] as const) for (let i = 0; i < 3; i++) to.ball(0.7 + to.random() * 0.7, S.boulder, { x: (to.random() - 0.5) * 2, y: 0.25, z: (to.random() - 0.5) * 2, ry: i }, 0.75, detail, 0.13);
  return withFar(k, far);
}
export function reeds(): BufferGeometry {
  const k = new Kit(21), far = new Kit(21);
  for (const [to, n] of [[k, 11], [far, 5]] as const) for (let i = 0; i < n; i++) to.drum(0.07, 0, 1.1 + to.random() * 1.1, 3, i % 2 ? S.leaf : S.leafLight, { x: (to.random() - 0.5) * 1.6, z: (to.random() - 0.5) * 1.6, rz: (to.random() - 0.5) * 0.5, rx: (to.random() - 0.5) * 0.5 });
  return withFar(k, far);
}
/** A tuft of long grass, or with `bush` a low shrub. They break up the meadows. */
export function tuft(bush = false): BufferGeometry {
  const k = new Kit(bush ? 31 : 27), far = new Kit(31);
  if (bush) {
    k.shade = far.shade = [0, 1.3, 0.3];
    for (const [x, z, r] of [[0, 0, 0.85], [0.75, 0.3, 0.6], [-0.5, 0.55, 0.55]]) { k.ball(r, S.leafDark, { x, y: r * 0.55, z }, 0.85, 4, 0.06, true); far.ball(r, S.leafDark, { x, y: r * 0.55, z }, 0.85, 3); }
    return withFar(k, far);
  }
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.12 + i * 0.05; k.drum(0.06, 0, 0.7 + k.random() * 0.7, 3, i % 3 ? S.leaf : S.leafLight, { x: Math.sin(a) * r, z: Math.cos(a) * r, rx: Math.cos(a) * 0.45, rz: -Math.sin(a) * 0.45 }); }
  return k.geometry();
}
