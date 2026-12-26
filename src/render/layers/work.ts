/** Fields, pits and timber camps, and the people who work them. */
import * as THREE from 'three';
import type { World, Worksite } from '../../sim/index.ts';
import { knowsTown, sightAt } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { worker } from '../models/figures.ts';
import { STUFF as S, TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import type { Layer, View } from '../view.ts';

export class WorkLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly people: Pool;
  private readonly mat = landMaterial({ grain: 0.2 });
  private readonly drawn = new Set<number>();

  constructor() { this.people = new Pool(this.root, worker(), landMaterial(), 256); }

  update(view: View): void {
    const { world, me, time } = view, map = world.map;
    this.people.begin();
    for (const t of world.towns) {
      if (!knowsTown(world, me, t)) continue;
      const cloth = TEAMS[t.owner].cloth;
      for (const s of t.worksites) {
        if (!this.drawn.has(s.id)) { this.drawn.add(s.id); this.root.add(this.model(world, s, t)); }
        if (sightAt(world, me, s.x, s.z) < 2) continue;
        const dx = s.x - t.x, dz = s.z - t.z, far = Math.hypot(dx, dz), start = 24;
        for (let i = 0; i < s.workers; i++) {
          // Two of every five carry goods home and back; the rest work where they are.
          let x: number, z: number, turn: number, bob: number;
          const carrier = i % 5 < 2;
          if (carrier) {
            const span = far - start - 5, trip = ((time * 2.6 + i * 41 + s.id * 17) % (span * 2)), out = trip < span, d = start + (out ? trip : span * 2 - trip), side = out ? 1 : -1;
            x = t.x + (dx / far) * d + (dz / far) * side; z = t.z + (dz / far) * d - (dx / far) * side;
            turn = Math.atan2(dx, dz) + (out ? 0 : Math.PI); bob = Math.abs(Math.sin(time * 7 + i)) * 0.12;
          } else {
            const slow = Math.floor(time / 9 + i * 0.37), a = i * 2.4 + slow * 1.7, r = 2.5 + ((i * 37 + slow * 13) % 5);
            x = s.x + Math.sin(a) * r; z = s.z + Math.cos(a) * r * 0.8; turn = a + 1; bob = 0;
          }
          this.people.add(x, groundAt(map, x, z) + bob, z, turn, 1, cloth, carrier ? 0 : Math.max(0, Math.sin(time * 4 + i * 2)) * 0.35);
        }
      }
      if (sightAt(world, me, t.x, t.z) === 2) for (let i = 0; i < Math.min(8, t.people / 4); i++) {
        const a = i * 0.8 + time * 0.05 * (i % 2 ? 1 : -1), r = 13 + (i % 3) * 0.9, x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r;
        this.people.add(x, groundAt(map, x, z) + Math.abs(Math.sin(time * 6 + i)) * 0.1, z, a + (i % 2 ? Math.PI / 2 : -Math.PI / 2), 1, cloth);
      }
    }
    this.people.end();
  }

  private model(world: World, s: Worksite, t: { x: number; z: number }): THREE.Mesh {
    const k = new Kit(s.id * 131), map = world.map, turn = Math.atan2(s.x - t.x, s.z - t.z) + ((s.id % 3) - 1) * 0.2;
    const base = groundAt(map, s.x, s.z), sin = Math.sin(turn), cos = Math.cos(turn);
    const y = (x: number, z: number): number => groundAt(map, s.x + x * cos + z * sin, s.z - x * sin + z * cos) - base;
    if (s.good === 'grain') {
      const [top, low, tall] = [[S.wheat, S.wheatDark, 0.75], [S.crop, S.cropDark, 0.5], [S.furrow, S.furrowDark, 0.22]][s.id % 3] as [number, number, number];
      const W = 15, D = 11, rows = 11, bits = 6;
      // Each row drapes over the ground in short pieces.
      for (let r = 0; r < rows; r++) for (let b = 0; b < bits; b++) {
        const x0 = -W / 2 + (b / bits) * W, x1 = x0 + W / bits, z0 = -D / 2 + (r / rows) * D, z1 = z0 + D / rows, zm = z0 + (z1 - z0) * 0.68, h = tall * (0.9 + k.random() * 0.2);
        const a = [x0, y(x0, z0) + h, z0], c = [x1, y(x1, z0) + h, z0], d = [x1, y(x1, zm) + h, zm], e = [x0, y(x0, zm) + h, zm], f = [x0, y(x0, z1) + 0.12, z1], g = [x1, y(x1, z1) + 0.12, z1], dl = [d[0], g[1], d[2]], el = [e[0], f[1], e[2]];
        k.faces([[e, d, c, a], [el, dl, d, e], [f, g, dl, el]], [top, low, low]);
        if (b === 0) k.faces([[[x0, y(x0, z0) - 0.4, z0], [x0, y(x0, z1) - 0.4, z1], e, a]], low);
        if (b === bits - 1) k.faces([[[x1, y(x1, z1) - 0.4, z1], [x1, y(x1, z0) - 0.4, z0], c, d]], low);
      }
    } else if (s.good === 'timber') {
      k.box(3.4, 1.8, 2.6, S.reedWall, { y: y(0, 0) }).gable(3.4, 1.3, 2.6, S.wood, S.woodDark, { y: y(0, 0) + 1.7 });
      for (let i = 0; i < 6; i++) k.drum(0.32, 0.32, 3.6, 6, [S.trunk, S.straw], { x: 3 + (i % 3) * 0.7 + (i > 2 ? 0.35 : 0), y: y(3, 0) + 0.32 + (i > 2 ? 0.58 : 0), z: -1.8, rx: Math.PI / 2 });
      for (let i = 0; i < 5; i++) { const a = i * 1.4 + 1, x = Math.sin(a) * 5.4, z = Math.cos(a) * 5.4; k.drum(0.4, 0.34, 0.5, 6, [S.trunk, S.straw], { x, y: y(x, z), z }); }
    } else {
      const metal = s.good === 'metal', c = metal ? S.boulder : 0xa9653f;
      for (let i = 0; i < 9; i++) { const a = Math.PI * 0.55 + i * 0.36, r = 4.4 + (i % 2); k.ball(1.2 + k.random() * 1.1, c, { x: Math.sin(a) * r, y: y(Math.sin(a) * r, Math.cos(a) * r) + 0.2, z: Math.cos(a) * r, ry: i }, 0.8, 4, 0.16); }
      if (metal) k.box(3, 2.6, 2.6, S.wood, { z: -2.4, y: y(0, -2.4) }).box(1.9, 2, 0.2, S.woodDark, { z: -1.05, y: y(0, -1) }).ball(0.7, S.gold, { x: 2.4, z: 0.6, y: y(2.4, 0.6) + 0.2 }, 0.7, 3, 0.15);
      else { k.drum(3.4, 2.2, 0.25, 11, [0xb97048, 0x8d4a2c], { y: y(0, 0) }); for (let i = 0; i < 6; i++) k.box(0.9, 0.35, 0.5, 0xb8683f, { x: 2.6 + (i % 2) * 1, y: y(3, 2.5) + Math.floor(i / 2) * 0.36, z: 2.6 }); }
    }
    const mesh = new THREE.Mesh(k.geometry(), this.mat);
    mesh.position.set(s.x, base, s.z); mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
