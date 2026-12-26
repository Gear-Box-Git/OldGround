import type { BufferGeometry } from 'three';
import { Kit } from '../kit.ts';
import { STUFF as S } from '../palette.ts';

/** Adds the cheaper model that Pool.show draws far away. */
const withFar = (near: Kit, far: Kit): BufferGeometry => { const g = near.geometry(); g.userData.far = far.geometry(); return g; };

/** A broadleaf tree about 6 m tall: a cluster of round tufts. Variants differ in crown and shade. */
export function tree(variant: number): BufferGeometry {
  const k = new Kit(variant * 97 + 5), leaf = [S.leaf, S.leafDark, S.leafLight][variant % 3], far = new Kit(variant * 97 + 5);
  k.drum(0.3, 0.18, 2.6, 5, S.trunk);
  k.vary = far.vary = 0.1;
  k.ball(1.45, leaf, { y: 4.2 }, 0.92, 5);
  const tufts = 7 + (variant % 3);
  for (let i = 0; i < tufts; i++) {
    const a = (i / tufts) * 6.283 + variant, high = i % 2, r = (high ? 0.85 : 1.3) + k.random() * 0.25;
    k.ball(0.72 + k.random() * 0.3, leaf, { x: Math.sin(a) * r, y: (high ? 4.85 : 3.75) + k.random() * 0.5, z: Math.cos(a) * r, ry: a }, 0.95, 4);
  }
  far.drum(0.3, 0.2, 2.8, 3, S.trunk);
  for (let i = 0; i < 3; i++) far.ball(1.35, leaf, { x: Math.sin(i * 2.1 + variant) * 0.8, y: 3.9 + i * 0.45, z: Math.cos(i * 2.1 + variant) * 0.8, ry: i }, 0.95, 3);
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
