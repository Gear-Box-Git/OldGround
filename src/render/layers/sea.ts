/** The trade by water: a pier for each dock, the ships that call there, and buoys along the sea roads. */
import * as THREE from 'three';
import { alongLine } from '../../sim/geometry.ts';
import type { Town, World } from '../../sim/index.ts';
import { canSee, knowsTown, sightAt } from '../../sim/view.ts';
import { afloat, isFord, piersOf, sails, type Quay } from '../../sim/water.ts';
import { landMaterial } from '../materials.ts';
import { Kit } from '../kit.ts';
import { quay, TRADERS } from '../models/harbour.ts';
import { buoy, pier, trader } from '../models/sea.ts';
import { TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import { Glide, type Layer, type View } from '../view.ts';

const p = { x: 0, z: 0 }, ahead = { x: 0, z: 0 }, behind = { x: 0, z: 0 };
/** Metres a pier goes out beyond the place where ships stop. */
const OUT = 7;

/** The straight way for a pier: from the last dry step before the water. */
function footOf(world: World, q: Quay): { x: number; z: number; length: number } {
  let back = 0;
  while (back < 24 && sails(world.map, q.x - q.dx * back, q.z - q.dz * back)) back += 1;
  return { x: q.x - q.dx * (back + 3), z: q.z - q.dz * (back + 3), length: back + 3 + OUT };
}

/** The piers of the last two ages, with cranes. Its bank is where the water begins. */
function stone(long: number, boxes: boolean, v: number): THREE.BufferGeometry { const k = new Kit(77 + v); k.group({ z: 2 }, () => quay(k, long - 2, boxes, v)); return k.geometry(); }

export class SeaLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly ships: Record<'trader' | 'steamer' | 'freighter', Pool>;
  private readonly buoys: Pool;
  private readonly cloths = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.14 }));
  private readonly piers = new Map<number, { key: string; meshes: THREE.Mesh[] }>();

  private readonly glide = new Glide();

  constructor() { const hulls = landMaterial(), fleet = (g: THREE.BufferGeometry): Pool => new Pool(this.root, g, hulls, 12); this.ships = { trader: fleet(trader()), steamer: fleet(TRADERS.steamer()), freighter: fleet(TRADERS.freighter()) }; this.buoys = new Pool(this.root, buoy(), landMaterial(), 32); }

  update(view: View): void {
    const { world, me, time } = view, level = world.map.waterLevel;
    for (const [id, had] of this.piers) if (!world.towns.some(t => t.id === id)) { this.clear(had.meshes); this.piers.delete(id); }
    for (const t of world.towns) if (knowsTown(world, me, t)) this.shore(world, t, me);

    for (const p of Object.values(this.ships)) { p.begin(); p.lod(view.zoom > 260); }
    this.buoys.begin();
    this.glide.keep(id => world.carts.some(c => c.id === id));
    for (const c of world.carts) {
      if (!canSee(world, me, c) || !afloat(world, c)) continue;
      const lane = isFord(world.map, c.x, c.z) ? 0 : 2.6;
      const at = this.glide.at(view, c.id, c.at);
      alongLine(c.line, at, p); alongLine(c.line, at + 5, ahead); alongLine(c.line, Math.max(0, at - 4), behind);
      const turn = Math.atan2(ahead.x - behind.x, ahead.z - behind.z) || 0;
      const age = world.towns.find(t => t.id === c.toId)?.age ?? 0;
      this.ships[age < 4 ? 'trader' : age < 6 ? 'steamer' : 'freighter'].add(p.x + Math.cos(turn) * lane, level + Math.sin(time * 1.2 + c.id) * 0.1, p.z - Math.sin(turn) * lane, turn, 1, TEAMS[c.owner].cloth, Math.sin(time * 1.1 + c.id) * 0.02, Math.sin(time * 0.8 + c.id * 2) * 0.035);
    }
    for (const r of world.roads) if (r.way === 'sea') for (let d = 22; d < r.length - 14; d += 26) {
      alongLine(r.line, d, p);
      if (r.owner === me || sightAt(world, me, p.x, p.z) > 0) this.buoys.add(p.x, level + Math.sin(time * 1.6 + d) * 0.12, p.z, time * 0.1 + d, view.selected.has(r.id) ? 2.1 : 1.25, TEAMS[r.owner].cloth, Math.sin(time * 1.3 + d) * 0.09, Math.cos(time * 1.1 + d) * 0.09);
    }
    for (const p of Object.values(this.ships)) p.end();
    this.buoys.end();
  }

  /** A pier out of sight stays as we last saw it. */
  private shore(world: World, t: Town, me: number): void {
    const had = this.piers.get(t.id), quays = piersOf(world.map, t), key = `${t.owner}|${Math.max(4, t.age)}|${quays.map(q => `${q.x},${q.z}`).join(';')}`;
    if (had?.key === key || (had && t.owner !== me && sightAt(world, me, t.x, t.z) < 2)) return;
    if (had) this.clear(had.meshes);
    const meshes = quays.map((q, i) => {
      const f = footOf(world, q), mesh = new THREE.Mesh(t.age > 4 ? stone(f.length, t.age > 5, i) : pier(f.length, t.id * 7 + i), this.cloths[t.owner % this.cloths.length]);
      mesh.position.set(f.x, world.map.waterLevel, f.z); mesh.rotation.y = Math.atan2(q.dx, q.dz); mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    });
    this.piers.set(t.id, { key, meshes });
  }
  private clear(meshes: THREE.Mesh[]): void { for (const m of meshes) { this.root.remove(m); m.geometry.dispose(); } }
}
