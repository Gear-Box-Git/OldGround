import { expect, test } from 'vitest';
import { BALANCE } from '../src/sim/data/balance.ts';
import { heightAt, LAYER_HEIGHT } from '../src/sim/geometry.ts';
import { findPath } from '../src/sim/path.ts';
import { addCompany, addRoad, addTown } from '../src/sim/spawn.ts';
import { giftLevel } from '../src/sim/town.ts';
import { canSee } from '../src/sim/view.ts';
import type { Company } from '../src/sim/types.ts';
import { Bench, botMatch } from './helpers.ts';

const put = (c: Company, x: number, z: number, fx: number, fz: number): Company => Object.assign(c, { x, z, fx, fz, order: { type: 'hold' } });
/** An open spot by the first start, out of every town. */
const field = (b: Bench): [number, number] => { const { x, z } = b.town; return [x, z + 48]; };

test('burying three buildings raises the town and keeps their gifts', () => {
  const b = new Bench().rich().build('granary', 'barracks', 'kiln', 'house');
  b.town.people = 25;
  const before = heightAt(b.world.map, b.town.x, b.town.z);
  b.run(1, { type: 'turn', player: 0, townId: b.town.id, bury: [0, 1, 2] });
  expect(b.town.turning?.ticksLeft).toBe(399);
  b.run(400);
  expect(b.town.age).toBe(1);
  expect(b.town.layers).toEqual([{ age: 0, buried: ['granary', 'barracks', 'kiln'].map(kind => ({ kind, broken: false, studied: false })) }]);
  expect(heightAt(b.world.map, b.town.x, b.town.z) - before).toBeCloseTo(LAYER_HEIGHT, 1);
  expect(giftLevel(b.town, 'kiln')).toBe(1);
  expect(b.town.plots.slice(0, 4).map(p => p?.kind)).toEqual([undefined, undefined, undefined, 'house']);
  expect(b.town.walls).toHaveLength(8);
});

test('a Turning needs three different buildings that leave gifts', () => {
  const b = new Bench().rich().build('granary', 'barracks', 'house', 'kiln');
  b.town.people = 25;
  for (const bury of [[0, 1], [0, 0, 1], [0, 1, 2], [0, 1, 9]]) expect(b.run(1, { type: 'turn', player: 0, townId: b.town.id, bury })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
  expect(b.town.turning).toBeNull();
});

test('goods from a second town count only when a cart arrives, and a busy road fills up', () => {
  const b = new Bench().rich(), t = addTown(b.world, 0, b.town.x, b.town.z > 256 ? b.town.z - 120 : b.town.z + 120, false, 0);
  b.town.people = 0;
  expect(addRoad(b.world, b.ctx, t, b.town)).not.toBeNull();
  b.run(10); // let the last shift go home
  t.waiting.clay = 1000;
  const had = b.world.players[0].goods.clay;
  b.run(50);
  expect(b.world.players[0].goods.clay).toBe(had);
  expect(b.world.carts.length).toBe(1);
  b.run(600);
  const got = b.world.players[0].goods.clay - had;
  expect(got).toBeGreaterThan(40);
  // One lane sends a cart every seven seconds and no faster.
  expect(got).toBeLessThanOrEqual(20 * Math.ceil(65 / BALANCE.roads.headway));
  expect(t.waiting.clay).toBeGreaterThan(700);
});

test('a company abroad eats its bread and goes hungry without carts', () => {
  const b = new Bench(), rival = b.world.towns[1];
  b.world.players[0].goods.grain = 0; b.town.people = 0; rival.people = 0;
  const c = put(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), rival.x + 60, rival.z, 1, 0);
  b.run(1000);
  expect(c.bread).toBeCloseTo(80, 0);
  b.run(1500);
  expect(c.state === 'broken' || !b.world.companies.includes(c)).toBe(true);
  expect(b.seen).toContainEqual(expect.objectContaining({ type: 'hungry', companyId: c.id }));
});

test('at home bread is free', () => {
  const b = new Bench(), [x, z] = field(b), c = put(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), x, z, 0, 1);
  c.bread = 20; b.run(200);
  expect(c.bread).toBe(BALANCE.bread.carried);
});

