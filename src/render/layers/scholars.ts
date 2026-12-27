/** Scholars at work in buried rooms, the lamps they read by, and the ladders they came down. Seen only in the cut. */
import * as THREE from 'three';
import type { Town, World } from '../../sim/types.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { landMaterial, landUniforms } from '../materials.ts';
import { worker, type LoadKind } from '../models/figures.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';
import { cutReached, roomHeight, roomPosition, ROOM } from './cutaway.ts';

const SIZE = 1.36;
export interface Ladder { x: number; low: number; high: number }

/** The way down to a room: one ladder in the soil beside the rooms of each layer above it, and the last one up to the grass. */
export function waysDown(t: Town, top: (x: number) => number): Ladder[] {
  const out: Ladder[] = [], n = t.layers.length;
  // They climb onto a wagon, and need no ladder.
  if (t.wagons) return out;
  const gaps = (layer: number): number[] => { const many = Math.max(1, t.layers[layer].buried.length), p = t.layers[layer].buried.map((_, s) => roomPosition(t, layer, s).x), step = many > 1 ? p[1] - p[0] : 14.2; return many ? [p[0] - step / 2, ...p.map(x => x + step / 2)] : [t.x]; };
  for (const s of t.studies) {
    let x = roomPosition(t, s.layer, s.slot).x + 5;
    for (let i = s.layer; i < n; i++) {
      x = gaps(i).reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
      const low = roomPosition(t, i, 0).y - 0.3, high = i + 1 < n ? roomPosition(t, i + 1, 0).y : top(x) + 1;
      if (!out.some(l => Math.abs(l.x - x) < 0.5 && Math.abs(l.low - low) < 0.5)) out.push({ x, low, high });
    }
  }
  return out;
}

export class ScholarLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly people: Record<'pick' | 'hoe' | 'none', Pool>;
  private readonly lamps: Pool;
  private readonly halos: THREE.InstancedMesh;
  private readonly wood = landMaterial({ alwaysClear: true, uncut: true });
  private ladders: THREE.Mesh | null = null;
  private ways: Ladder[] = [];
  private key = '';

  constructor() {
    const posed = { posed: true, alwaysClear: true, uncut: true }, mat = landMaterial(posed), k = new Kit(3);
    this.people = Object.fromEntries((['pick', 'hoe', 'none'] as LoadKind[]).map(l => [l, new Pool(this.root, worker(l), mat, 16, false, posed)])) as Record<'pick' | 'hoe' | 'none', Pool>;
    k.vary = 0; k.box(0.04, 0.7, 0.04, S.ember, { y: 0.2 }).ball(0.24, S.glow, {}, 1, 6);
    this.lamps = new Pool(this.root, k.geometry(), this.wood, 16, false);
    this.halos = new THREE.InstancedMesh(halo(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 48);
    this.halos.frustumCulled = false; this.halos.renderOrder = 7; this.root.add(this.halos);
    this.root.visible = false;
  }

  update(view: View): void {
    const { world, time } = view, t = view.cutTown === null ? undefined : world.towns.find(t => t.id === view.cutTown);
    this.root.visible = t !== undefined && t.studies.length > 0 && cutReached(t);
    if (!t || !this.root.visible) return;
    const z = landUniforms.uCut.value, cloth = TEAMS[t.owner].cloth, key = `${t.id}|${t.studies.map(s => `${s.layer}.${s.slot}`).join()}|${t.layers.map(l => l.buried.length).join()}|${z.toFixed(1)}|${world.map.version}`;
    if (key !== this.key) this.dig(world, t, z, key);
    if (this.ladders) this.ladders.position.set(0, 0, z + 0.3);
    for (const p of Object.values(this.people)) p.begin();
    this.lamps.begin();
    let lit = 0;
    for (const s of t.studies) {
      const p = roomPosition(t, s.layer, s.slot), k = roomHeight(t, s.layer) / ROOM.high, seed = s.layer * 3 + s.slot;
      // One digs a little, the other holds still and reads. Now and then they turn to each other.
      const talk = Math.sin(time * 0.35 + seed * 2) > 0.75, beat = Math.max(0, Math.sin(time * 2.4 + seed));
      this.people[seed % 2 ? 'hoe' : 'pick'].add(p.x + 1.1 * k, p.y + 0.05, z - 0.55 * k, talk ? 1.2 : -0.5, SIZE * k, cloth, 0.05).pose(0, talk ? 0 : beat * 0.55);
      this.people.none.add(p.x + 2.9 * k, p.y + 0.05, z - 0.45 * k, talk ? -1.2 : 0.35 + Math.sin(time * 0.5 + seed) * 0.2, SIZE * k, cloth, 0.08).pose(0, 0);
      const lx = p.x - 0.7 * k, ly = p.y + 2.5 * k, glow = 1 + Math.sin(time * 7 + seed * 5) * 0.03 + Math.sin(time * 11.3 + seed) * 0.02;
      this.lamps.add(lx, ly, z - 0.5 * k, 0, k);
      m.makeScale(4 * k * glow, 3.2 * k * glow, 1).setPosition(lx, ly, z + 0.12); this.halos.setMatrixAt(lit++, m);
    }
    // Someone is always on the way up or down.
    this.ways.forEach((w, i) => {
      const long = Math.max(1, w.high - w.low - 1), trip = (time * 1.1 + i * 7.7) % (long * 2 + 14);
      if (trip > long * 2) return;
      this.people.none.add(w.x, w.low + (trip < long ? trip : long * 2 - trip), z + 0.75, Math.PI, SIZE, cloth, 0.06).pose(Math.sin(time * 5) * 0.4, 0);
    });
    for (const p of Object.values(this.people)) p.end();
    this.lamps.end(); this.halos.count = lit; this.halos.instanceMatrix.needsUpdate = true;
  }

  private dig(world: World, t: Town, z: number, key: string): void {
    this.key = key;
    if (this.ladders) { this.root.remove(this.ladders); this.ladders.geometry.dispose(); }
    this.ways = waysDown(t, x => groundAt(world.map, x, z));
    const k = new Kit(9);
    for (const { x, low, high } of this.ways) k.group({ x, y: low }, () => {
      const h = high - low;
      for (const s of [-0.62, 0.62]) k.box(0.2, h, 0.2, S.scaffold, { x: s });
      for (let y = 0.5; y < h - 0.2; y += 0.72) k.box(1.4, 0.16, 0.16, S.scaffold, { y });
    });
    this.ladders = new THREE.Mesh(k.geometry(), this.wood);
    this.root.add(this.ladders);
  }
}
const m = new THREE.Matrix4();

/** A round patch of lamplight that fades outwards. */
function halo(): THREE.BufferGeometry {
  const pos = [0, 0, 0], col = [1, 0.78, 0.42, 0.5], index: number[] = [], n = 28, rings = [[0.35, 0.2], [1, 0]];
  for (const [r, a] of rings) for (let i = 0; i < n; i++) { pos.push(Math.sin((i / n) * Math.PI * 2) * r, Math.cos((i / n) * Math.PI * 2) * r, 0); col.push(1, 0.7, 0.36, a); }
  for (let i = 0; i < n; i++) { const a = 1 + i, b = 1 + ((i + 1) % n); index.push(0, b, a, a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
  return g;
}
