/** Thin white lines that hang in the air behind aircraft and fade. Each is a flat ribbon through the places a wing tip has been. */
import * as THREE from 'three';

const POINTS = 18, MOST = 64;
interface Trail { x: Float32Array; age: Float32Array; n: number; used: boolean; life: number; wide: number }

export class Trails {
  readonly mesh: THREE.Mesh;
  private readonly pos = new THREE.BufferAttribute(new Float32Array(MOST * POINTS * 6), 3);
  private readonly col = new THREE.BufferAttribute(new Float32Array(MOST * POINTS * 8), 4);
  private readonly trails = new Map<string, Trail>();

  constructor() {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    for (let t = 0; t < MOST; t++) for (let i = 0; i + 1 < POINTS; i++) { const a = (t * POINTS + i) * 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    this.pos.setUsage(THREE.DynamicDrawUsage); this.col.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('color', this.col); g.setIndex(index); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }

  /** The wing tip `key` is here now. A jump starts a new line. */
  add(key: string, x: number, y: number, z: number, life: number, wide: number): void {
    let t = this.trails.get(key);
    if (!t) { if (this.trails.size >= MOST) return; this.trails.set(key, t = { x: new Float32Array(POINTS * 3), age: new Float32Array(POINTS), n: 0, used: true, life, wide }); }
    t.used = true;
    const d = t.n ? Math.hypot(x - t.x[0], z - t.x[2]) : Infinity;
    if (t.n && d > 25) t.n = 0;
    // The first point follows the wing. It is left behind once the wing is a little further on.
    if (t.n < 2 || Math.hypot(x - t.x[3], z - t.x[5]) > 2.6) { t.x.copyWithin(3, 0, (POINTS - 1) * 3); t.age.copyWithin(1, 0, POINTS - 1); t.n = Math.min(POINTS, t.n + 1); }
    t.x[0] = x; t.x[1] = y; t.x[2] = z; t.age[0] = 0;
  }

  update(dt: number): void {
    let k = 0;
    const p = this.pos.array as Float32Array, c = this.col.array as Float32Array;
    for (const [key, t] of this.trails) {
      for (let i = t.used ? 1 : 0; i < t.n; i++) t.age[i] += dt;
      while (t.n > 0 && t.age[t.n - 1] > t.life) t.n--;
      if (t.n === 0) { this.trails.delete(key); continue; }
      t.used = false;
      for (let i = 0; i < POINTS; i++) {
        const j = Math.min(i, t.n - 1), a = Math.max(0, j - 1) * 3, b = Math.min(t.n - 1, j + 1) * 3, dx = t.x[b] - t.x[a], dz = t.x[b + 2] - t.x[a + 2], l = Math.hypot(dx, dz) || 1, old = Math.min(1, t.age[j] / t.life), half = t.wide * (0.5 + old), o = (k * POINTS + i) * 2;
        for (const s of [0, 1]) { const q = (o + s) * 3, w = s ? half : -half; p[q] = t.x[j * 3] - (dz / l) * w; p[q + 1] = t.x[j * 3 + 1]; p[q + 2] = t.x[j * 3 + 2] + (dx / l) * w; const r = (o + s) * 4; c[r] = c[r + 1] = c[r + 2] = 1; c[r + 3] = 0.6 * (1 - old) * (i >= t.n ? 0 : 1); }
      }
      k++;
    }
    this.mesh.geometry.setDrawRange(0, k * (POINTS - 1) * 6);
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
