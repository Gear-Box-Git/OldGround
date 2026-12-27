/** Signs on the ground: where an order leads, which way it faces, where a town would stand, which town is picked. */
import * as THREE from 'three';
import { moundFoot, stepsOf } from '../../sim/geometry.ts';
import { groundAt } from '../ground.ts';
import { ribbon, ribbonMaterial } from '../ribbon.ts';
import { merge } from './roads.ts';
import type { Layer, Mark, View } from '../view.ts';

const COLOURS: Record<Mark['kind'], number> = { go: 0xc9fff8, attack: 0xff6a4a, good: 0xa6f2ea, bad: 0xe2472c, order: 0xc9fff8, plot: 0xffe2a8 };

export class MarkLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mesh: THREE.Mesh;

  constructor() {
    const m = ribbonMaterial(-8);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.renderOrder = 5; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.root.add(this.mesh);
  }

  update(view: View): void {
    const { map } = view.world, parts: THREE.BufferGeometry[] = [], c = new THREE.Color();
    const ring = (x: number, z: number, r: number, wide: number, colour: number, alpha: number): void => {
      const line: number[] = [], n = Math.max(20, Math.round(r * 2));
      for (let i = 0; i <= n; i++) line.push(x + Math.sin((i / n) * Math.PI * 2) * r, z + Math.cos((i / n) * Math.PI * 2) * r);
      c.setHex(colour);
      parts.push(ribbon(map, [line], [[-wide, c.r, c.g, c.b, alpha], [wide, c.r, c.g, c.b, alpha]], 0.4, map.waterLevel));
    };
    for (const m of view.marks) {
      const fade = m.kind === 'go' || m.kind === 'attack' ? Math.max(0, 1 - m.age / 1.4) : m.kind === 'order' ? 0.45 : 0.9;
      ring(m.x, m.z, m.size * (1 - (1 - fade) * 0.35), 0.35, COLOURS[m.kind], fade);
      if (m.from) {
        const dx = m.x - m.from.x, dz = m.z - m.from.z, l = Math.hypot(dx, dz), n = Math.ceil(l / 6), line: number[] = [];
        // From the edge of one ring to the edge of the next.
        if (l > m.size * 2 + 4) for (let i = 0; i <= n; i++) { const d = m.size + ((l - m.size * 2) * i) / n; line.push(m.from.x + (dx / l) * d, m.from.z + (dz / l) * d); }
        c.setHex(COLOURS[m.kind]);
        if (line.length) parts.push(ribbon(map, [line], [[-0.3, c.r, c.g, c.b, 0.35], [0.3, c.r, c.g, c.b, 0.35]], 0.4, map.waterLevel));
      }
      if (!m.fx && !m.fz) continue;
      c.setHex(COLOURS[m.kind]);
      const g = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [];
      // A shaft and a head, pointing the way the line will face.
      for (const [f, r] of [[4, -0.6], [4, 0.6], [11, 0.6], [11, -0.6], [11, -2], [11, 2], [15, 0]]) {
        const x = m.x + m.fx * f - m.fz * r, z = m.z + m.fz * f + m.fx * r;
        pos.push(x, Math.max(map.waterLevel, groundAt(map, x, z)) + 0.5, z); col.push(c.r, c.g, c.b, fade);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6]);
      parts.push(g);
    }
    if (view.cutTown === null) for (const t of view.world.towns) if (view.selected.has(t.id)) ring(t.x, t.z, moundFoot(stepsOf(t)) + 1.5, 0.35, 0xc9fff8, 0.9);
    this.mesh.visible = parts.length > 0;
    if (parts.length) { this.mesh.geometry.dispose(); this.mesh.geometry = merge(parts); }
  }
}
