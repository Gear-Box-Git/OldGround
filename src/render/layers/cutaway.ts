/** The front of the land sliced away: soil bands, buried ages, the rooms in them, and the places waiting for the next three. */
import * as THREE from 'three';
import { smoothstep } from '../../sim/core/dmath.ts';
import { mapWidth, moundFoot, stepsOf } from '../../sim/geometry.ts';
import type { Town, World } from '../../sim/index.ts';
import type { BuriedBuilding } from '../../sim/types.ts';
import { DRAWN_LAYER, drawnVersion, groundAt, layersSeen, risen, rising } from '../ground.ts';
import { Kit, TEAM } from '../kit.ts';
import { landMaterial, landUniforms } from '../materials.ts';
import { wagon } from '../models/ages/heights.ts';
import { LAND, LAYER_COLOURS, STUFF as S, TEAMS } from '../palette.ts';
import type { Layer, View } from '../view.ts';
import { SOIL_STEPS, soilColumn } from './terrain.ts';

/** How far south of the hall the cut runs: just in front of the buildings on their plots. */
export const CUT_AHEAD = 22.2;
/** The same for this town. A ring of wagons stays whole, and the ground is cut open in front of it. */
export const cutAhead = (t: Pick<Town, 'wagons'>): number => (t.wagons ? 38 : CUT_AHEAD);
/** Where the cut starts from when it opens, further south. */
const SWEEP = 46;
export const ROOM = { wide: 10.4, high: 3.5, deep: 2.6 } as const;
/** A place in the ground under the living town, where a building will be buried. */
const PLACE = { wide: 9.4, high: 2.1 } as const;

/** A captured town's rooms are carried home, so a layer can hold more than three. They are drawn smaller to fit. */
/** Wagons stand in one row in front of the camp: one for each gift, then three that wait for the next. */
const inRow = (t: Town, layer: number, slot: number): { at: number; many: number; scale: number } => { let at = slot, many = 3; t.layers.forEach((l, i) => { if (i < layer) at += l.buried.length; many += l.buried.length; }); return { at, many, scale: Math.min(1, 10 / many) }; };
const WAGON_ROW = 8.6;
const roomScale = (t: Town, layer: number): number => (t.wagons ? inRow(t, layer, 0).scale * 0.8 : layer >= t.layers.length ? 1 : Math.min(1, 3 / Math.max(1, t.layers[layer].buried.length)));
/** Middle of the floor of a buried room on the face of the cut, for labels, scholars and tunnels too. The layer after the last is the ground under the living town. */
export function roomPosition(t: Town, layer: number, slot: number): { x: number; y: number; z: number } {
  if (t.wagons) { const { at, many, scale } = inRow(t, layer, slot); return { x: t.x + (at - (many - 1) / 2) * WAGON_ROW * scale, y: t.baseHeight + 0.2 + 1.5 * scale, z: t.z + cutAhead(t) }; }
  const own = layer >= t.layers.length, k = roomScale(t, layer), many = own ? 3 : Math.max(3, t.layers[layer].buried.length);
  return { x: t.x + (slot - (many - 1) / 2) * 14.2 * k + (own ? 0 : layer % 2 ? 1.6 : -1.6), y: t.baseHeight + (layer + (t.steps ?? 0)) * DRAWN_LAYER + (own ? 0.55 : 0.85), z: t.z + cutAhead(t) };
}
/** Height of a room, so a name can stand above it. */
export const roomHeight = (t: Town, layer: number): number => (t.wagons ? 3.2 * inRow(t, layer, 0).scale : layer >= t.layers.length ? PLACE.high : ROOM.high * roomScale(t, layer));
/** Whether the cut has reached the rooms of a town, so names can appear on them. */
export const cutReached = (t: Town): boolean => landUniforms.uCut.value < t.z + cutAhead(t) + SWEEP * 0.1;

