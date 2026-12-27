/**
 * What a match is remembered for, made large: a town that has turned, a landmark finished, the last age, a
 * town that falls, a gift that breaks. And the birds, which are there all the time and rise at such moments.
 */
import * as THREE from 'three';
import { mapWidth, moundFoot, stepsOf } from '../../sim/geometry.ts';
import { Ground } from '../../sim/types.ts';
import type { SimEvent, Town, World } from '../../sim/index.ts';
import { sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Haze } from '../haze.ts';
import { Kit, TEAM } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { topOf } from '../models/landmarks.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import { mulberry } from '../random.ts';
import type { Layer, View } from '../view.ts';
import { cutReached, roomHeight, roomPosition } from './cutaway.ts';

/** Paper and cloth thrown from the roofs. */
interface Scrap { x: number; y: number; z: number; vx: number; vy: number; vz: number; floor: number; age: number; life: number; size: number; colour: number; turn: number }
/** A spark of a firework. A rocket is one spark that bursts when its time is up. */
interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; colour: number; bursts: boolean }
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; colour: number; soft: number; seed: number; below: boolean }
interface Clod { x: number; y: number; z: number; vx: number; vy: number; floor: number; age: number; life: number; size: number }
/** Birds that were startled, or a pair of dozen let fly. They circle up from a point and are gone. */
interface Rise { x: number; y: number; z: number; age: number; many: number; colour: number; seed: number; wide: number }
/** Birds that live here: they circle slowly over one place. */
interface Flock { x: number; z: number; many: number; high: number; wide: number; seed: number; colour: number }
/** Something that goes on for a while, such as fireworks or a burning town. */
interface Going { left: number; every: number; next: number; act: () => void }

const MOST_SCRAPS = 520, MOST_SPARKS = 480, MOST_PUFFS = 500;
const DUST = 0xd9c4a0, SOOT = 0x4a4340, WHITE = 0xf6f1e6, CROW = 0x2f2a2a, RISE = 11;
const any = (spread: number): number => (Math.random() - 0.5) * spread;

