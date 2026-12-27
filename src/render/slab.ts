/**
 * The whole land of a Chronicle as a model on a slab, for the map between two matches. The parts of the
 * picture are those of a match. What is its own: a camera that sees everything at once, the borders,
 * which have to be read from far away, and the way your next march would take.
 */
import * as THREE from 'three';
import { mapWidth } from '../sim/geometry.ts';
import type { World } from '../sim/index.ts';
import { drawnVersion, groundAt } from './ground.ts';
import { ArmyLayer } from './layers/armies.ts';
import { outline } from './layers/borders.ts';
import { EffectLayer } from './layers/effects.ts';
import { NatureLayer } from './layers/nature.ts';
import { RareLayer } from './layers/rares.ts';
import { RoadLayer } from './layers/roads.ts';
import { RuinLayer } from './layers/ruins.ts';
import { SOIL_BOTTOM, TerrainLayer } from './layers/terrain.ts';
import { TownLayer } from './layers/towns.ts';
import { WorkLayer } from './layers/work.ts';
import { landMaterial, landUniforms } from './materials.ts';
import { LAND, SKY, TEAMS } from './palette.ts';
import { Governor, LEVELS, type Quality } from './quality.ts';
import { resample, ribbon, ribbonMaterial } from './ribbon.ts';
import type { Layer, View } from './view.ts';

/** Closest the camera comes, as a share of the distance that shows the whole slab. */
const NEAREST = 0.3;
const PITCH = 0.66;
/** How deep the slab goes: deeper than the edge of a match, because here one sees that it is a slab. */
const THICK = 34;
/** Room that the slab leaves free, as shares of the window: for the names at the top, and for the cards at the bottom. */
export interface Frame { top: number; bottom: number; side: number }
const rgb = (h: number): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

export class Slab {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(30, 1, 20, 6000);
  private readonly scene = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight(0xffe3bd, 2.75);
  private readonly layers: Layer[];
  private readonly world: World;
  private readonly wide: number;
  private readonly marks = new THREE.Group();
  private readonly ink = ribbonMaterial(-6);
  /** For the way of the next march, which shows through hills. */
  private readonly bold = ribbonMaterial(-6);
  private readonly governor = new Governor();
  private size = { width: 1, height: 1, ratio: 1 };
  private frame: Frame = { top: 0.1, bottom: 0.12, side: 0.01 };
  /** Where the camera stands when it shows everything. */
  private home = { x: 0, z: 0, far: 1000 };
  private readonly aim = { x: 0, z: 0, near: 1 };
  private readonly now = { x: 0, z: 0, near: 1 };
  private clock = 0;
  /** Nothing on the slab throws a new shadow once its towns stand, so shadows are drawn only while it settles. */
  private settling = 0;

  constructor(canvas: HTMLCanvasElement, world: World) {
    this.world = world; this.wide = mapWidth(world.map);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.scene.background = new THREE.Color(SKY);
    landUniforms.uCut.value = 1e6;
    this.bold.depthTest = false;
    this.scene.add(new THREE.HemisphereLight(0xe6ebf0, 0xa89268, 1.5), this.sun, this.sun.target, this.marks);
    const reach = this.wide * 0.74, mid = this.wide / 2, sc = this.sun.shadow.camera;
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.7; this.sun.shadow.radius = 2; this.sun.shadow.intensity = 0.78;
    sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach; sc.near = 10; sc.far = 2600; sc.updateProjectionMatrix();
    this.sun.target.position.set(mid, 0, mid); this.sun.position.set(mid - 760, 740, mid + 350);
    this.layers = [new TerrainLayer(world), new NatureLayer(world), new RoadLayer(), new WorkLayer(), new RuinLayer(), new RareLayer(), new TownLayer(), new EffectLayer(new ArmyLayer())];
    for (const l of this.layers) this.scene.add(l.root);
    this.scene.add(this.borders(), this.block());
  }

