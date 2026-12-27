/** One test for each bug the first review proved, so none comes back. */
import { expect, test } from 'vitest';
import { loadMatch, quickMatch, saveMatch } from '../src/app/match.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { createWorld, hashWorld, type Command } from '../src/sim/index.ts';
import { canStand } from '../src/sim/path.ts';
import { addCompany, addTown } from '../src/sim/spawn.ts';
import { STORM_TICKS } from '../src/sim/systems/siege.ts';
import type { Company } from '../src/sim/types.ts';
import { Bench, botMatch } from './helpers.ts';

const at = (c: Company, x: number, z: number): Company => Object.assign(c, { x, z });

test('nonsense from the network changes nothing', () => {
  const b = new Bench().rich().build('granary', 'barracks', 'kiln'), id = b.town.id, twin = new Bench().rich().build('granary', 'barracks', 'kiln');
  b.town.people = twin.town.people = 30;
  const bad: unknown[] = [null, 7, 'turn', [], {}, { type: 'build', player: 0, townId: id, plot: 4, kind: 'constructor' }, { type: 'clear-plot', player: 0, townId: id, plot: 'length' },
    { type: 'turn', player: 0, townId: id, bury: [0, '0', 1] }, { type: 'resign', player: '0' }, { type: 'resign', player: 99 }, { type: '__proto__', player: 0 }, { type: 'move', player: 0, companyIds: [1], x: Infinity, z: 0, fx: 0, fz: 0, queue: false },
    { type: 'muster', player: 0, townId: id, kind: 'toString', standing: false }];
  b.run(1, ...bad as Command[]); twin.run(1);
  expect(hashWorld(b.world)).toBe(hashWorld(twin.world));
});

test('a captured town takes as long to win back as it took to win', () => {
  const b = new Bench(), t = b.world.towns[1];
  addTown(b.world, 1, 60, 60, false, 0);
  const take = (c: Company): number => { c.order = { type: 'attack', targetId: t.id }; let n = 0; const from = t.owner; while (t.owner === from && n < 1000) { b.run(1); n++; } return n; };
  expect(take(at(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), t.x, t.z))).toBeGreaterThanOrEqual(STORM_TICKS);
  b.world.companies = [];
  b.run(200); // nobody chose, so the town is kept
  expect(take(at(addCompany(b.world, b.ctx, b.world.towns[2], 'spears', false, 0), t.x, t.z))).toBeGreaterThanOrEqual(STORM_TICKS);
  b.run(1, { type: 'capture-choice', player: t.owner, townId: t.id, choice: 'keep' });
  expect(b.run(1, { type: 'muster', player: t.owner, townId: t.id, kind: 'spears', standing: false })).toContainEqual(expect.objectContaining({ reason: expect.stringContaining('resist') }));
});

test('a saved match keeps the orders on their way', () => {
  const a = botMatch(5);
  for (let i = 0; i < 3000; i++) a.tick();
  a.turns.submit(0, { type: 'set-priority', townId: a.world.towns[0].id, priority: 'war' });
  const b = loadMatch(saveMatch(a));
  for (let i = 0; i < 900; i++) { a.tick(); b.tick(); }
  expect(hashWorld(b.world)).toBe(hashWorld(a.world));
});

test('when everyone leaves at once the match still ends', () => {
  const b = new Bench();
  b.run(1, { type: 'resign', player: 0 }, { type: 'resign', player: 1 }); b.run(12);
  expect(b.world.outcome).toMatchObject({ team: null });
});

test('new companies always stand somewhere they can leave', () => {
  const b = new Bench(1), t = addTown(b.world, 0, 192, 96, false, 30);
  for (let i = 0; i < 6; i++) { const c = addCompany(b.world, b.ctx, t, 'spears', false, 0); expect(canStand(b.world, b.ctx, c.x, c.z)).toBe(true); }
});

test('a march goes round a walled enemy town, and guarding is no way through a wall', () => {
  const b = new Bench(), t = b.world.towns[1], dir = t.x > 256 ? -1 : 1;
  t.age = 1; t.walls = Array(8).fill(300);
  b.world.players[0].goods.grain = 1e6;
  const c = at(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), t.x, t.z - 60);
  b.run(1, { type: 'move', player: 0, companyIds: [c.id], x: t.x + dir * 8, z: t.z + 62, fx: 0, fz: 1, queue: false });
  b.run(900);
  expect(dist(c.x, c.z, t.x + dir * 8, t.z + 62)).toBeLessThan(6);
  expect(b.run(1, { type: 'guard', player: 0, companyIds: [c.id], targetId: t.id, queue: false })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
});

test('formations stay on the map, and queued orders survive', () => {
  const b = new Bench(), all = Array.from({ length: 6 }, () => addCompany(b.world, b.ctx, b.town, 'spears', false, 0)), companyIds = all.map(c => c.id);
  b.run(1, { type: 'move', player: 0, companyIds, x: 3, z: 3, fx: 1, fz: 1, queue: false }, { type: 'move', player: 0, companyIds, x: b.town.x, z: b.town.z + 60, fx: 0, fz: 0, queue: true }, { type: 'move', player: 0, companyIds, x: 100, z: 100, fx: 0, fz: 1, queue: true });
  for (const c of all) { expect(c.queue).toHaveLength(2); if (c.order.type === 'move') { expect(c.order.x).toBeGreaterThan(0); expect(c.order.z).toBeGreaterThan(0); } expect(c.fx * c.fx + c.fz * c.fz).toBeCloseTo(1); }
});

test('hungry towns do not grow', () => {
  const b = new Bench();
  b.world.players[0].goods.grain = 0; b.town.worksites = [];
  b.run(600);
  expect(b.town.people).toBe(15);
});

test('a bot joins its captured towns to the capital', () => {
  const m = botMatch(2), w = m.world, t = addTown(w, 0, 60, w.towns[0].z > 256 ? 80 : 420, false, 20);
  w.players[0].goods.timber = 500;
  for (let i = 0; i < 200; i++) m.tick();
  expect(w.roads.some(r => r.a === t.id)).toBe(true);
});

test('a campaign can hand in a capital with layers, ideas and veterans', () => {
  const c = quickMatch(4);
  c.players[0].setup = { goods: { metal: 50 }, ideas: ['drill'], capital: { name: 'Hollin', age: 1, people: 40, layers: [{ age: 0, buried: [{ kind: 'well', broken: false, studied: true }] }] }, companies: [{ kind: 'riders', name: 'Old Guard', rank: 2, record: { fights: 9, felled: 80, since: 0 } }] };
  c.ruins = [{ name: 'Tarn', x: 256, z: 256, layers: [{ age: 0, buried: [] }] }];
  const w = createWorld(c);
  expect(w.towns[0]).toMatchObject({ name: 'Hollin', age: 1, people: 40 });
  expect(w.towns[0].walls).toHaveLength(8);
  expect(w.companies[0]).toMatchObject({ name: 'Old Guard', rank: 2 });
  expect(w.ruins).toHaveLength(1);
});
