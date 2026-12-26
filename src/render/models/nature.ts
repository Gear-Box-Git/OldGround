import type { BufferGeometry } from 'three';
import { Kit } from '../kit.ts';
import { STUFF as S } from '../palette.ts';

/** A broadleaf tree about 6 m tall. Variants differ in crown and shade. */
export function tree(variant: number): BufferGeometry {
  const k = new Kit(variant * 97 + 5), leaf = [S.leaf, S.leafDark, S.leafLight][variant % 3];
  k.drum(0.32, 0.2, 2.4, 5, S.trunk);
  const lumps = 5 + (variant % 2);
  k.vary = 0.14;
  k.ball(1.7, leaf, { y: 4.3 }, 0.9, 4, 0.07);
  for (let i = 0; i < lumps; i++) {
    const a = (i / lumps) * 6.283 + variant, r = 1.15 + k.random() * 0.4;
    k.ball(0.95 + k.random() * 0.45, leaf, { x: Math.sin(a) * r, y: 3.5 + k.random() * 1.5, z: Math.cos(a) * r, ry: a }, 0.92, 4, 0.07);
  }
  return k.geometry();
}
export function cypress(): BufferGeometry {
  const k = new Kit(3); k.vary = 0.08;
  return k.drum(0.22, 0.2, 0.8, 5, S.trunk).ball(1.05, S.cypress, { y: 3.6 }, 3, 7, 0.05).geometry();
}
export function palm(): BufferGeometry {
  const k = new Kit(9);
  k.drum(0.28, 0.2, 2.6, 5, S.trunk, { rz: -0.08 }).drum(0.2, 0.17, 2.2, 5, S.trunk, { x: 0.2, y: 2.5, rz: -0.02 });
  for (let i = 0; i < 9; i++) {
    const c = i % 2 ? S.leaf : S.leafDark;
    k.group({ x: 0.24, y: 4.6, ry: (i / 9) * 6.283 }, () => k.faces([[[0, 0, -0.1], [0, 0.35, 1.2], [0.42, 0.1, 1.2]], [[0, 0.35, 1.2], [0, -0.5, 2.8], [0.42, 0.1, 1.2]], [[0, 0, -0.1], [-0.42, 0.1, 1.2], [0, 0.35, 1.2]], [[0, 0.35, 1.2], [-0.42, 0.1, 1.2], [0, -0.5, 2.8]]], c));
  }
  return k.geometry();
}
export function boulder(variant: number): BufferGeometry {
  const k = new Kit(variant + 40); k.vary = 0.1;
  for (let i = 0; i < 3; i++) k.ball(0.7 + k.random() * 0.7, S.boulder, { x: (k.random() - 0.5) * 2, y: 0.25, z: (k.random() - 0.5) * 2, ry: i }, 0.75, 3, 0.16);
  return k.geometry();
}
export function reeds(): BufferGeometry {
  const k = new Kit(21);
  for (let i = 0; i < 9; i++) k.drum(0.07, 0, 1 + k.random() * 0.9, 3, i % 2 ? S.leaf : S.leafLight, { x: (k.random() - 0.5) * 1.6, z: (k.random() - 0.5) * 1.6, rz: (k.random() - 0.5) * 0.5, rx: (k.random() - 0.5) * 0.5 });
  return k.geometry();
}
