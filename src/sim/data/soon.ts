/** Ideas and landmarks about ships, aircraft or miners stay out of the game until those can be made. */
import type { BuildingKind, UnitKind } from '../types.ts';
import { BUILDINGS } from './buildings.ts';
import { UNITS } from './units.ts';

export type Needs = BuildingKind | UnitKind;
/** Whether what this is about cannot be made yet. */
export const isSoon = (d: { needs?: Needs; soon?: boolean }): boolean =>
  d.soon === true || (d.needs !== undefined && (d.needs in UNITS ? UNITS[d.needs as UnitKind].soon : BUILDINGS[d.needs as BuildingKind].soon) === true);
