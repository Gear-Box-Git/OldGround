/** Flat strips laid over the ground: roads, borders, rings and arrows. */
import * as THREE from 'three';
import type { MapState } from '../sim/types.ts';
import { groundAt } from './ground.ts';
import { landUniforms } from './materials.ts';

/** Splits a line into pieces of about `step` metres, and rounds its corners. */
export function resample(line: readonly number[], step: number, closed = false): number[] {
  let pts = [...line];
  for (let pass = 0; pass < 2; pass++) {
    const out: number[] = closed ? [] : [pts[0], pts[1]], n = pts.length / 2;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1];
      out.push(ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25, ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75);
    }
    if (!closed) out.push(pts[pts.length - 2], pts[pts.length - 1]);
    pts = out;
  }
  if (closed) pts.push(pts[0], pts[1]);
  const out: number[] = [pts[0], pts[1]];
  // Measured from the last point kept, not from the last one passed, or a curve of many short steps would become one straight cut.
  for (let i = 2, x = pts[0], z = pts[1]; i + 1 < pts.length; i += 2) {
    const dx = pts[i] - x, dz = pts[i + 1] - z, d = Math.hypot(dx, dz), n = Math.max(1, Math.round(d / step));
    if (d < step * 0.3 && i + 3 < pts.length) continue;
    for (let k = 1; k <= n; k++) out.push(x + (dx * k) / n, z + (dz * k) / n);
    x = pts[i]; z = pts[i + 1];
  }
  return out;
}

/** Strips along lines. `across` gives [offset, r, g, b, alpha] for each point across the strip, left to right. */
export function ribbon(map: MapState, lines: readonly (readonly number[])[], across: readonly (readonly [number, number, number, number, number])[], lift: number, minY = -Infinity): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], index: number[] = [], w = across.length;
  for (const l of lines) for (let i = 0, n = l.length / 2; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = l[b * 2] - l[a * 2], dz = l[b * 2 + 1] - l[a * 2 + 1], d = Math.hypot(dx, dz) || 1;
    for (const [o, r, g, bl, al] of across) {
      const x = l[i * 2] - (dz / d) * o, z = l[i * 2 + 1] + (dx / d) * o;
      pos.push(x, Math.max(minY, groundAt(map, x, z)) + lift, z); col.push(r, g, bl, al);
    }
    if (i > 0) for (let k = 0; k + 1 < w; k++) { const p = pos.length / 3 - w + k, q = p - w; index.push(q, q + 1, p, p, q + 1, p + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return g;
}

/** Unlit, drawn over the ground, and sliced away with it. */
export function ribbonMaterial(offset = -2): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 4 });
  m.onBeforeCompile = s => {
    s.uniforms.uCut = landUniforms.uCut;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSouth;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 southAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        southAt = instanceMatrix * southAt;
      #endif
      vSouth = (modelMatrix * southAt).z;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSouth;\nuniform float uCut;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vSouth > uCut) discard;');
  };
  return m;
}