test('a company hit from behind breaks sooner than one hit in front', () => {
  const holds = (fx: number): number => {
    const b = new Bench(), [x, z] = field(b), a = put(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), x, z, fx, 0), e = put(addCompany(b.world, b.ctx, b.world.towns[1], 'spears', false, 0), x + 6, z, -1, 0);
    let t = 0; while (a.state !== 'broken' && e.state !== 'broken' && t < 3000) { b.run(1); t++; }
    return a.state === 'broken' ? t : 3000 + t;
  };
  expect(holds(-1)).toBeLessThan(holds(1));
});

test('broken people go home to their fields', () => {
  const b = new Bench(), [x, z] = field(b), c = put(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), x, z + 10, 0, 1);
  b.town.people = 10; c.nerve = -5;
  b.run(400);
  expect(b.world.companies).not.toContain(c);
  expect(b.town.people).toBeGreaterThanOrEqual(30);
});

test('rivals start out of sight of each other, and a hill hides what stands behind it', () => {
  const b = new Bench(), rival = b.world.towns[1];
  b.run(20);
  expect(canSee(b.world, 0, rival)).toBe(false);
  const n = b.world.map.size, w = n + 1, zc = Math.floor(b.town.z / 4), dir = b.town.x > n * 2 ? -1 : 1, hill = Math.floor(b.town.x / 4) + dir * 14;
  const spot = { owner: 1, x: b.town.x + dir * 80, z: b.town.z };
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) b.world.map.height[z * w + x] = 9;
  b.world.map.version++;
  b.run(20);
  expect(canSee(b.world, 0, spot)).toBe(true);
  for (let z = zc - 8; z <= zc + 9; z++) for (let x = hill - 1; x <= hill + 2; x++) b.world.map.height[z * w + x] = 26;
  b.world.map.version++;
  b.run(20);
  expect(canSee(b.world, 0, spot)).toBe(false);
});

test('orders for other people’s things are refused', () => {
  const b = new Bench().rich(), c = addCompany(b.world, b.ctx, b.world.towns[1], 'spears', false, 0);
  const out = b.run(1, { type: 'move', player: 0, companyIds: [c.id], x: 50, z: 50, fx: 1, fz: 0, queue: false }, { type: 'build', player: 0, townId: b.world.towns[1].id, plot: 0, kind: 'house' });
  expect(out.filter(e => e.type === 'rejected')).toHaveLength(2);
});

test('every start can reach every other on every map', () => {
  for (const map of ['two-rivers', 'broken-ridge', 'seven-ruins'] as const) for (const seed of [1, 2, 3, 4, 5, 6]) {
    const b = new Bench(seed, { map }), [p, q] = b.world.map.starts;
    expect(findPath(b.world, b.ctx, p.x, p.z, q.x, q.z, 0), `${map} ${seed}`).not.toBeNull();
    for (const t of b.world.towns) expect(new Set(t.worksites.map(s => s.good)), `${map} ${seed}`).toEqual(new Set(['grain', 'timber', 'clay', 'metal']));
  }
});

test('storming an undefended town takes it, and losing the last town ends the match', () => {
  const b = new Bench(), rival = b.world.towns[1], c = put(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), rival.x + 40, rival.z, -1, 0);
  c.order = { type: 'attack', targetId: rival.id };
  b.run(600);
  expect(rival.owner).toBe(0);
  expect(b.world.outcome).toMatchObject({ how: 'conquest', team: 0 });
});

test('two computers play without breaking the world', () => {
  const m = botMatch(3), w = m.world;
  for (let i = 0; i < 9000 && !w.outcome; i++) m.tick();
  for (const p of w.players) for (const v of Object.values(p.goods)) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThan(-1e-6); }
  for (const c of w.companies) expect(Number.isFinite(c.x + c.z + c.nerve + c.bread)).toBe(true);
  expect(Math.max(...w.towns.map(t => t.age))).toBeGreaterThanOrEqual(1);
}, 30_000);
