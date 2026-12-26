/** Smoke, dust, fire, arrows and stones: everything that is here for a moment and gone. */
import * as THREE from 'three';
import { WALL_RADIUS, WALL_SECTIONS } from '../../sim/geometry.ts';
import type { SimEvent, Town } from '../../sim/index.ts';
import { canSee, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Haze } from '../haze.ts';
import { Kit, TEAM } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { STUFF as S } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; colour: number; to: number; soft: number; /** Its shape, 0 to 6.28. */ seed: number }
interface Fire { x: number; y: number; z: number; size: number; age: number; life: number; wreck: boolean }
interface Flight { ax: number; ay: number; az: number; bx: number; by: number; bz: number; age: number; life: number; /** 0 for an arrow, else how big a stone. */ stone: number }

const DUST = 0xd9c4a0, SOOT = 0x4a4340;
/** Thick smoke and dust each have a limit, so a big battle never drowns in them. */
const MOST_PUFFS = 260, MOST_DUST = 480;
const mix = (a: number, b: number, t: number): number => {
  const part = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t) << shift;
  return part(16) | part(8) | part(0);
};
const any = (spread: number): number => (Math.random() - 0.5) * spread;

export class EffectLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly smoke: Pool;
  private readonly flames: Pool;
  private readonly wrecks: Pool;
  private readonly arrows: Pool;
  private readonly stones: Pool;
  private readonly haze = new Haze(MOST_DUST);
  private puffs: Puff[] = [];
  private dust: Puff[] = [];
  private fires: Fire[] = [];
  private flights: Flight[] = [];
  private clock = 0;
  private round = 0;
  /** Where each company was a quarter of a second ago. */
  private was = new Map<number, [number, number]>();

  constructor() {
    const clear = landMaterial({ alwaysClear: true }), kit = (draw: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(1); k.vary = 0; draw(k); return k.geometry(); };
    this.smoke = new Pool(this.root, kit(k => k.ball(1, TEAM, {}, 0.94, 7)), clear, 128);
    this.flames = new Pool(this.root, kit(k => k.drum(0.42, 0, 1.5, 6, S.flame, {}, false).drum(0.24, 0, 1.15, 5, S.glow, { z: 0.24 }, false).drum(0.2, 0, 0.9, 5, S.flame, { x: 0.34, z: -0.1 }, false).drum(0.18, 0, 0.8, 5, S.glow, { x: -0.32, z: 0.05 }, false)), clear, 32, false);
    this.wrecks = new Pool(this.root, kit(k => { k.box(1.9, 0.35, 3.2, S.ember, { y: 0.35, rz: 0.14 }).box(0.16, 1.4, 0.16, S.ember, { x: 0.8, y: 0.4, z: 1.2, rz: 0.3 }).box(0.16, 1.1, 0.16, S.ember, { x: -0.8, y: 0.4, z: -1, rz: -0.4 }); for (const [x, z] of [[-1.3, 1], [1.3, -1.1], [1.6, 1.5]]) k.drum(0.65, 0.65, 0.16, 9, S.woodDark, { x, y: 0.1, z, rx: 0.2 }, false); }), clear, 8);
    this.arrows = new Pool(this.root, kit(k => k.box(0.07, 0.07, 1.25, S.woodDark).box(0.2, 0.02, 0.26, S.linen, { z: -0.52 }).box(0.1, 0.1, 0.2, S.iron, { z: 0.66 })), clear, 128, false);
    this.stones = new Pool(this.root, kit(k => k.ball(0.36, S.boulder, {}, 0.9, 4, 0.12)), clear, 32);
    this.root.add(this.haze.mesh);
  }

  /** A round puff of thick smoke, which turns from `colour` to `to` as it rises. */
  private puff(x: number, y: number, z: number, size: number, life: number, colour: number, to = colour, vy = 1.6, spread = 0.5): void {
    if (this.puffs.length < MOST_PUFFS) this.puffs.push({ x: x + any(spread), y, z: z + any(spread), vx: 0.4 + any(0.2), vy, vz: -0.12 + any(0.2), age: 0, life, size, colour, to, soft: 1, seed: 0 });
  }
  /** A soft patch of dust. */
  private raise(x: number, y: number, z: number, size: number, life: number, spread = 1, soft = 0.4, colour = DUST): void {
    if (this.dust.length < MOST_DUST) this.dust.push({ x: x + any(spread), y: y + size * 0.35, z: z + any(spread), vx: 0.35 + any(1.1), vy: 0.35 + Math.random() * 0.35, vz: any(1.1), age: 0, life: life * (0.7 + Math.random() * 0.6), size, colour, to: colour, soft, seed: Math.random() * 6.28 });
  }
  private burn(x: number, y: number, z: number, size: number, life: number, wreck = false): void {
    if (this.fires.length > 40) this.fires.shift();
    this.fires.push({ x, y, z, size, age: 0, life, wreck });
  }
  private shoot(ax: number, ay: number, az: number, bx: number, by: number, bz: number, stone = 0): void {
    if (this.flights.length < 500) this.flights.push({ ax, ay, az, bx, by, bz, age: -Math.random() * 0.5, life: 0.5 + Math.hypot(bx - ax, bz - az) / 42, stone });
  }

  events(events: readonly SimEvent[], view: View): void {
    const { world, me } = view, map = world.map, seen = (x: number, z: number): boolean => sightAt(world, me, x, z) === 2;
    const town = (id: number): Town | undefined => { const t = world.towns.find(t => t.id === id); return t && seen(t.x, t.z) ? t : undefined; };
    const wall = (t: Town, section: number): [number, number, number] => { const a = (section / WALL_SECTIONS) * Math.PI * 2, x = t.x + Math.sin(a) * (WALL_RADIUS + 1), z = t.z + Math.cos(a) * (WALL_RADIUS + 1); return [x, groundAt(map, x, z), z]; };
    for (const e of events) switch (e.type) {
      case 'clash': if (seen(e.x, e.z)) for (let i = 0; i < 4; i++) this.raise(e.x, groundAt(map, e.x, e.z), e.z, 1.5, 1.6, 8, 0.32); break;
      case 'cart-lost': if (seen(e.x, e.z)) this.burn(e.x, groundAt(map, e.x, e.z), e.z, 1.5, 11, true); break;
      case 'depot-lost': if (seen(e.x, e.z)) for (const [dx, dz] of [[-3, -1.8], [2.6, -2.6], [1.8, 2.2]]) this.burn(e.x + dx, groundAt(map, e.x + dx, e.z + dz), e.z + dz, 1.5, 14 + dx, dx > 0); break;
      case 'broke': if (seen(e.x, e.z)) for (let i = 0; i < 9; i++) this.raise(e.x, groundAt(map, e.x, e.z), e.z, 1.9, 2.2, 11, 0.35); break;
      case 'wall-hit': { const t = town(e.townId); if (t) { const [x, y, z] = wall(t, e.section); for (let i = 0; i < 3; i++) this.raise(x, y + Math.random() * 3, z, 1.4, 1.5, 4, 0.5, 0xd2c5ae); } break; }
      case 'breach': { const t = town(e.townId); if (t) { const [x, y, z] = wall(t, e.section); for (let i = 0; i < 34; i++) this.raise(x, y + Math.random() * 4, z, 2.8, 3.6, 10, 0.6, 0xd2c5ae); // Blocks burst outwards and roll down the slope.
        const l = Math.hypot(x - t.x, z - t.z) || 1, ox = (x - t.x) / l, oz = (z - t.z) / l;
        for (let i = 0; i < 26; i++) { const along = any(18), far = 3 + Math.random() * 9, ax = x + oz * along, az = z - ox * along, bx = ax + ox * far + any(3), bz = az + oz * far + any(3); this.shoot(ax, groundAt(map, ax, az) + 1.5 + Math.random() * 4, az, bx, groundAt(map, bx, bz) + 0.2, bz, 1.4 + Math.random() * 1.6); }
        this.burn(x - (x - t.x) * 0.16, groundAt(map, x, z) + 1, z - (z - t.z) * 0.16, 1.5, 26); } break; }
      case 'town-captured': { const t = town(e.townId); if (t) for (let i = 0; i < 4; i++) { const a = i * 1.7 + t.id, x = t.x + Math.sin(a) * 22, z = t.z + Math.cos(a) * 22; this.burn(x, groundAt(map, x, z) + 3, z, 1.2, 16 + i * 4); } break; }
      case 'turning-finished': { const t = town(e.townId); if (t) for (let i = 0; i < 150; i++) { const a = Math.random() * 6.28, r = 12 + Math.sqrt(Math.random()) * 28, x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r; this.raise(x, groundAt(map, x, z), z, 3.4, 4, 2, 0.42); } break; }
      case 'built': { const t = town(e.townId); if (t) { const a = ((e.plot + 0.5) / 12) * Math.PI * 2, x = t.x + Math.sin(a) * 18, z = t.z + Math.cos(a) * 18; for (let i = 0; i < 8; i++) this.raise(x, groundAt(map, x, z), z, 1.7, 1.6, 7, 0.4); } break; }
      case 'volley': {
        const c = world.companies.find(c => c.id === e.companyId), t = world.companies.find(c => c.id === e.targetId);
        if (c && t && canSee(world, me, c)) for (let i = 0; i < Math.min(14, c.men); i++) { const ax = c.x + any(9), az = c.z + any(9), bx = t.x + any(8), bz = t.z + any(8); this.shoot(ax, groundAt(map, ax, az) + 1.8, az, bx, groundAt(map, bx, bz) + 0.4, bz); }
        break;
      }
      case 'stones': {
        const t = town(e.townId), c = world.companies.find(c => c.id === e.targetId);
        if (t && c) { const l = Math.hypot(c.x - t.x, c.z - t.z) || 1, wx = t.x + ((c.x - t.x) / l) * WALL_RADIUS, wz = t.z + ((c.z - t.z) / l) * WALL_RADIUS; for (let i = 0; i < 8; i++) { const x = wx + any(8), z = wz + any(8), bx = c.x + any(6), bz = c.z + any(6); this.shoot(x, groundAt(map, x, z) + 5.5, z, bx, groundAt(map, bx, bz), bz, 1.25); } }
        break;
      }
    }
  }

  /** What smokes and stirs all the time: hearths, kilns, riders and building sites. Four times a second. */
  private always(view: View): void {
    const { world, me } = view, map = world.map, near = (x: number, z: number): boolean => Math.hypot(x - view.focus.x, z - view.focus.z) < view.zoom * 1.3 + 30;
    const n = ++this.round;
    for (const t of world.towns) {
      if (!near(t.x, t.z) || sightAt(world, me, t.x, t.z) < 2) continue;
      const top = groundAt(map, t.x, t.z), ring = (a: number, r: number): [number, number] => [t.x + Math.sin(a) * r, t.z + Math.cos(a) * r];
      if (t.age === 0 && !t.turning && n % 3 === 0) this.puff(t.x, top + 1.4, t.z + 8.8, 0.62, 4.2, SOOT, S.smoke, 1.7, 0.2);
      // Two or three homes have a fire going, and they take turns.
      const hearth = Math.floor(view.time / 40);
      for (let i = 0; i < 3 && t.people > 10; i++) if (n % 5 === i) { const [x, z] = ring((i * 2.3 + hearth * 1.9 + t.id) % 6.28, 23.7); this.raise(x, groundAt(map, x, z) + 3.6, z, 0.7, 4.5, 0.3, 0.42, S.smoke); }
      t.plots.forEach((p, i) => {
        if (!p) return;
        const [x, z] = ring(((i + 0.5) / 12) * Math.PI * 2, 18);
        if (p.progress < 1) { if (n % 3 === i % 3) this.raise(x, groundAt(map, x, z), z, 1.1, 1.8, 6, 0.3); }
        else if (p.kind === 'kiln' && n % 3 === i % 3) this.puff(x, groundAt(map, x, z) + (t.age === 0 ? 3.2 : 5.2), z, 0.7, 4.6, 0xbdb5ac, S.smoke, 1.8, 0.2);
      });
      if (t.turning) for (let i = 0; i < 3; i++) this.raise(t.x, top, t.z, 1.7, 2.6, 24, 0.34);
      if (t.storm && n % 2 === 0) for (let i = 0; i < 2; i++) this.raise(t.x, top, t.z, 1.8, 2, 20, 0.35);
    }
    const was = this.was; this.was = new Map();
    for (const c of world.companies) {
      if (!canSee(world, me, c)) continue;
      const [ox, oz] = was.get(c.id) ?? [c.x, c.z], riders = c.kind === 'riders';
      this.was.set(c.id, [c.x, c.z]);
      // Only feet that really move raise dust.
      if (Math.hypot(c.x - ox, c.z - oz) < 0.2 || !near(c.x, c.z)) continue;
      if (riders || n % 2 === c.id % 2) for (let i = 0; i < (riders ? 3 : 1); i++) this.raise(c.x - c.fx * 3, groundAt(map, c.x, c.z), c.z - c.fz * 3, riders ? 1.6 : 1.1, 1.7, 7, riders ? 0.34 : 0.22);
    }
    for (const f of this.fires) if (f.age < f.life * 0.85) this.puff(f.x, f.y + f.size * 1.1, f.z, f.size * 0.62, 5, SOOT, S.smoke, 2.3, f.size * 0.4);
  }

  update(view: View): void {
    const { dt, time } = view;
    this.clock += dt;
    if (this.clock > 0.25) { this.clock %= 0.25; this.always(view); }
    this.smoke.begin(); this.haze.begin(); this.flames.begin(); this.wrecks.begin(); this.arrows.begin(); this.stones.begin();

    const drift = (list: Puff[]): Puff[] => list.filter(p => {
      if ((p.age += dt) >= p.life) return false;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy *= 1 - dt * 0.25;
      return true;
    });
    this.puffs = drift(this.puffs); this.dust = drift(this.dust);
    for (const p of this.puffs) { const t = p.age / p.life; this.smoke.add(p.x, p.y, p.z, p.life * 9, p.size * (0.5 + t * 1.7) * (1 - Math.max(0, t - 0.72) / 0.28), mix(p.colour, p.to, Math.min(1, t * 2.6))); }
    for (const p of this.dust) { const t = p.age / p.life; this.haze.add(p.x, p.y, p.z, p.size * (0.7 + t * 1.3), p.colour, p.soft * Math.min(1, t * 7) * (1 - t), p.seed); }

    this.fires = this.fires.filter(f => (f.age += dt) < f.life);
    for (const f of this.fires) {
      const left = Math.min(1, (f.life - f.age) / 3) * Math.min(1, f.age * 2);
      this.flames.add(f.x, f.y + 0.1, f.z, Math.sin(time * 9 + f.x) * 0.5, f.size * left * (0.85 + Math.sin(time * 13 + f.z) * 0.18), 0xffffff);
      if (f.wreck) this.wrecks.add(f.x, f.y - Math.max(0, 1 - left) * 0.8, f.z, f.x * 3, 1.25);
    }
    // The hearth in front of a longhouse never goes out.
    for (const t of view.world.towns) if (t.age === 0 && !t.turning && sightAt(view.world, view.me, t.x, t.z) === 2) this.flames.add(t.x, groundAt(view.world.map, t.x, t.z + 8.8) + 0.1, t.z + 8.8, Math.sin(time * 7) * 0.4, 0.9 + Math.sin(time * 11 + t.id) * 0.14);

    this.flights = this.flights.filter(f => {
      if ((f.age += dt) < f.life) return true;
      if (f.stone) this.raise(f.bx, f.by, f.bz, 0.55 * f.stone, 0.9, 0.3, 0.5);
      return false;
    });
    for (const f of this.flights) if (f.age > 0) {
      const t = f.age / f.life, d = Math.hypot(f.bx - f.ax, f.bz - f.az), lob = d * (f.stone ? 0.1 : 0.22), y = f.ay + (f.by - f.ay) * t + 4 * lob * t * (1 - t);
      (f.stone ? this.stones : this.arrows).add(f.ax + (f.bx - f.ax) * t, y, f.az + (f.bz - f.az) * t, Math.atan2(f.bx - f.ax, f.bz - f.az), f.stone || 1, 0xffffff, f.stone ? f.age * 7 : -Math.atan2(4 * lob * (1 - 2 * t) + f.by - f.ay, d));
    }
    this.smoke.end(); this.haze.end(); this.flames.end(); this.wrecks.end(); this.arrows.end(); this.stones.end();
  }

  dispose(): void { this.haze.dispose(); }
}
