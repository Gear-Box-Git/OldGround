/**
 * Companies as soldiers, guns, vehicles, ships and aircraft. The simulation moves the company; here each
 * man and each machine keeps his place in it, walks, takes aim, falls and runs. Nothing here feeds back
 * into the match. What a company looks like is in looks.ts.
 */
import * as THREE from 'three';
import { atPeace, cellOf, WALL_RADIUS, WALL_SECTIONS } from '../../sim/geometry.ts';
import { Ground } from '../../sim/types.ts';
import { aloft } from '../../sim/systems/air.ts';
import type { Company, SimEvent, World } from '../../sim/index.ts';
import { canSee } from '../../sim/view.ts';
import { airstrip, parked, STRIP } from '../airstrip.ts';
import { groundAt } from '../ground.ts';
import { gunsAt } from '../guns.ts';
import { depth, lookOf, MODELS, pieces, place, type Look, type ModelName } from '../looks.ts';
import { landMaterial } from '../materials.ts';
import { STANCE } from '../models/aircraft.ts';
import { banner } from '../models/figures.ts';
import { TEAMS } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import { ribbonMaterial } from '../ribbon.ts';
import { tickOf, type Layer, type View } from '../view.ts';

/**
 * What we remember of each man or machine: where it is, its heading, its stride or how far its wheels have
 * turned, how fast it goes, and how far the weapon is down. For what has a turret the last of these is where
 * the turret looks. For aircraft the last four are how far it leans, how high it flies, how fast it goes and
 * what it is doing (Stage).
 */
const MAN = 7;
/** What an aircraft is doing. It leaves along its runway and comes back along it. */
const Stage = { Parked: 0, Leaving: 1, Flying: 2, Coming: 3, Landing: 4, Taxiing: 5 } as const;
interface Shown {
  /** The company itself, which the world may drop a moment before we are told. */
  of: Company;
  x: number; z: number; fx: number; fz: number; tick: number; px: number; pz: number;
  men: Float32Array; count: number;
  /** The trucks they ride in, and whether they are aboard. */
  trucks: Float32Array | null;
  look: Look; cloth: number; alive: number;
  /** When it last shot, and at what. */
  shot: number; target: number;
}
interface Fallen { x: number; y: number; z: number; turn: number; model: ModelName; size: number; cloth: number; age: number; side: number; how: 'man' | 'rider' | 'gun' | 'ship' }

/** The end of a barrel, and the way it points. */
export interface Muzzle { x: number; y: number; z: number; turn: number; speed: number; /** How high it flies. */ high: number; /** Which of the company's models it belongs to. */ i: number }
/** A machine that was just destroyed, for smoke and fire. */
export interface Loss { x: number; y: number; z: number; size: number; kind: 'vehicle' | 'ship' | 'plane' }

/** Seconds a man lies where he fell, and how many can lie there at once. */
const LIE = 14, MOST_FALLEN = 320;
/** Of a company that digs, this many are seen above ground. */
const AT_THE_MOUTH = 6;
/** How high aircraft fly over the ground, and how wide they circle. */
const ALOFT = 22, CIRCLE = 22;
/** Height of the tallest building in a town of each age, which aircraft fly over. */
const HALLS = [10, 14, 15, 30, 21, 35, 45];
/** How cloth on a pole waves. */
const CLOTH = { flutter: 0.2 };
/** Metal parts that never bend. Everything else has legs, wheels or a weapon that moves. */
const STIFF: ReadonlySet<ModelName> = new Set(['carTurret', 'tankTurret', 'warboat', 'gunship', 'ironclad', 'warship', 'propeller', 'spinner', 'undercarriage', 'jet']);

/** Among trees a banner is carried high, so it can be seen. */
const forest = (view: View, x: number, z: number): boolean => view.world.map.ground[cellOf(view.world.map, x, z)] === Ground.Forest;
const nearestTurn = (from: number, to: number): number => { const d = (to - from) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };
const toward = (from: number, to: number, most: number): number => from + Math.max(-most, Math.min(most, nearestTurn(from, to)));
const empty = (n: number): Float32Array => new Float32Array(n * MAN).fill(NaN);

