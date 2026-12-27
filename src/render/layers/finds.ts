/** Smoke on the land, and what lies under it. The smoke shows from anywhere, the rest only once somebody has been in sight of it. */
import * as THREE from 'three';
import { knowsFind, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Haze } from '../haze.ts';
import { landMaterial } from '../materials.ts';
import { findModel } from '../models/find.ts';
import { worker } from '../models/figures.ts';
import { STUFF as S } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

/** Puffs in one column, how high it rises in metres, and how long one puff takes. */
const PUFFS = 30, HIGH = 30, RISE = 11;
/** Undyed cloth, for people who belong to nobody yet. */
const PLAIN = 0xcdb892;

export class FindLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mat = landMaterial({ grain: 0.12 });
  /** Room for every column of the largest match. */
  private readonly smoke = new Haze(PUFFS * 40);
  private readonly people: Pool;
  private readonly eye = new Eye();
  private readonly drawn = new Map<number, THREE.Mesh>();

  constructor() {
    const posed = { posed: true };
    this.root.add(this.smoke.mesh);
    this.people = new Pool(this.root, worker('none'), landMaterial(posed), 16, true, posed);
  }

  update(view: View): void {
    const { world, me, time } = view, finds = world.map.finds ?? [];
    this.smoke.begin(); this.people.begin(); this.eye.look(view.camera);
    for (const [id, mesh] of this.drawn) if (!finds.some(f => f.id === id)) { this.root.remove(mesh); mesh.geometry.dispose(); this.drawn.delete(id); }
    for (const f of finds) {
      const base = groundAt(world.map, f.x, f.z);
      if (this.eye.sees(f.x, base + HIGH / 2, f.z, HIGH)) for (let i = 0; i < PUFFS; i++) {
        const t = (time / RISE + i / PUFFS + f.id * 0.37) % 1, sway = Math.sin(time * 0.5 + f.id + t * 3) * t * 1.6 + Math.sin(i * 7.3) * (0.2 + t * 0.9);
        this.smoke.add(f.x + t * t * 8 + sway, base + 0.8 + t * HIGH, f.z - t * 2, 0.8 + t * 3.4, S.smoke, 0.62 * Math.min(1, t * 8, (1 - t) * 1.6), i * 1.7);
      }
      if (!knowsFind(world, me, f)) continue;
      if (!this.drawn.has(f.id)) {
        const mesh = new THREE.Mesh(findModel(f.kind, f.amount, (x, z) => groundAt(world.map, f.x + x, f.z + z) - base), this.mat);
        mesh.position.set(f.x, base, f.z); mesh.castShadow = mesh.receiveShadow = true;
        this.root.add(mesh); this.drawn.set(f.id, mesh);
      }
      if (f.kind !== 'family' || sightAt(world, me, f.x, f.z) < 2) continue;
      for (let i = 0; i < f.amount; i++) {
        // Round the fire, turning now and then to look who is coming.
        const a = (i / f.amount) * 6.28 + f.id, r = 2.3 + (i % 3) * 0.7, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r;
        this.people.add(x, groundAt(world.map, x, z), z, a + Math.PI + Math.sin(time * 0.3 + i * 2) * 0.7, 1.42, PLAIN).pose(0, Math.sin(time * 1.3 + i * 1.9) * 0.18);
      }
    }
    this.smoke.end(); this.people.end();
  }
}