export class MomentLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly paper: Pool;
  private readonly lights: Pool;
  private readonly birds: Pool;
  private readonly lumps: Pool;
  private readonly haze = new Haze(MOST_PUFFS);
  /** Dust in the rooms of the cut, which must not be cut away with the land in front of them. */
  private readonly below = new Haze(160, true);
  private readonly eye = new Eye();
  private readonly flocks: Flock[] = [];
  private scraps: Scrap[] = [];
  private sparks: Spark[] = [];
  private puffs: Puff[] = [];
  private clods: Clod[] = [];
  private rises: Rise[] = [];
  private going: Going[] = [];

  constructor(world: World) {
    const kit = (draw: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(1); k.vary = 0; draw(k); return k.geometry(); };
    this.paper = new Pool(this.root, kit(k => k.cloth([[[-0.5, 0, -0.3], [-0.5, 0, 0.3], [0.5, 0.12, 0.3], [0.5, 0.12, -0.3]]], TEAM)), landMaterial({ alwaysClear: true }), 64, false);
    this.lights = new Pool(this.root, kit(k => k.ball(0.5, TEAM, {}, 1, 3)), landMaterial({ alwaysClear: true, colour: 'glow = 1.0;' }), 64, false);
    // It flies towards +x, so that its wings beat about the one axis a limb can turn on.
    const posed = { posed: true, alwaysClear: true };
    this.birds = new Pool(this.root, kit(k => {
      k.box(0.95, 0.16, 0.2, TEAM, { y: -0.08 }, 0.7).cloth([[[-0.4, 0, -0.08], [-0.4, 0, 0.08], [-0.85, 0, 0.2], [-0.85, 0, -0.2]]], TEAM);
      for (const side of [-1, 1]) k.limb({ y: 0, z: side * 0.08, walk: side }, () => k.cloth([[[0.25, 0, side * 0.08], [-0.2, 0, side * 0.08], [-0.22, 0, side * 0.7], [-0.02, 0, side * 1.15], [0.2, 0, side * 0.7]]], TEAM));
    }), landMaterial(posed), 32, false, posed);
    this.lumps = new Pool(this.root, kit(k => k.ball(1, S.clay, {}, 0.9, 4, 0.16)), landMaterial({ alwaysClear: true, uncut: true }), 16, false);
    this.root.add(this.haze.mesh, this.below.mesh);
    this.settle(world);
  }

  /** Gulls over the water and dark birds over the woods, a few for each quarter of a kilometre. */
  private settle(world: World): void {
    const { map } = world, random = mulberry(world.config.seed + 99), wide = mapWidth(map), wanted = Math.min(24, Math.round((wide / 170) ** 2));
    for (let i = 0; i < wanted * 12 && this.flocks.length < wanted; i++) {
      const x = 20 + random() * (wide - 40), z = 20 + random() * (wide - 40), wet = groundAt(map, x, z) < map.waterLevel, wood = map.ground[Math.floor(z / 4) * map.size + Math.floor(x / 4)] === Ground.Forest;
      if (!(wet || wood) || this.flocks.some(f => Math.hypot(f.x - x, f.z - z) < 90)) continue;
      this.flocks.push({ x, z, many: 3 + Math.floor(random() * 5), high: 15 + random() * 8, wide: 14 + random() * 14, seed: random() * 60, colour: wet ? WHITE : CROW });
    }
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, colour = DUST, soft = 0.5, below = false): void {
    if (this.puffs.length < MOST_PUFFS) this.puffs.push({ x, y, z, vx, vy, vz, age: 0, life: life * (0.75 + Math.random() * 0.5), size, colour, soft, seed: Math.random() * 6.28, below });
  }
  /** Dust that rolls outwards from the foot of a mound. */
  private wave(view: View, x: number, z: number, from: number, speed: number, size: number, colour = DUST): void {
    for (let i = 0; i < 64; i++) { const a = (i / 64) * 6.283 + any(0.08), px = x + Math.sin(a) * from, pz = z + Math.cos(a) * from; this.puff(px, groundAt(view.world.map, px, pz) + size * 0.3, pz, Math.sin(a) * speed, 0.5, Math.cos(a) * speed, size, 2.6, colour, 0.5); }
  }
  /** Scraps of cloth in the owner's colour, white and gold, thrown up over a place and floating down. */
  private throw(view: View, x: number, y: number, z: number, wide: number, many: number, colour: number): void {
    for (let i = 0; i < many && this.scraps.length < MOST_SCRAPS; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * wide, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      this.scraps.push({ x: px, y: y + Math.random() * 5, z: pz, vx: any(5), vy: 7 + Math.random() * 9, vz: any(5), floor: groundAt(view.world.map, px, pz) + 0.3, age: -Math.random() * 1.6, life: 8 + Math.random() * 4, size: 0.7 + Math.random() * 0.6, colour: [colour, colour, WHITE, 0xf0bc45][i % 4], turn: Math.random() * 6.28 });
    }
  }
  private rocket(x: number, y: number, z: number, colour: number): void {
    if (this.sparks.length < MOST_SPARKS) this.sparks.push({ x, y, z, vx: any(5), vy: 17 + Math.random() * 8, vz: any(5), age: 0, life: 1 + Math.random() * 0.4, size: 0.9, colour, bursts: true });
  }
  private flower(s: Spark): void {
    const n = 38, speed = 11 + Math.random() * 4;
    for (let i = 0; i < n && this.sparks.length < MOST_SPARKS; i++) { const up = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - up * up), a = i * 2.4; this.sparks.push({ x: s.x, y: s.y, z: s.z, vx: Math.sin(a) * r * speed, vy: up * speed + 2, vz: Math.cos(a) * r * speed, age: 0, life: 1.4 + Math.random() * 0.5, size: 0.95, colour: i % 5 ? s.colour : 0xfff1c4, bursts: false }); }
  }
  private startle(x: number, y: number, z: number, many: number, colour: number, wide = 9): void { if (this.rises.length < 6) this.rises.push({ x, y, z, age: 0, many, colour, seed: Math.random() * 60, wide }); }
  private goOn(seconds: number, every: number, act: () => void): void { if (this.going.length < 12) this.going.push({ left: seconds, every, next: 0, act }); }

  events(events: readonly SimEvent[], view: View): void {
    const { world, me } = view, seen = (x: number, z: number): boolean => sightAt(world, me, x, z) === 2;
    const town = (id: number): Town | undefined => { const t = world.towns.find(t => t.id === id); return t && seen(t.x, t.z) ? t : undefined; };
    for (const e of events) switch (e.type) {
      case 'turning-finished': {
        const t = town(e.townId); if (!t) break;
        const y = groundAt(world.map, t.x, t.z), foot = moundFoot(stepsOf(t)), cloth = TEAMS[t.owner].cloth, last = t.age === 6 || t.age === world.config.maxAge;
        if (!t.wagons) this.wave(view, t.x, t.z, foot - 3, 7, 3.4);
        // The new town comes up out of the ground first. Then its people see it.
        const wait = { done: false };
        this.goOn(6, 5, () => { if (!wait.done) { wait.done = true; return; } this.throw(view, t.x, y + 7, t.z, 22, 170, cloth); this.startle(t.x, y + 8, t.z, 16, WHITE); });
        if (last) this.goOn(20, 0.7, () => { const a = Math.random() * 6.283, r = 30 + Math.random() * 12, x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r; this.rocket(x, groundAt(world.map, x, z) + 6, z, [TEAMS[t.owner].glow, cloth, 0xffc65c][Math.floor(Math.random() * 3)]); });
        break;
      }
      case 'landmark-finished': {
        const l = world.landmarks.find(l => l.id === e.landmarkId); if (!l) break;
        const y = groundAt(world.map, l.x, l.z), high = topOf(l.kind), { cloth, glow } = TEAMS[l.owner];
        this.wave(view, l.x, l.z, 11, 6, 2.6); this.throw(view, l.x, y + high * 0.7, l.z, 9, 190, cloth); this.startle(l.x, y + high * 0.8, l.z, 18, WHITE, 11);
        this.goOn(6, 0.8, () => this.rocket(l.x + any(22), y + 3, l.z + any(22), Math.random() < 0.6 ? glow : 0xffc65c));
        break;
      }
      case 'town-captured': {
        const t = town(e.townId); if (!t) break;
        const y = groundAt(world.map, t.x, t.z);
        this.wave(view, t.x, t.z, 26, 4, 2.8, 0xb8a58c); this.startle(t.x, y + 9, t.z, 22, CROW, 12);
        // Smoke stands over it long enough to be seen from the next town.
        this.goOn(24, 0.3, () => { const a = t.id + Math.floor(Math.random() * 4) * 1.7, x = t.x + Math.sin(a) * 22, z = t.z + Math.cos(a) * 22; this.puff(x + any(2), groundAt(world.map, x, z) + 6, z + any(2), 1.4, 4.4, -0.4, 4.2, 7, SOOT, 0.72); });
        this.goOn(9, 0.12, () => { const a = Math.random() * 6.283, r = 10 + Math.random() * 16; if (this.sparks.length < MOST_SPARKS) this.sparks.push({ x: t.x + Math.sin(a) * r, y: y + 4, z: t.z + Math.cos(a) * r, vx: 1 + any(2), vy: 4 + Math.random() * 4, vz: any(2), age: 0, life: 2.4, size: 0.34, colour: Math.random() < 0.5 ? S.flame : 0xe0622a, bursts: false }); });
        break;
      }
      case 'gift-lost': {
        const t = world.towns.find(t => t.id === e.townId); if (!t || !(seen(t.x, t.z) || e.by === me)) break;
        const p = roomPosition(t, e.layer, e.slot), high = roomHeight(t, e.layer);
        if (view.cutTown === t.id && cutReached(t)) {
          for (let i = 0; i < 46; i++) this.puff(p.x + any(8), p.y + Math.random() * high, p.z + 0.7 + Math.random(), any(7), 1 + Math.random() * 2.4, 0.6, 1.5 + Math.random(), 2.6, i % 3 ? DUST : 0x8d6b4c, 0.75, true);
          for (let i = 0; i < 26; i++) this.clods.push({ x: p.x + any(8), y: p.y + high + Math.random() * 1.4, z: p.z + 0.9 + Math.random() * 0.8, vx: any(3), vy: Math.random() * 2, floor: p.y + 0.15 + Math.random() * 0.5, age: -Math.random() * 0.5, life: 7, size: 0.22 + Math.random() * 0.4 });
        }
        // From above, the earth over the room gives way and breathes out dust.
        for (let i = 0; i < 30; i++) { const x = p.x + any(12), z = t.z + 25 + any(10); this.puff(x, groundAt(world.map, x, z) + 0.6, z, any(3), 2 + Math.random() * 4, 1 + any(2), 2.4, 3.4, i % 4 ? DUST : 0x8d6b4c, 0.6); }
        break;
      }
      case 'breach': case 'destroyed': {
        const at = e.type === 'breach' ? town(e.townId) : seen(e.x, e.z) ? e : undefined;
        // Those who lived nearby fly up.
        if (at) for (const f of this.flocks) if (Math.hypot(f.x - at.x, f.z - at.z) < 60) { this.startle(f.x, groundAt(world.map, f.x, f.z) + 5, f.z, f.many, f.colour); break; }
        break;
      }
    }
  }

  private bird(x: number, y: number, z: number, heading: number, colour: number, beat: number, size: number): void {
    this.birds.add(x, y, z, heading - Math.PI / 2, size, colour).pose(beat, 0);
  }

  update(view: View): void {
    const { dt, time, world, me } = view;
    this.eye.look(view.camera);
    this.going = this.going.filter(g => { g.next -= dt; if (g.next <= 0) { g.next += g.every; g.act(); } return (g.left -= dt) > 0; });
    for (const p of [this.paper, this.lights, this.birds, this.lumps, this.haze, this.below]) p.begin();

    this.scraps = this.scraps.filter(s => (s.age += dt) < s.life);
    for (const s of this.scraps) if (s.age > 0) {
      if (s.y > s.floor) { s.vy = Math.max(-1.7 - (s.turn % 1) * 0.8, s.vy - 11 * dt); const slow = 1 - Math.min(1, dt * 0.9); s.vx = (s.vx - 0.5) * slow + 0.5; s.vz *= slow; s.x += (s.vx + Math.sin(s.age * 2.3 + s.turn) * 0.9) * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
      const flat = s.y <= s.floor, k = s.size * Math.min(1, (s.life - s.age) * 1.2);
      this.paper.add(s.x, Math.max(s.y, s.floor), s.z, s.turn + (flat ? 0 : s.age * 1.4), k, s.colour, flat ? 0 : Math.sin(s.age * 5 + s.turn) * 1.1, flat ? 0 : Math.cos(s.age * 4 + s.turn) * 0.9);
    }

    const burst: Spark[] = [];
    this.sparks = this.sparks.filter(s => { if ((s.age += dt) < s.life) return true; if (s.bursts) burst.push(s); return false; });
    for (const s of burst) this.flower(s);
    for (const s of this.sparks) { const drag = 1 - Math.min(1, dt * (s.bursts ? 0.2 : 1.5)); s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag - (s.bursts ? 9 : 5) * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; this.lights.add(s.x, s.y, s.z, 0, s.size * (1 - (s.age / s.life) ** 2), s.colour); if (s.bursts && Math.random() < dt * 30) this.puff(s.x, s.y, s.z, 0, 0.3, 0, 0.5, 0.9, WHITE, 0.5); }

    this.puffs = this.puffs.filter(p => (p.age += dt) < p.life);
    for (const p of this.puffs) { const t = p.age / p.life, slow = 1 - Math.min(1, dt * 1.1); p.vx *= slow; p.vz *= slow; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; (p.below ? this.below : this.haze).add(p.x, p.y, p.z, p.size * (0.7 + t * 1.5), p.colour, p.soft * Math.min(1, t * 9) * (1 - t), p.seed); }

    // What fell into a broken room lies there until the dust is gone. After that the room itself is drawn broken.
    this.clods = view.cutTown === null ? [] : this.clods.filter(c => (c.age += dt) < c.life);
    for (const c of this.clods) if (c.age > 0) { if (c.y > c.floor) { c.vy -= 13 * dt; c.x += c.vx * dt; c.y = Math.max(c.floor, c.y + c.vy * dt); } this.lumps.add(c.x, c.y, c.z, c.size * 40, c.size * Math.min(1, (c.life - c.age) * 2), 0xffffff, c.y > c.floor ? c.age * 3 : 0); }

    this.rises = this.rises.filter(r => (r.age += dt) < RISE);
    for (const r of this.rises) for (let i = 0; i < r.many; i++) {
      const own = (i * 0.618) % 1, t = Math.max(0, r.age - own * 0.9), way = r.seed % 2 < 1 ? 1 : -1, a = i * 2.4 + way * t * (0.75 + own * 0.3), wide = 2 + t * (1.6 + own) + Math.min(t, 3) * r.wide * 0.25, away = Math.max(0, t - 5) ** 2 * 1.3;
      if (t > 0) this.bird(r.x + Math.sin(a) * wide + away, r.y + t * 3.1 + own * 4 * Math.min(1, t), r.z + Math.cos(a) * wide - away * 0.5, t > 6.2 ? 2.03 : a + (way * Math.PI) / 2, r.colour, Math.sin(time * (17 + own * 5) + i) * 0.85, 1.25 * Math.min(1, t * 3, (RISE - r.age) * 0.8));
    }
    // From far up, birds would only be specks in the way.
    if (view.zoom < 260 && view.cutTown === null) for (const f of this.flocks) {
      const y = Math.max(world.map.waterLevel, groundAt(world.map, f.x, f.z)) + f.high;
      if (!this.eye.sees(f.x, y, f.z, f.wide + 6) || sightAt(world, me, f.x, f.z) < 2) continue;
      for (let i = 0; i < f.many; i++) {
        const own = (i * 0.618) % 1, a = time * (0.26 + own * 0.03) + i * 0.33 + f.seed, w = f.wide + Math.sin(time * 0.31 + i * 1.9) * 3, glide = Math.sin(time * 0.8 + i * 1.3) > 0.1;
        this.bird(f.x + Math.sin(a) * w, y + Math.sin(time * 0.5 + i) * 1.6, f.z + Math.cos(a) * w, a + Math.PI / 2, f.colour, glide ? -0.16 : Math.sin(time * 11 + i * 2) * 0.6, 1.15);
      }
    }
    for (const p of [this.paper, this.lights, this.birds, this.lumps, this.haze, this.below]) p.end();
  }

  dispose(): void { this.haze.dispose(); this.below.dispose(); }
}
