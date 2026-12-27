/** How the Chronicle speaks: always whole sentences, to the player as "you". */
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { dist } from '../sim/core/dmath.ts';
import { mapSizeFor, MAPS } from '../sim/mapgen/index.ts';
import { CELL } from '../sim/geometry.ts';
import type { Layer } from '../sim/types.ts';
import { wholeGifts } from './growth.ts';
import type { Spot } from './land.ts';
import type { Chronicle, ChronicleTown } from './types.ts';

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const number = (n: number): string => NUMBERS[n] ?? String(n);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const listed = (a: readonly string[]): string => (a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const gifts = (n: number): string => `${number(n)} ${n === 1 ? 'gift' : 'gifts'}`;

/** "In the north-west", by thirds of the land. */
export function quarter(c: Chronicle, s: Spot): string {
  const w = mapSizeFor(c.land.places.length) * CELL, ns = s.z < w * 0.36 ? 'north' : s.z > w * 0.64 ? 'south' : '', ew = s.x < w * 0.36 ? 'west' : s.x > w * 0.64 ? 'east' : '';
  return ns || ew ? `in the ${[ns, ew].filter(Boolean).join('-')}` : 'in the middle of the land';
}
/** "West of Orumai": from the nearest town of the player. */
export function beside(c: Chronicle, s: Spot): string {
  const near = c.towns.filter(t => t.nation === 0 && dist(t.x, t.z, s.x, s.z) > 1).sort((a, b) => dist(a.x, a.z, s.x, s.z) - dist(b.x, b.z, s.x, s.z))[0];
  if (!near) return quarter(c, s);
  const dx = s.x - near.x, dz = s.z - near.z, ns = Math.abs(dz) > Math.abs(dx) * 0.45 ? (dz < 0 ? 'north' : 'south') : '', ew = Math.abs(dx) > Math.abs(dz) * 0.45 ? (dx < 0 ? 'west' : 'east') : '';
  return `${[ns, ew].filter(Boolean).join('-')} of ${near.name}`;
}
export const landName = (c: Chronicle): string => MAPS[c.land.map].name;

/** What lies whole in a mound: "a well, a kiln and two more gifts". */
export function inside(layers: readonly Layer[]): string {
  const kinds = layers.flatMap(l => l.buried.filter(b => !b.broken).map(b => `a ${GIFTS[b.kind].name.toLowerCase()}`)), n = kinds.length;
  return n === 0 ? 'nothing whole' : n <= 3 && new Set(kinds).size === n ? listed(kinds) : gifts(n);
}
export function towered(t: ChronicleTown): string {
  const n = wholeGifts(t.layers);
  return `${t.name} is a town of the ${AGES[t.age].name}${n ? ` with ${gifts(n)} under it` : ''}`;
}
