/** Worn tracks between towns, their load, and the carts on them. */
import * as THREE from 'three';
import { alongLine } from '../../sim/geometry.ts';
import { roadLoad } from '../../sim/systems/roads.ts';
import { canSee, sightAt } from '../../sim/view.ts';
import { afloat } from '../../sim/water.ts';
import { drawnVersion, groundAt, rising } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { cart } from '../models/figures.ts';
import { TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import { resample, ribbon, ribbonMaterial } from '../ribbon.ts';
import type { Layer, View } from '../view.ts';

const p = { x: 0, z: 0 }, ahead = { x: 0, z: 0 };
const rgb = (h: number): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const DUST = rgb(0xb99a72), FULL = rgb(0xd8321c), CLEAR = rgb(0xa6f2ea);

export class RoadLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly carts: Pool;
  private readonly mat = ribbonMaterial();
  private track: THREE.Mesh | null = null;
  private key = '';

  constructor() { this.carts = new Pool(this.root, cart(), landMaterial({ grain: 0.1 }), 64); }

  update(view: View): void {
    const { world, me } = view;
    const roads = world.roads.filter(r => r.way !== 'sea' && (world.players[r.owner].team === world.players[me].team || sightAt(world, me, r.line[0], r.line[1]) > 0));
    const load = roads.map(r => (r.owner !== me ? 0 : roadLoad(world, r) >= 0.95 ? 2 : view.selected.has(r.id) || view.selected.has(r.a) ? 1 : 0));
    const key = `${world.map.version}.${drawnVersion(world.map)}|${rising(world.map)}|` + roads.map((r, i) => `${r.id}:${r.lanes}:${load[i]}`).join();
    if (key !== this.key) {
      this.key = key;
      if (this.track) { this.root.remove(this.track); this.track.geometry.dispose(); }
      const parts = roads.flatMap((r, i) => {
        const line = [resample(r.line, 2.5)], half = 1.3 + r.lanes * 1.1, d = DUST;
        const strips = [ribbon(world.map, line, [[-half - 0.9, ...d, 0], [-half * 0.6, ...d, 0.75], [half * 0.6, ...d, 0.75], [half + 0.9, ...d, 0]], 0.18, world.map.waterLevel)];
        if (load[i]) { const c = load[i] === 2 ? FULL : CLEAR; for (const s of [-1, 1]) strips.push(ribbon(world.map, line, [[s * (half + 0.4) - 0.3, ...c, 0.95], [s * (half + 0.4) + 0.3, ...c, 0.95]], 0.3, world.map.waterLevel)); }
        return strips;
      });
      this.track = new THREE.Mesh(merge(parts), this.mat);
      this.track.renderOrder = 2;
      this.root.add(this.track);
    }

    this.carts.begin();
    for (const c of world.carts) {
      if (!canSee(world, me, c) || afloat(world, c)) continue;
      alongLine(c.line, c.at + view.blend * 0.6, p); alongLine(c.line, c.at + 2, ahead);
      const lanes = world.roads.find(r => r.id === c.roadId)?.lanes ?? 1, turn = Math.atan2(ahead.x - p.x, ahead.z - p.z) || 0;
      const side = (c.id % lanes - (lanes - 1) / 2) * 2.4, x = p.x + Math.cos(turn) * side, z = p.z - Math.sin(turn) * side;
      const y = Math.max(world.map.waterLevel, groundAt(world.map, x, z)), tilt = groundAt(world.map, x + Math.sin(turn) * 1.5, z + Math.cos(turn) * 1.5) - groundAt(world.map, x - Math.sin(turn) * 1.5, z - Math.cos(turn) * 1.5);
      this.carts.add(x, y + 0.1, z, turn, 1, TEAMS[c.owner].cloth, -Math.atan2(tilt, 3), Math.sin(view.time * 9 + c.id) * 0.015);
    }
    this.carts.end();
  }
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  for (const g of parts) {
    const base = pos.length / 3;
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.color.array) col.push(v);
    for (const v of g.index!.array) index.push(v + base);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
  return g;
}
