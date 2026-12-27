/** Fields, pits, timber camps and landings, the people who work them, and the boats on the water. */
import * as THREE from 'three';
import { alongLine, lineLength, plotPosition, sharesSight } from '../../sim/geometry.ts';
import { makeContext, type Town, type World, type Worksite } from '../../sim/index.ts';
import { RARES } from '../../sim/types.ts';
import { canSee, knowsTown, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { boat, LOADS, worker, type LoadKind } from '../models/figures.ts';
import { camp } from '../models/camp.ts';
import { findPath, gates } from '../../sim/path.ts';
import { isFord, sails, waysOf } from '../../sim/water.ts';
import { waysIn } from '../models/town.ts';
import { hangar } from '../models/ages/flight.ts';
import { quay, TRADERS } from '../models/harbour.ts';
import { airstrip, STRIP, type Airstrip } from '../airstrip.ts';
import { countBuildings } from '../../sim/town.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';
import { waterway, type Waterway } from '../waterway.ts';

/** People are drawn larger than life, so work reads from above. */
const SIZE = 1.42;
const TOOL: Record<string, LoadKind> = { grain: 'hoe', timber: 'axe', clay: 'pick', metal: 'pick' };
// Rare goods lie on the land whether anyone works them or not: see rares.ts.
const GOODS: Record<string, LoadKind> = { grain: 'sack', timber: 'logs', clay: 'clay', metal: 'clay' };
const at = { x: 0, z: 0 }, ahead = { x: 0, z: 0 };
/** The same number between 0 and 1 for the same two numbers. */
const chance = (a: number, b: number): number => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export class WorkLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly people: Record<LoadKind, Pool>;
  private readonly boats: Record<'boat' | keyof typeof TRADERS, Pool>;
  private readonly strips = new Map<number, { strip: Airstrip; mesh: THREE.Mesh }>();
  private readonly eye = new Eye();
  private readonly mat = landMaterial({ grain: 0.2 });
  private readonly cloths = TEAMS.map(t => landMaterial({ team: t.cloth, grain: 0.12 }));
  private readonly camp = new Map<number, { key: string; mesh: THREE.Mesh; x: number; z: number }>();
  private readonly drawn = new Map<number, THREE.Mesh>();
  private readonly ways = new Map<string, { line: number[]; length: number }>();
  private readonly ctx = makeContext();
  /** Which landing stands at each town: planks, then a quay. -1 for none. */
  private readonly stages = new Map<number, number>();
  private readonly water = new Map<number, (Waterway & { length: number }) | null>();

  constructor() {
    const posed = { posed: true }, mat = landMaterial(posed);
    this.people = Object.fromEntries(LOADS.map(l => [l, new Pool(this.root, worker(l), mat, 64, true, posed)])) as Record<LoadKind, Pool>;
    const hulls = landMaterial(), fleet = (g: THREE.BufferGeometry): Pool => new Pool(this.root, g, hulls, 8);
    this.boats = { boat: fleet(boat()), steamer: fleet(TRADERS.steamer()), freighter: fleet(TRADERS.freighter()) };
  }

  update(view: View): void {
    const { world, me, time } = view, pools = Object.values(this.people), sites = new Set<number>();
    for (const p of pools) { p.begin(); p.lod(view.zoom > 200); }
    for (const p of Object.values(this.boats)) { p.begin(); p.lod(view.zoom > 260); }
    this.eye.look(view.camera);
    for (const t of world.towns) {
      if (!knowsTown(world, me, t)) continue;
      const cloth = TEAMS[t.owner].cloth, ways = gates(world, t), key = `${t.id}|${t.age > 0}|${ways.join()}`;
      for (const s of t.worksites) {
        sites.add(s.id);
        // A rival's new field shows only once someone has seen it.
        if (!RARES.some(r => r === s.good) && !this.drawn.has(s.id) && (sharesSight(world, t.owner, me) || sightAt(world, me, s.x, s.z) === 2)) { const m = this.model(world, s, t); this.drawn.set(s.id, m); this.root.add(m); }
        if (sightAt(world, me, s.x, s.z) === 2) this.workers(world, s, this.way(world, t, s, key), cloth, time);
      }
      if (sightAt(world, me, t.x, t.z) === 2) this.townsfolk(world, t, cloth, time);
      this.fleet(view, t, cloth);
    }
    for (const [id, m] of this.drawn) if (id > 0 ? !sites.has(id) : !world.towns.some(t => t.id === -id)) { this.root.remove(m); m.geometry.dispose(); this.drawn.delete(id); if (id < 0) this.water.delete(-id); }
    this.camps(view);
    for (const p of pools) p.end();
    for (const p of Object.values(this.boats)) p.end();
    this.airstrips(view);
  }

  /** Supply camps. One out of sight stays as we last saw it. */
  private camps(view: View): void {
    const { world, me, time } = view;
    for (const [id, had] of this.camp) if (!world.depots.some(d => d.id === id) && sightAt(world, me, had.x, had.z) === 2) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); this.camp.delete(id); }
    for (const d of world.depots) {
      if (!canSee(world, me, d)) continue;
      const key = `${d.owner}|${Math.floor(Math.min(1, d.progress) * 4)}|${Math.ceil(d.grain / 20)}`, had = this.camp.get(d.id), base = groundAt(world.map, d.x, d.z), cloth = TEAMS[d.owner].cloth;
      if (had?.key !== key) {
        if (had) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); }
        const mesh = new THREE.Mesh(camp(d.progress, d.grain, (x, z) => groundAt(world.map, d.x + x, d.z + z) - base), this.cloths[d.owner % this.cloths.length]);
        mesh.position.set(d.x, base, d.z); mesh.castShadow = mesh.receiveShadow = true;
        this.root.add(mesh); this.camp.set(d.id, { key, mesh, x: d.x, z: d.z });
      }
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.6 + Math.sin(time * 0.12 + i * 2) * 0.35, moving = Math.abs(Math.cos(time * 0.12 + i * 2)) > 0.45, way = Math.cos(time * 0.12 + i * 2) > 0 ? 1 : -1, x = d.x + Math.sin(a) * 6.6, z = d.z + Math.cos(a) * 6.6;
        this.person(world, d.progress < 1 ? 'axe' : i ? 'sack' : 'none', x, z, d.progress < 1 ? a + Math.PI : a + (way * Math.PI) / 2, cloth, d.progress >= 1 && moving ? time * 3 + i : 0, d.progress < 1 ? 0.3 + Math.sin(time * 5 + i * 2) * 0.6 : 0);
      }
    }
  }

  private person(world: World, load: LoadKind, x: number, z: number, turn: number, cloth: number, walk: number, act = 0, lean = 0): void {
    const y = Math.max(world.map.waterLevel, groundAt(world.map, x, z));
    if (this.eye.sees(x, y, z, 7)) this.people[load].add(x, y + Math.abs(Math.cos(walk)) * (walk ? 0.06 : 0), z, turn, SIZE, cloth, lean).pose(walk ? Math.sin(walk) * 0.65 : 0, act);
  }

  /** From a worksite round the slope to the nearest way in, and on to the square. */
  private way(world: World, t: Town, s: Worksite, key: string): { line: number[]; length: number } {
    const id = `${key}|${s.id}`, had = this.ways.get(id);
    if (had) return had;
    const from = Math.atan2(s.x - t.x, s.z - t.z), far = Math.hypot(s.x - t.x, s.z - t.z), line: number[] = [];
    const point = (a: number, r: number): void => { line.push(t.x + Math.sin(a) * r, t.z + Math.cos(a) * r); };
    let turn = 0, best = Infinity;
    for (const g of waysIn(world, t)) { const d = Math.atan2(Math.sin(g - from), Math.cos(g - from)); if (Math.abs(d) < best) { best = Math.abs(d); turn = d; } }
    const steps = Math.max(2, Math.ceil(Math.abs(turn) / 0.25));
    for (let i = 0; i <= steps; i++) point(from + (turn * i) / steps, far - 5 + (31 - far + 5) * Math.min(1, (i / steps) * 1.6));
    point(from + turn, 13);
    // Where water lies between, they go round by the way that carts take.
    let wet = false;
    for (let d = 0, l = lineLength(line); d < l && !wet; d += 3) { alongLine(line, d, at); wet = sails(world.map, at.x, at.z) && !isFord(world.map, at.x, at.z); }
    const round = wet ? findPath(world, this.ctx, s.x, s.z, t.x, t.z, t.owner) : null;
    if (round) { line.length = 0; line.push(s.x, s.z, ...round); while (line.length > 4 && Math.hypot(line[line.length - 2] - t.x, line[line.length - 1] - t.z) < 13) line.length -= 2; }
    const made = { line, length: lineLength(line) };
    if (this.ways.size > 600) this.ways.clear();
    this.ways.set(id, made);
    return made;
  }

  private workers(world: World, s: Worksite, way: { line: number[]; length: number }, cloth: number, time: number): void {
    const tool = TOOL[s.good] ?? 'pick', goods = GOODS[s.good] ?? 'sack';
    for (let i = 0; i < s.workers; i++) {
      // Two of every five carry goods home and come back with empty hands. The rest work where they are.
      if (i % 5 < 2) {
        const speed = 3, trip = (time * speed + i * 41 + s.id * 17) % (way.length * 2), home = trip < way.length, d = home ? trip : way.length * 2 - trip;
        alongLine(way.line, d, at); alongLine(way.line, home ? Math.min(way.length, d + 0.6) : Math.max(0, d - 0.6), ahead);
        const l = Math.hypot(ahead.x - at.x, ahead.z - at.z), dx = l > 0.01 ? (ahead.x - at.x) / l : 0, dz = l > 0.01 ? (ahead.z - at.z) / l : 1;
        this.person(world, home ? goods : 'none', at.x + dz * 0.8, at.z - dx * 0.8, Math.atan2(dx, dz), cloth, time * speed * 1.7 + i + 0.01, 0, home ? 0.12 : 0.04);
        continue;
      }
      // Work on one spot, then walk to the next.
      const stay = 9 + (i % 3) * 2, go = 2.4, c = (time + i * 5.3) / (stay + go), n = Math.floor(c), part = (c - n) * (stay + go), walk = Math.max(0, part - stay) / go;
      const spot = (k: number): [number, number] => {
        const a = chance(i + s.id, k) * Math.PI * 2, grain = s.good === 'grain', r = grain ? 1.5 + chance(k, i) * 3.8 : s.good === 'timber' ? 5.6 + chance(k, i) * 2 : 3 + chance(k, i) * 1.6;
        return [s.x + Math.sin(a) * r, s.z + Math.cos(a) * r * (grain ? 0.75 : 1)];
      };
      const [ax, az] = spot(n), [bx, bz] = spot(n + 1), x = ax + (bx - ax) * walk, z = az + (bz - az) * walk, moving = walk > 0;
      const turn = moving ? Math.atan2(bx - ax, bz - az) : s.good === 'grain' ? chance(i, n) * 6.28 : s.good === 'timber' ? Math.atan2(x - s.x, z - s.z) : Math.atan2(s.x - x, s.z - z) + 0.4;
      // Up slowly, down hard.
      const beat = (time * 0.75 + i * 0.37) % 1, swing = beat < 0.65 ? -0.35 + 0.1 * (beat / 0.65) : -0.25 + 1.5 * Math.sin(((beat - 0.65) / 0.35) * Math.PI);
      this.person(world, tool, x, z, turn, cloth, moving ? time * 6 + i : 0, moving ? 0 : swing, moving ? 0.05 : 0.12 + Math.max(0, swing) * 0.16);
    }
  }

  /** People about the square, and builders wherever something is going up. */
  private townsfolk(world: World, t: Town, cloth: number, time: number): void {
    const kinds: LoadKind[] = ['none', 'sack', 'none', 'clay', 'none', 'hoe'], r0 = t.age > 0 ? 11.6 : 13;
    for (let i = 0; i < Math.min(16, t.people / 3.5); i++) {
      const stay = 5 + (i % 4) * 3, go = 5, c = (time + i * 7.7) / (stay + go), n = Math.floor(c), walk = Math.max(0, (c - n) * (stay + go) - stay) / go;
      // Each step round the ring goes the same way for a man, so nobody crosses the hall.
      const way = i % 2 ? 1 : -1, spot = (k: number): number => i * 0.9 + way * (k * 0.42 + chance(i, k) * 0.2), a = spot(n) + (spot(n + 1) - spot(n)) * walk, r = r0 + (i % 3) * 0.8;
      this.person(world, kinds[i % kinds.length], t.x + Math.sin(a) * r, t.z + Math.cos(a) * r, walk > 0 ? a + (way * Math.PI) / 2 : a + chance(i, n) * 6, cloth, walk > 0 ? time * 5.5 + i : 0);
    }
    const build = (cx: number, cz: number, count: number, w: number, d: number): void => {
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1, x = cx + ((i + 0.5) / count - 0.5) * w * 1.6, z = cz + side * d, beat = Math.sin(time * 5 + i * 1.9);
        this.person(world, i % 3 === 2 ? 'logs' : 'axe', x, z, side > 0 ? Math.PI : 0, cloth, 0, i % 3 === 2 ? 0 : 0.3 + beat * 0.6, 0.05);
      }
    };
    t.plots.forEach((p, i) => { if (p && p.progress < 1) { const at = plotPosition(t, i); build(at.x, at.z, 3, 4, 4.3); } });
    if (t.turning) build(t.x, t.z, 9, 10, 8.4);
  }

  /** The runway of each town that has an airfield, with sheds behind it where there is room. */
  private airstrips(view: View): void {
    const { world, me } = view;
    for (const t of world.towns) {
      // What is out of sight stays as it was last seen.
      if (sightAt(world, me, t.x, t.z) < 2) continue;
      const strip = airstrip(world, t), had = this.strips.get(t.id);
      if (had?.strip === strip || (!had && !strip)) continue;
      if (had) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); this.strips.delete(t.id); }
      if (!strip) continue;
      const k = new Kit(9), map = world.map, base = groundAt(map, strip.x, strip.z), y = (a: number, b: number): number => groundAt(map, strip.x + strip.dx * a + strip.ox * b, strip.z + strip.dz * a + strip.oz * b) - base, half = STRIP.half, wide = STRIP.wide / 2, bits = 27;
      const sheet = (a0: number, a1: number, b0: number, b1: number, lift: number, paint: number): void => { k.faces([[[a0, y(a0, b1) + lift, b1], [a1, y(a1, b1) + lift, b1], [a1, y(a1, b0) + lift, b0], [a0, y(a0, b0) + lift, b0]]], paint); };
      k.vary = 0;
      for (let i = 0; i < bits; i++) for (const [b0, b1] of [[-wide, 0], [0, wide]]) sheet(-half + (i / bits) * half * 2, -half + ((i + 1) / bits) * half * 2, b0, b1, 0.22, S.asphalt);
      for (let a = -half + 2.5; a < half - 3; a += 5.2) sheet(a, a + 2.8, -0.22, 0.22, 0.28, S.concrete);
      if (strip.sheds) for (const a of [-18, -5.5, 7]) k.group({ x: a, y: Math.min(y(a - 4, 16), y(a + 4, 16), y(a, 22)) - 0.1, z: 19, ry: Math.PI }, () => hangar(k, 9.5, 7));
      k.drum(0.07, 0.05, 4.4, 5, S.linen, { x: 17, y: y(17, 17), z: 17 }).drum(0.42, 0.2, 1.9, 7, S.crane, { x: 17, y: y(17, 17) + 4.2, z: 17, rz: -1.5 });
      const mesh = new THREE.Mesh(k.geometry(), this.mat);
      mesh.position.set(strip.x, base, strip.z); mesh.rotation.y = Math.atan2(strip.ox, strip.oz); mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh); this.strips.set(t.id, { strip, mesh });
    }
    for (const [id, s] of this.strips) if (!world.towns.some(t => t.id === id)) { this.root.remove(s.mesh); s.mesh.geometry.dispose(); this.strips.delete(id); }
  }

  /** Boats that come and go, for the picture only. A town with a real dock has real trade ships instead, and where merchants would call, an empty shore says that a dock is missing. */
  private fleet(view: View, t: Town, cloth: number): void {
    const { world, me, time } = view, map = world.map, stage = countBuildings(t, 'dock') > 0 || waysOf(world, t)?.merchants ? -1 : t.age < 4 ? 0 : t.age < 5 ? 1 : 2;
    if (this.stages.get(t.id) !== stage && sightAt(world, me, t.x, t.z) === 2) {
      const old = this.drawn.get(-t.id);
      if (old) { this.root.remove(old); old.geometry.dispose(); this.drawn.delete(-t.id); }
      this.water.delete(t.id); this.stages.set(t.id, stage);
    }
    if ((this.stages.get(t.id) ?? stage) < 0) return;
    let w = this.water.get(t.id);
    if (w === undefined) {
      const found = waterway(map, t.x, t.z, 105);
      this.water.set(t.id, w = found && { ...found, length: lineLength(found.line) });
      if (w) { const m = this.landing(world, w, t.age); this.drawn.set(-t.id, m); this.root.add(m); }
    }
    if (!w) return;
    // The bigger they are, the fewer there are, and the further apart they keep.
    const lane = [1.6, 2.7, 4][stage], boats = Math.min([4, 3, 2][stage], 1 + Math.floor(t.people / 16)), rest = 7, speed = 2.6, sail = w.length / speed, round = (sail + rest) * 2, y = map.waterLevel;
    for (let i = 0; i < boats; i++) {
      const when = (time + (i / boats) * round + t.id * 13) % round, back = when > sail + rest, part = back ? when - sail - rest : when, still = part > sail;
      const d = still ? w.length : part * speed, along = back ? w.length - d : d;
      alongLine(w.line, along, at);
      // Boats going out keep to one side of the way, and boats coming back to the other.
      const e = Math.min(w.length, along + 3), f = Math.max(0, along - 3);
      alongLine(w.line, e, ahead); const hx = ahead.x, hz = ahead.z; alongLine(w.line, f, ahead);
      const out = Math.atan2(hx - ahead.x, hz - ahead.z), about = still ? (part - sail) / rest : 0, turn = out + (back ? Math.PI : 0) + about * Math.PI, side = Math.cos((back ? Math.PI : 0) + about * Math.PI) * lane;
      const x = at.x - Math.cos(out) * side, z = at.z + Math.sin(out) * side;
      if (sightAt(world, me, x, z) < 2) continue;
      this.boats[t.age < 4 ? 'boat' : t.age < 6 ? 'steamer' : 'freighter'].add(x, y + Math.sin(time * 1.3 + i * 2) * 0.09, z, turn, 1.05, cloth, Math.sin(time * 1.1 + i) * 0.025, Math.sin(time * 0.9 + i * 3) * 0.04);
    }
  }

  /** A plank landing with goods on it, and from the Flight Age on a row of quays with cranes. */
  private landing(world: World, w: Waterway, age: number): THREE.Mesh {
    const k = new Kit(77), { landing: l } = w, y = world.map.waterLevel;
    if (age > 4) {
      // As many side by side as there is water in front of them, all with the bank at their foot.
      const wet = (x: number, z: number): boolean => groundAt(world.map, l.x + l.dz * x + l.dx * z, l.z - l.dx * x + l.dz * z) < y - 0.5;
      for (const [i, x] of [-9, 9, -20].entries()) {
        let bank = -8; while (bank < 24 && !wet(x, bank)) bank += 0.5;
        let long = 0; while (long < 20 && wet(x, bank + long + 1)) long += 1;
        if (bank < 24 && long > 8) k.group({ x, z: bank - 1.5 }, () => quay(k, long + 1.5, age > 5, i));
      }
      if (!k.empty) { const mesh = new THREE.Mesh(k.geometry(), this.cloths[0]); mesh.position.set(l.x, y, l.z); mesh.rotation.y = Math.atan2(l.dx, l.dz); mesh.castShadow = mesh.receiveShadow = true; return mesh; }
    }
    for (let i = 0; i < 17; i++) k.box(2.5 + (i % 3) * 0.12, 0.16, 0.62, S.scaffold, { y: 0.75, z: -3 + i * 0.68 });
    for (let i = 0; i < 5; i++) for (const x of [-1.2, 1.2]) k.box(0.26, 3.4, 0.26, S.wood, { x, y: -2.1, z: -2 + i * 2.4 });
    k.box(1.1, 0.8, 1, S.wood, { x: -0.5, y: 0.9, z: -1.6, ry: 0.2 }).box(0.9, 0.7, 0.9, S.scaffold, { x: 0.6, y: 0.9, z: -2.2, ry: 0.6 }).drum(0.36, 0.44, 0.8, 8, S.clay, { x: 0.7, y: 0.9, z: 0.2 }).drum(0.36, 0.44, 0.8, 8, S.clay, { x: 0.75, y: 0.9, z: 1.2 }).ball(0.5, S.sack, { x: -0.7, y: 1.2, z: 1 }, 0.8, 5);
    const mesh = new THREE.Mesh(k.geometry(), this.mat);
    mesh.position.set(l.x, y, l.z); mesh.rotation.y = Math.atan2(l.dx, l.dz); mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  private model(world: World, s: Worksite, t: { x: number; z: number }): THREE.Mesh {
    const k = new Kit(s.id * 131), map = world.map, turn = Math.atan2(s.x - t.x, s.z - t.z) + ((s.id % 3) - 1) * 0.2;
    const base = groundAt(map, s.x, s.z), sin = Math.sin(turn), cos = Math.cos(turn);
    const y = (x: number, z: number): number => groundAt(map, s.x + x * cos + z * sin, s.z - x * sin + z * cos) - base;
    if (s.good === 'grain') {
      const [top, low, tall] = [[S.wheat, S.wheatDark, 0.75], [S.crop, S.cropDark, 0.5], [S.furrow, S.furrowDark, 0.22]][s.id % 3] as [number, number, number];
      const W = 15, D = 11, rows = 11, bits = 12;
      // Each row drapes over the ground in short pieces, a little higher here and lower there.
      for (let r = 0; r < rows; r++) {
        const h = Array.from({ length: bits + 1 }, () => tall * (0.82 + k.random() * 0.36)), z0 = -D / 2 + (r / rows) * D, z1 = z0 + D / rows, zm = z0 + (z1 - z0) * 0.68;
        for (let b = 0; b < bits; b++) {
          const x0 = -W / 2 + (b / bits) * W, x1 = x0 + W / bits;
          const a = [x0, y(x0, z0) + h[b] * 0.86, z0], c = [x1, y(x1, z0) + h[b + 1] * 0.86, z0], d = [x1, y(x1, zm) + h[b + 1], zm], e = [x0, y(x0, zm) + h[b], zm], f = [x0, y(x0, z1) + 0.12, z1], g = [x1, y(x1, z1) + 0.12, z1], dl = [d[0], g[1], d[2]], el = [e[0], f[1], e[2]], back = [[x0, a[1] - tall, z0], a, c, [x1, c[1] - tall, z0]];
          k.faces([[e, d, c, a], [el, dl, d, e], [f, g, dl, el], back], [top, low, low, low]);
          if (b === 0) k.faces([[[x0, y(x0, z0) - 0.4, z0], [x0, y(x0, z1) - 0.4, z1], e, a]], low);
          if (b === bits - 1) k.faces([[[x1, y(x1, z1) - 0.4, z1], [x1, y(x1, z0) - 0.4, z0], c, d]], low);
        }
      }
    } else if (s.good === 'timber') {
      k.box(3.4, 1.8, 2.6, S.reedWall, { y: y(0, 0) }).gable(3.4, 1.3, 2.6, S.wood, S.woodDark, { y: y(0, 0) + 1.7 });
      for (let i = 0; i < 6; i++) k.drum(0.32, 0.32, 3.6, 6, [S.trunk, S.straw], { x: 3 + (i % 3) * 0.7 + (i > 2 ? 0.35 : 0), y: y(3, 0) + 0.32 + (i > 2 ? 0.58 : 0), z: -1.8, rx: Math.PI / 2 });
      for (let i = 0; i < 5; i++) { const a = i * 1.4 + 1, x = Math.sin(a) * 5.4, z = Math.cos(a) * 5.4; k.drum(0.4, 0.34, 0.5, 6, [S.trunk, S.straw], { x, y: y(x, z), z }); }
    } else {
      const metal = s.good === 'metal', c = metal ? S.boulder : 0xa8714c;
      for (let i = 0; i < 9; i++) { const a = Math.PI * 0.55 + i * 0.36, r = 4.4 + (i % 2); k.ball(1.2 + k.random() * 1.1, c, { x: Math.sin(a) * r, y: y(Math.sin(a) * r, Math.cos(a) * r) + 0.1, z: Math.cos(a) * r, ry: i }, metal ? 0.8 : 0.6, 5, metal ? 0.1 : 0.05, !metal); }
      if (metal) k.box(3, 2.6, 2.6, S.wood, { z: -2.4, y: y(0, -2.4) }).box(1.9, 2, 0.2, S.woodDark, { z: -1.05, y: y(0, -1) }).ball(0.7, S.gold, { x: 2.4, z: 0.6, y: y(2.4, 0.6) + 0.2 }, 0.7, 3, 0.15);
      else { k.drum(3.4, 2.2, 0.25, 11, [0xb27a50, 0x935637], { y: y(0, 0) }); for (let i = 0; i < 6; i++) k.box(0.9, 0.35, 0.5, S.clay, { x: 2.6 + (i % 2) * 1, y: y(3, 2.5) + Math.floor(i / 2) * 0.36, z: 2.6 }); }
    }
    const mesh = new THREE.Mesh(k.geometry(), this.mat);
    mesh.position.set(s.x, base, s.z); mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
