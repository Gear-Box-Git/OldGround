/**
 * Companies as soldiers. The simulation moves the company; here each man keeps his place in it, walks,
 * levels his spear, falls and runs. Nothing here feeds back into the match.
 */
import * as THREE from 'three';
import { cellOf, WALL_RADIUS, WALL_SECTIONS } from '../../sim/geometry.ts';
import { Ground, UNIT_KINDS, type UnitKind } from '../../sim/types.ts';
import type { Company, SimEvent } from '../../sim/index.ts';
import { canSee } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { banner, ram, soldier } from '../models/figures.ts';
import { TEAMS } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import { ribbonMaterial } from '../ribbon.ts';
import type { Layer, View } from '../view.ts';

/** What we remember of each man: where he is, his heading, his stride, how fast he goes and how far his arm is down. */
const MAN = 6;
interface Shown {
  x: number; z: number; fx: number; fz: number; tick: number; px: number; pz: number;
  men: Float32Array; count: number;
  kind: UnitKind; cloth: number;
  /** When it last shot. */
  shot: number;
}
interface Fallen { x: number; z: number; turn: number; kind: UnitKind; cloth: number; age: number; side: number }

/** People are drawn larger than life, so an army reads from above. */
const SIZE: Record<UnitKind, number> = { spears: 1.32, archers: 1.32, riders: 1.3, siege: 1, miners: 1.32, ships: 1, planes: 1 };
const GAP: Record<UnitKind, [number, number]> = { spears: [1.3, 1.6], archers: [1.45, 1.75], riders: [2.1, 3.7], siege: [4.4, 7], miners: [1.6, 1.8], ships: [9, 14], planes: [9, 9] };
/** Seconds a man lies where he fell, and how many can lie there at once. */
const LIE = 14, MOST_FALLEN = 320;
/** Of a company that digs, this many are seen above ground. */
const AT_THE_MOUTH = 6;

/** Where man `i` stands in his company: metres to the right and to the front. */
export function place(kind: UnitKind, frontage: number, men: number, i: number): [number, number] {
  const [gx, gz] = GAP[kind], wide = Math.min(frontage, men), row = Math.floor(i / wide), inRow = Math.min(wide, men - row * wide), rows = Math.ceil(men / wide);
  return [((i % wide) - (inRow - 1) / 2) * gx, ((rows - 1) / 2 - row) * gz];
}

/** Among trees a banner is carried high, so it can be seen. */
const forest = (view: View, x: number, z: number): boolean => view.world.map.ground[cellOf(view.world.map, x, z)] === Ground.Forest;
const nearestTurn = (from: number, to: number): number => { const d = (to - from) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };

