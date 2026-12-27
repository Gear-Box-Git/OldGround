/** The land itself, with its soil showing at the edges of the model, and the water lying in it. */
import * as THREE from 'three';
import { fbm, hash2 } from '../../sim/core/rng.ts';
import { smoothstep } from '../../sim/core/dmath.ts';
import { CELL, mapWidth, moundFoot, TOWN_RADIUS, stepsOf } from '../../sim/geometry.ts';
import type { Ruin, SimEvent, Town, World } from '../../sim/index.ts';
import { Ground } from '../../sim/types.ts';
import { sightAt } from '../../sim/view.ts';
import { dropMound, groundAt, landAt, moundShape, moundShare, moundsOf, raise, restAt, setMound, type Mound } from '../ground.ts';
import { landMaterial, landUniforms } from '../materials.ts';
import { LAND } from '../palette.ts';
import { tickOf, type Layer, type View } from '../view.ts';

/** Metres between vertices. */
const STEP = 2;
/** Points along one side of a square of land that is drawn, or left out, as a whole. */
const SQUARE = 64;
export const SOIL_BOTTOM = -7;
/** Spokes of the finer mesh each mound gets, so its steps are crisp. */
const SPOKES = 120;

/** How far beyond its foot a mound's own mesh reaches. */
const PATCH_OUT = 9;

const hex = (h: number): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const P = Object.fromEntries(Object.entries(LAND).map(([k, v]) => [k, hex(v)])) as Record<keyof typeof LAND, [number, number, number]>;

/** Whether a town stands on what is left of another. How far the town itself has grown makes no difference, so a Turning never levels a neighbour. */
const upon = (town: { x: number; z: number }, ruin: { x: number; z: number }, layers: number): boolean => Math.hypot(town.x - ruin.x, town.z - ruin.z) < moundFoot(layers) + moundFoot(0);

