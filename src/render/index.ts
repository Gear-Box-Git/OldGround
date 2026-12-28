/** Draws a match. Owns the scene, the light and the camera; each layer owns one part of the picture. */
import * as THREE from 'three';
import { mapWidth, stepsOf } from '../sim/geometry.ts';
import type { SimEvent, World } from '../sim/index.ts';
import { seesTown, sightAt } from '../sim/view.ts';
import { StillCuller } from './cull.ts';
import { drawnHeight, groundAt } from './ground.ts';
import { ArmyLayer } from './layers/armies.ts';
import { BorderLayer } from './layers/borders.ts';
import { cutAhead, CutawayLayer } from './layers/cutaway.ts';
import { EffectLayer } from './layers/effects.ts';
import { FindLayer } from './layers/finds.ts';
import { LandmarkLayer } from './layers/landmarks.ts';
import { LookoutLayer } from './layers/lookouts.ts';
import { MarkLayer } from './layers/marks.ts';
import { MomentLayer } from './layers/moments.ts';
import { NatureLayer } from './layers/nature.ts';
import { RareLayer } from './layers/rares.ts';
import { RoadLayer } from './layers/roads.ts';
import { SiteLayer } from './layers/sites.ts';
import { SeaLayer } from './layers/sea.ts';
import { RuinLayer } from './layers/ruins.ts';
import { ScholarLayer } from './layers/scholars.ts';
import { TerrainLayer } from './layers/terrain.ts';
import { TownLayer } from './layers/towns.ts';
import { TrekLayer } from './layers/trek.ts';
import { TunnelLayer } from './layers/tunnels.ts';
import { WorkLayer } from './layers/work.ts';
import { SKY } from './palette.ts';
import { Governor, LEVELS, type Quality } from './quality.ts';
import type { Layer, View } from './view.ts';

