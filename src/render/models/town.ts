/**
 * A whole town as one model, drawn from its state. This file knows the plan of a
 * town; each age's file in ages/ knows how its houses, hall and walls look.
 */
import type { BufferGeometry } from 'three';
import { heightAt, plotPosition, PLOTS, WALL_RADIUS, WALL_SECTIONS } from '../../sim/geometry.ts';
import type { Age, BuildingKind, Town, World } from '../../sim/types.ts';
import { groundAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { bronze } from './ages/bronze.ts';
import { reed } from './ages/reed.ts';
import { road } from './ages/road.ts';

/** How one age builds. Everything stands on y = 0 and faces +z. */
export interface AgeStyle {
  /** The hall in the middle, within a radius of 10 m. */
  hall(k: Kit): void;
  /** An ordinary home, about 6 by 5 m. `variant` picks shapes and colours. */
  home(k: Kit, variant: number): void;
  /** A building on a plot, within a radius of 4.5 m. */
  building(k: Kit, kind: BuildingKind): void;
  /** One straight run of wall along x, `length` long, or null for no walls. */
  wall: ((k: Kit, length: number) => void) | null;
  tower: ((k: Kit) => void) | null;
}

/** Later ages borrow the newest style there is until the art area draws them. */
export const STYLES: Record<Age, AgeStyle> = { 0: reed, 1: bronze, 2: road, 3: road, 4: road, 5: road, 6: road };

/** Changes when, and only when, the town must be drawn again. */
export function townKey(t: Town): string {
  return [t.owner, t.age, t.layers.length, t.plots.map(p => (p ? p.kind[0] + p.kind[2] + (p.progress >= 1 ? 1 : 0) : '-')).join(''), Math.floor(t.people / 6), t.walls.map(h => (h > 0 ? 1 : 0)).join(''), t.turning ? 1 : 0].join('|');
}

/** Model of a town, in world space around (0, 0, 0) at the town's centre. */
export function townModel(world: World, t: Town): BufferGeometry {
  const k = new Kit(t.id * 7919), style = STYLES[t.age], map = world.map, top = groundAt(map, t.x, t.z);
  const y = (x: number, z: number): number => groundAt(map, t.x + x, t.z + z) - top;

  style.hall(k);
  if (t.turning) scaffold(k, 17, 11, 13);

  for (let i = 0; i < PLOTS; i++) {
    const p = plotPosition(t, i), b = t.plots[i], x = p.x - t.x, z = p.z - t.z, ry = Math.atan2(x, z) + Math.PI;
    // Doors face the square.
    k.group({ x, y: y(x, z), z, ry }, () => {
      // From the Bronze Age on, a free plot fills up with ordinary homes until something is built there.
      if (!b && t.age > 0 && t.people > 12) { style.home(k, i + 3); k.group({ x: 3.4, z: 2.2, ry: 0.5 }, () => style.home(k, i * 5 + 1), 0.62); }
      else if (!b) for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) k.box(0.14, 0.45, 0.14, S.wood, { x: px * 0.8, z: pz * 0.8 });
      else if (b.progress < 1) { k.box(6, 0.4, 5, S.mud); scaffold(k, 6, 5, 4.5); }
      else style.building(k, b.kind);
    });
  }

  // Homes fill the ring inside the walls first, then spill down the slope and out along the roads.
  const homes = t.age === 0 ? Math.min(9, Math.floor(t.people / 1.8)) : Math.min(48, 14 + Math.floor(t.people / 2.4));
  const rings = t.age === 0 ? [{ r: 23.5, n: 9 }] : [{ r: 23.6, n: 15 }, { r: 38, n: 15 }, { r: 46, n: 18 }];
  let left = homes, v = 0;
  for (const ring of rings) for (let i = 0; i < ring.n && left > 0; i++) {
    const j = (i * 7) % ring.n, a = ((j + 0.5 + (k.random() - 0.5) * 0.35) / ring.n) * Math.PI * 2, r = ring.r + (k.random() - 0.5) * (ring.r > 30 ? 5 : 0.8);
    // Leave the four gates open.
    const gate = Math.abs(((a / (Math.PI / 2) + 0.5) % 1) - 0.5) * r * (Math.PI / 2);
    const x = Math.sin(a) * r, z = Math.cos(a) * r, wx = t.x + x, wz = t.z + z;
    v++;
    if (gate < 3.6 || heightAt(map, wx, wz) < map.waterLevel + 1 || (r > 30 && t.worksites.some(s => Math.hypot(s.x - wx, s.z - wz) < 13))) continue;
    k.group({ x, y: y(x, z) - 0.15, z, ry: r > 30 ? a : a + Math.PI }, () => style.home(k, v), t.age === 0 ? 1.2 : 0.86);
    left--;
  }

  if (style.wall && t.walls.length) {
    const parts = WALL_SECTIONS * 3, run = 2 * WALL_RADIUS * Math.sin(Math.PI / parts);
    for (let i = 0; i < parts; i++) {
      const section = Math.floor(((i + 1) % parts) / 3), a = (i / parts) * Math.PI * 2, x = Math.sin(a) * WALL_RADIUS, z = Math.cos(a) * WALL_RADIUS;
      const gate = i % 6 === 0;
      if (t.walls[section % WALL_SECTIONS] <= 0) { k.group({ x, y: y(x, z) - 0.3, z, ry: a }, () => { for (let n = 0; n < 4; n++) k.box(1.4, 0.9, 1.4, S.stoneDark, { x: (n - 1.5) * 1.6, ry: n, z: (n % 2) * 1.2 }); }); continue; }
      if (!gate) k.group({ x, y: y(x, z) - 0.4, z, ry: a }, () => style.wall!(k, run + 0.3));
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2 + (i % 2 ? 0.24 : -0.24), x = Math.sin(a) * WALL_RADIUS, z = Math.cos(a) * WALL_RADIUS;
      if (style.tower && t.walls[Math.round((a / (Math.PI * 2)) * 8) % 8] > 0) k.group({ x, y: y(x, z) - 0.5, z, ry: a }, () => style.tower!(k));
    }
  }
  return k.geometry();
}

export function scaffold(k: Kit, w: number, d: number, h: number): void {
  const x = w / 2, z = d / 2, bays = Math.max(1, Math.round(w / 3.5)), decks = Math.max(1, Math.round(h / 2.4));
  for (let i = 0; i <= bays; i++) for (const zz of [-z, z]) k.box(0.18, h, 0.18, S.wood, { x: -x + (i / bays) * w, z: zz });
  for (let j = 1; j <= decks; j++) {
    for (const zz of [-z, z]) k.box(w + 0.8, 0.2, 0.5, S.scaffold, { y: (j / decks) * h, z: zz });
    for (const xx of [-x, x]) k.box(0.5, 0.2, d + 0.8, S.scaffold, { x: xx, y: (j / decks) * h });
  }
}
