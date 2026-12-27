/** Salt pans, amber, wild horses, dye and oil, wherever somebody has been in sight of them. */
import * as THREE from 'three';
import { RARES, type Rare } from '../../sim/types.ts';
import { knowsDeposit } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { rareModel } from '../models/land.ts';
import type { Layer, View } from '../view.ts';

export class RareLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mat = landMaterial({ grain: 0.16 });
  private readonly drawn = new Set<number>();

  update({ world, me }: View): void {
    // They never move or run out, so each is drawn once.
    for (const d of world.map.deposits) {
      if (this.drawn.has(d.id) || !(RARES as readonly string[]).includes(d.good) || !knowsDeposit(world, me, d)) continue;
      const base = groundAt(world.map, d.x, d.z), mesh = new THREE.Mesh(rareModel(d.good as Rare, d.id, (x, z) => groundAt(world.map, d.x + x, d.z + z) - base), this.mat);
      mesh.position.set(d.x, base, d.z); mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh); this.drawn.add(d.id);
    }
  }
}
