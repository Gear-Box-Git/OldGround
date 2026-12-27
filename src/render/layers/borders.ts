/** A glowing line around each nation's land, on the ground, just inside the edge so rivals never overlap. */
import * as THREE from 'three';
import { CELL } from '../../sim/geometry.ts';
import type { SimEvent, World } from '../../sim/index.ts';
import { knowsTown, landFor, sightAt } from '../../sim/view.ts';
import { STUFF, TEAMS } from '../palette.ts';
import { Kit, TEAM } from '../kit.ts';
import { groundAt } from '../ground.ts';
import { landMaterial } from '../materials.ts';
import { Pool } from '../pool.ts';
import { resample, ribbon, ribbonMaterial } from '../ribbon.ts';
import type { Layer, View } from '../view.ts';

/** Metres between boundary stones. */
const STONES = 30;

export class BorderLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mat = ribbonMaterial(-4);
  private readonly lines = new THREE.Group();
  private readonly stones: Pool;
  private stale = true;
  private lost = '';

  constructor() {
    const k = new Kit(5);
    k.box(0.75, 1.9, 0.75, STUFF.stone, {}, 0.85).box(1, 0.75, 1, TEAM, { y: 1.9 }, 0.8);
    this.stones = new Pool(this.root, k.geometry(), landMaterial({ grain: 0.2, keep: 0.6 }), 64);
    this.root.add(this.lines);
  }

  events(events: readonly SimEvent[]): void { this.stale ||= events.some(e => e.type === 'land-changed'); }

  update(view: View): void {
    const lost = view.world.towns.filter(t => t.wagons && !knowsTown(view.world, view.me, t)).map(t => t.id).join();
    if (!this.stale && lost === this.lost) return;
    this.lost = lost;
    const land = landFor(view.world, view.me);
    this.stale = false;
    for (const m of [...this.lines.children] as THREE.Mesh[]) { this.lines.remove(m); m.geometry.dispose(); }
    this.stones.begin();
    const { map } = view.world, wide = map.size * CELL;
    for (const p of view.world.players) {
      const lines = outline(view.world, land, p.id).filter(l => p.id === view.me || known(view, l)).map(l => resample(l, 2, true));
      if (!lines.length) continue;
      const c = new THREE.Color(TEAMS[p.id].glow), g: [number, number, number] = [c.r, c.g, c.b];
      const mesh = new THREE.Mesh(ribbon(view.world.map, lines, [[-2.2, ...g, 0], [-0.5, ...g, 0.3], [-0.42, ...g, 1], [0.42, ...g, 1], [0.5, ...g, 0.3], [2.2, ...g, 0]], 0.5, view.world.map.waterLevel), this.mat);
      mesh.renderOrder = 3; mesh.frustumCulled = false;
      this.lines.add(mesh);
      for (const l of lines) {
        // Stones stand on dry land, evenly along the line, and not where the line runs along the edge of the map.
        const n = l.length / 2 - 1, every = Math.max(1, Math.round(n / Math.max(3, Math.round((n * 2) / STONES))));
        for (let i = 0; i < n - every / 2; i += every) {
          const x = l[i * 2], z = l[i * 2 + 1], y = groundAt(map, x, z);
          if (y > map.waterLevel + 0.3 && Math.min(x, z, wide - x, wide - z) > 3) this.stones.add(x, y - 0.1, z, Math.atan2(l[i * 2 + 2] - x, l[i * 2 + 3] - z), 1, TEAMS[p.id].cloth);
        }
      }
    }
    this.stones.end();
  }
}

const known = (view: View, l: number[]): boolean => { for (let i = 0; i < l.length; i += 8) if (sightAt(view.world, view.me, l[i], l[i + 1]) > 0) return true; return false; };

/** Closed outlines of a player's land, from a smoothed copy so single cells make no rags. */
export function outline(world: World, land: Uint8Array, player: number): number[][] {
  const n = world.map.size, w = n + 2, f = new Float32Array(w * w);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    let sum = 0, k = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Z = z + dz;
      if (X < 0 || Z < 0 || X >= n || Z >= n) continue;
      k++; if (land[Z * n + X] === player + 1) sum++;
    }
    f[(z + 1) * w + x + 1] = sum / k;
  }
  // Marching squares over cell centres. Each square adds segments keyed by the edge they start on.
  const T = 0.56, next = new Map<number, number>(), at = new Map<number, [number, number]>();
  const cross = (id: number, ax: number, az: number, bx: number, bz: number): number => {
    const a = f[az * w + ax], b = f[bz * w + bx], t = (T - a) / (b - a), lim = (v: number): number => Math.min(n * CELL - 0.5, Math.max(0.5, v));
    at.set(id, [lim((ax + (bx - ax) * t - 0.5) * CELL), lim((az + (bz - az) * t - 0.5) * CELL)]);
    return id;
  };
  for (let z = 0; z + 1 < w; z++) for (let x = 0; x + 1 < w; x++) {
    const i = z * w + x, a = f[i] >= T, b = f[i + 1] >= T, c = f[i + w + 1] >= T, d = f[i + w] >= T;
    if (a === b && b === c && c === d) continue;
    const top = (): number => cross(i * 2, x, z, x + 1, z), left = (): number => cross(i * 2 + 1, x, z, x, z + 1);
    const bottom = (): number => cross((i + w) * 2, x, z + 1, x + 1, z + 1), right = (): number => cross((i + 1) * 2 + 1, x + 1, z, x + 1, z + 1);
    const go = (from: number, to: number): void => { next.set(from, to); };
    switch ((a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0)) {
      case 1: go(bottom(), left()); break; case 14: go(left(), bottom()); break;
      case 2: go(right(), bottom()); break; case 13: go(bottom(), right()); break;
      case 4: go(top(), right()); break; case 11: go(right(), top()); break;
      case 8: go(left(), top()); break; case 7: go(top(), left()); break;
      case 3: go(right(), left()); break; case 12: go(left(), right()); break;
      case 6: go(top(), bottom()); break; case 9: go(bottom(), top()); break;
      case 5: go(top(), left()); go(bottom(), right()); break;
      case 10: go(left(), bottom()); go(right(), top()); break;
    }
  }
  const lines: number[][] = [];
  while (next.size) {
    const first = next.keys().next().value!, line: number[] = [];
    for (let k: number | undefined = first; k !== undefined && next.has(k);) { const p = at.get(k)!; line.push(p[0], p[1]); const to: number = next.get(k)!; next.delete(k); k = to; }
    // Drop specks and small blind spots.
    let area = 0;
    for (let i = 0; i + 3 < line.length; i += 2) area += line[i] * line[i + 3] - line[i + 2] * line[i + 1];
    if (Math.abs(area) / 2 > 500) lines.push(line);
  }
  return lines;
}
