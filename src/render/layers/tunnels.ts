/**
 * Tunnels: a timbered mouth and a growing heap of fresh soil on the land, and in
 * the cut a lamplit way through the ground with miners at work in it. The way is
 * drawn along the face of the cut, whichever side of the town it really starts on.
 */
import * as THREE from 'three';
import { findCompany, findTown, moundFoot, stepsOf } from '../../sim/geometry.ts';
import type { Town, Tunnel, World } from '../../sim/index.ts';
import { counterTo, haveMet, knowsTunnel, metBy } from '../../sim/tunnel.ts';
import { drawnVersion, groundAt, risen } from '../ground.ts';
import { Haze } from '../haze.ts';
import { Kit } from '../kit.ts';
import { landMaterial, landUniforms } from '../materials.ts';
import { soldier, worker } from '../models/figures.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';
import { CUT_AHEAD, cutReached, ROOM, roomPosition } from './cutaway.ts';

/** How high a tunnel is, how deep its floor lies under a room that it has to pass, and how thick the ground over it stays. */
const HIGH = 2.3, UNDER = 2.6, COVER = 0.5;
/** Metres between two corners of the way, and between two frames of timber. */
const STEP = 0.5, FRAME = 2.4;
const DARK = 0x33343f, EARTH = 0x7a5230, EARTH_DARK = 0x5f3d24, DUST = 0xd9c4a0;
/** Seconds that a heap of soil stays after the digging ends. */
const SINKS = 8;

/** The floor of a tunnel along the face of the cut, from the room to the shaft outside the mound. */
interface Way { x: number[]; y: number[]; /** Metres from the room to each corner. */ at: number[]; length: number; side: number }

/** The side the miners come from. From right behind or in front, it is the side the room lies on. */
const sideOf = (t: Town, tn: Tunnel): number => { const dx = tn.mouthX - t.x; return Math.abs(dx) > 6 ? Math.sign(dx) : Math.sign(roomPosition(t, tn.layer, tn.slot).x - t.x) || 1; };

