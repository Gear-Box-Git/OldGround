/** Old walls on the mounds that nobody lives on. The mounds themselves are part of the land: see terrain.ts. */
import * as THREE from 'three';
import type { World } from '../../sim/index.ts';
import { knowsRuin, knowsTown, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { ruinModel } from '../models/land.ts';
import type { Layer, View } from '../view.ts';

export class RuinLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mat = landMaterial({ grain: 0.3 });
  private readonly drawn = new Map<number, { mesh: THREE.Mesh; x: number; z: number }>();

  update({ world, me }: View): void {
    // Out of sight a settled ruin still looks as it did when we last saw it.
    for (const [id, r] of this.drawn) if (!world.ruins.some(o => o.id === id) && (sightAt(world, me, r.x, r.z) === 2 || world.towns.some(t => Math.hypot(t.x - r.x, t.z - r.z) < 30 && knowsTown(world, me, t)))) { this.root.remove(r.mesh); r.mesh.geometry.dispose(); this.drawn.delete(id); }
    for (const r of world.ruins) if (!this.drawn.has(r.id) && knowsRuin(world, me, r)) this.draw(world, r);
  }

  private draw(world: World, r: { id: number; x: number; z: number }): void {
    const base = groundAt(world.map, r.x, r.z), mesh = new THREE.Mesh(ruinModel(r.id, (x, z) => groundAt(world.map, r.x + x, r.z + z) - base), this.mat);
    mesh.position.set(r.x, base, r.z); mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh); this.drawn.set(r.id, { mesh, x: r.x, z: r.z });
  }
}
