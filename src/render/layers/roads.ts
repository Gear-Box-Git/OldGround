/** Worn tracks, roads and rails between towns, their load, and what drives on them. */
import * as THREE from 'three';
import { alongLine, lineLength } from '../../sim/geometry.ts';
import type { Cart } from '../../sim/index.ts';
import { roadLoad } from '../../sim/systems/roads.ts';
import { canSee, sightAt } from '../../sim/view.ts';
import { drawnVersion, groundAt, rising } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { cart } from '../models/figures.ts';
import { VEHICLES } from '../models/vehicles.ts';
import { TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import { resample, ribbon, ribbonMaterial } from '../ribbon.ts';
import type { Layer, View } from '../view.ts';

const p = { x: 0, z: 0 }, ahead = { x: 0, z: 0 };
const rgb = (h: number): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const DUST = rgb(0xb99a72), GRAVEL = rgb(0xa1917c), ASPHALT = rgb(0x67605d), PAINT = rgb(0xdcd3bf), SLEEPER = rgb(0x4b3224), STEEL = rgb(0xb3b8b6), FULL = rgb(0xd8321c), CLEAR = rgb(0xa6f2ea);

type Carrier = 'cart' | 'traction' | 'truck' | 'engine' | 'wagon';
/** Half the width between two rails, and how far the wagons of a train follow each other. */
const GAUGE = 0.95;
const TRAIN: readonly (readonly [Carrier, number])[] = [['engine', 0], ['wagon', -7], ['wagon', -12.9], ['wagon', -18.8]];
/** A cart that goes by road, in each age of the town that sends it. */
const byRoad = (age: number): Carrier => (age < 4 ? 'cart' : age < 5 ? 'traction' : 'truck');

export class RoadLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly pools: Record<Carrier, Pool>;
  private readonly mat = ribbonMaterial();
  private track: THREE.Mesh | null = null;
  private key = '';
  private readonly ways = new WeakMap<number[], { line: number[]; stretch: number }>();

  constructor() {
    const posed = { posed: true }, mat = landMaterial(posed), pool = (g: THREE.BufferGeometry): Pool => new Pool(this.root, g, mat, 16, true, posed);
    this.pools = { cart: new Pool(this.root, cart(), landMaterial({ grain: 0.1 }), 64), traction: pool(VEHICLES.traction()), truck: pool(VEHICLES.truck()), engine: pool(VEHICLES.engine()), wagon: pool(VEHICLES.wagon()) };
  }

  update(view: View): void {
    const { world, me } = view;
    const roads = world.roads.filter(r => world.players[r.owner].team === world.players[me].team || sightAt(world, me, r.line[0], r.line[1]) > 0);
    const ages = roads.map(r => Math.max(...[r.a, r.b].map(id => world.towns.find(t => t.id === id)?.age ?? 0)));
    const load = roads.map(r => (r.owner !== me ? 0 : roadLoad(world, r) >= 0.95 ? 2 : view.selected.has(r.id) || view.selected.has(r.a) ? 1 : 0));
    const key = `${world.map.version}.${drawnVersion(world.map)}|${rising(world.map)}|` + roads.map((r, i) => `${r.id}:${r.lanes}:${load[i]}:${r.way}:${ages[i] > 4}:${Math.floor((r.rails ?? 0) * 20)}`).join();
    if (key !== this.key) {
      this.key = key;
      if (this.track) { this.root.remove(this.track); this.track.geometry.dispose(); }
      const parts = roads.flatMap((r, i) => {
        const line = [resample(r.line, 2.5)], rail = r.way === 'rail', paved = !rail && ages[i] > 4, half = 1.3 + r.lanes * 1.1, d = rail ? GRAVEL : paved ? ASPHALT : DUST, clear = paved ? 0.95 : rail ? 0.9 : 0.75, soft = paved ? 0.3 : 0.9;
        const strips = [ribbon(world.map, line, [[-half - soft, ...d, 0], [-half * (paved ? 0.95 : 0.6), ...d, clear], [half * (paved ? 0.95 : 0.6), ...d, clear], [half + soft, ...d, 0]], 0.18, world.map.waterLevel)];
        if (load[i]) { const c = load[i] === 2 ? FULL : CLEAR; for (const s of [-1, 1]) strips.push(ribbon(world.map, line, [[s * (half + 0.4) - 0.3, ...c, 0.95], [s * (half + 0.4) + 0.3, ...c, 0.95]], 0.3, world.map.waterLevel)); }
        if (paved) strips.push(ribbon(world.map, dashes(line[0], lineLength(line[0])), [[-0.16, ...PAINT, 0.9], [0.16, ...PAINT, 0.9]], 0.24, world.map.waterLevel));
        // Rails grow out from the town that lays them.
        const laid = rail ? 1 : r.rails ?? 0;
        if (laid > 0) for (let n = 0; n < (rail ? Math.min(2, r.lanes) : 1); n++) {
          const off = rail && r.lanes > 1 ? (n - 0.5) * 3.4 : 0, track = line[0].slice(0, Math.max(4, Math.ceil(line[0].length / 2 * laid) * 2));
          strips.push(ribbon(world.map, ties(line[0], lineLength(line[0]) * laid, off), [[-0.24, ...SLEEPER, 1], [0.24, ...SLEEPER, 1]], 0.24, world.map.waterLevel));
          for (const s of [-1, 1]) strips.push(ribbon(world.map, [track], [[off + s * GAUGE - 0.12, ...STEEL, 1], [off + s * GAUGE + 0.12, ...STEEL, 1]], 0.34, world.map.waterLevel));
        }
        return strips;
      });
      this.track = new THREE.Mesh(merge(parts), this.mat);
      this.track.renderOrder = 2;
      this.root.add(this.track);
    }

    for (const p of Object.values(this.pools)) { p.begin(); p.lod(view.zoom > 260); }
    for (const c of world.carts) {
      if (!canSee(world, me, c)) continue;
      const road = world.roads.find(r => r.id === c.roadId), lanes = road?.lanes ?? 1, sender = world.towns.find(t => t.owner === c.owner && t.capital)?.age ?? 0;
      if (road?.way === 'rail') for (const [kind, back] of TRAIN) this.drive(view, c, kind, back, (c.id % Math.min(2, lanes) - (Math.min(2, lanes) - 1) / 2) * 3.4);
      else this.drive(view, c, byRoad(sender), 0, (c.id % lanes - (lanes - 1) / 2) * 2.4);
    }
    for (const p of Object.values(this.pools)) p.end();
  }

  /** One cart, truck or wagon, `back` metres from the head of what it belongs to. */
  private drive(view: View, c: Cart, kind: Carrier, back: number, side: number): void {
    // Along the same rounded line as the road is drawn, so wheels stay on their rails.
    let way = this.ways.get(c.line);
    if (!way) { const line = resample(c.line, 2.5); this.ways.set(c.line, way = { line, stretch: lineLength(line) / (lineLength(c.line) || 1) }); }
    const { map } = view.world, { line } = way, at = (c.at + view.blend * 0.6) * way.stretch + back;
    if (at < 0) return;
    alongLine(line, at, p); alongLine(line, at + 2, ahead);
    if (ahead.x === p.x && ahead.z === p.z) { alongLine(line, Math.max(0, at - 2), ahead); ahead.x = p.x * 2 - ahead.x; ahead.z = p.z * 2 - ahead.z; }
    const turn = Math.atan2(ahead.x - p.x, ahead.z - p.z) || 0, x = p.x + Math.cos(turn) * side, z = p.z - Math.sin(turn) * side;
    const y = Math.max(map.waterLevel, groundAt(map, x, z)), tilt = groundAt(map, x + Math.sin(turn) * 1.5, z + Math.cos(turn) * 1.5) - groundAt(map, x - Math.sin(turn) * 1.5, z - Math.cos(turn) * 1.5), jolt = kind === 'cart' ? 0.015 : 0.005;
    const pool = this.pools[kind].add(x, y + (kind === 'engine' || kind === 'wagon' ? 0.3 : 0.1), z, turn, kind === 'cart' ? 1 : 0.95, TEAMS[c.owner].cloth, -Math.atan2(tilt, 3), Math.sin(view.time * 9 + c.id) * jolt);
    if (kind !== 'cart') pool.pose((at * 1.5) % (Math.PI * 2), 0);
  }
}

/** Short pieces along the middle of a road, for the painted line. */
function dashes(line: number[], length: number): number[][] {
  const out: number[][] = [];
  for (let d = 4; d + 2.4 < length; d += 5.5) { alongLine(line, d, p); alongLine(line, d + 2.4, ahead); out.push([p.x, p.z, ahead.x, ahead.z]); }
  return out;
}

/** Sleepers across a track that runs `off` metres beside the middle of the road. */
function ties(line: number[], length: number, off: number): number[][] {
  const out: number[][] = [];
  for (let d = 1; d < length - 1; d += 1.5) {
    alongLine(line, d, p); alongLine(line, d + 1, ahead);
    const l = Math.hypot(ahead.x - p.x, ahead.z - p.z) || 1, rx = -(ahead.z - p.z) / l, rz = (ahead.x - p.x) / l;
    out.push([p.x + rx * (off - 1.5), p.z + rz * (off - 1.5), p.x + rx * (off + 1.5), p.z + rz * (off + 1.5)]);
  }
  return out;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  for (const g of parts) {
    const base = pos.length / 3;
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.color.array) col.push(v);
    for (const v of g.index!.array) index.push(v + base);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
  return g;
}