export class TerrainLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly geo = new THREE.BufferGeometry();
  /** Shows the whole land in full colour, for the title. */
  clear = false;
  private readonly squares: THREE.Mesh[] = [];
  private readonly n: number;
  private readonly sight: THREE.DataTexture;
  private readonly smooth: Float32Array;
  private readonly world: World;
  private skirt: THREE.Mesh | null = null;
  private readonly patches = new Map<number, THREE.Mesh>();
  private readonly mat = landMaterial({ ground: 1 });

  constructor(world: World) {
    this.world = world;
    const map = world.map, width = mapWidth(map);
    this.n = width / STEP;
    const n = this.n, w = n + 1;
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    this.geo.setAttribute('team', new THREE.BufferAttribute(new Float32Array(w * w), 1));
    for (const t of world.towns) this.learn(t, false);
    for (const r of world.ruins) if (!this.settled(r)) this.learn(r, false);
    this.shape(0, 0, n, n);
    // In squares that share their points, so that only what is on screen, or throws a shadow there, is drawn.
    for (let z0 = 0; z0 < n; z0 += SQUARE) for (let x0 = 0; x0 < n; x0 += SQUARE) {
      const x1 = Math.min(n, x0 + SQUARE), z1 = Math.min(n, z0 + SQUARE), index = new Uint32Array((x1 - x0) * (z1 - z0) * 6), part = new THREE.BufferGeometry();
      for (let z = z0, k = 0; z < z1; z++) for (let x = x0; x < x1; x++, k += 6) { const i = z * w + x; index.set([i, i + w, i + 1, i + 1, i + w, i + w + 1], k); }
      for (const [name, a] of Object.entries(this.geo.attributes)) part.setAttribute(name, a);
      part.setIndex(new THREE.BufferAttribute(index, 1));
      // Tall enough for the highest hill and the deepest river, because the land changes.
      part.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) * STEP / 2, 20, (z0 + z1) * STEP / 2), Math.hypot((x1 - x0) * STEP / 2, (z1 - z0) * STEP / 2, 50));
      const land = new THREE.Mesh(part, this.mat);
      land.receiveShadow = land.castShadow = true;
      this.root.add(land); this.squares.push(land);
    }
    this.root.add(this.water(width));
    this.edges();

    this.smooth = new Float32Array(map.size * map.size);
    this.sight = new THREE.DataTexture(new Uint8Array(map.size * map.size), map.size, map.size, THREE.RedFormat);
    this.sight.magFilter = this.sight.minFilter = THREE.LinearFilter;
    this.sight.unpackAlignment = 1;
    landUniforms.uSight.value = this.sight;
    landUniforms.uMapWidth.value = width;
  }

  /** Takes note of a mound as it is now, and draws it. `rising` starts the ground moving from how it was. */
  private learn(t: Pick<Town, 'id' | 'x' | 'z' | 'baseHeight' | 'layers' | 'wagons' | 'steps'>, rising: boolean, lifts = false): void {
    const { map, tick } = this.world, layers = stepsOf(t), had = moundsOf(map).find(m => m.id === t.id);
    if (had && (had.x !== t.x || had.z !== t.z)) this.forget(had);
    const move = rising && had !== undefined && had.layers < layers;
    const m: Mound = { id: t.id, x: t.x, z: t.z, base: t.baseHeight, layers, from: move ? had.layers : layers, since: tick, risen: move ? 0 : 1, ...(t.wagons && { flat: true }), ...(t.steps && { rocky: true }), ...(move && lifts && { lifts }) };
    // People who settle on a ruin level it: from then on it lies as low as the rules say.
    if (this.world.towns.some(o => o.id === t.id)) for (const o of [...moundsOf(map)]) if (upon(m, o, o.layers) && !this.world.towns.some(l => l.id === o.id)) this.forget(o);
    setMound(map, m);
    this.patch(m);
  }

  private forget(m: Mound): void {
    this.unpatch(m.id); dropMound(this.world.map, m.id);
    const r = moundFoot(m.layers) + PATCH_OUT + STEP, c = (v: number): number => Math.min(this.n, Math.max(0, v));
    this.shape(c(Math.floor((m.x - r) / STEP)), c(Math.floor((m.z - r) / STEP)), c(Math.ceil((m.x + r) / STEP)), c(Math.ceil((m.z + r) / STEP)));
  }

  /** Whether a town that we know of stands on this ruin. */
  private settled(r: Ruin): boolean { return moundsOf(this.world.map).some(m => upon(m, r, r.layers.length) && this.world.towns.some(t => t.id === m.id)); }

  /** Rings and spokes over one mound. The coarse land dips out of sight beneath it. */
  private patch(m: Mound): void {
    this.unpatch(m.id);
    const { map } = this.world, foot = moundFoot(m.layers), radii = [0, 9, 18, 25, TOWN_RADIUS - 1], width = mapWidth(map);
    for (let r = TOWN_RADIUS; r < foot + PATCH_OUT; r += 0.8) radii.push(r);
    const w = SPOKES + 1, count = radii.length * w, pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), index: number[] = [];
    const clip = (v: number): number => Math.min(width, Math.max(0, v));
    radii.forEach((r, i) => {
      for (let s = 0; s < w; s++) {
        const a = (s / SPOKES) * Math.PI * 2, k = i * w + s;
        this.vertex(clip(m.x + Math.sin(a) * r), clip(m.z + Math.cos(a) * r), k, pos, nor, col, -1, 1);
        pos[k * 3 + 1] += 0.03;
        if (i && s) index.push(k - w - 1, k - 1, k, k - w - 1, k, k - w);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('team', new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.castShadow = mesh.receiveShadow = true;
    // Where each point ends, for while the mound rises.
    mesh.userData.rest = pos.slice();
    mesh.userData.share = Float32Array.from({ length: count }, (_, i) => { const x = pos[i * 3], z = pos[i * 3 + 2]; return moundShare(map, m, Math.hypot(x - m.x, z - m.z), landAt(map, x, z)); });
    this.root.add(mesh); this.patches.set(m.id, mesh);
    if (m.risen < 1) this.lift(m);
  }

  private unpatch(id: number): void { const p = this.patches.get(id); if (p) { this.root.remove(p); p.geometry.dispose(); this.patches.delete(id); } }

  private lift(m: Mound): void {
    const p = this.patches.get(m.id);
    if (!p) return;
    const at = p.geometry.attributes.position, a = at.array as Float32Array, rest = p.userData.rest as Float32Array, share = p.userData.share as Float32Array, left = 1 - smoothstep(0, 1, m.risen);
    for (let i = 0; i < a.length; i += 3) { const d = Math.hypot(rest[i] - m.x, rest[i + 2] - m.z); a[i + 1] = rest[i + 1] - (moundShape(m.layers, d) - moundShape(m.from, d)) * left * share[i / 3]; }
    at.needsUpdate = true;
  }

  /** Heights, normals and paint for a block of vertices. */
  private shape(x0: number, z0: number, x1: number, z1: number): void {
    const w = this.n + 1, mounds = moundsOf(this.world.map);
    const pos = this.geo.attributes.position.array as Float32Array, nor = this.geo.attributes.normal.array as Float32Array, col = this.geo.attributes.color.array as Float32Array;
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const x = ix * STEP, z = iz * STEP, k = iz * w + ix;
      this.vertex(x, z, k, pos, nor, col, ix * 7919 + iz, 1.5);
      for (const m of mounds) { const d = Math.hypot(x - m.x, z - m.z), out = moundFoot(m.layers) + PATCH_OUT; if (d < out) pos[k * 3 + 1] = d < out - 4 ? Math.min(pos[k * 3 + 1], m.base + 0.6) - 1.6 : pos[k * 3 + 1] - 1.6 * (1 - smoothstep(out - 4, out - 0.5, d)); }
    }
    for (const k of ['position', 'normal', 'color']) this.geo.attributes[k].needsUpdate = true;
  }

  /** One point of the land at rest: where it is, which way it faces and its paint. A `seed` below 0 leaves out the specks, which would smear along a mound's rings. `span` is how far apart its neighbours are. */
  private vertex(x: number, z: number, at: number, pos: Float32Array, nor: Float32Array, col: Float32Array, seed: number, span: number): void {
      const { map } = this.world, i = at * 3, y = restAt(map, x, z);
      let bump = fbm(x / 9, z / 9, 77, 2) * 0.22;
      const dx = restAt(map, x + span, z) - restAt(map, x - span, z), dz = restAt(map, x, z + span) - restAt(map, x, z - span);
      const steep = Math.sqrt(dx * dx + dz * dz) / (span * 2);

      // Paint: grass in patches, sand by water, rock on heights, bare earth where people live.
      const patch = fbm(x / 34, z / 34, 31, 3), fine = seed < 0 ? 0 : hash2(seed, seed >> 9, 3) - 0.5;
      const c: [number, number, number] = [...P.grass];
      const mix = (to: [number, number, number], t: number): void => { for (let k = 0; k < 3; k++) c[k] += (to[k] - c[k]) * t; };
      mix(P.grassDry, smoothstep(0.02, 0.42, patch) * 0.75); mix(P.grassDark, smoothstep(0.02, 0.45, -patch) * 0.6);
      mix(P.rock, Math.max(smoothstep(19, 30, y + patch * 8) * 0.8, smoothstep(0.62, 1.15, steep) * 0.85 * smoothstep(10, 14, y)));
      const above = y - map.waterLevel;
      // A low bank is bare earth, not rock.
      mix(P.dirt, smoothstep(0.3, 0.7, steep) * (1 - smoothstep(10, 14, y)) * 0.7);
      mix(P.sand, 1 - smoothstep(0.7, 2.1, above + patch)); mix(P.riverbed, 1 - smoothstep(-1.6, 0.1, above));
      for (const m of moundsOf(map)) {
        const foot = moundFoot(m.layers), d = Math.hypot(x - m.x, z - m.z);
        if (d > foot + 9) continue;
        // Trodden earth on top and on the ledges, damper earth on the slopes between them.
        // Under wagons the grass only gets trodden: bare in the ring's middle and round its rim.
        if (m.rocky) { mix(P.dirt, 1 - smoothstep(TOWN_RADIUS + 1, TOWN_RADIUS + 7, d + patch * 9)); if (d < foot) mix(P.rock, smoothstep(0.55, 1.3, steep) * 0.9 * smoothstep(TOWN_RADIUS - 2, TOWN_RADIUS + 3, d)); }
        else mix(P.dirt, (1 - smoothstep(foot - 5, foot + 7, d + patch * 9)) * (m.flat ? 0.5 + fine * 0.3 : 1));
        if (!m.rocky && d > TOWN_RADIUS && d < foot) mix(P.dirtDark, smoothstep(0.7, 1.7, steep) * 0.75);
        if (d < foot) bump *= d < TOWN_RADIUS ? 0.12 : 0.6;
      }
      for (let k = 0; k < 3; k++) col[i + k] = c[k] * (1 + fine * 0.07);
      pos[i] = x; pos[i + 1] = y + bump; pos[i + 2] = z;
      const up = span * 2, l = Math.sqrt(dx * dx + up * up + dz * dz);
      nor[i] = -dx / l; nor[i + 1] = up / l; nor[i + 2] = -dz / l;
  }

  private water(width: number): THREE.Mesh {
    const { map } = this.world, g = new THREE.PlaneGeometry(width, width, width / STEP, width / STEP).rotateX(-Math.PI / 2).translate(width / 2, map.waterLevel, width / 2);
    const at = g.attributes.position, verts = at.count, c = P.water, shallow = new Float32Array(verts), old = g.index!.array, index: number[] = [];
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: verts * 3 }, (_, i) => c[i % 3]), 3));
    // Paint for the owner's colour stands for "shallow" here, and the owner's colour is that of a ford.
    for (let i = 0; i < verts; i++) shallow[i] = 1 - smoothstep(0.1, 2.1, map.waterLevel - groundAt(map, at.getX(i), at.getZ(i)));
    g.setAttribute('team', new THREE.Float32BufferAttribute(shallow, 1));
    // Water only where there is some, so dry maps cost nothing.
    for (let i = 0; i < old.length; i += 3) if (shallow[old[i]] < 1 || shallow[old[i + 1]] < 1 || shallow[old[i + 2]] < 1) index.push(old[i], old[i + 1], old[i + 2]);
    g.setIndex(index);
    const m = landMaterial({
      transparent: true, keep: 0.45, team: LAND.shallows,
      colour: `
        float w1 = felt(vLand.xz * 0.22 + vec2(uTime * 0.25, uTime * 0.1)), w2 = felt(vLand.xz * 0.6 - vec2(uTime * 0.3, uTime * 0.22));
        diffuseColor.rgb *= 0.86 + w1 * 0.26 + smoothstep(0.62, 0.95, w1 * 0.5 + w2 * 0.5) * 0.35;
        float edge = smoothstep(0.72, 0.9, vTeam + (w2 - 0.5) * 0.16) * (1.0 - smoothstep(0.93, 1.0, vTeam));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 0.84), edge * 0.45);
        diffuseColor.a = mix(0.93, 0.5, vTeam);`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Soil on the four sides of the model. */
  private edges(): void {
    if (this.skirt) { this.root.remove(this.skirt); this.skirt.geometry.dispose(); }
    const { map } = this.world, width = mapWidth(map), pos: number[] = [], col: number[] = [], index: number[] = [];
    const wall = (at: (t: number) => [number, number]): void => {
      for (let s = 0; s <= width / 4; s++) {
        const [x, z] = at(s * 4), y = restAt(map, x, z);
        soilColumn(y, x + z, (h, c) => { pos.push(x, h, z); col.push(...c); });
        if (s > 0) { const n = SOIL_STEPS, b = pos.length / 3 - n, a = b - n; for (let k = 0; k + 1 < n; k++) index.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1); }
      }
    };
    wall(t => [t, width]); wall(t => [width, width - t]); wall(t => [width - t, 0]); wall(t => [0, t]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('team', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(index); g.computeVertexNormals();
    const m = landMaterial({ grain: 0.4, alwaysClear: true });
    m.side = THREE.DoubleSide;
    this.skirt = new THREE.Mesh(g, m);
    this.root.add(this.skirt);
  }

  events(events: readonly SimEvent[]): void {
    let edge = false;
    for (const e of events) if (e.type === 'terrain-changed') {
      const here = (t: { x: number; z: number }): boolean => Math.hypot(t.x - e.x, t.z - e.z) < 1;
      for (const t of this.world.towns) if (here(t)) this.learn(t, events.some(o => (o.type === 'turning-finished' || o.type === 'town-raised') && o.townId === t.id), events.some(o => o.type === 'town-raised' && o.townId === t.id));
      // After the towns, because a town may have just been founded on it.
      for (const r of this.world.ruins) if (here(r) && !this.settled(r)) this.learn(r, false);
      const c = (v: number): number => Math.min(this.n, Math.max(0, v));
      this.shape(c(Math.floor((e.x - e.radius) / STEP)), c(Math.floor((e.z - e.radius) / STEP)), c(Math.ceil((e.x + e.radius) / STEP)), c(Math.ceil((e.z + e.radius) / STEP)));
      edge ||= e.x < e.radius || e.z < e.radius || e.x + e.radius > this.n * STEP || e.z + e.radius > this.n * STEP;
    }
    if (edge) this.edges();
  }

  update(view: View): void {
    const { map } = view.world;
    // A town that is gone leaves a ruin with a mound of its own.
    // A town that is gone stays in the picture until we have seen the place again.
    const { world, me } = view;
    // Wagons that have left leave grass behind, for those who see the place.
    for (const m of [...moundsOf(map)]) if (m.flat && sightAt(world, me, m.x, m.z) === 2 && world.towns.some(t => t.id === m.id && (t.x !== m.x || t.z !== m.z))) this.forget(m);
    for (const m of [...moundsOf(map)]) if (sightAt(world, me, m.x, m.z) === 2 && !world.towns.some(t => t.id === m.id) && !world.ruins.some(r => r.id === m.id)) this.forget(m);
    for (const r of world.ruins) if (!this.patches.has(r.id) && sightAt(world, me, r.x, r.z) === 2 && !this.settled(r)) this.learn(r, false);
    const moving = moundsOf(map).filter(m => m.risen < 1);
    raise(map, tickOf(view) + view.blend - 1);
    for (const m of moving) this.lift(m);
    // Fade between seen and unseen so sight sweeps over the land instead of popping.
    const now = view.world.players[view.me].sight, data = this.sight.image.data as Uint8Array, k = Math.min(1, view.dt * 4);
    for (let i = 0; i < now.length; i++) { this.smooth[i] += ((this.clear ? 1 : now[i] * 0.5) - this.smooth[i]) * (view.time < 0.5 ? 1 : k); data[i] = this.smooth[i] * 255; }
    this.sight.needsUpdate = true;
    landUniforms.uTime.value = view.time;
  }

  dispose(): void { for (const s of this.squares) s.geometry.dispose(); this.sight.dispose(); }
}

/** Number of points soilColumn makes. */
export const SOIL_STEPS = 8;
/** Bands of soil from the surface down: turf, purple-grey clay, brown earth, then dark earth. */
export function soilColumn(surface: number, along: number, point: (y: number, c: [number, number, number]) => void): void {
  const wave = Math.sin(along / 23) * 0.6 + Math.sin(along / 9.7) * 0.25, slow = Math.sin(along / 41 + 2) * 0.7, floor = SOIL_BOTTOM;
  const a = Math.max(floor + 1.5, surface - 1.1 - wave * 0.3), b = Math.max(floor + 1, Math.min(a - 0.3, 4.4 + wave)), c = Math.max(floor + 0.5, Math.min(b - 0.3, 0.4 + slow - wave * 0.5));
  point(surface + 0.2, P.soilTop); point(a, P.soilTop); point(a - 0.01, P.soilMid); point(b, P.soilMid); point(b - 0.01, P.soilLow); point(c, P.soilLow); point(c - 0.01, P.soilDeep); point(floor, P.soilDeep);
}
export const isForest = (world: World, x: number, z: number): boolean => world.map.ground[Math.floor(z / CELL) * world.map.size + Math.floor(x / CELL)] === Ground.Forest;