  /** The soil under the land, in two wavy bands, down to the table that the model stands on. */
  private block(): THREE.Mesh {
    const w = this.wide, pos: number[] = [], col: number[] = [], index: number[] = [], mid = rgb(LAND.soilMid), low = rgb(LAND.soilLow), deep = rgb(LAND.soilDeep);
    const wall = (at: (t: number) => [number, number]): void => {
      for (let i = 0, n = Math.round(w / 12); i <= n; i++) {
        const [x, z] = at((i / n) * w), a = SOIL_BOTTOM + 0.3, wave = Math.sin((x + z) / 47) * 1.8 + Math.sin((x - z) / 19) * 0.8, b = SOIL_BOTTOM - 9 + wave, c = SOIL_BOTTOM - 18 - wave * 0.8;
        for (const [y, p] of [[a, deep], [b, deep], [b, mid], [c, mid], [c, low], [SOIL_BOTTOM - THICK, low]] as const) { pos.push(x, y, z); col.push(...p); }
        if (i) for (const k of [0, 2, 4]) { const q = pos.length / 3 - 6 + k, p = q - 6; index.push(p, p + 1, q, q, p + 1, q + 1); }
      }
    };
    wall(t => [t, w]); wall(t => [w, w - t]); wall(t => [w - t, 0]); wall(t => [0, t]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('team', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(index); g.computeVertexNormals();
    return new THREE.Mesh(g, landMaterial({ grain: 0.4, alwaysClear: true }));
  }

  /** The land of each nation: a wash of its colour that is strongest at the edge, and a pale line on the edge itself. */
  private borders(): THREE.Group {
    const all = new THREE.Group(), { world } = this;
    for (const p of world.players) {
      const lines = outline(world, world.land, p.id).map(l => resample(l, 4, true));
      if (!lines.length) continue;
      const cloth = rgb(TEAMS[p.id].cloth), glow = rgb(TEAMS[p.id].glow), pale = glow.map(v => v * 0.45 + 0.55) as [number, number, number];
      const mesh = new THREE.Mesh(ribbon(world.map, lines, [[-30, ...cloth, 0], [-10, ...cloth, 0.3], [-3.2, ...cloth, 0.85], [-1.6, ...cloth, 1], [-1.5, ...pale, 1], [1.1, ...pale, 1], [1.2, ...cloth, 0.6], [2.4, ...cloth, 0]], 0.9, world.map.waterLevel), this.ink);
      mesh.renderOrder = 3; mesh.frustumCulled = false; all.add(mesh);
    }
    return all;
  }

  /** Rings the place of the next march, and draws the way there from where it sets out. Null clears both. */
  march(to: { x: number; z: number } | null, from: { x: number; z: number } | null): void {
    for (const m of [...this.marks.children] as THREE.Mesh[]) { this.marks.remove(m); m.geometry.dispose(); }
    if (!to) return;
    const { map } = this.world, ink = rgb(0xfff3d4), edge = rgb(0x9c3f27), R = 62, put = (lines: number[][], half: number): void => {
      const mesh = new THREE.Mesh(ribbon(map, lines, [[-half - 1.7, ...edge, 0.9], [-half, ...edge, 0.9], [-half + 0.1, ...ink, 1], [half - 0.1, ...ink, 1], [half, ...edge, 0.9], [half + 1.7, ...edge, 0.9]], 1.6, map.waterLevel), this.bold);
      mesh.renderOrder = 4; mesh.frustumCulled = false; this.marks.add(mesh);
    };
    // The ring is dashed as well, so that it cannot be taken for a border.
    put(Array.from({ length: 14 }, (_, i) => Array.from({ length: 6 }, (_, k) => { const a = ((i + k / 8) / 14) * Math.PI * 2; return [to.x + Math.sin(a) * R, to.z + Math.cos(a) * R]; }).flat()), 2);
    if (!from) return;
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), bow = d * 0.13, start = 58, end = d - R - 9;
    if (end - start < 25) return;
    const at = (s: number): [number, number] => { const u = s / d, b = Math.sin(u * Math.PI) * bow; return [from.x + dx * u - (dz / d) * b, from.z + dz * u + (dx / d) * b]; };
    const dashes: number[][] = [];
    for (let s = start; s < end - 6; s += 25) dashes.push([0, 5, 10, 15].flatMap(k => at(Math.min(end, s + k))));
    put(dashes, 2.3);
    // Its head.
    const [hx, hz] = at(end), [bx, bz] = at(end - 6), l = Math.hypot(hx - bx, hz - bz), fx = (hx - bx) / l, fz = (hz - bz) / l;
    put([[hx - fx * 15 - fz * 12, hz - fz * 15 + fx * 12, hx, hz, hx - fx * 15 + fz * 12, hz - fz * 15 - fx * 12]], 2.3);
  }

  setQuality(q: Quality): void { this.governor.set(q); this.fit(); }
  pace(seconds: number): void { if (this.governor.frame(seconds, this.size.ratio)) this.fit(); }
  resize(width: number, height: number, ratio: number, frame: Frame): void {
    this.size = { width, height, ratio }; this.frame = frame;
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.fit(); this.settle();
  }
  private fit(): void {
    const { width, height, ratio } = this.size, level = LEVELS[this.governor.level], sun = this.sun, texels = level.shadow * 2;
    this.gl.setPixelRatio(Math.min(ratio, level.ratio)); this.gl.setSize(width, height, false);
    sun.castShadow = level.shadow > 0;
    // One map for the whole land has to be twice as fine as in a match, and it is drawn only a few times.
    if (texels && sun.shadow.mapSize.x !== texels) { sun.shadow.mapSize.set(texels, texels); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    this.settling = 0;
  }

  /** Finds the nearest place from which the whole slab lies inside the frame. */
  private settle(): void {
    const w = this.wide, v = new THREE.Vector3(), { top, bottom, side } = this.frame, corners = [0, w].flatMap(x => [0, w].flatMap(z => [SOIL_BOTTOM - (z ? THICK : 0), z ? 12 : 34].map(y => [x, y, z])));
    const box = (z: number, far: number): { x: number; low: number; high: number } => {
      this.stand(w / 2, z, far);
      let x = 0, low = Infinity, high = -Infinity;
      for (const [a, b, c] of corners) { v.set(a, b, c).project(this.camera); x = Math.max(x, Math.abs(v.x)); low = Math.min(low, v.y); high = Math.max(high, v.y); }
      return { x, low, high };
    };
    /** The middle of the slab, up and down, belongs in the middle of the frame. */
    const middle = (far: number): number => { let a = -w, b = w * 2; for (let i = 0; i < 24; i++) { const z = (a + b) / 2, o = box(z, far); if ((o.low + o.high) / 2 > bottom - top) b = z; else a = z; } return (a + b) / 2; };
    let a = w * 0.6, b = w * 5;
    for (let i = 0; i < 22; i++) { const far = (a + b) / 2, o = box(middle(far), far); if (o.x > 1 - side * 2 || o.high > 1 - top * 2 || o.low < -1 + bottom * 2) a = far; else b = far; }
    this.home = { x: w / 2, z: middle(b), far: b };
    if (this.aim.near === 1) Object.assign(this.aim, { x: this.home.x, z: this.home.z });
    Object.assign(this.now, this.aim);
  }
  private stand(x: number, z: number, far: number): void {
    this.camera.position.set(x, 8 + Math.sin(PITCH) * far, z + Math.cos(PITCH) * far);
    this.camera.lookAt(x, 8, z); this.camera.updateMatrixWorld();
  }

  /** `near` is 1 for the whole slab, and less the closer the camera is. */
  private look(x: number, z: number, near: number): void {
    const n = Math.min(1, Math.max(NEAREST, near)), free = (1 - n) / (1 - NEAREST), w = this.wide, keep = (v: number, home: number): number => home + (Math.min(w * 0.95, Math.max(w * 0.05, v)) - home) * Math.min(1, free * 1.6);
    Object.assign(this.aim, { near: n, x: keep(x, this.home.x), z: keep(z, this.home.z) });
  }
  /** Comes nearer or goes back, and keeps the point under the mouse where it is. */
  zoomBy(factor: number, nx = 0, ny = 0): void {
    const at = this.under(nx, ny), near = Math.min(1, Math.max(NEAREST, this.aim.near * factor)), k = 1 - near / this.aim.near;
    this.look(at ? this.aim.x + (at.x - this.aim.x) * k : this.aim.x, at ? this.aim.z + (at.z - this.aim.z) * k : this.aim.z, near);
  }
  /** Moves the land with the mouse, by parts of the window. */
  drag(dx: number, dy: number): void { const tall = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.home.far * this.aim.near; this.look(this.aim.x - dx * tall * this.camera.aspect, this.aim.z - (dy * tall) / Math.sin(PITCH), this.aim.near); }
  goTo(x: number, z: number): void { this.look(x, z, Math.min(this.aim.near, 0.5)); }
  whole(): void { this.look(this.home.x, this.home.z, 1); }
  get close(): boolean { return this.aim.near < 0.97; }

  private under(nx: number, ny: number): { x: number; z: number } | null {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const { origin: o, direction: d } = ray.ray, t = d.y < -0.02 ? (8 - o.y) / d.y : 0;
    return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
  }

  /** Off for players who want less motion: the view jumps then. */
  glides = true;

  draw(dt: number): void {
    const k = dt > 0 && this.glides ? 1 - Math.exp(-dt * 7) : 1;
    this.clock += dt;
    for (const key of ['x', 'z', 'near'] as const) this.now[key] += (this.aim[key] - this.now[key]) * k;
    this.stand(this.now.x, this.now.z, this.home.far * this.now.near);
    // From far away towns are drawn plainer, as in a match.
    const zoom = this.now.near < 0.45 ? 200 : 400;
    const view: View = { world: this.world, me: 0, dt, time: this.clock, blend: 1, selected: new Set(), hovered: null, marks: [], cutTown: null, burying: null, camera: this.camera, focus: this.now, zoom };
    const before = drawnVersion(this.world.map);
    for (const l of this.layers) l.update(view);
    if (this.settling < this.world.towns.length + 12 || before !== drawnVersion(this.world.map)) { this.settling++; this.gl.shadowMap.needsUpdate = true; }
    this.gl.render(this.scene, this.camera);
  }

  /** Where a place on the land is in the window, in 0..1. `up` is metres above the ground. */
  project(x: number, z: number, up = 0): { x: number; y: number } {
    const v = new THREE.Vector3(x, groundAt(this.world.map, x, z) + up, z).project(this.camera);
    return { x: v.x / 2 + 0.5, y: 0.5 - v.y / 2 };
  }
  stats(): { calls: number; triangles: number; level: number } { return { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, level: this.governor.level }; }
  dispose(): void { for (const l of this.layers) l.dispose?.(); this.gl.dispose(); }
}
