/** Towns, each one model that is drawn again when the town changes. */
import * as THREE from 'three';
import type { Town } from '../../sim/index.ts';
import { knowsTown } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { townKey, townModel } from '../models/town.ts';
import { TEAMS } from '../palette.ts';
import type { Layer, View } from '../view.ts';

export class TownLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly shown = new Map<number, { key: string; mesh: THREE.Mesh }>();
  private readonly materials = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.16 }));

  update(view: View): void {
    // A stripped town is gone.
    for (const [id, had] of this.shown) if (!view.world.towns.some(t => t.id === id)) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); this.shown.delete(id); }
    for (const t of view.world.towns) {
      const key = townKey(t), had = this.shown.get(t.id);
      if (!knowsTown(view.world, view.me, t)) continue;
      if (had?.key === key) continue;
      // One town a frame is plenty, so a busy moment never stutters.
      this.draw(view, t, key);
      break;
    }
  }

  private draw(view: View, t: Town, key: string): void {
    const had = this.shown.get(t.id);
    if (had) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); }
    const mesh = new THREE.Mesh(townModel(view.world, t), this.materials[t.owner]);
    mesh.position.set(t.x, groundAt(view.world.map, t.x, t.z), t.z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    this.shown.set(t.id, { key, mesh });
  }
}
