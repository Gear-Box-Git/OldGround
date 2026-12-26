/** Smoke, dust and sparks: short-lived puffs. */
import * as THREE from 'three';
import type { SimEvent } from '../../sim/index.ts';
import { canSee, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { STUFF as S } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; colour: number }

export class EffectLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly pool: Pool;
  private readonly arrows: Pool;
  private puffs: Puff[] = [];
  private flights: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; age: number; life: number }[] = [];
  private smoke = 0;

  constructor() {
    const k = new Kit(1); k.vary = 0; k.ball(1, -1, {}, 0.92, 5);
    this.pool = new Pool(this.root, k.geometry(), landMaterial({ alwaysClear: true }), 128);
    const a = new Kit(1); a.box(0.05, 0.05, 0.9, S.woodDark);
    this.arrows = new Pool(this.root, a.geometry(), landMaterial({ alwaysClear: true }), 128, false);
  }

  private puff(x: number, y: number, z: number, size: number, life: number, colour: number, vy = 1, spread = 0.6): void {
    if (this.puffs.length > 400) return;
    const r = (): number => (Math.random() - 0.5) * spread;
    this.puffs.push({ x: x + r(), y, z: z + r(), vx: r() + 0.25, vy, vz: r(), age: 0, life, size, colour });
  }

  events(events: readonly SimEvent[], view: View): void {
    const { world, me } = view, map = world.map;
    for (const e of events) {
      if (e.type === 'clash' && sightAt(world, me, e.x, e.z) === 2) this.puff(e.x, groundAt(map, e.x, e.z) + 0.5, e.z, 0.7, 1.1, 0xd8c39a, 0.7, 5);
      else if (e.type === 'cart-lost' && sightAt(world, me, e.x, e.z) === 2) for (let i = 0; i < 9; i++) this.puff(e.x, groundAt(map, e.x, e.z) + 1, e.z, 1.1, 2.6, i % 3 ? 0x4c433e : 0xe88a2a, 2, 2);
      else if (e.type === 'wall-hit') { const t = world.towns.find(t => t.id === e.townId)!, a = (e.section / 8) * Math.PI * 2; if (sightAt(world, me, t.x, t.z) === 2) { const x = t.x + Math.sin(a) * 28, z = t.z + Math.cos(a) * 28; this.puff(x, groundAt(map, x, z) + 2, z, 1, 1.4, 0xcdbfa5, 1, 7); } }
      else if (e.type === 'turning-finished') { const t = world.towns.find(t => t.id === e.townId)!; for (let i = 0; i < 70; i++) { const a = i * 0.09 * 7, r = 18 + (i % 5) * 5; this.puff(t.x + Math.sin(a) * r, groundAt(map, t.x, t.z) - 2, t.z + Math.cos(a) * r, 1.3, 2.2, 0xe2d0ae, 1.2, 3); } }
      else if (e.type === 'volley') {
        const c = world.companies.find(c => c.id === e.companyId), t = world.companies.find(c => c.id === e.targetId);
        if (c && t && canSee(world, me, c)) for (let i = 0; i < Math.min(12, c.men); i++) {
          const o = (): number => (Math.random() - 0.5) * 7;
          const ax = c.x + o(), az = c.z + o(), bx = t.x + o(), bz = t.z + o(), d = Math.hypot(bx - ax, bz - az);
          this.flights.push({ ax, ay: groundAt(map, ax, az) + 1.3, az, bx, by: groundAt(map, bx, bz) + 0.6, bz, age: -Math.random() * 0.4, life: 0.5 + d / 42 });
        }
      }
    }
  }

  update(view: View): void {
    this.smoke += view.dt;
    if (this.smoke > 0.45) {
      this.smoke = 0;
      for (const t of view.world.towns) if (t.age === 0 && sightAt(view.world, view.me, t.x, t.z) === 2) this.puff(t.x, groundAt(view.world.map, t.x, t.z) + 1, t.z + 8.5, 0.55, 3.2, S.smoke, 1.7, 0.4);
      else if (sightAt(view.world, view.me, t.x, t.z) === 2) t.plots.forEach((p, i) => { if (p?.kind === 'kiln' && p.progress >= 1) { const a = ((i + 0.5) / 12) * Math.PI * 2; this.puff(t.x + Math.sin(a) * 18, groundAt(view.world.map, t.x, t.z) + 5.5, t.z + Math.cos(a) * 18, 0.7, 3.4, S.smoke, 1.8, 0.4); } });
    }
    this.pool.begin(); this.arrows.begin();
    this.puffs = this.puffs.filter(p => (p.age += view.dt) < p.life);
    for (const p of this.puffs) {
      p.x += p.vx * view.dt; p.y += p.vy * view.dt; p.z += p.vz * view.dt;
      const t = p.age / p.life;
      this.pool.add(p.x, p.y, p.z, p.life * 9, p.size * (0.45 + t * 1.1) * (1 - Math.max(0, t - 0.65) / 0.35), p.colour);
    }
    this.flights = this.flights.filter(f => (f.age += view.dt) < f.life);
    for (const f of this.flights) if (f.age > 0) {
      const t = f.age / f.life, d = Math.hypot(f.bx - f.ax, f.bz - f.az), lob = d * 0.22;
      this.arrows.add(f.ax + (f.bx - f.ax) * t, f.ay + (f.by - f.ay) * t + 4 * lob * t * (1 - t), f.az + (f.bz - f.az) * t, Math.atan2(f.bx - f.ax, f.bz - f.az), 1, 0xffffff, -Math.atan2(4 * lob * (1 - 2 * t) + f.by - f.ay, d));
    }
    this.pool.end(); this.arrows.end();
  }
}