export class ArmyLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly pools: Record<UnitKind, Pool>;
  private readonly rams: Pool;
  private readonly banners: Pool;
  private readonly rings: Pool;
  private readonly all: Pool[];
  private readonly shown = new Map<number, Shown>();
  private fallen: Fallen[] = [];
  private readonly eye = new Eye();
  /** Seconds, from the last update. Events come without a clock. */
  private now = 0;

  constructor() {
    const posed = { posed: true }, cloth = { flutter: 0.2 }, mat = landMaterial(posed);
    this.pools = Object.fromEntries(UNIT_KINDS.map(k => [k, new Pool(this.root, soldier(k), mat, 256, true, posed)])) as Record<UnitKind, Pool>;
    this.rams = new Pool(this.root, ram(), mat, 16, true, posed);
    this.banners = new Pool(this.root, banner(), landMaterial(cloth), 32, true, cloth);
    const ring = new THREE.RingGeometry(6.1, 6.6, 44).rotateX(-Math.PI / 2);
    ring.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(ring.attributes.position.count * 3).fill(1), 3));
    const m = ribbonMaterial(-6); m.opacity = 0.9; m.depthTest = false;
    this.rings = new Pool(this.root, ring, m, 16, false);
    this.rings.mesh.renderOrder = 4;
    this.all = [...Object.values(this.pools), this.rams, this.banners, this.rings];
  }

  events(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'volley') { const s = this.shown.get(e.companyId); if (s) s.shot = this.now; }
      else if (e.type === 'destroyed') { const s = this.shown.get(e.companyId); if (s) { for (let i = 0; i < s.count; i++) this.fall(s, i); this.shown.delete(e.companyId); } }
    }
  }

  update(view: View): void {
    const { world, me } = view;
    this.now = view.time; this.eye.look(view.camera);
    for (const p of this.all) { p.begin(); p.lod(view.zoom > 230); }
    const here = new Set<number>();
    for (const c of world.companies) {
      if (!canSee(world, me, c)) continue;
      here.add(c.id); this.company(view, c);
    }
    for (const id of this.shown.keys()) if (!here.has(id)) this.shown.delete(id);
    this.fallen = this.fallen.filter(f => (f.age += view.dt) < LIE);
    for (const f of this.fallen) {
      if (!this.eye.sees(f.x, groundAt(world.map, f.x, f.z), f.z, 5)) continue;
      // Down in half a second, then still, then slowly into the ground.
      const t = Math.min(1, f.age / 0.5), sink = Math.max(0, f.age - LIE + 2.5) * 0.4, rider = f.kind === 'riders';
      this.pools[f.kind].add(f.x, groundAt(world.map, f.x, f.z) + t * (rider ? 0.35 : 0.42) - sink, f.z, f.turn, SIZE[f.kind], f.cloth, rider ? 0 : -t * t * 1.5, rider ? f.side * t * t * 1.45 : f.side * t * 0.3).pose(rider ? 0.5 : 0.35, 0.5);
    }
    for (const p of this.all) p.end();
  }

  private fall(s: Shown, i: number): void {
    const o = i * MAN, x = s.men[o], z = s.men[o + 1];
    if (Number.isNaN(x) || s.kind === 'siege') return;
    if (this.fallen.length >= MOST_FALLEN) this.fallen.shift();
    this.fallen.push({ x, z, turn: s.men[o + 2], kind: s.kind, cloth: s.cloth, age: 0, side: i % 2 ? 1 : -1 });
  }

  /** The enemy it is fighting hand to hand. */
  private foe(view: View, c: Company): Company | null {
    let best: Company | null = null, near = 12;
    for (const e of view.world.companies) {
      if (view.world.players[e.owner].team === view.world.players[c.owner].team || e.state === 'mustering') continue;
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

  private company(view: View, c: Company): void {
    const map = view.world.map, { time, dt } = view, count = c.kind === 'siege' ? Math.ceil(c.men / 4) : c.men;
    let s = this.shown.get(c.id);
    if (!s) this.shown.set(c.id, s = { x: c.x, z: c.z, fx: c.fx, fz: c.fz, tick: view.world.tick, px: c.x, pz: c.z, men: new Float32Array(Math.max(count, c.maxMen) * MAN).fill(NaN), count, kind: c.kind, cloth: TEAMS[c.owner].cloth, shot: -9 });
    if (s.tick !== view.world.tick) { s.px = s.x; s.pz = s.z; s.x = c.x; s.z = c.z; s.tick = view.world.tick; }
    // Men fall in the front ranks, and the last man of all runs up into the gap.
    while (s.count > count) {
      const i = Math.floor(Math.random() * Math.min(s.count, c.frontage * 1.5)), last = s.count - 1;
      this.fall(s, i);
      if (i !== last) s.men.copyWithin(i * MAN, last * MAN, (last + 1) * MAN);
      s.men.fill(NaN, last * MAN, (last + 1) * MAN); s.count--;
    }
    if (s.count < count) { if (s.men.length < count * MAN) { const more = new Float32Array(count * MAN).fill(NaN); more.set(s.men); s.men = more; } s.count = count; }

    const jump = Math.hypot(s.x - s.px, s.z - s.pz) > 20 ? 1 : view.blend, x = s.px + (s.x - s.px) * jump, z = s.pz + (s.z - s.pz) * jump, ease = Math.min(1, dt * 5);
    s.fx += (c.fx - s.fx) * ease; s.fz += (c.fz - s.fz) * ease;
    const l = Math.hypot(s.fx, s.fz) || 1, fx = s.fx / l, fz = s.fz / l, broken = c.state === 'broken', fighting = c.state === 'fighting', siege = c.kind === 'siege', riders = c.kind === 'riders';
    const face = Math.atan2(fx, fz), top = c.state === 'mustering' ? 2 : riders ? 12 : siege ? 3 : broken ? 7.5 : 6, size = SIZE[c.kind], pool = siege ? this.rams : this.pools[c.kind];
    const rows = Math.ceil(count / Math.max(1, Math.min(c.frontage, count)));

    // In a fight the two front ranks close up until they meet.
    let push = 0, ux = 0, uz = 0;
    const foe = fighting ? this.foe(view, c) : null;
    if (foe) { const dx = foe.x - x, dz = foe.z - z, d = Math.hypot(dx, dz) || 1; ux = dx / d; uz = dz / d; push = Math.max(0, d / 2 - ((rows - 1) / 2) * GAP[c.kind][1] - 0.75); }
    const busy = siege && this.battering(view, c), onScreen = this.eye.sees(x, groundAt(map, x, z), z, 24), shooting = c.kind === 'archers' && !fighting && time - s.shot < 1.5;

    for (let i = 0; i < count; i++) {
      let [right, front] = place(c.kind, c.frontage, count, i);
      const jig = Math.sin(i * 12.9898 + c.id) * 43758.5453, r = jig - Math.floor(jig), r2 = (r * 7.13) % 1;
      right += (r - 0.5) * 0.24; front += (r2 - 0.5) * 0.24;
      if (broken) { right *= 1.7 + r * 1.2; front *= 1.5 + r2 * 2; }
      const beat = Math.sin(time * (4.2 + r * 1.6) + i * 2.1), jab = fighting ? Math.max(0, beat) : 0;
      const wx = x + fx * front + fz * right + ux * (push + jab * 0.45), wz = z + fz * front - fx * right + uz * (push + jab * 0.45);
      const m = s.men, o = i * MAN;
      if (Number.isNaN(m[o]) || Math.hypot(wx - m[o], wz - m[o + 1]) > 25) { m[o] = wx; m[o + 1] = wz; m[o + 2] = face; m[o + 3] = r * 6; m[o + 4] = 0; m[o + 5] = 0; }
      const dx = wx - m[o], dz = wz - m[o + 1], d = Math.hypot(dx, dz), step = Math.min(d, top * dt * (0.55 + r * 0.25 + d * 0.5));
      if (d > 1e-4) { m[o] += (dx / d) * step; m[o + 1] += (dz / d) * step; }
      const speed = dt > 0 ? step / dt : m[o + 4];
      m[o + 4] += (speed - m[o + 4]) * Math.min(1, dt * 8);
      const go = m[o + 4], look = foe ? Math.atan2(foe.x - m[o], foe.z - m[o + 1]) : (d > 0.9 || broken) && go > 0.6 ? Math.atan2(dx, dz) : face;
      m[o + 2] += nearestTurn(m[o + 2], look) * Math.min(1, dt * (siege ? 2 : 7));
      m[o + 3] += siege ? go * dt / 0.6 : go * dt * (riders ? 1.35 : 2.1);

      // Spears come down when men fight or charge, and bows come up when they shoot.
      const down = c.kind === 'spears' ? 1.32 : riders ? 1.25 : 0.9;
      const arm = fighting ? down : c.charging ? down * 0.9 : shooting ? 1 : 0;
      m[o + 5] += (arm - m[o + 5]) * Math.min(1, dt * 6);
      const swing = c.state === 'digging' || (fighting && c.kind === 'miners') ? 0.55 + beat * 0.75 : siege ? (busy || fighting ? Math.sin(time * 2.6 + i) * 0.13 : 0) : m[o + 5] + (fighting ? jab * 0.14 : 0);
      const pace = Math.min(1, go / 2.2), stride = siege ? m[o + 3] : Math.sin(m[o + 3]) * (riders ? 0.62 : 0.72) * pace;
      const hop = siege ? 0 : Math.abs(Math.cos(m[o + 3])) * (riders ? 0.16 : 0.08) * pace, lean = siege ? 0 : broken ? 0.22 : riders ? Math.sin(m[o + 3] * 2) * 0.05 * pace : jab * 0.16 + pace * 0.05;
      // Men off screen keep their places, but are not drawn.
      if (!onScreen || (c.state === 'digging' && i >= AT_THE_MOUTH)) continue;
      const mx = m[o], mz = m[o + 1], turn = m[o + 2];
      let tilt = lean;
      if (siege) { const sx = Math.sin(turn) * 2, sz = Math.cos(turn) * 2; tilt = -Math.atan2(groundAt(map, mx + sx, mz + sz) - groundAt(map, mx - sx, mz - sz), 4); }
      pool.add(mx, groundAt(map, mx, mz) + hop, mz, turn, size, s.cloth, tilt).pose(stride, swing);
      // Four men walk beside each ram, a hand on the beam.
      if (siege) for (let k = 0; k < Math.min(4, c.men - i * 4); k++) {
        const side = k % 2 ? 2.3 : -2.3, along = k < 2 ? 1.3 : -1.3, hx = mx + Math.cos(turn) * side + Math.sin(turn) * along, hz = mz - Math.sin(turn) * side + Math.cos(turn) * along;
        this.pools.siege.add(hx, groundAt(map, hx, hz), hz, turn, 1.32, s.cloth, busy ? Math.sin(time * 2.6 + i) * 0.1 : 0).pose(Math.sin(m[o + 3] * 1.6 + k * 1.6) * 0.6 * pace, 0);
      }
    }
    if (!onScreen) return;
    if (!broken) { const bx = x + fz * 0.7 + fx * 1.2 + ux * push * 0.4, bz = z - fx * 0.7 + fz * 1.2 + uz * push * 0.4; this.banners.add(bx, groundAt(map, bx, bz), bz, Math.PI * 0.12 + Math.sin(time * 0.9 + c.id) * 0.1, forest(view, bx, bz) ? 2.1 : 1.3, s.cloth); }
    if (view.selected.has(c.id) || view.hovered === c.id) this.rings.add(x, groundAt(map, x, z) + 0.6, z, 0, siege ? 1.4 : 1, view.selected.has(c.id) ? 0xc9fff8 : 0xffffff);
  }
}
