/** The trade by water: a pier for each dock, the ships that call there, and buoys along the sea roads. */
import * as THREE from 'three';
import { alongLine } from '../../sim/geometry.ts';
import type { Town, World } from '../../sim/index.ts';
import { canSee, knowsTown, sightAt } from '../../sim/view.ts';
import { afloat, isFord, piersOf, sails, type Quay } from '../../sim/water.ts';
import { landMaterial } from '../materials.ts';
import { buoy, pier, trader } from '../models/sea.ts';
import { TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

const p = { x: 0, z: 0 }, ahead = { x: 0, z: 0 }, behind = { x: 0, z: 0 };
/** Metres a pier goes out beyond the place where ships stop. */
const OUT = 7;

/** The straight way for a pier: from the last dry step before the water. */
function footOf(world: World, q: Quay): { x: number; z: number; length: number } {
  let back = 0;
  while (back < 24 && sails(world.map, q.x - q.dx * back, q.z - q.dz * back)) back += 1;
  return { x: q.x - q.dx * (back + 3), z: q.z - q.dz * (back + 3), length: back + 3 + OUT };
}

export class SeaLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly ships: Pool;
  private readonly buoys: Pool;
  private readonly cloths = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.14 }));
  private readonly piers = new Map<number, { key: string; meshes: THREE.Mesh[] }>();

  constructor() { this.ships = new Pool(this.root, trader(), landMaterial(), 16); this.buoys = new Pool(this.root, buoy(), landMaterial(), 32); }

  update(view: View): void {
    const { world, me, time } = view, level = world.map.waterLevel;
    for (const [id, had] of this.piers) if (!world.towns.some(t => t.id === id)) { this.clear(had.meshes); this.piers.delete(id); }
    for (const t of world.towns) if (knowsTown(world, me, t)) this.shore(world, t, me);

    this.ships.begin(); this.buoys.begin();
    for (const c of world.carts) {
      if (!canSee(world, me, c) || !afloat(world, c)) continue;
      const lane = isFord(world.map, c.x, c.z) ? 0 : 2.6;
      alongLine(c.line, c.at + view.blend * 0.7, p); alongLine(c.line, c.at + 5, ahead); alongLine(c.line, Math.max(0, c.at - 4), behind);
      const turn = Math.atan2(ahead.x - behind.x, ahead.z - behind.z) || 0;
      this.ships.add(p.x + Math.cos(turn) * lane, level + Math.sin(time * 1.2 + c.id) * 0.1, p.z - Math.sin(turn) * lane, turn, 1, TEAMS[c.owner].cloth, Math.sin(time * 1.1 + c.id) * 0.02, Math.sin(time * 0.8 + c.id * 2) * 0.035);
    }
    for (const r of world.roads) if (r.way === 'sea') for (let d = 22; d < r.length - 14; d += 26) {
      alongLine(r.line, d, p);
      if (r.owner === me || sightAt(world, me, p.x, p.z) > 0) this.buoys.add(p.x, level + Math.sin(time * 1.6 + d) * 0.12, p.z, time * 0.1 + d, 1.25, TEAMS[r.owner].cloth, Math.sin(time * 1.3 + d) * 0.09, Math.cos(time * 1.1 + d) * 0.09);
    }
    this.ships.end(); this.buoys.end();
  }

  /** A pier out of sight stays as we last saw it. */
  private shore(world: World, t: Town, me: number): void {
    const had = this.piers.get(t.id), quays = piersOf(world.map, t), key = `${t.owner}|${quays.map(q => `${q.x},${q.z}`).join(';')}`;
    if (had?.key === key || (had && t.owner !== me && sightAt(world, me, t.x, t.z) < 2)) return;
    if (had) this.clear(had.meshes);
    const meshes = quays.map((q, i) => {
      const f = footOf(world, q), mesh = new THREE.Mesh(pier(f.length, t.id * 7 + i), this.cloths[t.owner % this.cloths.length]);
      mesh.position.set(f.x, world.map.waterLevel, f.z); mesh.rotation.y = Math.atan2(q.dx, q.dz); mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    });
    this.piers.set(t.id, { key, meshes });
  }
  private clear(meshes: THREE.Mesh[]): void { for (const m of meshes) { this.root.remove(m); m.geometry.dispose(); } }
}
