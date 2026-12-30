/** Questions about towns that several systems, the interface and computer opponents ask. */
import { leadsIn } from './breach.ts';
import { BALANCE } from './data/balance.ts';
import { PEOPLES } from './data/peoples.ts';
import { CLIMB, TREK } from './data/trek.ts';
import { heightAt, moundHeight, seconds, stepsOf } from './geometry.ts';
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
/** Whether a nation of riders, or one that works a deposit of horses, can do without the building this company comes from. An engine needs its workshop all the same. */
export const hasMounts = (world: World, player: number, kind: UnitKind, age: Age): boolean => kind === 'riders' && !unitAt(kind, age).engine && (world.players[player].rares.includes('horses') || (world.config.peoples === true && PEOPLES[world.players[player].people].mounts === true));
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
/** Why a town cannot spare this many people, or null. Those who stay behind are named, because nobody can guess them. */
export function handsShort(world: World, town: Town, go: number, stay: number): string | null {
  const need = go + stay;
  if (town.people >= need) return null;
  const full = peopleOf(world, town) >= homesIn(town);
  return `${go ? `Needs ${go} people and ${stay} to stay behind` : `Needs ${stay} people at home`}. ${Math.floor(town.people)} are at home${full ? `, and every home is full. ${town.plots.includes(null) ? 'Build a house' : 'Pull something down for a house'}, or send soldiers home` : ''}`;
}
export function nearestTown(world: World, owner: number, x: number, z: number): Town | undefined {
  let best: Town | undefined, bd = Infinity;
  for (const t of world.towns) if (t.owner === owner && !t.free) {
    const d = dist(t.x, t.z, x, z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
/** What the grass round a town of wagons still gives: most when it has just made camp, then less and less. 1 for every other town. */
export function pasture(world: World, town: Town): number {
  if (!town.wagons) return 1;
  const { fresh, eaten, seconds: long } = TREK.grass;
  return fresh + (eaten - fresh) * Math.min(1, (world.tick - (town.camped ?? 0)) / seconds(long));
}
/** What is left of the grain of a field once it has been carried up to the town: less for each metre that Keth have to climb. 1 for every other town. */
export const carriedUp = (world: World, town: Town, field: { x: number; z: number }): number =>
  town.steps ? 1 / (1 + CLIMB * Math.max(0, town.baseHeight + moundHeight(stepsOf(town)) - heightAt(world.map, field.x, field.z))) : 1;
/** What one farmer brings in from a field of this town, against the same farmer of any other people. */
export const fieldShare = (world: World, town: Town, field: { x: number; z: number }): number => pasture(world, town) * carriedUp(world, town, field);
/** The same over all the fields of a town. */
export function grainShare(world: World, town: Town): number {
  let sum = 0, n = 0;
  if (town.steps || town.wagons) for (const s of town.worksites) if (s.good === 'grain') { sum += fieldShare(world, town, s); n++; }
  return n ? sum / n : 1;
}
/** How far a Turning has come, from 0 to 1. */
export const turned = (town: Town): number => (town.turning ? 1 - Math.min(1, town.turning.ticksLeft / town.turning.ticks) : 0);
/** Gates stand open during a Turning; a town without walls is always open. A section that fell above a river lets nobody in. */
export const gatesOpen = (world: World, town: Town): boolean => town.turning !== null || town.walls.length === 0 || town.walls.some((h, i) => h <= 0 && leadsIn(world, town, i));
/** People who are down below reading, and so work nowhere else. */
export const scholarsOf = (town: Town): number => town.studies.length * STUDY.scholars;
/** Whether a landmark, risen or rising, stands within `gap` metres of a point. */
export const byLandmark = (world: World, x: number, z: number, gap: number): boolean => world.landmarks.some(l => dist(l.x, l.z, x, z) < SITE.radius + gap);