export class ArmyLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly pools = new Map<ModelName, Pool>();
  private readonly posed = { posed: true };
  private readonly bending = landMaterial(this.posed);
  private readonly stiff = landMaterial();
  /** One for each trade, plain and for standing troops. */
  private readonly banners = new Map<string, Pool>();
  private readonly waving = landMaterial(CLOTH);
  private readonly rings: Pool;
  private readonly shown = new Map<number, Shown>();
  private fallen: Fallen[] = [];
  private losses: Loss[] = [];
  private readonly eye = new Eye();
  /** Seconds, from the last update. Events come without a clock. */
  private now = 0;
  private far = false;

  constructor() {
    const ring = new THREE.RingGeometry(6.1, 6.6, 44).rotateX(-Math.PI / 2);
    ring.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(ring.attributes.position.count * 3).fill(1), 3));
    const m = ribbonMaterial(-6); m.opacity = 0.9; m.depthTest = false;
    this.rings = new Pool(this.root, ring, m, 16, false);
    this.rings.mesh.renderOrder = 4;
  }

  private banner(c: Company): Pool {
    const standing = c.standing && !c.scouts, key = `${c.scouts ? 'scouts' : c.kind}${standing}`;
    let p = this.banners.get(key);
    if (!p) { this.banners.set(key, p = new Pool(this.root, banner(standing, c.scouts ? null : c.kind), this.waving, 16, true, CLOTH)); p.begin(); }
    return p;
  }

  /** Models are made when the first of them comes into sight, so a match pays only for the ages it reaches. */
  private pool(name: ModelName): Pool {
    let p = this.pools.get(name);
    if (!p) {
      const stiff = STIFF.has(name);
      this.pools.set(name, p = new Pool(this.root, MODELS[name](), stiff ? this.stiff : this.bending, 16, true, stiff ? null : this.posed));
      p.begin(); p.lod(this.far);
    }
    return p;
  }

  events(events: readonly SimEvent[], view: View): void {
    for (const e of events) {
      if (e.type === 'volley') { const s = this.shown.get(e.companyId); if (s) { s.shot = this.now; s.target = e.targetId; } }
      else if (e.type === 'wall-hit') { for (const c of gunsAt(view.world, e.townId)) { const s = this.shown.get(c.id); if (s && this.now - s.shot > 0.9) { s.shot = this.now; s.target = e.townId; } } }
      else if (e.type === 'destroyed') { const s = this.shown.get(e.companyId); if (s) { for (let i = 0; i < s.count; i++) this.fall(view, s, i, s.alive); this.shown.delete(e.companyId); } }
    }
  }

  /** Where the shots of a company come from, or nothing when it is not on show. */
  muzzles(world: World, id: number): Muzzle[] {
    const s = this.shown.get(id), out: Muzzle[] = [];
    if (!s) return out;
    const { look } = s, [up, on] = look.muzzle;
    for (let i = 0; i < s.count; i++) {
      const o = i * MAN, x = s.men[o], z = s.men[o + 1];
      if (Number.isNaN(x)) continue;
      const turn = look.turret ? s.men[o + 5] : s.men[o + 2], y = look.gait === 'water' ? world.map.waterLevel : groundAt(world.map, x, z) + (look.gait === 'air' ? s.men[o + 4] : 0);
      out.push({ x: x + Math.sin(turn) * on * look.size, y: y + up * look.size, z: z + Math.cos(turn) * on * look.size, turn, speed: s.men[o + (look.gait === 'air' ? 5 : 4)], high: look.gait === 'air' ? s.men[o + 4] : 0, i });
    }
    return out;
  }

  /** Machines lost since the last time somebody asked. */
  takeLosses(): Loss[] { const l = this.losses; this.losses = []; return l; }

  update(view: View): void {
    const { world, me } = view;
    this.now = view.time; this.eye.look(view.camera); this.far = view.zoom > 230;
    const all = [...this.pools.values(), ...this.banners.values(), this.rings];
    for (const p of all) { p.begin(); p.lod(this.far); }
    const here = new Set<number>();
    for (const c of world.companies) {
      if (!canSee(world, me, c)) continue;
      here.add(c.id); this.company(view, c);
    }
    // Whoever fell in a tick that is not over yet stands until it is, and then its men go down.
    const between = tickOf(view) !== world.tick, alive = between ? new Set(world.companies.map(c => c.id)) : here;
    for (const [id, s] of this.shown) if (!here.has(id)) { if (between && !alive.has(id)) this.company(view, { ...s.of, men: s.alive }); else this.shown.delete(id); }
    this.fallen = this.fallen.filter(f => (f.age += view.dt) < LIE);
    for (const f of this.fallen) this.lie(world, f);
    for (const p of this.pools.values()) p.end();
    for (const p of this.banners.values()) p.end();
    this.rings.end();
  }

  /** Down in half a second, then still, then slowly into the ground. A ship leans over and goes under. */
  private lie(world: World, f: Fallen): void {
    if (!this.eye.sees(f.x, f.y, f.z, f.how === 'ship' ? 16 : 5)) return;
    if (f.how === 'ship') { const t = f.age / LIE; this.pool(f.model).add(f.x, world.map.waterLevel - t * t * 9, f.z, f.turn, f.size, f.cloth, -t * 0.5, f.side * t * 0.7); return; }
    if (f.how === 'gun') { const t = Math.min(1, f.age / 0.6), y = groundAt(world.map, f.x, f.z) - Math.max(0, f.age - LIE + 2.5) * 0.7; this.pool(f.model).add(f.x, y + t * 0.25, f.z, f.turn, f.size, f.cloth, t * 0.12, f.side * t * t * 0.62).pose(f.age < 0.6 ? f.age : 0.6, 0.25); return; }
    const t = Math.min(1, f.age / 0.5), sink = Math.max(0, f.age - LIE + 2.5) * 0.4, rider = f.how === 'rider';
    this.pool(f.model).add(f.x, groundAt(world.map, f.x, f.z) + t * (rider ? 0.35 : 0.42) - sink, f.z, f.turn, f.size, f.cloth, rider ? 0 : -t * t * 1.5, rider ? f.side * t * t * 1.45 : f.side * t * 0.3).pose(rider ? 0.5 : 0.35, rider ? 0.5 : 0.3);
  }

  private down(f: Omit<Fallen, 'age'>): void {
    if (this.fallen.length >= MOST_FALLEN) this.fallen.shift();
    this.fallen.push({ ...f, age: 0 });
  }

  /** Piece `i` is lost, and `men` of its crew with it. */
  private fall(view: View, s: Shown, i: number, men = s.look.per): void {
    const o = i * MAN, x = s.men[o], z = s.men[o + 1], turn = s.men[o + 2], { look, cloth } = s, side = i % 2 ? 1 : -1;
    if (Number.isNaN(x)) return;
    const y = groundAt(view.world.map, x, z), size = look.size;
    switch (look.gait) {
      case 'foot': this.down({ x, y, z, turn, model: look.model, size, cloth, side, how: 'man' }); break;
      case 'horse': this.down({ x, y, z, turn, model: look.model, size, cloth, side, how: 'rider' }); break;
      case 'gun': for (let k = 0; k < Math.min(men, look.posts!.length); k++) this.crewman(view, s, i, k); this.down({ x, y, z, turn, model: look.model, size, cloth, side, how: 'gun' }); break;
      case 'wheels': this.losses.push({ x, y, z, size: 1.5, kind: 'vehicle' }); break;
      case 'water': this.down({ x, y: view.world.map.waterLevel, z, turn, model: look.model, size, cloth, side, how: 'ship' }); this.losses.push({ x, y: view.world.map.waterLevel + 2, z, size: 2.4, kind: 'ship' }); break;
      case 'air': this.losses.push({ x, y: y + s.men[o + 4], z, size: 1.4, kind: 'plane' }); break;
    }
  }

  private crewman(view: View, s: Shown, i: number, k: number): void {
    const o = i * MAN, turn = s.men[o + 2], [right, front] = s.look.posts![k], x = s.men[o] + Math.cos(turn) * right + Math.sin(turn) * front, z = s.men[o + 1] - Math.sin(turn) * right + Math.cos(turn) * front;
    this.down({ x, y: groundAt(view.world.map, x, z), z, turn, model: s.look.crew!, size: 1.32, cloth: s.cloth, side: k % 2 ? 1 : -1, how: 'man' });
  }

  /** The enemy it is fighting hand to hand. */
  private foe(view: View, c: Company): Company | null {
    let best: Company | null = null, near = 12;
    for (const e of view.world.companies) {
      if (atPeace(view.world, e.owner, c.owner) || e.state === 'mustering' || e.kind === 'planes' || !canSee(view.world, view.me, e)) continue;
      const d = Math.hypot(e.x - c.x, e.z - c.z);
      if (d < near) { near = d; best = e; }
    }
    return best;
  }

  /** Whether a siege crew stands at a wall that still holds. */
  private battering(view: View, c: Company): boolean {
    if (c.order.type !== 'attack') return false;
    const id = c.order.targetId, t = view.world.towns.find(t => t.id === id);
    if (!t || t.owner === c.owner || !t.walls.length || Math.hypot(c.x - t.x, c.z - t.z) > WALL_RADIUS + 12) return false;
    const section = Math.round((Math.atan2(c.x - t.x, c.z - t.z) / (Math.PI * 2)) * WALL_SECTIONS + WALL_SECTIONS) % WALL_SECTIONS;
    return t.walls[section] > 0;
  }

  /** What we remember of this company, brought up to date with how many it has left. */
  private recall(view: View, c: Company): Shown {
    const look = lookOf(c), count = pieces(look, c.men), was = this.shown.get(c.id);
    // New gear makes new men of them, on the same spot.
    let s = was && was.look === look ? was : undefined;
    if (!s) this.shown.set(c.id, s = { of: c, x: c.x, z: c.z, fx: c.fx, fz: c.fz, tick: tickOf(view), px: c.x, pz: c.z, men: empty(Math.max(count, pieces(look, c.maxMen))), count, trucks: look.ride ? empty(Math.ceil(c.maxMen / look.ride.per)) : null, look, cloth: TEAMS[c.owner].cloth, alive: c.men, shot: -99, target: -1 });
    if (s.tick !== tickOf(view)) { s.px = s.x; s.pz = s.z; s.x = c.x; s.z = c.z; s.tick = tickOf(view); }
    // Men of a gun's crew fall beside it while the gun itself stands.
    if (look.gait === 'gun' && c.men < s.alive) for (let k = c.men; k < s.alive; k++) { const i = Math.floor(k / look.per), at = k % look.per; if (i < s.count && at < look.posts!.length && i < count && !Number.isNaN(s.men[i * MAN])) this.crewman(view, s, i, at); }
    // Men fall in the front ranks, and the last man of all runs up into the gap.
    while (s.count > count) {
      const i = look.per > 1 ? s.count - 1 : Math.floor(Math.random() * Math.min(s.count, c.frontage * 1.5)), last = s.count - 1;
      this.fall(view, s, i, 1);
      if (i !== last) s.men.copyWithin(i * MAN, last * MAN, (last + 1) * MAN);
      s.men.fill(NaN, last * MAN, (last + 1) * MAN); s.count--;
    }
    if (s.count < count) { if (s.men.length < count * MAN) { const more = empty(count); more.set(s.men); s.men = more; } s.count = count; }
    s.alive = c.men;
    return s;
  }

  private company(view: View, c: Company): void {
    const map = view.world.map, { time, dt } = view, s = this.recall(view, c), { look } = s;
    const jump = Math.hypot(s.x - s.px, s.z - s.pz) > 20 ? 1 : view.blend, x = s.px + (s.x - s.px) * jump, z = s.pz + (s.z - s.pz) * jump, ease = Math.min(1, dt * 5);
    s.fx += (c.fx - s.fx) * ease; s.fz += (c.fz - s.fz) * ease;
    const l = Math.hypot(s.fx, s.fz) || 1, fx = s.fx / l, fz = s.fz / l;
    const picked = view.selected.has(c.id), ring = (rx: number, ry: number, rz: number, size: number): void => { if (picked || view.hovered === c.id) this.rings.add(rx, ry + 0.6, rz, 0, size, picked ? 0xc9fff8 : 0xffffff); };
    if (look.gait === 'air') { this.wing(view, c, s, x, z, fx, fz, ring); return; }
    const water = look.gait === 'water', onScreen = this.eye.sees(x, water ? map.waterLevel : groundAt(map, x, z), z, water ? 40 : 26);
    if (look.gait === 'foot' || look.gait === 'horse') this.ranks(view, c, s, x, z, fx, fz, onScreen); else this.machines(view, c, s, x, z, fx, fz, onScreen);
    if (!onScreen) return;
    ring(x, water ? map.waterLevel : groundAt(map, x, z), z, water ? 2.4 : look.gait === 'wheels' ? 1.7 : look.gait === 'gun' ? 1.5 : 1);
    if (c.state === 'broken' || water) return;
    // The banner goes with the front of the company. On wheels it flies from the first of them.
    const first = look.gait === 'wheels' && !Number.isNaN(s.men[0]), bx = first ? s.men[0] - Math.sin(s.men[2]) * 2.2 : x + fz * 0.7 + fx * 1.2, bz = first ? s.men[1] - Math.cos(s.men[2]) * 2.2 : z - fx * 0.7 + fz * 1.2;
    // From high up it grows, so that it can still be told whose it is and what they are. It leans and shakes as their nerve goes.
    const size = (forest(view, bx, bz) ? 2.2 : first ? 1.25 : 1.55) * (1 + Math.min(1.6, Math.max(0, view.zoom - 120) / 150)), afraid = Math.max(0, 1 - c.nerve / 70);
    this.banner(c).add(bx, groundAt(map, bx, bz) + (first ? 0.9 : 0), bz, Math.PI * 0.12 + Math.sin(time * 0.9 + c.id) * 0.1, size, s.cloth, 0, -afraid * (0.62 + Math.sin(time * 7 + c.id) * 0.1));
  }

  /** Men on foot and on horses. */
  private ranks(view: View, c: Company, s: Shown, x: number, z: number, fx: number, fz: number, onScreen: boolean): void {
    const map = view.world.map, { time, dt } = view, { look, count } = s, riders = look.gait === 'horse', broken = c.state === 'broken', fighting = c.state === 'fighting', face = Math.atan2(fx, fz);
    const top = c.state === 'mustering' ? 2 : broken ? look.top * 1.25 : look.top, pool = this.pool(look.model);
    // In a fight the two front ranks close up until they meet.
    let push = 0, ux = 0, uz = 0;
    const foe = fighting ? this.foe(view, c) : null;
    if (foe) { const dx = foe.x - x, dz = foe.z - z, d = Math.hypot(dx, dz) || 1; ux = dx / d; uz = dz / d; push = Math.max(0, d / 2 - depth(look, c.frontage, count) / 2 - 0.75 - (lookOf(foe).long ?? 0)); }
    // After powder a company keeps its weapons levelled between two volleys.
    const shooting = look.aim !== undefined && time - s.shot < (look.fire === 'arrow' ? 1.5 : 3.4);
    const aboard = s.trucks ? this.trucks(view, c, s, x, z, fx, fz, onScreen) : null;

    for (let i = 0; i < count; i++) {
      let [right, front] = place(look, c.frontage, count, i);
      const jig = Math.sin(i * 12.9898 + c.id) * 43758.5453, r = jig - Math.floor(jig), r2 = (r * 7.13) % 1;
      right += (r - 0.5) * 0.24; front += (r2 - 0.5) * 0.24;
      if (broken) { right *= 1.7 + r * 1.2; front *= 1.5 + r2 * 2; }
      const beat = Math.sin(time * (4.2 + r * 1.6) + i * 2.1), jab = fighting ? Math.max(0, beat) : 0;
      let wx = x + fx * front + fz * right + ux * (push + jab * 0.45), wz = z + fz * front - fx * right + uz * (push + jab * 0.45);
      const m = s.men, o = i * MAN, truck = aboard ? (i % aboard.count) * MAN : -1;
      // They run to the tail of their truck and climb in.
      if (aboard?.riding) { wx = s.trucks![truck] - Math.sin(s.trucks![truck + 2]) * 1.5; wz = s.trucks![truck + 1] - Math.cos(s.trucks![truck + 2]) * 1.5; }
      if (Number.isNaN(m[o]) || Math.hypot(wx - m[o], wz - m[o + 1]) > 40) { m[o] = wx; m[o + 1] = wz; m[o + 2] = face; m[o + 3] = r * 6; m[o + 4] = 0; m[o + 5] = 0; }
      const dx = wx - m[o], dz = wz - m[o + 1], d = Math.hypot(dx, dz);
      if (aboard?.riding && d < 2.6) { m[o] = wx; m[o + 1] = wz; m[o + 4] = 0; continue; }
      const step = Math.min(d, (aboard?.riding ? 15 : top) * dt * (0.55 + r * 0.25 + d * 0.5));
      if (d > 1e-4) { m[o] += (dx / d) * step; m[o + 1] += (dz / d) * step; }
      const speed = dt > 0 ? step / dt : m[o + 4];
      m[o + 4] += (speed - m[o + 4]) * Math.min(1, dt * 8);
      const go = m[o + 4], look2 = foe ? Math.atan2(foe.x - m[o], foe.z - m[o + 1]) : (d > 0.9 || broken) && go > 0.6 ? Math.atan2(dx, dz) : face;
      m[o + 2] += nearestTurn(m[o + 2], look2) * Math.min(1, dt * 7);
      m[o + 3] += go * dt * (riders ? 1.35 : 2.1);

      // Spears come down when men fight or charge, and bows and guns come up when they shoot.
      const down = look.jab ?? 0, arm = fighting ? down : c.charging ? down * 0.9 : shooting ? look.aim! : 0;
      m[o + 5] += (arm - m[o + 5]) * Math.min(1, dt * 6);
      const since = time - s.shot - r * 0.5, kick = shooting && look.fire !== 'arrow' && since > 0 && since < 0.3 ? (0.3 - since) * 0.5 : 0;
      const swing = c.state === 'digging' || (fighting && c.kind === 'miners') ? 0.55 + beat * 0.75 : m[o + 5] - kick + (fighting ? jab * 0.14 : 0);
      const pace = Math.min(1, go / 2.2), stride = Math.sin(m[o + 3]) * (riders ? 0.62 : 0.72) * pace;
      const hop = Math.abs(Math.cos(m[o + 3])) * (riders ? 0.16 : 0.08) * pace, lean = broken ? 0.22 : riders ? Math.sin(m[o + 3] * 2) * 0.05 * pace : jab * 0.16 + pace * 0.05 - kick * 0.4;
      // Men off screen keep their places, but are not drawn.
      if (onScreen && (c.state !== 'digging' || i < AT_THE_MOUTH)) pool.add(m[o], groundAt(map, m[o], m[o + 1]) + hop, m[o + 1], m[o + 2], look.size, s.cloth, lean).pose(stride, swing);
    }
  }

  /** The trucks of motor infantry: in front of them on the road, behind them in a fight. */
  private trucks(view: View, c: Company, s: Shown, x: number, z: number, fx: number, fz: number, onScreen: boolean): { riding: boolean; count: number } {
    const ride = s.look.ride!, n = Math.max(1, Math.min(s.trucks!.length / MAN, Math.ceil(c.men / ride.per))), riding = c.state === 'marching' && !c.charging && view.time - s.shot > 3.4, back = depth(s.look, c.frontage, s.count) / 2 + 5.5;
    for (let i = 0; i < n; i++) {
      const right = riding ? (i % 2 ? 2 : -2) * (n > 1 ? 1 : 0) : (i - (n - 1) / 2) * 4.6, front = riding ? 4 - Math.floor(i / 2) * 8.5 : -back;
      this.roll(view, s.trucks!, i, x + fx * front + fz * right, z + fz * front - fx * right, Math.atan2(fx, fz), 13, 1.7);
      const o = i * MAN;
      if (onScreen) this.vehicle(view, 'truck', s.trucks!, o, 1, s.cloth, 0, 0);
    }
    return { riding, count: n };
  }

  /** Moves wheel number `i` of `list` towards its place. It turns as it goes, and never slides sideways far. */
  private roll(view: View, list: Float32Array, i: number, wx: number, wz: number, face: number, top: number, bend: number, held = face): void {
    const { dt } = view, o = i * MAN;
    if (Number.isNaN(list[o]) || Math.hypot(wx - list[o], wz - list[o + 1]) > 45) { list[o] = wx; list[o + 1] = wz; list[o + 2] = face; list[o + 3] = i; list[o + 4] = 0; list[o + 5] = held; }
    const dx = wx - list[o], dz = wz - list[o + 1], d = Math.hypot(dx, dz), step = Math.min(d, top * dt * (0.25 + d * 0.35));
    if (d > 1e-4) { list[o] += (dx / d) * step; list[o + 1] += (dz / d) * step; }
    list[o + 4] += ((dt > 0 ? step / dt : list[o + 4]) - list[o + 4]) * Math.min(1, dt * 6);
    const go = list[o + 4], to = d > 1.2 && go > 1 ? Math.atan2(dx, dz) : face;
    list[o + 2] = toward(list[o + 2], to, dt * bend * Math.min(1, 0.35 + go / 3));
    list[o + 3] = (list[o + 3] + go * dt * 1.6) % (Math.PI * 2);
  }

  /** Draws a machine lying on the slope under it. */
  private vehicle(view: View, model: ModelName, list: Float32Array, o: number, size: number, cloth: number, back: number, act: number): { x: number; y: number; z: number; rx: number; rz: number } {
    const map = view.world.map, turn = list[o + 2], sx = Math.sin(turn), cz = Math.cos(turn), x = list[o] - sx * back, z = list[o + 1] - cz * back;
    const f = groundAt(map, x + sx * 2, z + cz * 2), b = groundAt(map, x - sx * 2, z - cz * 2), r = groundAt(map, x + cz * 1.2, z - sx * 1.2), l = groundAt(map, x - cz * 1.2, z + sx * 1.2);
    const y = (f + b + r + l) / 4, rx = -Math.atan2(f - b, 4), rz = Math.atan2(r - l, 2.4);
    this.pool(model).add(x, y, z, turn, size, cloth, rx, rz).pose(list[o + 3], act);
    return { x, y, z, rx, rz };
  }

  /** Guns with their crews, everything on wheels, and ships. */
  private machines(view: View, c: Company, s: Shown, x: number, z: number, fx: number, fz: number, onScreen: boolean): void {
    const { time, dt, world } = view, { look, count } = s, gun = look.gait === 'gun', water = look.gait === 'water', fighting = c.state === 'fighting', face = Math.atan2(fx, fz), since = time - s.shot;
    let push = 0, ux = 0, uz = 0;
    const foe = fighting ? this.foe(view, c) : null;
    if (foe) { const dx = foe.x - x, dz = foe.z - z, d = Math.hypot(dx, dz) || 1; ux = dx / d; uz = dz / d; push = Math.max(-3, d / 2 - depth(look, c.frontage, count) / 2 - (look.long ?? 1.5) - 0.8); }
    const ram = look.model === 'ram', busy = ram && (fighting || this.battering(view, c)), top = c.state === 'mustering' ? 2 : c.state === 'broken' ? look.top * 1.2 : look.top;
    // Barrels turn to what they last shot at, for a few seconds.
    const aim = since < 6 ? world.companies.find(e => e.id === s.target && canSee(world, view.me, e)) ?? world.towns.find(t => t.id === s.target) : foe ?? undefined;
    for (let i = 0; i < count; i++) {
      let [right, front] = place(look, c.frontage, count, i);
      if (c.state === 'broken') { right *= 1.5; front *= 1.4; }
      const o = i * MAN, m = s.men;
      this.roll(view, m, i, x + fx * front + fz * right + ux * push, z + fz * front - fx * right + uz * push, foe ? Math.atan2(foe.x - m[o] || fx, foe.z - m[o + 1] || fz) : gun && aim && since < 6 ? Math.atan2(aim.x - m[o] || fx, aim.z - m[o + 1] || fz) : face, top, water ? 0.7 : gun ? 1.6 : 2, look.turret ? face : 0);
      if (look.turret) m[o + 5] = toward(m[o + 5], aim ? Math.atan2(aim.x - m[o], aim.z - m[o + 1]) : m[o + 2], dt * 2.2);
      if (!onScreen) continue;
      if (water) { this.pool(look.model).add(m[o], world.map.waterLevel + Math.sin(time * 1.1 + i * 2 + c.id) * 0.1, m[o + 1], m[o + 2], look.size, s.cloth, Math.sin(time * 0.9 + i * 1.7 + c.id) * 0.018 - Math.min(0.03, m[o + 4] * 0.004), Math.sin(time * 0.8 + i * 3 + c.id) * 0.03); continue; }
      // A gun leaps back when it fires, then its crew runs it up again.
      const mine = since - (i / Math.max(1, count)) * 0.6, kick = mine > 0 && mine < 1 && (look.fire === 'cannon' || look.fire === 'shell') ? Math.min(1, mine * 14) * (1 - mine) * (gun ? 0.7 : 0.3) : 0;
      const rack = look.fire === 'salvo' ? (m[o + 5] += ((since < 7 ? 0.62 : 0) - m[o + 5]) * Math.min(1, dt * 2)) : 0;
      const lift = look.fire === 'cannon' ? -0.12 : 0, on = this.vehicle(view, look.model, m, o, look.size, s.cloth, kick, ram ? (busy ? Math.sin(time * 2.6 + i) * 0.13 : 0) : rack + lift);
      if (look.turret) { const t = look.turret, turn = m[o + 2], sin = Math.sin(turn), cos = Math.cos(turn), h = t.y * look.size, a = m[o + 5] - turn, tip = on.rx * Math.cos(a) - on.rz * Math.sin(a), roll = on.rz * Math.cos(a) + on.rx * Math.sin(a), f = t.z * look.size + Math.sin(on.rx) * h, side = -Math.sin(on.rz) * h;
        this.pool(t.model).add(on.x + sin * f + cos * side, on.y + h * Math.cos(on.rx) * Math.cos(on.rz) - Math.sin(on.rx) * t.z, on.z + cos * f - sin * side, m[o + 5], look.size, s.cloth, tip, roll); }
      if (look.crew) this.serve(view, c, s, i, busy, mine);
    }
  }

  /** The men around a gun: they walk with it, and load it between two shots. */
  private serve(view: View, c: Company, s: Shown, i: number, busy: boolean, since: number): void {
    const { look } = s, m = s.men, o = i * MAN, turn = m[o + 2], sin = Math.sin(turn), cos = Math.cos(turn), pace = Math.min(1, m[o + 4] / 1.6), map = view.world.map, pool = this.pool(look.crew!), ram = look.model === 'ram', work = since > 0.8 && since < 6;
    for (let k = 0; k < Math.min(look.posts!.length, c.men - i * look.per); k++) {
      const [right, front] = look.posts![k], x = m[o] + cos * right + sin * front, z = m[o + 1] - sin * right + cos * front;
      const beat = Math.sin(view.time * 3.1 + i * 2 + k * 1.7), walk = Math.sin(m[o + 3] * 1.2 + k * 1.6) * 0.6 * pace, lean = ram && busy ? Math.sin(view.time * 2.6 + i) * 0.1 : work && pace < 0.3 ? 0.12 + beat * 0.1 : 0;
      pool.add(x, groundAt(map, x, z), z, turn + (pace < 0.3 && !ram ? (right > 0 ? -0.6 : 0.6) : 0), 1.32, s.cloth, lean).pose(walk, !ram && work && pace < 0.3 ? 0.7 + beat * 0.5 : 0);
    }
  }

  /** Aircraft: in a row beside the strip, or in the air as an arrowhead that circles over its target. */
  private wing(view: View, c: Company, s: Shown, x: number, z: number, fx: number, fz: number, ring: (x: number, y: number, z: number, size: number) => void): void {
    const { world, dt, time } = view, { look, count } = s, map = world.map, up = aloft(c), home = world.towns.find(t => t.id === c.homeId), strip = home && airstrip(world, home), moving = Math.hypot(s.x - s.px, s.z - s.pz) > 0.8;
    const slot = strip ? world.companies.filter(o => o.kind === 'planes' && o.homeId === c.homeId && o.id < c.id).reduce((n, o) => n + o.maxMen, 0) : 0, pool = this.pool(look.model);
    const near = world.towns.filter(t => Math.hypot(t.x - x, t.z - z) < 160), half = STRIP.half, air = up ? ALOFT : 14;
    let mx = 0, my = 0, mz = 0, drawn = 0;
    for (let i = 0; i < count; i++) {
      const o = i * MAN, m = s.men, spot = strip ? parked(strip, slot + i) : null, rest = spot ?? { x: home?.x ?? c.x, z: home?.z ?? c.z, turn: 0 };
      if (Number.isNaN(m[o])) { const [r, f] = place(look, c.frontage, count, i); m[o] = up ? x + fx * f + fz * r : rest.x; m[o + 1] = up ? z + fz * f - fx * r : rest.z; m[o + 2] = up ? Math.atan2(fx, fz) : rest.turn; m[o + 3] = 0; m[o + 4] = up ? ALOFT : 0; m[o + 5] = up ? 24 : 0; m[o + 6] = up ? Stage.Flying : Stage.Parked; }
      const along = strip ? (m[o] - strip.x) * strip.dx + (m[o + 1] - strip.z) * strip.dz : 0;
      let stage = m[o + 6];
      if (up) { if (stage === Stage.Coming || stage === Stage.Landing) stage = Stage.Flying; else if (stage === Stage.Parked || stage === Stage.Taxiing) stage = strip && spot ? Stage.Leaving : Stage.Flying; else if (stage === Stage.Leaving && (m[o + 4] > 5 || !strip)) stage = Stage.Flying; }
      else {
        if (stage === Stage.Leaving) stage = m[o + 4] > 0.5 ? Stage.Coming : Stage.Taxiing;
        if (stage === Stage.Flying) stage = Stage.Coming;
        // It has come down to the near end of the runway, has run out along it, or has reached its place.
        if (stage === Stage.Coming && strip && Math.hypot(m[o] - strip.x + strip.dx * (half + 8), m[o + 1] - strip.z + strip.dz * (half + 8)) < 11) stage = Stage.Landing;
        if (stage === Stage.Landing && (!strip || (m[o + 4] < 0.2 && m[o + 5] < 9) || along > half + 25)) stage = strip && along <= half + 25 ? Stage.Taxiing : Stage.Coming;
        if ((stage === Stage.Taxiing || (stage === Stage.Coming && !strip)) && Math.hypot(rest.x - m[o], rest.z - m[o + 1]) < (strip ? 1.6 : 16)) stage = Stage.Parked;
        if (stage === Stage.Taxiing && !strip) stage = Stage.Parked;
      }
      m[o + 6] = stage;
      const before = m[o + 2];
      if (stage === Stage.Parked) {
        // On its place: it turns its nose to the strip and stands.
        const k = Math.min(1, dt * 2); m[o] += (rest.x - m[o]) * k; m[o + 1] += (rest.z - m[o + 1]) * k; m[o + 2] = toward(before, rest.turn, dt * 1.5); m[o + 3] = 0; m[o + 4] = 0; m[o + 5] *= 1 - Math.min(1, dt * 1.5);
      } else {
        let gx = rest.x, gz = rest.z, high = 0, want = 7, bend = 2.6, gain = 1.6;
        if (stage === Stage.Leaving || stage === Stage.Landing) {
          // Along the middle of the strip, always a little ahead of where it is.
          const on = along + (stage === Stage.Leaving ? 10 : 16); gx = strip!.x + strip!.dx * on; gz = strip!.z + strip!.dz * on;
          if (stage === Stage.Leaving) { const off = (m[o] - strip!.x) * strip!.ox + (m[o + 1] - strip!.z) * strip!.oz, lined = m[o + 5] > 12 || (Math.abs(off) < 2 && Math.abs(nearestTurn(before, Math.atan2(strip!.dx, strip!.dz))) < 0.35); want = lined ? 30 : 6; high = m[o + 5] > 15 ? ALOFT : 0; gain = lined ? 0.9 : 2.5; bend = 3; } else { want = m[o + 4] > 1.5 ? 17 : 6; gain = 0.9; }
        } else if (stage === Stage.Coming) {
          if (strip) { gx = strip.x - strip.dx * (half + 8); gz = strip.z - strip.dz * (half + 8); const far = Math.hypot(gx - m[o], gz - m[o + 1]), behind = -along - half;
            // First to a point well behind the runway, so that it comes in straight.
            if (behind < far * 0.55) { gx -= strip.dx * 45; gz -= strip.dz * 45; high = air; } else high = Math.min(air, 4 + far * 0.22);
          } else high = air;
          want = 24; bend = 2.1;
        } else if (stage === Stage.Flying) {
          if (moving) { const [r, f] = place(look, c.frontage, count, i); gx = x + fx * (f + 14) + fz * r; gz = z + fz * (f + 14) - fx * r; }
          else { const a = time * (look.top / 1.7 / CIRCLE) + (i / count) * Math.PI * 2; gx = x + Math.sin(a) * CIRCLE; gz = z + Math.cos(a) * CIRCLE; }
          want = Math.min(look.top, Math.max(18, Math.hypot(gx - m[o], gz - m[o + 1]) * 1.3)); high = ALOFT + (i % 3) * 1.6; bend = 1.9;
        }
        const dx = gx - m[o], dz = gz - m[o + 1];
        if (stage === Stage.Flying || stage === Stage.Coming) for (const t of near) { const d = Math.hypot(t.x - m[o], t.z - m[o + 1]); if (d < 75) high = Math.max(high, HALLS[t.age] * Math.min(1, (75 - d) / 45)); }
        m[o + 5] += (want - m[o + 5]) * Math.min(1, dt * gain);
        m[o + 2] = toward(before, Math.atan2(dx, dz), dt * bend);
        m[o] += Math.sin(m[o + 2]) * m[o + 5] * dt; m[o + 1] += Math.cos(m[o + 2]) * m[o + 5] * dt;
        m[o + 4] = Math.max(0, m[o + 4] + Math.max(-9, Math.min(12, (high - m[o + 4]) * 1.6)) * dt * Math.min(1, m[o + 5] / 14));
        if (stage === Stage.Landing) m[o + 4] = Math.max(0, m[o + 4] - dt * 3);
        const lean = dt > 0 ? Math.max(-0.95, Math.min(0.95, (-nearestTurn(before, m[o + 2]) / dt) * 0.55)) : m[o + 3];
        m[o + 3] += (lean * Math.min(1, m[o + 4] / 8) - m[o + 3]) * Math.min(1, dt * 3);
      }
      const px = m[o], pz = m[o + 1], y = Math.max(map.waterLevel, groundAt(map, px, pz)) + STANCE * look.size + m[o + 4];
      // Those without a place outside are in the sheds, or in the town.
      if (stage === Stage.Parked && !spot) continue;
      mx += px; my += y; mz += pz; drawn++;
      if (!this.eye.sees(px, y, pz, 30)) continue;
      const pitch = m[o + 4] < 0.3 && m[o + 5] < 12 && look.model === 'propeller' ? -0.12 : 0;
      pool.add(px, y, pz, m[o + 2], look.size, s.cloth, pitch, m[o + 3]);
      if (m[o + 4] < 5) this.pool('undercarriage').add(px, y, pz, m[o + 2], look.size, 0xffffff, pitch, m[o + 3]);
      if (look.model === 'propeller') { const nose = 3.2 * look.size; this.pool('spinner').add(px + Math.sin(m[o + 2]) * nose, y - Math.sin(pitch) * nose, pz + Math.cos(m[o + 2]) * nose, m[o + 2], look.size, 0xffffff, pitch, m[o + 5] > 1 ? time * 23 + i : i); }
    }
    if (!drawn) return;
    mx /= drawn; my /= drawn; mz /= drawn;
    ring(mx, my - STANCE, mz, up ? 2.6 : 3.4);
  }
}
