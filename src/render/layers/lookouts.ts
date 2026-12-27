/** Lookouts: going up, standing, and on fire. One out of sight stays as we last saw it. */
import * as THREE from 'three';
import { BALANCE } from '../../sim/data/balance.ts';
import { canSee, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Haze } from '../haze.ts';
import { landMaterial } from '../materials.ts';
import { worker } from '../models/figures.ts';
import { lookoutModel } from '../models/land.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

const PUFFS = 14;

export class LookoutLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly cloths = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.15 }));
  private readonly smoke = new Haze(PUFFS * 24);
  private readonly people: Pool;
  private readonly eye = new Eye();
  private readonly drawn = new Map<number, { mesh: THREE.Mesh; key: string; x: number; z: number }>();

  constructor() {
    const posed = { posed: true };
    this.root.add(this.smoke.mesh);
    this.people = new Pool(this.root, worker('axe'), landMaterial(posed), 16, true, posed);
  }

  update({ world, me, time, camera }: View): void {
    this.smoke.begin(); this.people.begin(); this.eye.look(camera);
    for (const [id, had] of this.drawn) if (!world.lookouts.some(l => l.id === id) && sightAt(world, me, had.x, had.z) === 2) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); this.drawn.delete(id); }
    for (const l of world.lookouts) {
      if (!canSee(world, me, l)) continue;
      const base = groundAt(world.map, l.x, l.z), key = String(Math.floor(l.progress * 4)), had = this.drawn.get(l.id);
      if (had?.key !== key) {
        if (had) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); }
        const mesh = new THREE.Mesh(lookoutModel(l.progress, (x, z) => groundAt(world.map, l.x + x, l.z + z) - base), this.cloths[l.owner % this.cloths.length]);
        mesh.position.set(l.x, base, l.z); mesh.castShadow = mesh.receiveShadow = true;
        this.root.add(mesh); this.drawn.set(l.id, { mesh, key, x: l.x, z: l.z });
      }
      if (!this.eye.sees(l.x, base + 9, l.z, 22)) continue;
      if (l.progress < 1) for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.9, x = l.x + Math.sin(a) * 4, z = l.z + Math.cos(a) * 4;
        this.people.add(x, groundAt(world.map, x, z), z, a + Math.PI, 1.42, TEAMS[l.owner].cloth).pose(0, 0.3 + Math.sin(time * 5 + i * 2) * 0.6);
      }
      const burnt = 1 - l.health / BALANCE.lookout.health;
      if (burnt > 0) for (let i = 0; i < PUFFS; i++) {
        // Flames low down, smoke above them.
        const t = (time * 0.5 + i / PUFFS) % 1, fire = i % 3 === 0, sway = Math.sin(i * 9.1 + time) * 0.9;
        if (fire) this.smoke.add(l.x + sway, base + 3 + (i % 4) * 2 + t * 2.4, l.z + Math.cos(i * 5.3) * 1.2, 0.8 + burnt * 1.1, i % 2 ? S.flame : S.crane, 0.85 * (1 - t), i);
        else this.smoke.add(l.x + sway + t * 5, base + 9 + t * 14, l.z - t * 2, 1.2 + t * 3.6, S.ember, (0.25 + burnt * 0.4) * (1 - t), i);
      }
    }
    this.smoke.end(); this.people.end();
  }
}
