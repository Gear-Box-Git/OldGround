/** Towns, each one model that is drawn again when the town changes, and a plainer one for a distance. */
import * as THREE from 'three';
import type { Town } from '../../sim/index.ts';
import { smoothstep } from '../../sim/core/dmath.ts';
import { sharesSight } from '../../sim/geometry.ts';
import { knowsTown, seesTown, sightAt } from '../../sim/view.ts';
import { groundAt, moundsOf, restAt, risen } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { styleOf, townKey, townModel } from '../models/town.ts';
import { TEAMS } from '../palette.ts';
import type { Layer, View } from '../view.ts';

interface Shown { key: string; /** How many people the homes were drawn for. */ people: number; /** Fine, then plain. */ meshes: [THREE.Mesh | null, THREE.Mesh | null]; /** The town of the last age while the earth closes over it. */ old: THREE.Mesh | null }
/** The camera is this far away when towns lose their small parts. The gap between the two stops flicker. */
const PLAIN_FROM = 270, FINE_UNDER = 245;
/** How far a town sinks into the rising earth, and how deep a new one starts: enough to hide its tallest hall. */
const depth = (t: Town): number => Math.max(12, (styleOf(t.folk, t.age).tall ?? 12) + 1);

export class TownLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly shown = new Map<number, Shown>();
  private readonly materials = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.14, whole: true }));
  private plain = false;

  update(view: View): void {
    const { world, me } = view;
    this.plain = view.zoom > (this.plain ? FINE_UNDER : PLAIN_FROM);
    const which = this.plain ? 1 : 0;
    let drew = false;
    for (const [id, s] of this.shown) if (!world.towns.some(t => t.id === id)) { this.drop(s); this.forget(s); this.shown.delete(id); }
    for (const t of world.towns) {
      let s = this.shown.get(t.id);
      // Wagons on the road are drawn in trek.ts. Whoever has not seen them leave still sees the ring where it was.
      const mesh = s && (s.meshes[0] ?? s.meshes[1]), rolls = (t.trek?.at ?? -1) >= 0, gone = mesh && t.wagons && Math.hypot(mesh.position.x - t.x, mesh.position.z - t.z) > 1 && sightAt(world, me, mesh.position.x, mesh.position.z) === 2;
      if (s && (gone || (rolls && knowsTown(world, me, t) && (sharesSight(world, t.owner, me) || seesTown(world, me, t))))) { this.drop(s); this.forget(s); this.shown.delete(t.id); s = undefined; }
      if (rolls || !knowsTown(world, me, t)) continue;
      // A rival's town out of sight stays as we last saw it.
      const news = !s || sharesSight(world, t.owner, me) || seesTown(world, me, t), // Homes come and go only when the number of people has really changed, not with every company called up and sent home.
        people = s && Math.abs(s.people - t.people) < 9 ? s.people : t.people, key = news ? `${townKey(world, t, people)}|${moundsOf(world.map).find(m => m.id === t.id)?.layers}` : s!.key;
      // When the ground starts to rise, the town that stood there becomes the old one, even if its successor has to wait for its turn to be made.
      const mound = moundsOf(world.map).find(m => m.id === t.id), up = risen(world.map, t.id), lifts = mound?.lifts === true && up < 1;
      const last = s && (s.meshes[0] ?? s.meshes[1]);
      if (s && last && !s.old && s.key !== key && !lifts && up < 0.3) { s.old = last; last.visible = true; s.meshes[s.meshes.indexOf(last) as 0 | 1] = null; this.drop(s); }
      const stale = !s || s.key !== key || !s.meshes[which];
      // One town a frame is plenty, so a busy moment never stutters.
      if (stale && !drew && (news || !s?.meshes[1 - which])) {
        drew = true;
        const mesh = this.model(view, t, people);
        if (!s) this.shown.set(t.id, s = { key, people, meshes: [null, null], old: null });
        this.drop(s); s.key = key; s.people = people;
        s.meshes[which] = mesh;
      }
      if (s) this.bury(s, lifts ? 1 : up);
      if (s && lifts) for (const m of s.meshes) if (m) m.position.y = Math.min(m.userData.rest, groundAt(world.map, t.x, t.z));
      if (s) for (const i of [0, 1]) if (s.meshes[i]) s.meshes[i]!.visible = i === which || !s.meshes[which];
    }
  }

  /** The burying: the old town goes down into the rising earth, then the new one comes up through it. */
  private bury(s: Shown, up: number): void {
    const under = up < 1 ? 1 - smoothstep(0.35, 1, up) : 0;
    for (const m of s.meshes) if (m) m.position.y = m.userData.rest - Math.max(17, m.userData.deep) * under;
    if (!s.old) return;
    if (up >= 0.8) this.forget(s); else s.old.position.y = s.old.userData.rest - s.old.userData.deep * smoothstep(0.05, 0.75, up);
  }

  private model(view: View, t: Town, people: number): THREE.Mesh {
    const mesh = new THREE.Mesh(townModel(view.world, t, !this.plain, people), this.materials[t.owner]);
    const y = restAt(view.world.map, t.x, t.z);
    mesh.position.set(t.x, y, t.z); mesh.userData.rest = y; mesh.userData.deep = depth(t);
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  private drop(s: Shown): void { for (const m of s.meshes) if (m) { this.root.remove(m); m.geometry.dispose(); } s.meshes = [null, null]; }
  private forget(s: Shown): void { if (s.old) { this.root.remove(s.old); s.old.geometry.dispose(); s.old = null; } }
  dispose(): void { for (const s of this.shown.values()) { this.drop(s); this.forget(s); } }
}
