/** The front of the land sliced away: soil bands, buried layers and the rooms in them. */
import * as THREE from 'three';
import { LAYER_HEIGHT, mapWidth, moundFoot } from '../../sim/geometry.ts';
import type { Town, World } from '../../sim/index.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { landMaterial, landUniforms } from '../materials.ts';
import { LAYER_COLOURS, STUFF as S } from '../palette.ts';
import type { Layer, View } from '../view.ts';
import { SOIL_STEPS, soilColumn } from './terrain.ts';

/** How far south of the hall the cut runs. */
export const CUT_AHEAD = 19;

export class CutawayLayer implements Layer {
  readonly root = new THREE.Group();
  private readonly mat = landMaterial({ grain: 0.42, alwaysClear: true, uncut: true });
  private key = '';

  constructor() { this.mat.side = THREE.DoubleSide; }

  update(view: View): void {
    const t = view.world.towns.find(t => t.id === view.cutTown);
    landUniforms.uCut.value = t ? t.z + CUT_AHEAD : 1e6;
    const key = t ? `${t.id}|${view.world.map.version}|${JSON.stringify(t.layers)}|${t.turning?.bury.join() ?? ''}` : '';
    if (key === this.key) return;
    this.key = key;
    for (const m of [...this.root.children] as THREE.Mesh[]) { this.root.remove(m); m.geometry.dispose(); }
    if (!t) return;
    const rooms = new THREE.Mesh(this.rooms(t), this.mat);
    this.root.add(this.face(view.world, t), rooms);
  }

