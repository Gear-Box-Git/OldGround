/** The land itself, with its soil showing at the edges of the model, and the water lying in it. */
import * as THREE from 'three';
import { fbm, hash2 } from '../../sim/core/rng.ts';
import { smoothstep } from '../../sim/core/dmath.ts';
import { CELL, mapWidth, moundFoot, TOWN_RADIUS } from '../../sim/geometry.ts';
import type { SimEvent, World } from '../../sim/index.ts';
import { Ground } from '../../sim/types.ts';
import { groundAt } from '../ground.ts';
import { landMaterial, landUniforms } from '../materials.ts';
import { LAND } from '../palette.ts';
import type { Layer, View } from '../view.ts';

/** Metres between vertices. */
const STEP = 2;
export const SOIL_BOTTOM = -16;

const hex = (h: number): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const P = Object.fromEntries(Object.entries(LAND).map(([k, v]) => [k, hex(v)])) as Record<keyof typeof LAND, [number, number, number]>;

export class TerrainLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly geo = new THREE.BufferGeometry();
  private readonly n: number;
  private readonly sight: THREE.DataTexture;
  private readonly smooth: Float32Array;
  private readonly world: World;
  private skirt: THREE.Mesh | null = null;

  constructor(world: World) {
    this.world = world;
    const map = world.map, width = mapWidth(map);
    this.n = width / STEP;
    const n = this.n, w = n + 1;
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    this.geo.setAttribute('team', new THREE.BufferAttribute(new Float32Array(w * w), 1));
    const index = new Uint32Array(n * n * 6);
    for (let z = 0, k = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * w + x;
      index.set([i, i + w, i + 1, i + 1, i + w, i + w + 1], k); k += 6;
    }
    this.geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.shape(0, 0, n, n);
    this.geo.computeBoundingSphere();
    const land = new THREE.Mesh(this.geo, landMaterial({ grain: 0.34 }));
    land.receiveShadow = true; land.castShadow = true;
    this.root.add(land, this.water(width));
    this.edges();

    this.smooth = new Float32Array(map.size * map.size);
    this.sight = new THREE.DataTexture(new Uint8Array(map.size * map.size), map.size, map.size, THREE.RedFormat);
    this.sight.magFilter = this.sight.minFilter = THREE.LinearFilter;
    this.sight.unpackAlignment = 1;
    landUniforms.uSight.value = this.sight;
    landUniforms.uMapWidth.value = width;
  }

  /** Heights, normals and paint for a block of vertices. */
  private shape(x0: number, z0: number, x1: number, z1: number): void {
    const { map, towns, ruins } = this.world, w = this.n + 1;
    const pos = this.geo.attributes.position.array as Float32Array, nor = this.geo.attributes.normal.array as Float32Array, col = this.geo.attributes.color.array as Float32Array;
    const mounds = [...towns, ...ruins];
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const x = ix * STEP, z = iz * STEP, i = (iz * w + ix) * 3, y = groundAt(map, x, z);
      let bump = fbm(x / 9, z / 9, 77, 2) * 0.22;
      const dx = groundAt(map, x + 1.5, z) - groundAt(map, x - 1.5, z), dz = groundAt(map, x, z + 1.5) - groundAt(map, x, z - 1.5);
      const steep = Math.sqrt(dx * dx + dz * dz) / 3;

      // Paint: grass in patches, sand by water, rock on heights, bare earth where people live.
      const patch = fbm(x / 34, z / 34, 31, 3), fine = hash2(ix, iz, 3) - 0.5;
      const c: [number, number, number] = [...P.grass];
      const mix = (to: [number, number, number], t: number): void => { for (let k = 0; k < 3; k++) c[k] += (to[k] - c[k]) * t; };
      mix(P.grassDry, smoothstep(0.02, 0.42, patch) * 0.75); mix(P.grassDark, smoothstep(0.02, 0.45, -patch) * 0.6);
      mix(P.rock, Math.max(smoothstep(19, 30, y + patch * 8) * 0.8, smoothstep(0.62, 1.15, steep) * 0.85 * smoothstep(10, 14, y)));
      const above = y - map.waterLevel;
      // A low bank is bare earth, not rock.
      mix(P.dirt, smoothstep(0.3, 0.7, steep) * (1 - smoothstep(10, 14, y)) * 0.7);
      mix(P.sand, 1 - smoothstep(0.7, 2.1, above + patch)); mix(P.riverbed, 1 - smoothstep(-1.6, 0.1, above));
      for (const m of mounds) {
        const foot = moundFoot(m.layers.length), d = Math.hypot(x - m.x, z - m.z);
        if (d > foot + 9) continue;
        const ring = Math.sin(y * 3.1 + patch * 3) * 0.5 + 0.5;
        mix(d > TOWN_RADIUS ? (ring > 0.55 ? P.dirt : P.dirtDark) : P.dirt, 1 - smoothstep(foot - 5, foot + 7, d + patch * 9));
        if (d < TOWN_RADIUS) bump *= 0.25;
      }
      for (let k = 0; k < 3; k++) col[i + k] = c[k] * (1 + fine * 0.07);
      pos[i] = x; pos[i + 1] = y + bump; pos[i + 2] = z;
      const l = Math.sqrt(dx * dx + 9 + dz * dz);
      nor[i] = -dx / l; nor[i + 1] = 3 / l; nor[i + 2] = -dz / l;
    }
    for (const k of ['position', 'normal', 'color']) this.geo.attributes[k].needsUpdate = true;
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
        const [x, z] = at(s * 4), y = groundAt(map, x, z);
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
      const c = (v: number): number => Math.min(this.n, Math.max(0, v));
      this.shape(c(Math.floor((e.x - e.radius) / STEP)), c(Math.floor((e.z - e.radius) / STEP)), c(Math.ceil((e.x + e.radius) / STEP)), c(Math.ceil((e.z + e.radius) / STEP)));
      edge ||= e.x < e.radius || e.z < e.radius || e.x + e.radius > this.n * STEP || e.z + e.radius > this.n * STEP;
    }
    if (edge) this.edges();
  }

  update(view: View): void {
    // Fade between seen and unseen so sight sweeps over the land instead of popping.
    const now = view.world.players[view.me].sight, data = this.sight.image.data as Uint8Array, k = Math.min(1, view.dt * 4);
    for (let i = 0; i < now.length; i++) { this.smooth[i] += (now[i] * 0.5 - this.smooth[i]) * (view.time < 0.5 ? 1 : k); data[i] = this.smooth[i] * 255; }
    this.sight.needsUpdate = true;
    landUniforms.uTime.value = view.time;
  }

  dispose(): void { this.geo.dispose(); this.sight.dispose(); }
}

/** Number of points soilColumn makes. */
export const SOIL_STEPS = 6;
/** Bands of soil from the surface down: turf, then purple-grey clay, then dark earth. */
export function soilColumn(surface: number, along: number, point: (y: number, c: [number, number, number]) => void): void {
  const wave = Math.sin(along / 23) * 0.8 + Math.sin(along / 9.7) * 0.35;
  const a = Math.max(SOIL_BOTTOM + 3, surface - 1.6 - wave * 0.4), b = Math.max(SOIL_BOTTOM + 2, Math.min(a - 0.5, 1 + wave)), mid = Math.max(SOIL_BOTTOM + 1, b - 5.5 + wave);
  point(surface + 0.2, P.soilTop); point(a, P.soilTop); point(a - 0.02, P.soilMid); point(b, P.soilMid); point(Math.min(b - 0.02, mid + 4), P.soilLow); point(SOIL_BOTTOM, P.soilLow);
}
export const isForest = (world: World, x: number, z: number): boolean => world.map.ground[Math.floor(z / CELL) * world.map.size + Math.floor(x / CELL)] === Ground.Forest;
