/** Towns, each one model that is drawn again when the town changes, and a plainer one for a distance. */
import * as THREE from 'three';
import type { Town } from '../../sim/index.ts';
import { sharesSight } from '../../sim/geometry.ts';
import { knowsTown, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { townKey, townModel } from '../models/town.ts';
import { TEAMS } from '../palette.ts';
import type { Layer, View } from '../view.ts';

interface Shown { key: string; /** How many people the homes were drawn for. */ people: number; /** Fine, then plain. */ meshes: [THREE.Mesh | null, THREE.Mesh | null] }
/** The camera is this far away when towns lose their small parts. The gap between the two stops flicker. */
const PLAIN_FROM = 270, FINE_UNDER = 245;

export class TownLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly shown = new Map<number, Shown>();
  private readonly materials = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.14 }));
  private plain = false;

  update(view: View): void {
    const { world, me } = view;
    this.plain = view.zoom > (this.plain ? FINE_UNDER : PLAIN_FROM);
    const which = this.plain ? 1 : 0;
    let drew = false;
    for (const [id, s] of this.shown) if (!world.towns.some(t => t.id === id)) { this.drop(s); this.shown.delete(id); }
    for (const t of world.towns) {
      let s = this.shown.get(t.id);
      if (!knowsTown(world, me, t)) continue;
      // A rival's town out of sight stays as we last saw it.
      const news = !s || sharesSight(world, t.owner, me) || sightAt(world, me, t.x, t.z) === 2, // Homes come and go only when the number of people has really changed, not with every company called up and sent home.
        people = s && Math.abs(s.people - t.people) < 9 ? s.people : t.people, key = news ? townKey(world, t, people) : s!.key;
      const stale = !s || s.key !== key || !s.meshes[which];
      // One town a frame is plenty, so a busy moment never stutters.
      if (stale && !drew && (news || !s?.meshes[1 - which])) {
        drew = true;
        const mesh = this.model(view, t, people);
        if (!s) this.shown.set(t.id, s = { key, people, meshes: [null, null] });
        this.drop(s); s.key = key; s.people = people;
        s.meshes[which] = mesh;
      }
      if (s) for (const i of [0, 1]) if (s.meshes[i]) s.meshes[i]!.visible = i === which || !s.meshes[which];
    }
  }

  private model(view: View, t: Town, people: number): THREE.Mesh {
    const mesh = new THREE.Mesh(townModel(view.world, t, !this.plain, people), this.materials[t.owner]);
    mesh.position.set(t.x, groundAt(view.world.map, t.x, t.z), t.z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  private drop(s: Shown): void { for (const m of s.meshes) if (m) { this.root.remove(m); m.geometry.dispose(); } s.meshes = [null, null]; }
  dispose(): void { for (const s of this.shown.values()) this.drop(s); }
}
