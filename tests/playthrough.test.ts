/** Faults that turned up when the whole game was played by hand. */
import { expect, test } from 'vitest';
import { leadsIn } from '../src/sim/breach.ts';
import { cellOf } from '../src/sim/geometry.ts';
import { addCompany, addTown, fullWalls } from '../src/sim/spawn.ts';
import { awaited } from '../src/sim/systems/movement.ts';
import { sectionAngle, standoff } from '../src/sim/systems/siege.ts';
import { gatesOpen } from '../src/sim/town.ts';
import { Ground, type Company } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

/** A town of the Bronze Age on flat, open land, nobody near, and an army of the first player beside it. */
function siege(count: number, away: (i: number) => [number, number]) {
  const b = new Bench(), { world } = b, { map } = world;
  map.ground.fill(Ground.Grass); map.height.fill(8); world.companies.length = 0;
  const [home, t] = world.towns;
  Object.assign(home, { x: 60, z: 60 }); Object.assign(t, { x: 256, z: 256, baseHeight: 8, age: 1, walls: fullWalls(1), people: 12 });
  map.version++;
  const army: Company[] = Array.from({ length: count }, (_, i) => { const c = addCompany(world, b.ctx, home, i % 3 ? 'spears' : 'siege', false, 0), [x, z] = away(i); return Object.assign(c, { x: t.x + x, z: t.z + z }); });
  const attack = (): void => { b.run(1, { type: 'attack', player: 0, companyIds: army.map(c => c.id), targetId: t.id, queue: false }); };
  const go = (seconds: number, done: () => boolean): boolean => { for (let i = 0; i < seconds * 10 && !done(); i++) { for (const c of army) c.bread = 180; b.run(1); } return done(); };
  return { b, world, map, t, army, attack, go };
}

test('a wall that falls above the water opens no town, and the army breaks in elsewhere', () => {
  const { map, world, t, army, attack, go } = siege(6, i => [-50 - i * 3, i * 8 - 20]);
  // Everything west of the town is water but a ledge below the wall, and the first shots go there.
  for (let x = 2; x < 254; x += 4) for (let z = 2; z < 510; z += 4) if (x < 216 || Math.abs(z - 256) > 60) map.ground[cellOf(map, x, z)] = Ground.Water;
  for (let z = 190; z < 322; z += 4) for (const x of [214, 218, 222]) map.ground[cellOf(map, x, z)] = Ground.Water;
  map.version++;
  const west = [...Array(8).keys()].find(i => Math.sin(sectionAngle(i)) < -0.99)!, east = (west + 4) % 8;
  expect(leadsIn(world, t, east)).toBe(true);
  expect(leadsIn(world, t, west)).toBe(false);
  t.walls[west] = 0;
  expect(gatesOpen(world, t)).toBe(false);
  army.forEach((c, i) => { c.x = t.x + 50 + i * 3; c.z = t.z + i * 8 - 20; });
  attack();
  expect(go(150, () => t.owner === 0)).toBe(true);
});

test('no two towns on the map are called the same, however many a people founds', () => {
  const { world } = new Bench();
  for (let i = 0; i < 9; i++) addTown(world, i % 2, 100 + i * 30, 300, false, 10, 'oru');
  expect(new Set(world.towns.map(t => t.name)).size).toBe(world.towns.length);
});

test('when the people hold the square, it says how many men it takes', () => {
  const { t, world, attack, go } = siege(3, i => [45, i * 8 - 8]);
  Object.assign(t, { people: 120, sheltering: true }); t.walls[2] = 0;
  attack();
  expect(go(40, () => (standoff(world, t, 0)?.men ?? 0) >= 40)).toBe(true);
  expect(standoff(world, t, 0)).toMatchObject({ by: 0, need: 121 });
  expect(t.storm).toBeNull();
});

test('the first of an army wait before the town for those behind, but not for recruits far away', () => {
  const near = siege(6, i => [i < 3 ? 130 : 230, (i % 3) * 14 - 14]);
  near.attack();
  const dist = (s: typeof near, i: number): number => Math.hypot(s.army[i].x - s.t.x, s.army[i].z - s.t.z);
  expect(near.go(60, () => awaited(near.world, near.army[1]).length > 0)).toBe(true);
  near.go(120, () => dist(near, 1) < 60);
  for (let i = 0; i < 6; i++) expect(dist(near, i)).toBeLessThan(130);
  // Two who set out from the other end of the land hold nobody up, and nobody crawls for them.
  const far = siege(6, i => (i < 4 ? [140, i * 14 - 20] : [-150 - i, -190])), begun = dist(far, 1);
  far.attack(); far.go(10, () => false);
  expect(begun - dist(far, 1)).toBeGreaterThan(15);
});
