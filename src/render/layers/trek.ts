/** Towns of wagons on the road: two files of covered wagons with horses before them, herders beside them, and the carts that take a robbed gift away. */
import * as THREE from 'three';
import { alongLine, lineLength } from '../../sim/geometry.ts';
import { TREK } from '../../sim/data/trek.ts';
import { pairsOf } from '../../sim/systems/trek.ts';
import { canSee } from '../../sim/view.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { landMaterial } from '../materials.ts';
import { wagon } from '../models/ages/heights.ts';
import { figure, horse, soldier, worker } from '../models/figures.ts';
import { TEAMS } from '../palette.ts';
import { Pool } from '../pool.ts';
import { Glide, type Layer, type View } from '../view.ts';

const { gap: GAP, file: FILE } = TREK;
const p = { x: 0, z: 0 }, ahead = { x: 0, z: 0 };

export class TrekLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly wagons: Record<'early' | 'late', Pool>;
  private readonly horses: Pool;
  private readonly riders: Pool;
  private readonly people: Pool;

  private readonly glide = new Glide();

  constructor() {
    const posed = { posed: true }, mat = landMaterial(posed), still = landMaterial();
    const model = (late: boolean): THREE.BufferGeometry => {
      const [near, far] = [true, false].map(fine => { const k = new Kit(5); k.fine = fine; k.vary = 0.03; k.group({ ry: -Math.PI / 2 }, () => wagon(k, false, late), 1.12); return k.geometry(); });
      near.userData.far = far;
      return near;
    };
    this.wagons = { early: new Pool(this.root, model(false), still, 32), late: new Pool(this.root, model(true), still, 32) };
    this.horses = new Pool(this.root, figure(3, k => horse(k), k => { k.box(0.55, 0.62, 1.9, 0x54301c, { y: 0.8 }).box(0.3, 0.9, 0.5, 0x54301c, { y: 1.2, z: 0.95, rx: 0.5 }).box(0.45, 0.8, 1.5, 0x3b2416); }), mat, 64, true, posed);
    this.riders = new Pool(this.root, soldier('riders'), mat, 16, true, posed);
    this.people = new Pool(this.root, worker('sack'), mat, 32, true, posed);
  }

  update(view: View): void {
    const { world, me, time } = view, all = [...Object.values(this.wagons), this.horses, this.riders, this.people];
    for (const q of all) { q.begin(); q.lod(view.zoom > 230); }
    this.glide.keep(id => world.towns.some(t => t.id === id && t.trek));
    for (const t of world.towns) {
      const k = t.trek;
      if (!k || k.at < 0) continue;
      const cloth = TEAMS[t.owner].cloth, n = pairsOf(t), long = lineLength(k.line), rolls = k.robbed === 0, now = this.glide.at(view, t.id, k.at), beat = rolls ? time * 5 : 0;
      const place = (back: number, side: number): { x: number; y: number; z: number; ry: number } | null => {
        // The town is where the middle of the column is. At the start they come out of the ring one after another, and at the end they close up.
        const at = Math.max(0.2, Math.min(long - 0.2, now - back));
        alongLine(k.line, at, p); alongLine(k.line, Math.min(long, at + 2.5), ahead);
        let dx = ahead.x - p.x, dz = ahead.z - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        // Whoever has no road under him yet waits beside it.
        const spill = Math.max(0, back - now, now - back - long), x = p.x - dz * side - dx * spill * 0.8, z = p.z + dx * side - dz * spill * 0.8;
        return canSee(world, me, { owner: t.owner, x, z }) ? { x, y: groundAt(world.map, x, z), z, ry: Math.atan2(dx, dz) } : null;
      };
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const back = (i - (n - 1) / 2) * GAP + (s > 0 ? 2.6 : 0), at = place(back, s * FILE), head = place(back - 5.7, s * FILE);
        if (at) { const up = head ? Math.atan2(at.y - head.y, 5.7) : 0; this.wagons[t.age > 3 ? 'late' : 'early'].add(at.x, at.y, at.z, at.ry, 1, cloth, up, Math.sin(beat + i * 2 + s) * 0.02); }
        if (head) for (const w of [-0.55, 0.55]) this.horses.add(head.x + Math.cos(head.ry) * w, head.y, head.z - Math.sin(head.ry) * w, head.ry, 1.3, cloth).pose(rolls ? Math.sin(beat + i + w) * 0.5 : 0, 0);
        const man = place(back - 1, s * (FILE + 3 + (i % 3) * 0.7));
        if (man) this.people.add(man.x, man.y, man.z, man.ry, 1.42, cloth).pose(rolls ? Math.sin(beat * 1.2 + i) * 0.55 : 0, 0);
        if (i % 3 === 1) { const r = place(back + 4, s * (FILE + 7.5)); if (r) this.riders.add(r.x, r.y, r.z, r.ry, 1.3, cloth).pose(rolls ? Math.sin(beat + i) * 0.5 : 0, 0); }
      }
    }
    for (const q of all) q.end();
  }
}
