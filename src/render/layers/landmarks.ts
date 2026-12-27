/** Landmarks, rising and risen. Everyone sees them from anywhere, so every nation can watch the race. */
import * as THREE from 'three';
import { LANDMARKS, type LandmarkKind } from '../../sim/data/landmarks.ts';
import type { Landmark, World } from '../../sim/types.ts';
import { groundAt } from '../ground.ts';
import { Haze } from '../haze.ts';
import { landMaterial } from '../materials.ts';
import { cart, worker, type LoadKind } from '../models/figures.ts';
import { landmark, RISES } from '../models/landmarks.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Eye, Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

const SIZE = 1.42, BUILDERS = 22;
const HANDS: readonly LoadKind[] = ['axe', 'pick', 'hoe', 'clay', 'logs', 'none'];
/** Where smoke comes out of a finished one: x, height, z, and how much. */
const CHIMNEYS: Partial<Record<LandmarkKind, readonly (readonly [number, number, number, number])[]>> = {
  'first-fire': [[0, 8.5, 0, 1.6]], 'smoke-house': [[-5, 11.2, 0, 0.8], [0, 11.2, 0, 0.8], [5, 11.2, 0, 0.8]], 'deep-shaft': [[7.4, 19.4, -7, 1.3]], 'clock-works': [[-9, 13.8, -5, 1], [9, 13.8, -5, 1]],
};
const chance = (a: number, b: number): number => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export class LandmarkLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mats = TEAMS.map(t => landMaterial({ team: t.cloth, alwaysClear: true }));
  private readonly drawn = new Map<number, { key: string; mesh: THREE.Mesh }>();
  private readonly people: Record<string, Pool>;
  private readonly carts: Pool;
  private readonly smoke = new Haze(900);
  private readonly eye = new Eye();

  constructor() {
    const posed = { posed: true, alwaysClear: true }, mat = landMaterial(posed);
    this.people = Object.fromEntries(HANDS.map(l => [l, new Pool(this.root, worker(l), mat, 32, true, posed)]));
    this.carts = new Pool(this.root, cart(), landMaterial({ alwaysClear: true }), 8);
    this.root.add(this.smoke.mesh);
  }

  update(view: View): void {
    const { world } = view, pools = Object.values(this.people);
    for (const [id, had] of this.drawn) if (!world.landmarks.some(l => l.id === id)) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); this.drawn.delete(id); }
    for (const p of pools) { p.begin(); p.lod(view.zoom > 200); }
    this.carts.begin(); this.carts.lod(view.zoom > 200); this.smoke.begin(); this.eye.look(view.camera);
    for (const l of world.landmarks) {
      const base = groundAt(world.map, l.x, l.z), key = `${l.kind}|${l.owner}|${l.progress >= 1 ? 'done' : Math.floor(l.progress * RISES)}|${base.toFixed(2)}`, had = this.drawn.get(l.id);
      if (had?.key !== key) {
        if (had) { this.root.remove(had.mesh); had.mesh.geometry.dispose(); }
        const mesh = new THREE.Mesh(landmark(l.kind, l.progress), this.mats[l.owner % this.mats.length]);
        mesh.position.set(l.x, base, l.z); mesh.castShadow = mesh.receiveShadow = true;
        this.root.add(mesh); this.drawn.set(l.id, { key, mesh });
      }
      if (!this.eye.sees(l.x, base + 8, l.z, 34)) continue;
      if (l.progress < 1) this.builders(world, l, view.time); else this.visitors(world, l, view.time);
      this.haze(l, base, view.time);
    }
    for (const p of pools) p.end();
    this.carts.end(); this.smoke.end();
  }

  private person(world: World, l: Landmark, load: LoadKind, x: number, z: number, turn: number, walk: number, act = 0, lean = 0): void {
    this.people[load].add(x, groundAt(world.map, x, z), z, turn, SIZE, TEAMS[l.owner].cloth, lean).pose(walk ? Math.sin(walk) * 0.65 : 0, act);
  }

  /** Masons round the foot, and two files of carriers between the wagons and the walls. */
  private builders(world: World, l: Landmark, time: number): void {
    for (let i = 0; i < BUILDERS; i++) {
      if (i % 3 === 2) {
        const far = 24, near = 12.6, trip = (time * 2.6 + i * 9.3) % ((far - near) * 2), inwards = trip < far - near, r = inwards ? far - trip : near + trip - (far - near), a = (i % 2 ? 0.55 : -0.5) + (i - 11) * 0.035 + (inwards ? 0.05 : -0.05);
        this.person(world, l, inwards ? (i % 2 ? 'clay' : 'logs') : 'none', l.x + Math.sin(a) * r, l.z + Math.cos(a) * r, inwards ? a + Math.PI : a, time * 4.6 + i);
        continue;
      }
      const a = (i / BUILDERS) * Math.PI * 2 + chance(i, l.id) * 0.3, r = 12.3 + chance(i, 3) * 2.2, beat = (time * 0.75 + i * 0.37) % 1, swing = beat < 0.65 ? -0.35 + 0.1 * (beat / 0.65) : -0.25 + 1.5 * Math.sin(((beat - 0.65) / 0.35) * Math.PI);
      this.person(world, l, (['axe', 'pick', 'hoe'] as const)[i % 3], l.x + Math.sin(a) * r, l.z + Math.cos(a) * r, a + Math.PI, 0, swing, 0.1);
    }
    for (const [x, z, turn] of [[-15.5, 15.5, 0.75], [16.5, 14, -0.9]]) this.carts.add(l.x + x, groundAt(world.map, l.x + x, l.z + z), l.z + z, turn, 1.15, TEAMS[l.owner].cloth);
  }

  /** People come to look at a finished one, stand a while and stroll on. */
  private visitors(world: World, l: Landmark, time: number): void {
    for (let i = 0; i < 7; i++) {
      const stay = 7 + i, go = 7, c = (time + i * 11.3) / (stay + go), n = Math.floor(c), walk = Math.max(0, (c - n) * (stay + go) - stay) / go, way = i % 2 ? 1 : -1, a = i * 0.9 + way * 0.55 * (n + walk), r = 13 + (i % 3) * 1.2;
      this.person(world, l, 'none', l.x + Math.sin(a) * r, l.z + Math.cos(a) * r, walk > 0 ? a + (way * Math.PI) / 2 : a + Math.PI, walk > 0 ? time * 5 + i : 0);
    }
  }

  private haze(l: Landmark, base: number, time: number): void {
    const puffs = (x: number, y: number, z: number, much: number, colour: number, high: number, n: number, seed: number): void => {
      for (let i = 0; i < n; i++) { const t = (time / 8 + i / n + seed * 0.37) % 1; this.smoke.add(l.x + x + t * t * 6 + Math.sin(time * 0.6 + i * 3) * t, base + y + t * high, l.z + z - t * 1.5, (0.7 + t * 2.6) * much, colour, 0.5 * Math.min(1, t * 8, (1 - t) * 1.6), i * 1.7); }
    };
    if (l.progress >= 1) CHIMNEYS[l.kind]?.forEach(([x, y, z, much], i) => puffs(x, y, z, much, S.smoke, 12, 9, i + l.id));
    // It smokes from more places the more of it has burnt.
    const hurt = 1 - l.health / LANDMARKS[l.kind].health;
    if (hurt > 0.02) for (let i = 0; i < Math.min(5, 1 + Math.floor(hurt * 6)); i++) { const a = i * 2.4 + l.id; puffs(Math.sin(a) * 6, 1.5 + (i % 3) * 1.4, Math.cos(a) * 6, 1.3, 0x4b4440, 15, 12, i); }
  }
}
