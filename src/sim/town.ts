/** Questions about towns that several systems, the interface and computer opponents ask. */
import { BALANCE } from './data/balance.ts';
import { AGES } from './data/ages.ts';
import { STUDY } from './data/ideas.ts';
import { SITE } from './data/landmarks.ts';
import { dist } from './core/dmath.ts';
import { unitAt } from './data/units.ts';
import type { Age, BuildingKind, GiftKind, Town, UnitKind, World } from './types.ts';

/** How many unbroken burials of a kind a town holds. 0 means no gift. */
export function giftLevel(town: Town, kind: GiftKind): number {
  let n = 0;
  for (const l of town.layers) for (const b of l.buried) if (b.kind === kind && !b.broken) n++;
  return n;
}
export function giftCount(town: Town): number {
  let n = 0;
  for (const l of town.layers) for (const b of l.buried) if (!b.broken) n++;
  return n;
}
export function countBuildings(town: Town, kind: BuildingKind): number {
  let n = 0;
  for (const p of town.plots) if (p && p.kind === kind && p.progress >= 1) n++;
  return n;
}
/** Whether a nation that works a deposit of horses can do without the building this company comes from. An engine needs its workshop all the same. */
export const hasMounts = (world: World, player: number, kind: UnitKind, age: Age): boolean => kind === 'riders' && !unitAt(kind, age).engine && world.players[player].rares.includes('horses');
/** How many people a buried granary feeds for nothing. */
export function freeEaters(town: Town): number {
  const n = giftLevel(town, 'granary');
  return n > 0 ? BALANCE.gifts.freeEaters + BALANCE.gifts.freeEatersAgain * (n - 1) : 0;
}
export const homesIn = (town: Town): number => AGES[town.age].homes + countBuildings(town, 'house') * BALANCE.houseHomes;
/** People at home plus those called up from here. */
export function peopleOf(world: World, town: Town): number {
  let n = town.people;
  for (const c of world.companies) if (c.homeId === town.id && c.owner === town.owner && !c.standing) n += c.men;
  return n;
}
export function nearestTown(world: World, owner: number, x: number, z: number): Town | undefined {
  let best: Town | undefined, bd = Infinity;
  for (const t of world.towns) if (t.owner === owner && !t.free) {
    const d = dist(t.x, t.z, x, z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
/** How far a Turning has come, from 0 to 1. */
export const turned = (town: Town): number => (town.turning ? 1 - Math.min(1, town.turning.ticksLeft / town.turning.ticks) : 0);
/** Gates stand open during a Turning; a town without walls is always open. */
export const gatesOpen = (town: Town): boolean => town.turning !== null || town.walls.length === 0 || town.walls.some(h => h <= 0);
/** People who are down below reading, and so work nowhere else. */
export const scholarsOf = (town: Town): number => town.studies.length * STUDY.scholars;
/** Whether a landmark, risen or rising, stands within `gap` metres of a point. */
export const byLandmark = (world: World, x: number, z: number, gap: number): boolean => world.landmarks.some(l => dist(l.x, l.z, x, z) < SITE.radius + gap);