  private face(world: World, t: Town): THREE.Mesh {
    const map = world.map, z = t.z + CUT_AHEAD, width = mapWidth(map), pos: number[] = [], col: number[] = [], index: number[] = [], c = new THREE.Color(), foot = moundFoot(t.layers.length) + 6;
    const strip = (columns: [number, number, number, number, number][][], steps: number): void => {
      columns.forEach((column, s) => {
        for (const [x, y, r, g, b] of column) { pos.push(x, y, z); col.push(r, g, b); }
        if (s > 0) { const b = pos.length / 3 - steps, a = b - steps; for (let k = 0; k + 1 < steps; k++) index.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1); }
      });
    };
    const soil: [number, number, number, number, number][][] = [];
    for (let x = 0; x <= width; x += 2) {
      const column: [number, number, number, number, number][] = [], near = Math.abs(x - t.x) < foot;
      const top = near ? Math.min(groundAt(map, x, z), t.baseHeight) : groundAt(map, x, z);
      soilColumn(top, x + z, (y, k) => { column.push([x, y, ...k]); });
      soil.push(column);
    }
    strip(soil, SOIL_STEPS);
    t.layers.forEach((layer, i) => {
      c.setHex(LAYER_COLOURS[layer.age]);
      const columns: [number, number, number, number, number][][] = [];
      for (let x = t.x - foot; x <= t.x + foot; x += 1) {
        const wave = Math.sin(x / 7 + i * 2) * 0.28, top = groundAt(map, x, z), low = Math.min(top, t.baseHeight + i * LAYER_HEIGHT + (i ? wave : 0)), high = Math.min(top + 0.15, t.baseHeight + (i + 1) * LAYER_HEIGHT + Math.sin(x / 7 + (i + 1) * 2) * 0.28);
        const hi = Math.max(low, high), k = 0.94 + Math.sin(x * 1.3 + i) * 0.04;
        columns.push([[x, hi, c.r * k, c.g * k, c.b * k], [x, low, c.r * k * 0.9, c.g * k * 0.9, c.b * k * 0.9]]);
      }
      strip(columns, 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('team', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    // The face looks south, whatever way the strips wind.
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, this.mat);
    return mesh;
  }

  private rooms(t: Town): THREE.BufferGeometry {
    const k = new Kit(t.id);
    t.layers.forEach((layer, i) => layer.buried.forEach((b, slot) => {
      const p = roomPosition(t, i, slot), w = 8.6, h = 2.3, stone = [S.thatchDark, S.mud, S.stone, S.stoneDark, S.stone, S.stone, S.stone][layer.age];
      k.group({ x: p.x, y: p.y, z: p.z }, () => {
        k.box(w, h, 0.1, 0x4d2c1c, { z: 0.06 });
        k.box(w + 0.6, 0.3, 0.8, stone, { y: -0.25, z: 0.3 }).box(0.35, h, 0.8, stone, { x: -w / 2, z: 0.3 }).box(0.35, h, 0.8, stone, { x: w / 2, z: 0.3 });
        // A broken roof line.
        for (let n = 0; n < 9; n++) if (k.random() > 0.2) k.box(0.8, 0.35 + k.random() * 0.25, 0.7, stone, { x: -w / 2 + 0.5 + n * 0.95, y: h - 0.05, z: 0.3 });
        if (b.broken) { for (let n = 0; n < 7; n++) k.ball(0.55, S.boulder, { x: -3 + n, y: 0.3, z: 0.4 }, 0.8, 3, 0.15); return; }
        k.box(w - 0.6, 0.12, 0.3, S.glow, { z: 0.25, y: 0.02 });
        for (let n = 0; n < 2 + (slot % 2); n++) k.drum(0.28, 0.46, 0.55, 8, S.mud, { x: -3.2 + n * 0.95, y: 0.08, z: 0.4 }).drum(0.46, 0.2, 0.45, 8, S.mud, { x: -3.2 + n * 0.95, y: 0.63, z: 0.4 });
        relic(k, b.kind);
      });
    }));
    return k.geometry();
  }
}

/** Something in each room that tells what it was. */
function relic(k: Kit, kind: string): void {
  switch (kind) {
    case 'granary': for (let i = 0; i < 4; i++) k.drum(0.4, 0.3, 0.7, 7, S.straw, { x: 1 + i * 0.75, y: 0.1, z: 0.4 }); break;
    case 'barracks': for (let i = 0; i < 4; i++) k.box(0.1, 1.9, 0.1, S.iron, { x: 1.1 + i * 0.6, y: 0.1, z: 0.35, rz: 0.12 }); k.drum(0.5, 0.5, 0.12, 9, S.gold, { x: 3.5, y: 0.8, z: 0.3, rx: Math.PI / 2 }); break;
    case 'kiln': k.drum(0.95, 0.5, 1.3, 9, S.mudDark, { x: 2.4, y: 0.1, z: 0.5 }).box(0.5, 0.5, 0.2, S.glow, { x: 2.4, y: 0.15, z: 1.4 }); break;
    case 'market': for (let i = 0; i < 5; i++) k.box(0.55, 0.45, 0.5, i % 2 ? S.wood : S.scaffold, { x: 1.4 + (i % 3) * 0.7 + (i > 2 ? 0.35 : 0), y: 0.1 + (i > 2 ? 0.46 : 0), z: 0.4 }); break;
    case 'well': k.drum(0.8, 0.8, 0.9, 10, [S.stone, 0x2a9aa0], { x: 2.4, y: 0.1, z: 0.6 }); break;
    case 'shrine': k.box(1.6, 0.4, 0.6, S.stone, { x: 2.4, y: 0.1, z: 0.4 }).drum(0.35, 0.1, 1.2, 6, S.gold, { x: 2.4, y: 0.5, z: 0.4 }); break;
  }
}

/** Floor of a buried room on the face of the cut, for labels, scholars and tunnels too. */
export const roomPosition = (t: Town, layer: number, slot: number): { x: number; y: number; z: number } =>
  ({ x: t.x + (slot - 1) * 14.5 + (layer % 2 ? 2.2 : -2.2), y: t.baseHeight + layer * LAYER_HEIGHT + 0.65, z: t.z + CUT_AHEAD });