type RGB = [number, number, number];
const rgb = (h: number): RGB => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Quads on an upright plane, each corner with its own colour. */
class Face {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  z: number;
  constructor(z: number) { this.z = z; }
  quad(x0: number, x1: number, low0: number, low1: number, high0: number, high1: number, low: RGB, high: RGB): void {
    if (high0 <= low0 && high1 <= low1) return;
    high0 = Math.max(high0, low0); high1 = Math.max(high1, low1);
    const z = this.z;
    this.pos.push(x0, low0, z, x1, low1, z, x1, high1, z, x0, low0, z, x1, high1, z, x0, high0, z);
    this.col.push(...low, ...low, ...high, ...low, ...high, ...high);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3, nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) nor[i * 3 + 2] = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('team', new THREE.BufferAttribute(new Float32Array(n), 1));
    return g;
  }
}

export class CutawayLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly soil = landMaterial({
    alwaysClear: true, uncut: true,
    // Clods, pebbles and a few pale flecks, in the plane of the cut.
    colour: `{ vec2 at = vLand.xy; float clod = felt(at * 0.55) * 0.5 + felt(at * 1.7) * 0.3 + felt(at * 4.5) * 0.2;
      diffuseColor.rgb *= 1.30 + clod * 0.55;
      float peb = felt(at * 2.6 + 31.0); diffuseColor.rgb *= 1.0 + smoothstep(0.80, 0.90, peb) * 0.13 - smoothstep(0.20, 0.12, peb) * 0.10; }`,
  });
  private readonly inside = TEAMS.map(t => landMaterial({ alwaysClear: true, uncut: true, team: t.cloth }));
  private readonly glow = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  private readonly places = new THREE.Group();
  private face: THREE.Mesh | null = null;
  private rooms: THREE.Mesh | null = null;
  private faceKey = '';
  private roomKey = '';
  /** Town being cut, kept while the cut closes. */
  private town = -1;
  private open = 0;

  constructor() {
    this.root.add(this.places);
    const g = frame();
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(g, this.glow[i]); m.renderOrder = 6; this.places.add(m); }
    this.root.visible = false;
  }

  update(view: View): void {
    const { world } = view;
    if (view.cutTown !== null && view.cutTown !== this.town) { this.town = view.cutTown; this.open = Math.min(this.open, 0.3); }
    const t = world.towns.find(t => t.id === this.town);
    this.open += ((view.cutTown !== null ? 1 : 0) - this.open) * (1 - Math.exp(-view.dt * 7));
    if (this.open > 0.995) this.open = 1;
    if (!t || (view.cutTown === null && this.open < 0.03)) { landUniforms.uCut.value = 1e6; this.root.visible = false; this.town = -1; this.open = 0; return; }
    this.root.visible = true;
    const z = Math.min(mapWidth(world.map) - 0.05, t.z + cutAhead(t) + (1 - this.open) * SWEEP), up = risen(world.map, t.id);
    landUniforms.uCut.value = z;

    const layers = t.layers.slice(0, layersSeen(world.map, t)), rooms = `${t.id}|${t.owner}|${JSON.stringify(layers)}`;
    if (rooms !== this.roomKey) {
      this.roomKey = rooms;
      if (this.rooms) { this.root.remove(this.rooms); this.rooms.geometry.dispose(); }
      const k = new Kit(t.id * 31 + 7);
      k.vary = 0.06;
      layers.forEach((layer, i) => layer.buried.forEach((b, slot) => { const p = roomPosition(t, i, slot); k.group({ x: p.x - t.x, y: p.y, z: 0 }, () => (t.wagons ? loaded(k, b) : room(k, layer.age, b, slot)), roomScale(t, i)); }));
      if (t.wagons) for (let i = 0; i < 3; i++) { const p = roomPosition(t, layers.length, i); k.group({ x: p.x - t.x, y: p.y, z: 0 }, () => loaded(k, null), roomScale(t, layers.length)); }
      this.rooms = new THREE.Mesh(k.geometry(), this.inside[t.owner]);
      this.root.add(this.rooms);
    }
    // Wagons stand on the grass, a little behind the edge of the cut.
    this.rooms!.position.set(t.x, 0, z + (t.wagons ? -2.6 : 0.08));
    // Rooms lie in the mound: hide them until the cut is through its slope, and while the newest is still being covered.
    this.rooms!.visible = up >= 1 ? this.open > 0.6 : this.open > 0.6 && up > 0.5;

    const face = `${this.town}|${drawnVersion(world.map)}|${world.map.version}|${z.toFixed(2)}|${rising(world.map)}|${t.age}|${this.rooms!.visible}`;
    if (face !== this.faceKey) {
      this.faceKey = face;
      if (this.face) { this.root.remove(this.face); this.face.geometry.dispose(); }
      this.face = new THREE.Mesh(this.cut(world, t, z, this.rooms!.visible), this.soil);
      // A hair in front of the land it ends, or the land's own edge shows through as a line of dots.
      this.face.position.z = 0.08;
      this.root.add(this.face);
    }

    const picked = view.burying?.townId === t.id ? view.burying.plots.length : -1;
    this.places.visible = (t.turning !== null || picked >= 0) && this.open > 0.6;
    if (this.places.visible) this.places.children.forEach((m, i) => {
      const p = roomPosition(t, t.layers.length, i), lit = t.turning !== null || i < picked, next = !t.turning && i === picked;
      m.position.set(p.x, p.y + PLACE.high / 2, z + 0.2);
      this.glow[i].opacity = lit ? 1 : next ? 0.55 + Math.sin(view.time * 4) * 0.2 : 0.38;
    });
  }

  /** The face of the cut, from the grass down to the bottom of the model. */
  private cut(world: World, t: Town, z: number, holes: boolean): THREE.BufferGeometry {
    const map = world.map, width = mapWidth(map), f = new Face(z), foot = moundFoot(stepsOf(t)), layers = t.layers.slice(0, layersSeen(map, t)), n = t.wagons ? 0 : layers.length, base = t.baseHeight + (t.steps ?? 0) * DRAWN_LAYER;
    const rooms = holes && !t.wagons ? layers.flatMap((l, i) => l.buried.map((_, s) => { const p = roomPosition(t, i, s), w = ROOM.wide / 2 * roomScale(t, i); return { layer: i, x0: p.x - w, x1: p.x + w, y0: p.y, y1: p.y + roomHeight(t, i) }; })) : [];
    const xs = new Set<number>([0, width]);
    for (let x = 2; x < width; x += 2) xs.add(x);
    for (let x = Math.ceil(t.x - foot - 5); x <= t.x + foot + 5; x += 0.5) if (x > 0 && x < width) xs.add(x);
    for (const r of rooms) { xs.add(r.x0); xs.add(r.x1); }
    const line = [...xs].sort((a, b) => a - b), colours = [...layers.map(l => rgb(LAYER_COLOURS[l.age])), rgb(LAYER_COLOURS[t.age])];
    const wave = (x: number, i: number): number => (i <= 0 ? 0 : Math.sin(x / 6.3 + i * 2.1) * 0.24 + Math.sin(x / 2.3 + i) * 0.07);
    const column = (x: number) => {
      const top = groundAt(map, x, z) + 0.06, d = Math.hypot(x - t.x, z - t.z), mound = !t.wagons && d < foot + 5, soil: [number, RGB][] = [];
      // The old ground: flat under the mound, and the land as it lies beyond its foot.
      const low = Math.min(top, base), old = low + (top - low) * smoothstep(foot - 1, foot + 5, d);
      soilColumn(old - 0.2, x, (y, c) => soil.push([y, c]));
      // The top of each age: where it was levelled, or the slope of the mound.
      const tops = mound ? Array.from({ length: n + 1 }, (_, i) => (i === n ? top : Math.min(top, base + (i + 1) * DRAWN_LAYER + wave(x, i + 1)))) : [];
      return { x, top, old, soil, tops, behind: Math.min(top, groundAt(map, x, z - ROOM.deep - 0.2)) - 0.4 };
    };
    const water = rgb(LAND.water), dark = rgb(LAND.soilDeep);
    let a = column(line[0]);
    for (const x of line.slice(1)) {
      const b = column(x), mid = (a.x + b.x) / 2;
      for (let k = 0; k + 1 < SOIL_STEPS; k += 2) f.quad(a.x, b.x, a.soil[k + 1][0], b.soil[k + 1][0], a.soil[Math.max(0, k - 1)][0], b.soil[Math.max(0, k - 1)][0], a.soil[k + 1][1], a.soil[k][1]);
      // Earth behind the face, so no light comes through a seam.
      f.z = z - ROOM.deep - 0.2; f.quad(a.x, b.x, a.soil[SOIL_STEPS - 1][0], b.soil[SOIL_STEPS - 1][0], a.behind, b.behind, dark, dark); f.z = z;
      if (Math.min(a.top, b.top) < map.waterLevel) f.quad(a.x, b.x, a.top - 0.1, b.top - 0.1, map.waterLevel, map.waterLevel, shade(water, 0.62), shade(water, 0.92));
      for (let i = 0; i < a.tops.length && i < b.tops.length; i++) {
        const la = i ? a.tops[i - 1] : a.old, lb = i ? b.tops[i - 1] : b.old, ha = a.tops[i], hb = b.tops[i], c = colours[i], low = shade(c, 0.9), high = shade(c, 1.05), r = rooms.find(r => r.layer === i && mid > r.x0 && mid < r.x1);
        if (r) { f.quad(a.x, b.x, la, lb, Math.min(ha, r.y0), Math.min(hb, r.y0), low, low); f.quad(a.x, b.x, r.y1, r.y1, ha, hb, high, high); } else f.quad(a.x, b.x, la, lb, ha, hb, low, high);
      }
      a = b;
    }
    return f.geometry();
  }

  dispose(): void { landUniforms.uCut.value = 1e6; }
}

