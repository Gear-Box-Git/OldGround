/** Smoke, dust, fire, muzzle flashes and everything that flies: what is here for a moment and gone. */
import * as THREE from 'three';
import { WALL_RADIUS, WALL_SECTIONS } from '../../sim/geometry.ts';
import type { SimEvent, Town } from '../../sim/index.ts';
import { canSee, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Haze } from '../haze.ts';
import { lookOf, type Fire } from '../looks.ts';
import { Kit, TEAM } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { STUFF as S } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';
import { gunsAt } from '../guns.ts';
import { Trails } from '../trails.ts';
import type { ArmyLayer } from './armies.ts';
import { chimneys } from '../models/ages/chimneys.ts';

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; colour: number; to: number; soft: number; /** Its shape, 0 to 6.28. */ seed: number }
interface Blaze { x: number; y: number; z: number; size: number; age: number; life: number; wreck: boolean }
type Shot = 'arrow' | 'stone' | 'ball' | 'tracer' | 'shell' | 'rocket' | 'bomb';
interface Flight { ax: number; ay: number; az: number; bx: number; by: number; bz: number; /** Below 0 it waits to leave. */ age: number; life: number; kind: Shot; size: number; /** How high it arches, as a share of the way. */ lob: number; trail: number }
/** A burst of light, and a lump of earth thrown up. Both wait while `age` is below 0. */
interface Flash { x: number; y: number; z: number; age: number; life: number; size: number }
interface Clod { x: number; y: number; z: number; vx: number; vy: number; vz: number; floor: number; age: number; life: number; size: number }