export function wayOf(world: World, t: Town, tn: Tunnel): Way {
  const side = sideOf(t, tn), room = roomPosition(t, tn.layer, tn.slot), all = t.layers[tn.layer].buried, k = Math.min(1, 3 / Math.max(1, all.length)), z = t.z + CUT_AHEAD, foot = moundFoot(stepsOf(t));
  // Rooms of the same age further out are in the way, so the tunnel goes under them and comes up at its own.
  const under = all.some((_, s) => Math.sign(s - tn.slot) === side), from = room.x + side * (ROOM.wide / 2 * k + 0.4), out = t.x + side * (Math.sqrt(Math.max(0, foot * foot - CUT_AHEAD * CUT_AHEAD)) + 9);
  const n = Math.max(4, Math.ceil(Math.abs(out - from) / STEP)), x: number[] = [], raw: number[] = [];
  for (let i = 0; i <= n; i++) {
    x.push(from + ((out - from) * i) / n);
    const past = Math.abs(x[i] - from), run = room.y - (under ? Math.min(1, past / 2.6) * UNDER : 0);
    raw.push(Math.min(run, groundAt(world.map, x[i], z) - HIGH - COVER));
  }
  // Even out the steps of the mound, without coming nearer to the surface.
  const y = raw.map((v, i) => { let sum = 0, many = 0; for (let j = Math.max(0, i - 4); j <= Math.min(n, i + 4); j++) { sum += raw[j]; many++; } return i < 5 ? v : Math.min(v, sum / many); });
  const at = [0];
  for (let i = 1; i <= n; i++) at.push(at[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  return { x, y, at, length: at[n], side };
}
function along(w: Way, s: number): [number, number] {
  let i = 1;
  while (i < w.at.length - 1 && w.at[i] < s) i++;
  const k = Math.min(1, Math.max(0, (s - w.at[i - 1]) / (w.at[i] - w.at[i - 1] || 1)));
  return [w.x[i - 1] + (w.x[i] - w.x[i - 1]) * k, w.y[i - 1] + (w.y[i] - w.y[i - 1]) * k];
}

/** One finished tunnel, built from where its miners started. `ends` says how many corners of the model belong to the first so many metres. */
interface Built { key: string; mesh: THREE.Mesh; way: Way; ends: [number, number][] }
interface Mouth { x: number; z: number; turn: number; size: number; heap: number; age: number }

export class TunnelLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mat = landMaterial({ alwaysClear: true, uncut: true });
  private readonly sheds: Pool;
  private readonly heaps: Pool;
  private readonly people: Record<'pick' | 'clay', Pool>;
  private readonly haze = new Haze(160);
  private readonly built = new Map<number, Built>();
  private readonly mouths = new Map<number, Mouth>();

  constructor() {
    const posed = { posed: true, alwaysClear: true, uncut: true }, mat = landMaterial(posed), land = landMaterial({ grain: 0.15 });
    this.sheds = new Pool(this.root, shed(), land, 8);
    this.heaps = new Pool(this.root, heap(), land, 8);
    this.people = { pick: new Pool(this.root, soldier('miners'), mat, 16, false, posed), clay: new Pool(this.root, worker('clay'), mat, 16, false, posed) };
    this.root.add(this.haze.mesh);
  }

  update(view: View): void {
    const { world, me, dt } = view, seen = world.tunnels.filter(tn => knowsTunnel(world, me, tn));
    this.haze.begin();
    for (const p of Object.values(this.people)) p.begin();
    this.surface(view, seen, dt);

    const t = view.cutTown === null ? undefined : findTown(world, view.cutTown), open = t && cutReached(t) && risen(world.map, t.id) >= 1;
    const below = open ? seen.filter(tn => tn.townId === t.id && t.layers[tn.layer]?.buried[tn.slot]) : [];
    for (const [id, b] of this.built) if (!world.tunnels.some(tn => tn.id === id)) { this.root.remove(b.mesh); b.mesh.geometry.dispose(); this.built.delete(id); } else b.mesh.visible = false;
    if (t) for (const tn of below) this.below(view, t, tn);
    this.haze.end();
    for (const p of Object.values(this.people)) p.end();
  }

  /** What shows on the land: the way in, and the soil that came out of it. */
  private surface(view: View, seen: readonly Tunnel[], dt: number): void {
    const { world } = view, map = world.map;
    this.sheds.begin(); this.heaps.begin();
    for (const tn of seen) {
      const t = findTown(world, tn.townId); if (!t) continue;
      const had = this.mouths.get(tn.id), l = Math.hypot(t.x - tn.mouthX, t.z - tn.mouthZ) || 1, dx = (t.x - tn.mouthX) / l, dz = (t.z - tn.mouthZ) / l;
      // The way in lies in front of the men who stand at the mouth.
      this.mouths.set(tn.id, { x: tn.mouthX + dx * 5, z: tn.mouthZ + dz * 5, turn: Math.atan2(dx, dz), size: Math.min(1, (had?.size ?? 0) + dt * 1.5), heap: Math.max(had?.heap ?? 0, 0.45 + Math.min(1, tn.progress * 1.5) * 0.85), age: 0 });
    }
    for (const [id, m] of this.mouths) {
      // Out of sight is not the end of it.
      if (!seen.some(tn => tn.id === id) && (world.tunnels.some(tn => tn.id === id) || (m.age += dt) > SINKS)) { this.mouths.delete(id); continue; }
      const sink = Math.max(0, m.age - 1) / (SINKS - 1), hx = m.x + Math.cos(m.turn) * 5.4 - Math.sin(m.turn) * 2, hz = m.z - Math.sin(m.turn) * 5.4 - Math.cos(m.turn) * 2;
      if (m.age === 0) this.sheds.add(m.x, groundAt(map, m.x, m.z), m.z, m.turn, m.size);
      else if (m.age < 1.6) for (let i = 0; i < 6; i++) this.haze.add(m.x + Math.sin(i * 2.1) * 2.4, groundAt(map, m.x, m.z) + 0.6 + m.age * 1.2, m.z + Math.cos(i * 2.1) * 2.4, 1.6 + m.age * 1.4, DUST, 0.55 * (1 - m.age / 1.6), i * 1.3);
      this.heaps.add(hx, groundAt(map, hx, hz) - sink * 2.4, hz, m.turn + 0.6, m.heap * m.size);
    }
    this.sheds.end(); this.heaps.end();
  }

  /** One tunnel on the face of the cut. */
  private below(view: View, t: Town, tn: Tunnel): void {
    const { world, time } = view, z = landUniforms.uCut.value, own = tn.counter ? metBy(world, tn) : tn;
    if (!own) return;
    const key = `${drawnVersion(world.map)}|${t.layers.map(l => l.buried.length).join()}|${tn.layer}.${tn.slot}`;
    let b = this.built.get(tn.id);
    if (b?.key !== key) {
      if (b) { this.root.remove(b.mesh); b.mesh.geometry.dispose(); }
      const way = wayOf(world, t, own), { geometry, ends } = timbers(way, tn.counter);
      b = { key, mesh: new THREE.Mesh(geometry, this.mat), way, ends };
      this.root.add(b.mesh); this.built.set(tn.id, b);
    }
    const { way } = b, dug = Math.min(1, tn.progress) * way.length, from = (s: number): [number, number] => along(way, tn.counter ? s : way.length - s);
    b.mesh.visible = true; b.mesh.position.z = z + 0.1;
    b.mesh.geometry.setDrawRange(0, b.ends.find(e => e[0] >= dug)?.[1] ?? b.ends.at(-1)![1]);

    // The first two swing their picks at the face. The others carry the soil away.
    const c = findCompany(world, tn.companyId); if (!c) return;
    const cloth = TEAMS[tn.owner].cloth, ahead = tn.counter ? way.side : -way.side, other = tn.counter ? own : counterTo(world, tn), fight = tn.counter ? haveMet(own, tn) : haveMet(tn, other), size = 1.2;
    const person = (load: 'pick' | 'clay', s: number, dir: number, walk: number, act: number, out: number): void => {
      if (s < 0.4 || s > dug + 0.2) return;
      const [x, y] = from(s);
      this.people[load].add(x, y + 0.12 + Math.abs(Math.cos(walk)) * (walk ? 0.05 : 0), z + 0.75 + out, (dir * Math.PI) / 2, size, cloth, walk ? 0.05 : 0.12 + Math.max(0, act) * 0.14).pose(walk ? Math.sin(walk) * 0.6 : 0, act);
    };
    const crew = Math.max(1, Math.min(6, Math.ceil(c.men / 3)));
    for (let i = 0; i < crew; i++) {
      const beat = (time * (fight ? 1.3 : 0.8) + i * 0.43 + (tn.counter ? 0.3 : 0)) % 1, swing = beat < 0.6 ? -0.35 + 0.15 * (beat / 0.6) : -0.2 + 1.45 * Math.sin(((beat - 0.6) / 0.4) * Math.PI);
      if (i < 2 || fight) { person('pick', dug - 0.75 - i * 1.35, ahead, 0, swing, i % 2 ? 0.25 : 0); continue; }
      const room = Math.max(0.1, dug - 3.2), trip = (time * 1.7 + i * room * 0.52) % (room * 2), back = trip < room;
      person(back ? 'clay' : 'pick', back ? room - trip : trip - room, back ? -ahead : ahead, time * 4 + i + 0.01, back ? 0 : -0.4, i % 2 ? 0.3 : 0.05);
    }
    // Loose earth where the picks bite.
    const [fx, fy] = from(dug);
    for (let i = 0; i < (fight ? 7 : 4); i++) { const p = (time * 0.55 + i * 0.29) % 1; this.haze.add(fx - ahead * p * 1.3, fy + 0.5 + p * 1.1 + (i % 2) * 0.4, z, 0.7 + p * 0.9, DUST, 0.42 * Math.min(1, p * 6) * (1 - p), i * 2.1); }
  }

  dispose(): void { this.haze.dispose(); }
}

/** The way as a timbered passage. A counter-tunnel is built from the room, the attackers' from the shaft outside. */
function timbers(w: Way, fromRoom: boolean): { geometry: THREE.BufferGeometry; ends: [number, number][] } {
  const k = new Kit(17), ends: [number, number][] = [], n = w.x.length - 1;
  k.vary = 0.06;
  const beam = (ax: number, ay: number, bx: number, by: number, thick: number, deep: number, colour: number, z: number): void => {
    const l = Math.hypot(bx - ax, by - ay);
    k.box(l + 0.06, thick, deep, colour, { x: (ax + bx) / 2, y: (ay + by) / 2, z, rz: Math.atan2(by - ay, bx - ax) });
  };
  const post = (i: number): void => { k.box(0.24, HIGH + 0.3, 0.34, S.wood, { x: w.x[i], y: w.y[i] - 0.12, z: 0.2 }); };
  const shaft = (): void => {
    const x = w.x[n], y = w.y[n], up = HIGH + COVER + 0.4;
    k.box(1.9, up, 0.06, DARK, { x: x + w.side * 0.9, y, z: 0 });
    for (const s of [-0.1, 1.9]) k.box(0.22, up + (s > 1 ? 0 : 0.2), 0.34, S.wood, { x: x + w.side * s, y, z: 0.2 });
    for (let r = 0; r < 6; r++) k.box(0.9, 0.1, 0.12, S.scaffold, { x: x + w.side * 0.95, y: y + 0.35 + r * 0.45, z: 0.3 });
  };
  if (!fromRoom) shaft();
  let since = Infinity, lamp = 0;
  for (let j = 0; j < n; j++) {
    // Corners in the order they are dug, but each piece runs from left to right so that it faces us.
    const i = fromRoom ? j : n - 1 - j, [l, r] = w.x[i] < w.x[i + 1] ? [i, i + 1] : [i + 1, i];
    const xl = w.x[l], xr = w.x[r], yl = w.y[l], yr = w.y[r], up = [0, 0, 1];
    k.faces([[[xl, yl, 0], [xr, yr, 0], [xr, yr + HIGH, 0], [xl, yl + HIGH, 0]]], DARK, {}, [[up, up, up, up]]);
    beam(xl, yl - 0.16, xr, yr - 0.16, 0.2, 1.5, S.woodDark, 0.7); beam(xl, yl + HIGH - 0.02, xr, yr + HIGH - 0.02, 0.22, 0.34, S.wood, 0.2);
    since += w.at[i + 1] - w.at[i];
    if (since >= FRAME) {
      since = 0; post(fromRoom ? i : i + 1);
      // A lamp on every other frame.
      if (lamp++ % 2 === 1) k.ball(0.2, S.glow, { x: w.x[i], y: w.y[i] + HIGH - 0.45, z: 0.35 }, 1.2, 4);
    }
    ends.push([fromRoom ? w.at[i + 1] : w.length - w.at[i], k.count]);
  }
  return { geometry: k.geometry(), ends };
}

/** A low roof over the way down. It faces +z, towards the town. */
function shed(): THREE.BufferGeometry {
  const k = new Kit(23);
  k.vary = 0.05;
  k.gable(5.4, 1.5, 3.4, S.wood, S.woodDark, { y: 2.1, ry: Math.PI / 2 }, 0.3);
  for (const x of [-1.5, 1.5]) { k.box(0.24, 2.2, 5.2, S.woodDark, { x }); for (const z of [-2.6, 2.6]) k.box(0.32, 2.3, 0.32, S.wood, { x, z }); }
  // The dark way down, seen from behind and from the front.
  for (const z of [-2.55, 2.55]) k.box(2.8, 2, 0.06, 0x241a16, { z });
  k.box(0.5, 0.1, 6.6, S.scaffold, { x: -0.45, z: -1, y: 0.02 }).box(0.5, 0.1, 6.6, S.scaffold, { x: 0.45, z: -1, y: 0.02 });
  return k.geometry();
}

/** Fresh soil, darker than any ground around it. */
function heap(): THREE.BufferGeometry {
  const k = new Kit(29);
  k.vary = 0.09;
  k.ball(2.5, EARTH, { y: 0.1 }, 0.72, 6, 0.1).ball(1.7, EARTH_DARK, { x: 2, y: 0.1, z: 0.9 }, 0.7, 5, 0.12).ball(1.4, EARTH, { x: -1.9, y: 0.1, z: 1 }, 0.7, 5, 0.12).ball(1.2, EARTH_DARK, { x: 0.4, y: 0.1, z: -2.2 }, 0.7, 5, 0.12);
  for (let i = 0; i < 7; i++) k.ball(0.3 + k.random() * 0.25, i % 2 ? EARTH : EARTH_DARK, { x: Math.sin(i * 1.1) * 3.4, y: 0.1, z: Math.cos(i * 1.1) * 3.2 }, 0.8, 3, 0.15);
  return k.geometry();
}