/** A frame of light around a dark place in the soil, fading outwards. */
function frame(): THREE.BufferGeometry {
  const w = PLACE.wide / 2, h = PLACE.high / 2, pos: number[] = [], col: number[] = [], index: number[] = [];
  const quad = (z: number, c: [number, number, number, number]): void => { const b = pos.length / 3; pos.push(-w, -h, z, w, -h, z, w, h, z, -w, h, z); for (let i = 0; i < 4; i++) col.push(...c); index.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  quad(0, [...rgb(0x5a3220), 0.92]);
  const rings: [number, number, [number, number, number, number]][] = [[0, 0, [...rgb(0xfff0d8), 1]], [0.32, 0, [...rgb(0xfff0d8), 1]], [0.33, 0, [...rgb(0xff9a5c), 0.8]], [1.5, 0, [...rgb(0xff7a45), 0]]], start = pos.length / 3;
  for (const [out, z, c] of rings) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(sx * (w + out), sy * (h + out), z + 0.02); col.push(...c); }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < 4; i++) { const p = start + r * 4 + i, q = start + r * 4 + (i + 1) % 4; index.push(p, q, p + 4, q, q + 4, p + 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
  return g;
}

/** One buried room. (0, 0, 0) is the middle of its floor on the face of the cut; it runs back into the mound. */
function room(k: Kit, age: number, b: BuriedBuilding, slot: number): void {
  const { wide: w, high: h, deep: d } = ROOM, stone = [S.thatchDark, S.mudPale, S.stone, S.stoneDark, S.tileDark, S.stone, S.stoneDark][age], dark = 0x6a3f29, side = 0x573220;
  // Back, sides, floor and roof of the hole.
  k.box(w, h, 0.1, dark, { z: -d }).box(0.1, h, d, side, { x: -w / 2, z: -d / 2 }).box(0.1, h, d, side, { x: w / 2, z: -d / 2 }).box(w, 0.1, d, 0x7a4c31, { y: -0.1, z: -d / 2 }).box(w, 0.1, d, 0x3f2519, { y: h, z: -d / 2 });
  // What is left of the walls frames it, with a broken top.
  k.box(w + 0.9, 0.42, 0.9, stone, { y: -0.42, z: 0.05 }).box(0.46, h, 0.8, stone, { x: -w / 2 - 0.12, z: 0.05 }).box(0.46, h, 0.8, stone, { x: w / 2 + 0.12, z: 0.05 });
  for (let n = 0; n < 10; n++) if (k.random() > 0.24) k.box(0.92, 0.4 + k.random() * 0.3, 0.75, stone, { x: -w / 2 + 0.55 + n * 1.03, y: h - 0.12 + k.random() * 0.12, z: 0.05, rz: (k.random() - 0.5) * 0.16 });
  if (b.broken) {
    for (let n = 0; n < 16; n++) k.ball(0.55 + k.random() * 0.45, n % 3 ? S.boulder : dark, { x: (k.random() - 0.5) * (w - 1.4), y: 0.25 + k.random() * 0.9, z: -0.4 - k.random() * 1.6, ry: n }, 0.8, 3, 0.15);
    for (const x of [-2.6, 1.8]) k.box(0.3, 4, 0.3, S.wood, { x, y: 0.1, z: -0.7, rz: x > 0 ? 0.7 : -0.6 });
    return;
  }
  // A line of lamplight along the floor.
  k.box(w - 0.7, 0.1, 0.3, S.glow, { y: 0.01, z: -0.25 });
  for (let n = 0; n < 2 + (slot % 2); n++) jar(k, -w / 2 + 1 + n * 0.98, -0.9, 1);
  relic(k, b.kind);
}

const jar = (k: Kit, x: number, z: number, s: number): void => {
  k.drum(0.26 * s, 0.46 * s, 0.6 * s, 9, S.clay, { x, y: 0.05, z }).drum(0.46 * s, 0.24 * s, 0.5 * s, 9, S.clay, { x, y: 0.65 * s + 0.05, z }).drum(0.24 * s, 0.32 * s, 0.16 * s, 9, [S.clay, S.ember], { x, y: 1.15 * s + 0.05, z });
};

/** A gift on its wagon, or an empty wagon. (0, 0, 0) is the middle of its bed. */
function loaded(k: Kit, b: BuriedBuilding | null): void {
  k.group({ y: -1.62 }, () => wagon(k, true), 1.15);
  if (!b) return;
  if (b.broken) { for (let n = 0; n < 5; n++) k.ball(0.4, S.boulder, { x: n - 2, y: 0.3, z: (n % 2) * 0.6 - 0.3, ry: n }, 0.8, 3, 0.15); return; }
  k.group({ x: -1.7, y: 0.1, z: 1 }, () => relic(k, b.kind), 0.82);
}

/** What each room was, told by the things in it. They fill its right-hand side. */
function relic(k: Kit, kind: string): void {
  const z = -1.2;
  switch (kind) {
    case 'granary':
      // Bins of grain, and sacks.
      for (const x of [0.1, 2]) k.drum(0.82, 0.82, 1.5, 10, [S.thatchDark, S.straw], { x, y: 0.05, z }).ball(0.72, S.straw, { x, y: 1.5, z }, 0.5, 4);
      for (const [x, y] of [[3.3, 0.3], [4.3, 0.3], [3.8, 0.95]]) k.ball(0.52, S.sack, { x, y: y + 0.1, z: z + 0.3 }, 0.72, 4, 0.05);
      break;
    case 'barracks':
      // Spears against a rail, shields on the wall.
      k.box(3.2, 0.12, 0.12, S.wood, { x: 0.8, y: 1.7, z: -2 });
      for (let i = 0; i < 6; i++) k.box(0.09, 2.7, 0.09, S.wood, { x: -0.6 + i * 0.55, y: 0.05, z: -1.6, rx: -0.14 }).drum(0.12, 0, 0.4, 4, S.iron, { x: -0.6 + i * 0.55, y: 2.72, z: -1.98 });
      for (const x of [3.1, 4.3]) k.drum(0.62, 0.62, 0.12, 12, TEAM, { x, y: 1.9, z: -2.2, rx: Math.PI / 2 }).drum(0.2, 0.1, 0.16, 8, S.gold, { x, y: 1.9, z: -2.08, rx: Math.PI / 2 });
      k.box(1.9, 0.5, 0.8, S.wood, { x: 3.7, y: 0.05, z: z + 0.2 });
      break;
    case 'kiln':
      // A domed oven with fire in its mouth.
      k.drum(1.5, 1.35, 0.8, 12, S.mud, { x: 1.9, y: 0.05, z: z - 0.1 }).ball(1.36, S.mud, { x: 1.9, y: 0.85, z: z - 0.1 }, 0.95, 6).box(0.95, 0.9, 0.3, S.ember, { x: 1.9, y: 0.15, z: 0.12 + z + 1.1 }).box(0.7, 0.55, 0.34, S.flame, { x: 1.9, y: 0.17, z: 0.14 + z + 1.1 });
      for (let i = 0; i < 6; i++) k.box(0.62, 0.3, 0.42, S.clay, { x: 3.9 + (i % 2) * 0.68, y: 0.05 + Math.floor(i / 2) * 0.32, z: z + 0.2 });
      break;
    case 'market':
      // A stall under an awning, with crates.
      k.box(3.2, 0.9, 0.9, S.wood, { x: 1.2, y: 0.05, z });
      for (const x of [-0.3, 2.7]) k.box(0.12, 2.3, 0.12, S.wood, { x, y: 0.05, z: z + 0.5 });
      for (let i = 0; i < 6; i++) k.box(0.57, 0.08, 1.5, i % 2 ? S.linen : TEAM, { x: -0.22 + i * 0.57, y: 2.35, z: z - 0.1, rx: 0.28 });
      for (let i = 0; i < 4; i++) k.ball(0.24, i % 2 ? S.gold : S.tile, { x: 0.2 + i * 0.62, y: 1.12, z: z + 0.1 }, 0.9, 4);
      for (const [x, y] of [[3.8, 0.05], [4.55, 0.05], [4.15, 0.72]]) k.box(0.68, 0.64, 0.68, S.scaffold, { x, y, z: z + 0.1 });
      break;
    case 'well':
      // A stone ring with water in it, a frame and a bucket.
      k.drum(1.25, 1.25, 1.0, 14, [S.stone, LAND.water], { x: 1.8, y: 0.05, z });
      for (const x of [0.65, 2.95]) k.box(0.18, 2.6, 0.18, S.wood, { x, y: 0.05, z });
      k.box(2.7, 0.2, 0.2, S.wood, { x: 1.8, y: 2.55, z }).box(0.05, 0.9, 0.05, S.linen, { x: 1.8, y: 1.75, z }).drum(0.24, 0.32, 0.45, 8, [S.wood, LAND.water], { x: 1.8, y: 1.35, z });
      jar(k, 4.1, z + 0.2, 0.9);
      break;
    case 'shrine':
      // A figure on a stepped altar, between lamps.
      k.box(3.2, 0.4, 1.4, S.stone, { x: 1.9, y: 0.05, z }).box(2.2, 0.4, 1, S.stone, { x: 1.9, y: 0.45, z });
      k.drum(0.42, 0.26, 1.1, 8, S.gold, { x: 1.9, y: 0.85, z }).ball(0.28, S.gold, { x: 1.9, y: 2.15, z }, 1, 5).drum(0.5, 0.5, 0.06, 12, S.gold, { x: 1.9, y: 2.2, z: z - 0.25, rx: Math.PI / 2 });
      for (const x of [0.65, 3.15]) k.drum(0.1, 0.16, 0.5, 6, S.stoneDark, { x, y: 0.45, z: z + 0.2 }).ball(0.17, S.flame, { x, y: 1.08, z: z + 0.2 }, 1.5, 4);
      break;
  }
}