const DUST = 0xd9c4a0, SOOT = 0x4a4340;
/** Thick smoke and dust each have a limit, so a big battle never drowns in them. */
const MOST_PUFFS = 420, MOST_DUST = 620, MOST_FLIGHTS = 500, MOST_CLODS = 200;
/** Metres a second, and how high each arches. */
const FLIES: Record<Shot, readonly [number, number]> = { arrow: [42, 0.22], stone: [42, 0.1], ball: [85, 0.09], tracer: [130, 0.004], shell: [150, 0.02], rocket: [60, 0.12], bomb: [26, 0] };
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
  private readonly tracers: Pool;
  private readonly rockets: Pool;
  private readonly lights: Pool;
  private readonly lumps: Pool;
  private readonly haze = new Haze(MOST_DUST);
  private puffs: Puff[] = [];
  private dust: Puff[] = [];
  private fires: Blaze[] = [];
  private flights: Flight[] = [];
  private flashes: Flash[] = [];
  private clods: Clod[] = [];
  private readonly armies: ArmyLayer;
  private clock = 0;
  private readonly trails = new Trails();
  /** The tick each siege company last fired at a wall: once a second, however many are at it. */
  private readonly shelled = new Map<number, number>();
  private round = 0;
  /** Where each company was a quarter of a second ago. */
  private was = new Map<number, [number, number]>();

  constructor(armies: ArmyLayer) {
    this.armies = armies;
    const clear = landMaterial({ alwaysClear: true }), kit = (draw: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(1); k.vary = 0; draw(k); return k.geometry(); };
    this.smoke = new Pool(this.root, kit(k => k.ball(1, TEAM, {}, 0.94, 6)), clear, 128);
    this.flames = new Pool(this.root, kit(k => k.drum(0.42, 0, 1.5, 6, S.flame, {}, false).drum(0.24, 0, 1.15, 5, S.glow, { z: 0.24 }, false).drum(0.2, 0, 0.9, 5, S.flame, { x: 0.34, z: -0.1 }, false).drum(0.18, 0, 0.8, 5, S.glow, { x: -0.32, z: 0.05 }, false)), clear, 32, false);
    this.wrecks = new Pool(this.root, kit(k => { k.box(1.9, 0.35, 3.2, S.ember, { y: 0.35, rz: 0.14 }).box(0.16, 1.4, 0.16, S.ember, { x: 0.8, y: 0.4, z: 1.2, rz: 0.3 }).box(0.16, 1.1, 0.16, S.ember, { x: -0.8, y: 0.4, z: -1, rz: -0.4 }); for (const [x, z] of [[-1.3, 1], [1.3, -1.1], [1.6, 1.5]]) k.drum(0.65, 0.65, 0.16, 9, S.woodDark, { x, y: 0.1, z, rx: 0.2 }, false); }), clear, 8);
    this.arrows = new Pool(this.root, kit(k => k.box(0.07, 0.07, 1.25, S.woodDark).box(0.2, 0.02, 0.26, S.linen, { z: -0.52 }).box(0.1, 0.1, 0.2, S.iron, { z: 0.66 })), clear, 128, false);
    this.stones = new Pool(this.root, kit(k => k.ball(0.36, S.boulder, {}, 0.9, 4, 0.12)), clear, 32);
    this.tracers = new Pool(this.root, kit(k => k.box(0.1, 0.1, 2.6, S.glow, { z: -1.3 }).box(0.16, 0.16, 0.7, S.flame, { z: 0.6 })), clear, 128, false);
    this.rockets = new Pool(this.root, kit(k => k.drum(0.16, 0.16, 1.5, 6, S.olive, { z: -0.7, rx: Math.PI / 2 }).drum(0.16, 0, 0.4, 6, S.crane, { z: 0.8, rx: Math.PI / 2 }).drum(0.24, 0.05, 0.9, 6, S.glow, { z: -1.6, rx: Math.PI / 2 }).box(0.7, 0.05, 0.4, S.oliveDark, { z: -0.6 })), clear, 32);
    this.lights = new Pool(this.root, kit(k => k.ball(0.62, S.glow, {}, 1, 4).drum(0.5, 0, 1.7, 5, S.flame, { rx: Math.PI / 2 }, false).drum(0.3, 0, 1.2, 4, S.flame, { rz: 0.9 }, false).drum(0.3, 0, 1.2, 4, S.flame, { rz: -0.9 }, false)), clear, 64, false);
    this.lumps = new Pool(this.root, kit(k => k.ball(1, S.furrow, {}, 0.9, 4, 0.16)), clear, 64);
    this.root.add(this.haze.mesh, this.trails.mesh);
  }

  /** A round puff of thick smoke, which turns from `colour` to `to` as it rises. */
  private puff(x: number, y: number, z: number, size: number, life: number, colour: number, to = colour, vy = 1.6, spread = 0.5, wait = 0): void {
    if (this.puffs.length < MOST_PUFFS) this.puffs.push({ x: x + any(spread), y, z: z + any(spread), vx: 0.4 + any(0.2), vy, vz: -0.12 + any(0.2), age: -wait, life, size, colour, to, soft: 1, seed: 0 });
  }
  /** A soft patch of dust. */
  private raise(x: number, y: number, z: number, size: number, life: number, spread = 1, soft = 0.4, colour = DUST): void {
    if (this.dust.length < MOST_DUST) this.dust.push({ x: x + any(spread), y: y + size * 0.35, z: z + any(spread), vx: 0.35 + any(1.1), vy: 0.35 + Math.random() * 0.35, vz: any(1.1), age: 0, life: life * (0.7 + Math.random() * 0.6), size, colour, to: colour, soft, seed: Math.random() * 6.28 });
  }
  private burn(x: number, y: number, z: number, size: number, life: number, wreck = false): void {
    if (this.fires.length > 40) this.fires.shift();
    this.fires.push({ x, y, z, size, age: 0, life, wreck });
  }
  private shoot(ax: number, ay: number, az: number, bx: number, by: number, bz: number, kind: Shot, size = 1, wait = Math.random() * 0.5, lob = FLIES[kind][1]): void {
    if (this.flights.length < MOST_FLIGHTS) this.flights.push({ ax, ay, az, bx, by, bz, age: -wait, life: (kind === 'arrow' || kind === 'stone' ? 0.5 : 0.05) + Math.hypot(bx - ax, bz - az) / FLIES[kind][0] + (kind === 'bomb' ? 1.1 : 0), kind, size, lob, trail: 0 });
  }
  private flash(x: number, y: number, z: number, size: number, wait = 0, life = 0.13): void { if (this.flashes.length < 160) this.flashes.push({ x, y, z, size, age: -wait, life }); }

  /** Earth thrown up in brown lumps round a glowing middle, as in the battle picture, and then dark smoke. */
  private burst(x: number, y: number, z: number, size: number, water = false): void {
    this.flash(x, y + size * 0.4, z, size * 1.5, 0, 0.32);
    if (water) { for (let i = 0; i < 6; i++) this.puff(x, y, z, size * 0.7, 1.1, 0xe8f6f4, 0xffffff, 6 + Math.random() * 5, size * 1.6); return; }
    for (let i = 0; i < 4 + size * 3 && this.clods.length < MOST_CLODS; i++) { const a = Math.random() * 6.28, out = (0.8 + Math.random() * 2) * size; this.clods.push({ x: x + Math.sin(a) * size * 0.4, y: y + 0.3, z: z + Math.cos(a) * size * 0.4, vx: Math.sin(a) * out, vy: (4.5 + Math.random() * 4.5) * Math.sqrt(size), vz: Math.cos(a) * out, floor: y - size * 0.3, age: 0, life: 1.5 + Math.random() * 0.6, size: size * (0.45 + Math.random() * 0.5) }); }
    for (let i = 0; i < 2; i++) this.puff(x, y + size * 0.6, z, size * 0.75, 2.4 + i * 0.5, SOOT, 0x9a8f86, 2.6, size, 0.12 + i * 0.1);
    for (let i = 0; i < 4; i++) this.raise(x, y, z, size * 1.4, 1.8, size * 3, 0.45);
  }

  /** The end of a barrel at the moment it fires. */
  private report(x: number, y: number, z: number, turn: number, fire: Fire, wait: number): void {
    const big = fire === 'cannon' ? 1 : fire === 'shell' ? 0.75 : 0;
    this.flash(x, y, z, big ? big * 1.5 : fire === 'burst' ? 0.5 : 0.7, wait, big ? 0.16 : 0.1);
    // Black powder makes round white clouds. Later powder makes hardly any.
    if (fire === 'cannon') for (let i = 0; i < 4; i++) { const on = 0.6 + i * 0.75; this.puff(x + Math.sin(turn) * on, y + i * 0.12, z + Math.cos(turn) * on, 1.15 - Math.abs(i - 1.4) * 0.16, 3 + i * 0.35, 0xfffdf6, 0xf1ede6, 0.8, 0.8, wait + i * 0.03); }
    else if (fire === 'musket') for (const [on, size] of [[0.5, 0.6], [1.3, 0.42]]) this.puff(x + Math.sin(turn) * on, y, z + Math.cos(turn) * on, size, 2.3, 0xfffdf6, 0xf1ede6, 0.7, 0.4, wait);
    else if (fire === 'rifle') this.puff(x + Math.sin(turn) * 0.4, y, z + Math.cos(turn) * 0.4, 0.36, 1.3, 0xf6f2ea, 0xefeae2, 0.7, 0.2, wait);
    else if (fire === 'shell') this.puff(x + Math.sin(turn), y, z + Math.cos(turn), 0.75, 1.5, 0xd8d2c8, 0xe6e1d8, 1, 0.4, wait);
    else if (fire === 'rocket' || fire === 'salvo') for (let i = 0; i < (fire === 'salvo' ? 3 : 1); i++) this.puff(x - Math.sin(turn) * (1.4 + i), y - 0.4, z - Math.cos(turn) * (1.4 + i), fire === 'salvo' ? 0.8 : 0.34, fire === 'salvo' ? 1.9 : 0.9, 0xf3efe7, 0xe6e1d8, 0.6, 0.6, wait);
  }

  /** One volley of a company at a point. `wide` is how far its shots stray there. */
  private volley(view: View, id: number, fire: Fire, tx: number, ty: number, tz: number, wide: number, most = 99): void {
    const map = view.world.map, from = this.armies.muzzles(view.world, id), n = from.length, floor = (x: number, z: number): number => Math.max(map.waterLevel, groundAt(map, x, z));
    if (!n) return;
    const skip = Math.max(1, Math.ceil(n / Math.min(most, fire === 'musket' || fire === 'rifle' ? 9 : fire === 'arrow' ? 14 : 20))), first = Math.floor(Math.random() * skip);
    for (let i = first; i < n; i += skip) {
      const { x, y, z, turn } = from[i], wait = (fire === 'cannon' || fire === 'shell' || fire === 'salvo' ? (i / n) * 0.6 : Math.random() * 0.5) + 0.02, aim = (spread = wide): [number, number, number] => { const bx = tx + any(spread), bz = tz + any(spread); return [bx, ty > -1e5 ? ty + any(2) : floor(bx, bz) + 0.4, bz]; };
      if (fire !== 'bombs' && fire !== 'arrow' && (fire !== 'rocket' || n < 9 || i % 3 === 0)) this.report(x, y, z, turn, fire, wait);
      switch (fire) {
        case 'arrow': this.shoot(x, y, z, ...aim(), 'arrow', 1, wait); break;
        case 'musket': case 'rifle': { const [bx, by, bz] = aim(); this.raise(bx, by - 0.4, bz, 0.5, 0.9, 0.3, 0.4); break; }
        case 'burst': for (let k = 0; k < (n > 9 ? 2 : 5); k++) { const w = wait + k * 0.16; if (k) this.flash(x, y, z, 0.5, w, 0.08); this.shoot(x, y, z, ...aim(), 'tracer', 1, w); } break;
        case 'cannon': this.shoot(x, y, z, ...aim(wide * 0.8), 'ball', 1, wait); break;
        case 'shell': this.shoot(x, y, z, ...aim(wide * 0.7), 'shell', 1, wait); break;
        case 'rocket': if (n < 9 || i % 3 === 0) this.shoot(x, y, z, ...aim(), 'rocket', 0.7, wait, y > ty + 8 ? 0 : 0.05); break;
        case 'salvo': for (let k = 0; k < 4; k++) this.shoot(x + any(1.2), y, z + any(1.2), ...aim(wide * 1.5), 'rocket', 1.15, wait + k * 0.2, 0.3); break;
        case 'bombs': 
          // Every other one drops a bomb that falls almost straight down. The rest fire on what is below.
          if (i % 2) { const [bx, by, bz] = aim(wide); this.shoot(x, y, z, x + (bx - x) * 0.4, by - 0.4 + floor(x + (bx - x) * 0.4, z + (bz - z) * 0.4) - floor(bx, bz), z + (bz - z) * 0.4, 'bomb', 1, wait); }
          else for (let k = 0; k < 4; k++) this.shoot(x, y, z, ...aim(), 'tracer', 1, wait + k * 0.12);
          break;
      }
    }
  }

  private land(view: View, f: Flight): void {
    const water = f.by < view.world.map.waterLevel + 0.6 && groundAt(view.world.map, f.bx, f.bz) < view.world.map.waterLevel;
    switch (f.kind) {
      case 'stone': this.raise(f.bx, f.by, f.bz, 0.55 * f.size, 0.9, 0.3, 0.5); break;
      case 'tracer': if (Math.random() < 0.5) this.raise(f.bx, f.by, f.bz, 0.5, 0.7, 0.3, 0.4); break;
      case 'ball': case 'shell': this.burst(f.bx, f.by, f.bz, 1, water); break;
      case 'rocket': this.burst(f.bx, f.by, f.bz, f.size, water); break;
      case 'bomb': this.burst(f.bx, f.by, f.bz, 1.35, water); break;
    }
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
      case 'wall-hit': { const t = town(e.townId); if (t) { const [x, y, z] = wall(t, e.section); for (let i = 0; i < 3; i++) this.raise(x, y + Math.random() * 3, z, 1.4, 1.5, 4, 0.5, 0xd2c5ae); for (const c of gunsAt(world, t.id)) if (canSee(world, me, c) && world.tick - (this.shelled.get(c.id) ?? -99) >= 9) { this.shelled.set(c.id, world.tick); this.volley(view, c.id, lookOf(c).fire, x, y + 2.5, z, 7, 1); } } break; }
      case 'mound-hit': { const t = town(e.townId), c = world.companies.find(c => c.id === e.companyId); if (t && c) { const l = Math.hypot(c.x - t.x, c.z - t.z) || 1, x = t.x + ((c.x - t.x) / l) * (WALL_RADIUS + 5), z = t.z + ((c.z - t.z) / l) * (WALL_RADIUS + 5); this.volley(view, c.id, lookOf(c).fire, x, groundAt(map, x, z), z, 9, 2); } break; }
      case 'breach': { const t = town(e.townId); if (t) { const [x, y, z] = wall(t, e.section); for (let i = 0; i < 34; i++) this.raise(x, y + Math.random() * 4, z, 2.8, 3.6, 10, 0.6, 0xd2c5ae); // Blocks burst outwards and roll down the slope.
        const l = Math.hypot(x - t.x, z - t.z) || 1, ox = (x - t.x) / l, oz = (z - t.z) / l;
        for (let i = 0; i < 26; i++) { const along = any(18), far = 3 + Math.random() * 9, ax = x + oz * along, az = z - ox * along, bx = ax + ox * far + any(3), bz = az + oz * far + any(3); this.shoot(ax, groundAt(map, ax, az) + 1.5 + Math.random() * 4, az, bx, groundAt(map, bx, bz) + 0.2, bz, 'stone', 1.4 + Math.random() * 1.6); }
        this.burn(x - (x - t.x) * 0.16, groundAt(map, x, z) + 1, z - (z - t.z) * 0.16, 1.5, 26); } break; }
      case 'town-captured': { const t = town(e.townId); if (t) for (let i = 0; i < 4; i++) { const a = i * 1.7 + t.id, x = t.x + Math.sin(a) * 22, z = t.z + Math.cos(a) * 22; this.burn(x, groundAt(map, x, z) + 3, z, 1.2, 16 + i * 4); } break; }
      case 'turning-finished': { const t = town(e.townId); if (t) for (let i = 0; i < 150; i++) { const a = Math.random() * 6.28, r = 12 + Math.sqrt(Math.random()) * 28, x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r; this.raise(x, groundAt(map, x, z), z, 3.4, 4, 2, 0.42); } break; }
      case 'built': { const t = town(e.townId); if (t) { const a = ((e.plot + 0.5) / 12) * Math.PI * 2, x = t.x + Math.sin(a) * 18, z = t.z + Math.cos(a) * 18; for (let i = 0; i < 8; i++) this.raise(x, groundAt(map, x, z), z, 1.7, 1.6, 7, 0.4); } break; }
      case 'volley': {
        const c = world.companies.find(c => c.id === e.companyId), t = world.companies.find(c => c.id === e.targetId);
        if (c && canSee(world, me, c)) {
          const o = t ?? world.towns.find(t => t.id === e.targetId);
          if (o) this.volley(view, c.id, lookOf(c).fire, o.x, t?.kind === 'planes' ? groundAt(map, o.x, o.z) + 22 : t ? -1e6 : groundAt(map, o.x, o.z) + 4, o.z, t ? 8 : 16);
        }
        break;
      }
      case 'stones': {
        const t = town(e.townId), c = world.companies.find(c => c.id === e.targetId);
        if (t && c) { const l = Math.hypot(c.x - t.x, c.z - t.z) || 1, wx = t.x + ((c.x - t.x) / l) * WALL_RADIUS, wz = t.z + ((c.z - t.z) / l) * WALL_RADIUS; for (let i = 0; i < 8; i++) { const x = wx + any(8), z = wz + any(8), bx = c.x + any(6), bz = c.z + any(6); this.shoot(x, groundAt(map, x, z) + 5.5, z, bx, groundAt(map, bx, bz), bz, 'stone', 1.25); } }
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
        else if (p.kind === 'kiln' && t.age < 4 && n % 3 === i % 3) this.puff(x, groundAt(map, x, z) + (t.age === 0 ? 3.2 : 5.2), z, 0.7, 4.6, 0xbdb5ac, S.smoke, 1.8, 0.2);
      });
      // Tall chimneys smoke in round white clouds that lean with the wind.
      if (!t.turning) chimneys(t).forEach(([cx, cy, cz, size], i) => { if (n % 4 === i % 4) this.puff(t.x + cx, groundAt(map, t.x + cx, t.z + cz) + cy, t.z + cz, size, 6.5, 0xd8d0c6, 0xf4f0ea, 1.7, 0.2); });
      if (t.turning) for (let i = 0; i < 3; i++) this.raise(t.x, top, t.z, 1.7, 2.6, 24, 0.34);
      if (t.storm && n % 2 === 0) for (let i = 0; i < 2; i++) this.raise(t.x, top, t.z, 1.8, 2, 20, 0.35);
    }
    const was = this.was; this.was = new Map();
    for (const c of world.companies) {
      if (!canSee(world, me, c) || c.kind === 'ships' || c.kind === 'planes') continue;
      const [ox, oz] = was.get(c.id) ?? [c.x, c.z], riders = c.kind === 'riders';
      this.was.set(c.id, [c.x, c.z]);
      // Only feet that really move raise dust.
      if (Math.hypot(c.x - ox, c.z - oz) < 0.2 || !near(c.x, c.z)) continue;
      if (riders || n % 2 === c.id % 2) for (let i = 0; i < (riders ? 3 : 1); i++) this.raise(c.x - c.fx * 3, groundAt(map, c.x, c.z), c.z - c.fz * 3, riders ? 1.6 : 1.1, 1.7, 7, riders ? 0.34 : 0.22);
    }
    for (const c of world.carts) {
      const rail = world.roads.find(r => r.id === c.roadId)?.way === 'rail';
      if ((!rail && world.towns.find(t => t.owner === c.owner && t.capital)?.age !== 4) || !near(c.x, c.z) || !canSee(world, me, c)) continue;
      const l = Math.hypot(c.x - (was.get(c.id)?.[0] ?? c.x), c.z - (was.get(c.id)?.[1] ?? c.z)) || 1, dx = (c.x - (was.get(c.id)?.[0] ?? c.x)) / l, dz = (c.z - (was.get(c.id)?.[1] ?? c.z)) / l;
      this.was.set(c.id, [c.x, c.z]);
      this.puff(c.x + dx * 2.6, groundAt(map, c.x, c.z) + 4.4, c.z + dz * 2.6, rail ? 0.72 : 0.42, rail ? 3.6 : 2.4, 0xe4dfd7, 0xf8f5ef, 1.5, 0.15);
    }
    // Ships with fires in them smoke wherever they go.
    for (const c of world.companies) if (c.kind === 'ships' && c.gear > 3 && canSee(world, me, c) && near(c.x, c.z)) for (const m of this.armies.muzzles(world, c.id)) if (n % 2 === 0 || m.speed > 1) { const back = c.gear > 5 ? 14 : 10.5; this.puff(m.x - Math.sin(m.turn) * back, map.waterLevel + (c.gear > 5 ? 6.4 : 7.8), m.z - Math.cos(m.turn) * back, 0.5, 3.2, 0x6b625c, 0xcfc8bf, 1.1, 0.2); }
    for (const f of this.fires) if (f.age < f.life * 0.85) this.puff(f.x, f.y + f.size * 1.1, f.z, f.size * 0.62, 5, SOOT, S.smoke, 2.3, f.size * 0.4);
  }

  /** Thin white lines behind the wings of aircraft that are up. */
  private contrails(view: View): void {
    const { world, me } = view;
    for (const c of world.companies) if (c.kind === 'planes' && (c.state === 'marching' || c.state === 'fighting') && canSee(world, me, c)) for (const m of this.armies.muzzles(world, c.id)) if (m.speed > 12 && m.high > 8) {
      const jet = c.gear > 5, w = jet ? 3.7 : 4.8, back = jet ? 4.5 : 0.6, cos = Math.cos(m.turn), sin = Math.sin(m.turn);
      for (const s of [-1, 1]) this.trails.add(`${c.id}.${m.i}.${s}`, m.x + cos * w * s - sin * back, m.y + 0.5, m.z - sin * w * s - cos * back, jet ? 1.8 : 1.1, jet ? 0.3 : 0.2);
    }
  }

  update(view: View): void {
    const { dt, time } = view;
    for (const l of this.armies.takeLosses()) {
      if (l.kind === 'plane') { const y = groundAt(view.world.map, l.x, l.z); this.flash(l.x, l.y, l.z, 2.6, 0, 0.3); for (let i = 0; i < 7; i++) this.puff(l.x, l.y - (i / 7) * (l.y - y), l.z, 1.1, 2.6, SOOT, 0x9a8f86, 0.6, 1.4, i * 0.09); this.shoot(l.x, l.y, l.z, l.x + any(8), y, l.z + any(8), 'bomb', 1, 0); this.burn(l.x, y, l.z, 1.3, 14, true); }
      else { this.burst(l.x, l.y, l.z, l.kind === 'ship' ? 1.9 : 1.4); this.burn(l.x, l.y, l.z, l.size, l.kind === 'ship' ? 6 : 15, l.kind === 'vehicle'); }
    }
    this.contrails(view); this.trails.update(dt);
    this.clock += dt;
    if (this.clock > 0.25) { this.clock %= 0.25; this.always(view); }
    this.smoke.begin(); this.haze.begin(); this.flames.begin(); this.wrecks.begin(); this.arrows.begin(); this.stones.begin(); this.tracers.begin(); this.rockets.begin(); this.lights.begin(); this.lumps.begin();

    const drift = (list: Puff[]): Puff[] => list.filter(p => {
      if ((p.age += dt) >= p.life) return false;
      if (p.age < 0) return true;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy *= 1 - dt * 0.25;
      return true;
    });
    this.puffs = drift(this.puffs); this.dust = drift(this.dust);
    for (const p of this.puffs) if (p.age > 0) { const t = p.age / p.life; this.smoke.add(p.x, p.y, p.z, p.life * 9, p.size * (0.5 + t * 1.7) * (1 - Math.max(0, t - 0.72) / 0.28), mix(p.colour, p.to, Math.min(1, t * 2.6))); }
    for (const p of this.dust) { const t = p.age / p.life; this.haze.add(p.x, p.y, p.z, p.size * (0.7 + t * 1.3), p.colour, p.soft * Math.min(1, t * 7) * (1 - t), p.seed); }

    this.fires = this.fires.filter(f => (f.age += dt) < f.life);
    for (const f of this.fires) {
      const left = Math.min(1, (f.life - f.age) / 3) * Math.min(1, f.age * 2);
      this.flames.add(f.x, f.y + 0.1, f.z, Math.sin(time * 9 + f.x) * 0.5, f.size * left * (0.85 + Math.sin(time * 13 + f.z) * 0.18), 0xffffff);
      if (f.wreck) this.wrecks.add(f.x, f.y - Math.max(0, 1 - left) * 0.8, f.z, f.x * 3, 1.25);
    }
    // The hearth in front of a longhouse never goes out.
    for (const t of view.world.towns) if (t.age === 0 && !t.turning && sightAt(view.world, view.me, t.x, t.z) === 2) this.flames.add(t.x, groundAt(view.world.map, t.x, t.z + 8.8) + 0.1, t.z + 8.8, Math.sin(time * 7) * 0.4, 0.9 + Math.sin(time * 11 + t.id) * 0.14);

    this.flashes = this.flashes.filter(f => (f.age += dt) < f.life);
    for (const f of this.flashes) if (f.age >= 0) this.lights.add(f.x, f.y, f.z, f.x * 7 + f.z, f.size * (1 - (f.age / f.life) * 0.7), 0xffffff);
    this.clods = this.clods.filter(c => (c.age += dt) < c.life);
    for (const c of this.clods) { c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; c.vy -= 13 * dt; if (c.y < c.floor) { c.y = c.floor; c.vy = 0; c.vx = c.vz = 0; } this.lumps.add(c.x, c.y, c.z, c.size * 40 + c.age * 2, c.size * Math.min(1, (c.life - c.age) * 3), 0xffffff, c.vy ? c.age * 3 : 0); }

    this.flights = this.flights.filter(f => {
      if ((f.age += dt) < f.life) return true;
      this.land(view, f);
      return false;
    });
    for (const f of this.flights) if (f.age > 0) {
      const t = f.age / f.life, d = Math.hypot(f.bx - f.ax, f.bz - f.az), lob = d * f.lob, fallen = f.kind === 'bomb' ? t * t : t;
      const x = f.ax + (f.bx - f.ax) * t, y = f.ay + (f.by - f.ay) * fallen + 4 * lob * t * (1 - t), z = f.az + (f.bz - f.az) * t, turn = Math.atan2(f.bx - f.ax, f.bz - f.az), tip = -Math.atan2(4 * lob * (1 - 2 * t) + (f.by - f.ay) * (f.kind === 'bomb' ? 2 * t : 1), Math.max(d, 0.5));
      const pool = f.kind === 'arrow' ? this.arrows : f.kind === 'tracer' || f.kind === 'shell' ? this.tracers : f.kind === 'rocket' || f.kind === 'bomb' ? this.rockets : this.stones;
      pool.add(x, y, z, turn, f.kind === 'shell' ? 1.5 : f.kind === 'bomb' ? 0.8 : f.size, 0xffffff, f.kind === 'stone' || f.kind === 'ball' ? f.age * 7 : tip);
      if (f.kind === 'rocket' && (f.trail += dt) > 0.05) { f.trail = 0; this.raise(x, y - 0.4, z, 0.8 * f.size, 1.3, 0.2, 0.6, 0xf3efe7); }
    }
    this.smoke.end(); this.haze.end(); this.flames.end(); this.wrecks.end(); this.arrows.end(); this.stones.end(); this.tracers.end(); this.rockets.end(); this.lights.end(); this.lumps.end();
  }

  dispose(): void { this.haze.dispose(); this.trails.dispose(); }
}