const MIN_ZOOM = 45, MAX_ZOOM = 520;

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(32, 1, 4, 2600);
  readonly focus = { x: 0, z: 0 };
  zoom = 150;
  spin = 0;
  private readonly aim = { x: 0, z: 0, zoom: 150, spin: 0 };
  private readonly scene = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight(0xffe3bd, 2.75);
  /** Set for the picture behind the title: the cut town from a place of its own, swaying a little. */
  private portrait: { distance: number; pitch: number; /** How far below the hall's foot the middle of the picture lies. */ low: number; /** And how far to its side. */ aside: number } | null = null;
  private readonly land: TerrainLayer;
  private readonly layers: Layer[];
  private readonly world: World;
  private readonly still: StillCuller;
  private cut = 0;
  /** Town the cut view is of, kept while the camera leaves it. */
  private cutOf = -1;
  private clock = 0;
  /** Off for players who want less movement: the view is at once where it is asked to be. */
  glides = true;
  private readonly ray = new THREE.Raycaster();
  private readonly governor = new Governor();
  private size = { width: 1, height: 1, ratio: 1 };
  private frames = 0;

  constructor(canvas: HTMLCanvasElement, world: World, me: number) {
    this.world = world;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.scene.background = new THREE.Color(SKY);
    this.scene.add(new THREE.HemisphereLight(0xe6ebf0, 0xa89268, 1.5), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.25; this.sun.shadow.radius = 1.7; this.sun.shadow.intensity = 0.88;
    const nature = new NatureLayer(world);
    this.still = new StillCuller(nature.root);
    const armies = new ArmyLayer();
    this.land = new TerrainLayer(world);
    this.layers = [this.land, nature, new RoadLayer(), new SeaLayer(), new WorkLayer(), new RuinLayer(), new LookoutLayer(), new RareLayer(), new FindLayer(), new TownLayer(), new TrekLayer(), new LandmarkLayer(), armies, new BorderLayer(), new SiteLayer(), new MarkLayer(), new EffectLayer(armies), new MomentLayer(world), new CutawayLayer(), new ScholarLayer(), new TunnelLayer()];
    for (const l of this.layers) this.scene.add(l.root);
    const home = world.towns.find(t => t.owner === me && t.capital) ?? world.towns[0];
    this.jump(home.x, home.z);
  }

  jump(x: number, z: number): void { this.look(x, z); this.focus.x = this.aim.x; this.focus.z = this.aim.z; }
  look(x: number, z: number): void { const w = mapWidth(this.world.map); this.aim.x = Math.min(w, Math.max(0, x)); this.aim.z = Math.min(w, Math.max(0, z)); }
  /** Moves by screen directions, in metres. */
  /** Where the view is or is on its way to. */
  going(): { x: number; z: number } { return { x: this.aim.x, z: this.aim.z }; }
  pan(right: number, up: number): void { const s = Math.sin(this.spin), c = Math.cos(this.spin); this.look(this.aim.x + right * c - up * s, this.aim.z - up * c - right * s); }
  zoomBy(factor: number): void { this.aim.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.aim.zoom * factor)); }
  zoomTo(zoom: number): void { this.aim.zoom = Math.max(this.aim.zoom, zoom); }
  setZoom(zoom: number): void { this.aim.zoom = this.zoom = zoom; }
  turnBy(angle: number): void { this.aim.spin += angle; }

  /** The whole land without fog, and the cut town as in a portrait. */
  pose(portrait: { distance: number; pitch: number; low: number; aside: number }): void { this.portrait = portrait; this.land.clear = true; this.cut = 1; }

  resize(width: number, height: number, ratio: number): void {
    this.size = { width, height, ratio };
    this.fit();
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
  }

  setQuality(q: Quality): void { this.governor.set(q); this.fit(); }

  /** Tell it how long the last frame really took, and on `auto` it makes the picture lighter when the machine cannot keep up. */
  pace(seconds: number): void { if (this.governor.frame(seconds, this.size.ratio)) this.fit(); }

  private fit(): void {
    const { width, height, ratio } = this.size, level = LEVELS[this.governor.level], sun = this.sun;
    this.gl.setPixelRatio(Math.min(ratio, level.ratio)); this.gl.setSize(width, height, false);
    sun.castShadow = level.shadow > 0;
    if (level.shadow && sun.shadow.mapSize.x !== level.shadow) { sun.shadow.mapSize.set(level.shadow, level.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    this.gl.shadowMap.autoUpdate = false; this.gl.shadowMap.needsUpdate = true;
  }

  /** Changes to the land that this player has not seen yet. Drawing them would give away what rivals do out of sight. */
  private unseen: SimEvent[] = [];
  events(events: readonly SimEvent[], view: View): void {
    const { world, me } = view, show: SimEvent[] = [], hidden: SimEvent[] = [];
    for (const e of [...this.unseen, ...events]) {
      const at = e.type === 'terrain-changed' ? e : e.type === 'town-founded' ? world.towns.find(t => t.id === e.townId) : undefined;
      // One side of a mound in sight is enough to see how high it is.
      const town = at && world.towns.find(t => Math.hypot(t.x - at.x, t.z - at.z) < 1);
      (at && sightAt(world, me, at.x, at.z) < 2 && !(town && seesTown(world, me, town)) ? hidden : show).push(e);
    }
    this.unseen = hidden;
    if (show.length) for (const l of this.layers) l.events?.(show, view);
  }

  draw(view: Omit<View, 'camera' | 'focus' | 'zoom' | 'time'>): void {
    const k = this.glides ? 1 - Math.exp(-view.dt * 9) : 1, asked = view.cutTown !== null;
    if (view.cutTown !== null) this.cutOf = view.cutTown;
    const town = view.world.towns.find(t => t.id === this.cutOf);
    this.clock += view.dt;
    this.focus.x += (this.aim.x - this.focus.x) * k; this.focus.z += (this.aim.z - this.focus.z) * k;
    this.zoom += (this.aim.zoom - this.zoom) * k; this.spin += (this.aim.spin - this.spin) * k;
    this.cut += ((asked && town ? 1 : 0) - this.cut) * (this.glides ? 1 - Math.exp(-view.dt * 6) : 1);

    // The cut view comes down low, straight from the south, in front of the town.
    const c = this.cut, mix = (a: number, b: number): number => a + (b - a) * c;
    const tall = town ? (town.wagons ? 2 : drawnHeight(stepsOf(town))) : 0;
    const fx = town ? mix(this.focus.x, town.x) : this.focus.x, fz = town ? mix(this.focus.z, town.z + cutAhead(town) - 4) : this.focus.z;
    const dist = town ? mix(this.zoom, 90 + tall * 1.5) : this.zoom, pitch = mix(0.8 + Math.min(0.2, this.zoom / 2200), 0.5), spin = this.spin * (1 - c);
    const fy = town ? mix(groundAt(this.world.map, fx, fz), town.baseHeight + tall * 0.62) : groundAt(this.world.map, fx, fz);
    const p = this.portrait;
    if (p && town) {
      const sway = 0.1 + Math.sin(this.clock * 0.07) * 0.16, x = town.x + p.aside, y = town.baseHeight + tall - p.low, z = town.z;
      this.camera.position.set(x + Math.sin(sway) * Math.cos(p.pitch) * p.distance, y + Math.sin(p.pitch) * p.distance, z + Math.cos(sway) * Math.cos(p.pitch) * p.distance);
      this.camera.lookAt(x, y, z);
    } else {
    this.camera.position.set(fx + Math.sin(spin) * Math.cos(pitch) * dist, fy + Math.sin(pitch) * dist, fz + Math.cos(spin) * Math.cos(pitch) * dist);
    this.camera.lookAt(fx, fy, fz);
    }
    this.camera.updateMatrixWorld();

    // Shadows cover what is on screen, moved in whole texels so they never crawl.
    const reach = Math.min(420, dist * 0.78 + 24), sc = this.sun.shadow.camera, texel = (reach * 2) / this.sun.shadow.mapSize.x;
    if (Math.abs(sc.right - reach) > reach * 0.06) { sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach; sc.near = 10; sc.far = 1400; sc.updateProjectionMatrix(); }
    const sx = Math.round(fx / texel) * texel, sz = Math.round((fz - dist * 0.08) / texel) * texel;
    this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx - 390, 345, sz + 165);

    const full: View = { ...view, camera: this.camera, focus: this.focus, zoom: this.zoom, time: this.clock };
    for (const l of this.layers) l.update(full);
    this.still.update(this.camera);
    if (this.frames++ % LEVELS[this.governor.level].every === 0) this.gl.shadowMap.needsUpdate = true;
    this.gl.render(this.scene, this.camera);
  }

  /** Point on the ground under a screen position, given in -1..1. */
  pick(nx: number, ny: number): { x: number; z: number } | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const { origin: o, direction: d } = this.ray.ray, w = mapWidth(this.world.map);
    let last = 0;
    for (let t = 5; t < 1600; t += 3) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (x >= 0 && z >= 0 && x <= w && z <= w && y <= Math.max(this.world.map.waterLevel, groundAt(this.world.map, x, z))) {
        let a = last, b = t;
        for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (o.y + d.y * m <= Math.max(this.world.map.waterLevel, groundAt(this.world.map, o.x + d.x * m, o.z + d.z * m))) b = m; else a = m; }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      last = t;
    }
    return null;
  }

  /** Where a screen position meets flat ground, even off the map. */
  overPlane(nx: number, ny: number): { x: number; z: number } {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const { origin: o, direction: d } = this.ray.ray, t = d.y < -0.02 ? (8 - o.y) / d.y : 2000;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  private readonly v = new THREE.Vector3();
  /** Screen position of a world point in 0..1, or null when behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    this.v.set(x, y, z).project(this.camera);
    return this.v.z > 1 ? null : { x: this.v.x / 2 + 0.5, y: 0.5 - this.v.y / 2 };
  }

  stats(): { calls: number; triangles: number; level: number } { return { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, level: this.governor.level }; }
  dispose(): void { for (const l of this.layers) l.dispose?.(); this.gl.dispose(); }
}
