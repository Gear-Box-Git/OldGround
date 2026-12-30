/** Bright ground wherever a town may stand, while the player looks for a place. It is fainter along its edges. */
import * as THREE from 'three';
import { groundAt } from '../ground.ts';
import { ribbonMaterial } from '../ribbon.ts';
import type { Area, Layer, View } from '../view.ts';

const TINT = new THREE.Color(0xa6f2ea), ALPHA = 0.42;
/** Each square is laid in this many parts a side, so that it follows the ground. */
const PARTS = 2;

export class SiteLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), ribbonMaterial(-3));
  private shown: Area | null = null;

  constructor() { this.mesh.renderOrder = 2; this.mesh.frustumCulled = false; this.mesh.visible = false; this.root.add(this.mesh); }

  update(view: View): void {
    const area = view.area ?? null;
    this.mesh.visible = area !== null;
    if (area === this.shown) return;
    this.shown = area;
    if (!area) return;
    const { map } = view.world, { n, step, free } = area, m = n * PARTS + 1, s = step / PARTS, at = (i: number, j: number): number => (i < 0 || j < 0 || i >= n || j >= n ? 0 : free[j * n + i]);
    const pos: number[] = [], col: number[] = [], index: number[] = [], seen = new Map<number, number>();
    const corner = (i: number, j: number): number => {
      const key = j * m + i, had = seen.get(key);
      if (had !== undefined) return had;
      // How much of the ground round this corner is free.
      const a = (i - 0.5) / PARTS, b = (i + 0.5) / PARTS, c = (j - 0.5) / PARTS, d = (j + 0.5) / PARTS, f = Math.floor, share = (at(f(a), f(c)) + at(f(b), f(c)) + at(f(a), f(d)) + at(f(b), f(d))) / 4, x = i * s, z = j * s;
      pos.push(x, Math.max(map.waterLevel, groundAt(map, x, z)) + 0.35, z); col.push(TINT.r, TINT.g, TINT.b, share < 1 ? ALPHA * 0.45 * share : ALPHA);
      seen.set(key, pos.length / 3 - 1);
      return pos.length / 3 - 1;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (free[j * n + i]) for (let q = 0; q < PARTS; q++) for (let p = 0; p < PARTS; p++) {
      const x = i * PARTS + p, z = j * PARTS + q, a = corner(x, z), b = corner(x + 1, z), c = corner(x, z + 1), d = corner(x + 1, z + 1);
      index.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
}
