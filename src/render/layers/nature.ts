/** Trees, reeds and rocks. They stand where the map says forest, rock and shore, and make way for towns. */
import * as THREE from 'three';
import { hash2 } from '../../sim/core/rng.ts';
import { SITE } from '../../sim/data/landmarks.ts';
import { CELL, moundFoot, stepsOf } from '../../sim/geometry.ts';
import type { SimEvent, World } from '../../sim/index.ts';
import { RARES_DATA } from '../../sim/data/rares.ts';
import { knownLookouts, knowsDeposit, sightAt } from '../../sim/view.ts';
import { Ground } from '../../sim/types.ts';
import { airstrip, STRIP, type Airstrip } from '../airstrip.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { boulder, cypress, palm, reeds, tree, tuft } from '../models/nature.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

export class NatureLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly trees: Pool[];
  private readonly rocks: Pool[];
  private readonly others: Record<'cypress' | 'palm' | 'reeds' | 'tufts' | 'bushes', Pool>;
  private readonly world: World;
  private roads = 0;
  /** Rare goods and lookouts that the player knows of. No tree stands on them. */
  private open: { id: number; x: number; z: number; r: number }[] = [];
  /** Runways we have seen. Nothing grows on them. */
  private readonly strips = new Map<number, Airstrip | null>();

  constructor(world: World) {
    this.world = world;
    const mat = landMaterial({ grain: 0.18 });
    this.trees = [0, 1, 2, 3, 4, 5].map(v => new Pool(this.root, tree(v), mat, 512));
    this.rocks = [0, 1].map(v => new Pool(this.root, boulder(v), mat, 64));
    this.others = { cypress: new Pool(this.root, cypress(), mat, 128), palm: new Pool(this.root, palm(), mat, 128), reeds: new Pool(this.root, reeds(), mat, 256), tufts: new Pool(this.root, tuft(), mat, 1024, false), bushes: new Pool(this.root, tuft(true), mat, 256) };
    this.plant();
  }

  private plant(): void {
    const { map, towns, landmarks } = this.world, n = map.size, pools = [...this.trees, ...this.rocks, ...Object.values(this.others)];
    for (const p of pools) p.begin();
    const free = (x: number, z: number): boolean => landmarks.every(l => Math.hypot(l.x - x, l.z - z) > SITE.radius + 6) && towns.every(t => Math.hypot(t.x - x, t.z - z) > moundFoot(stepsOf(t)) + 5 && t.worksites.every(s => Math.hypot(s.x - x, s.z - z) > 9.5))
      && this.open.every(o => Math.hypot(o.x - x, o.z - z) > o.r)
      && this.world.roads.every(r => { for (let i = 0; i + 3 < r.line.length; i += 2) if (toSegment(x, z, r.line, i) < 3.4) return false; return true; })
      && [...this.strips.values()].every(s => { if (!s) return true; const dx = x - s.x, dz = z - s.z, out = dx * s.ox + dz * s.oz; return Math.abs(dx * s.dx + dz * s.dz) > STRIP.half + 3 || out < -STRIP.wide / 2 - 12 || out > (s.sheds ? STRIP.deep : STRIP.wide / 2 + 9) + 3; });
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      const g = map.ground[cz * n + cx], roll = hash2(cx, cz, 11);
      const x = (cx + hash2(cx, cz, 12)) * CELL, z = (cz + hash2(cx, cz, 13)) * CELL, turn = roll * 40, size = 0.78 + hash2(cx, cz, 14) * 0.5;
      const put = (p: Pool, sink = 0.1): void => { if (free(x, z)) p.add(x, groundAt(map, x, z) - sink, z, turn, size); };
      if (g === Ground.Forest) { if (roll < 0.62) put(this.trees[Math.floor(hash2(cx, cz, 15) * 6)]); }
      else if (g === Ground.Grass) {
        // Long grass near water.
        if (roll > 0.95 && groundAt(map, x, z) < map.waterLevel + 3.4) put(this.others.reeds);
        if (roll < 0.014) put(this.trees[Math.floor(roll * 400) % 6]); else if (roll < 0.021) put(this.others.cypress); else if (roll < 0.0235) put(this.rocks[0]);
        else if (roll < 0.033) put(this.others.bushes); else if (roll < 0.10) put(this.others.tufts);
      } else if (g === Ground.Rock) { if (roll < 0.05) put(this.rocks[Math.floor(roll * 100) % 2]); }
      else if (g === Ground.Sand && groundAt(map, x, z) > map.waterLevel + 0.2) { if (roll < 0.05) put(this.others.palm); else if (roll < 0.17) put(this.others.reeds); }
    }
    for (const p of pools) p.end();
  }

  events(events: readonly SimEvent[]): void { if (events.some(e => e.type === 'terrain-changed' || e.type === 'town-founded' || e.type === 'landmark-started' || e.type === 'landmark-lost')) this.plant(); }
  update(view: View): void {
    let cleared = false;
    for (const t of this.world.towns) if (sightAt(this.world, view.me, t.x, t.z) === 2) { const s = airstrip(this.world, t); if ((this.strips.get(t.id) ?? null) !== s) { this.strips.set(t.id, s); cleared = true; } }
    // A new road clears the trees in its way, and so does a lookout. What nobody has seen leaves the woods as they are, or the gap would tell of it.
    const { map, roads } = this.world, had = this.open.length;
    for (const l of knownLookouts(this.world, view.me)) if (!this.open.some(o => o.id === l.id)) this.open.push({ id: l.id, x: l.x, z: l.z, r: 5 });
    for (const d of map.deposits) if (d.good in RARES_DATA && !this.open.some(o => o.id === d.id) && knowsDeposit(this.world, view.me, d)) this.open.push({ id: d.id, x: d.x, z: d.z, r: 10 });
    if (this.roads !== roads.length || this.open.length !== had || cleared) { this.roads = roads.length; this.plant(); }
    for (const p of [...this.trees, ...this.rocks, ...Object.values(this.others)]) p.show(view.camera);
    // From high up the tufts would only be dots.
    this.others.tufts.mesh.visible = view.zoom < 240;
  }
}

function toSegment(x: number, z: number, l: number[], i: number): number {
  const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], t = Math.min(1, Math.max(0, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - l[i] - dx * t, z - l[i + 1] - dz * t);
}
