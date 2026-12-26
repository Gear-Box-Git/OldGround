/** Companies as soldiers. The simulation moves the company; here each man keeps his place in it. */
import * as THREE from 'three';
import { cellOf, heightAt } from '../../sim/geometry.ts';
import { Ground, UNIT_KINDS, type UnitKind } from '../../sim/types.ts';
import type { Company } from '../../sim/index.ts';
import { canSee } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { banner, ram, soldier } from '../models/figures.ts';
import { TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import { ribbonMaterial } from '../ribbon.ts';
import type { Layer, View } from '../view.ts';

interface Shown { x: number; z: number; fx: number; fz: number; tick: number; px: number; pz: number; men: Float32Array }
const GAP: Record<UnitKind, [number, number]> = { spears: [1.15, 1.35], archers: [1.3, 1.5], riders: [1.9, 2.9], siege: [3.4, 6], miners: [1.4, 1.6] };

/** Where man `i` stands in his company: metres to the right and to the front. */
export function place(kind: UnitKind, frontage: number, men: number, i: number): [number, number] {
  const [gx, gz] = GAP[kind], wide = Math.min(frontage, men), row = Math.floor(i / wide), inRow = Math.min(wide, men - row * wide), rows = Math.ceil(men / wide);
  return [((i % wide) - (inRow - 1) / 2) * gx, ((rows - 1) / 2 - row) * gz];
}

/** Among trees a banner is carried high, so it can be seen. */
const forest = (view: View, x: number, z: number): boolean => view.world.map.ground[cellOf(view.world.map, x, z)] === Ground.Forest;

export class ArmyLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly pools: Record<UnitKind, Pool>;
  private readonly rams: Pool;
  private readonly banners: Pool;
  private readonly rings: Pool;
  private readonly shown = new Map<number, Shown>();

  constructor() {
    const mat = landMaterial();
    this.pools = Object.fromEntries(UNIT_KINDS.map(k => [k, new Pool(this.root, soldier(k), mat, 256)])) as Record<UnitKind, Pool>;
    this.rams = new Pool(this.root, ram(), mat, 16);
    this.banners = new Pool(this.root, banner(), mat, 32);
    const ring = new THREE.RingGeometry(5.6, 6.2, 40).rotateX(-Math.PI / 2);
    ring.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(ring.attributes.position.count * 3).fill(1), 3));
    const m = ribbonMaterial(-6); m.opacity = 0.95; m.depthTest = false;
    this.rings = new Pool(this.root, ring, m, 16, false);
    this.rings.mesh.renderOrder = 4;
  }

  update(view: View): void {
    const { world, me, time } = view, pools = [...Object.values(this.pools), this.rams, this.banners, this.rings];
    for (const p of pools) p.begin();
    for (const c of world.companies) {
      if (!canSee(world, me, c)) { this.shown.delete(c.id); continue; }
      this.company(view, c, time);
    }
    if (world.tick % 100 === 0) for (const id of this.shown.keys()) if (!world.companies.some(c => c.id === id)) this.shown.delete(id);
    for (const p of pools) p.end();
  }

  private company(view: View, c: Company, time: number): void {
    const map = view.world.map;
    let s = this.shown.get(c.id);
    if (!s) { s = { x: c.x, z: c.z, fx: c.fx, fz: c.fz, tick: view.world.tick, px: c.x, pz: c.z, men: new Float32Array(c.maxMen * 2).fill(NaN) }; this.shown.set(c.id, s); }
    if (s.tick !== view.world.tick) { s.px = s.x; s.pz = s.z; s.x = c.x; s.z = c.z; s.tick = view.world.tick; }
    const x = s.px + (s.x - s.px) * view.blend, z = s.pz + (s.z - s.pz) * view.blend, ease = Math.min(1, view.dt * 5);
    s.fx += (c.fx - s.fx) * ease; s.fz += (c.fz - s.fz) * ease;
    const l = Math.hypot(s.fx, s.fz) || 1, fx = s.fx / l, fz = s.fz / l, face = Math.atan2(fx, fz), cloth = TEAMS[c.owner].cloth, broken = c.state === 'broken';
    const top = c.state === 'mustering' ? 2 : c.kind === 'riders' ? 11 : c.kind === 'siege' ? 3 : 6;
    const men = c.kind === 'siege' ? Math.ceil(c.men / 4) : c.men, pool = c.kind === 'siege' ? this.rams : this.pools[c.kind];
    for (let i = 0; i < men; i++) {
      let [right, front] = place(c.kind, c.frontage, men, i);
      const jig = Math.sin(i * 12.9898 + c.id) * 43758.5453, r = jig - Math.floor(jig);
      right += (r - 0.5) * 0.25; front += (((r * 7.13) % 1) - 0.5) * 0.25;
      if (broken) { right *= 1.5 + r; front *= 1.4 + r * 1.6; }
      if (c.state === 'fighting') front += Math.max(0, Math.sin(time * 5 + i * 2.1)) * 0.55;
      const wx = x + fx * front + fz * right, wz = z + fz * front - fx * right;
      let mx = s.men[i * 2], mz = s.men[i * 2 + 1];
      if (Number.isNaN(mx) || Math.hypot(wx - mx, wz - mz) > 25) { mx = wx; mz = wz; }
      const dx = wx - mx, dz = wz - mz, d = Math.hypot(dx, dz), step = Math.min(d, top * view.dt * (1 + d * 0.35));
      if (d > 1e-4) { mx += (dx / d) * step; mz += (dz / d) * step; }
      s.men[i * 2] = mx; s.men[i * 2 + 1] = mz;
      const moving = d > 0.12 || c.state === 'marching' || broken, turn = d > 0.9 ? Math.atan2(dx, dz) : face;
      pool.add(mx, groundAt(map, mx, mz) + (moving && c.kind !== 'siege' ? Math.abs(Math.sin(time * 8 + i * 1.7)) * 0.14 : 0), mz, turn, 1, cloth, c.state === 'fighting' ? 0.12 * Math.max(0, Math.sin(time * 5 + i * 2.1)) : 0);
    }
    if (!broken) { const bx = x + fz * 0.6 + fx * 1.2, bz = z - fx * 0.6 + fz * 1.2; this.banners.add(bx, groundAt(map, bx, bz), bz, face + Math.sin(time * 1.3 + c.id) * 0.12, forest(view, bx, bz) ? 2.1 : 1.2, cloth); }
    if (view.selected.has(c.id) || view.hovered === c.id) this.rings.add(x, heightAt(map, x, z) + 0.6, z, 0, c.kind === 'siege' ? 1.4 : 1, view.selected.has(c.id) ? 0xc9fff8 : 0xffffff);
  }
}
