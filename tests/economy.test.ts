import { expect, test } from 'vitest';
import { BALANCE } from '../src/sim/data/balance.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { alongLine } from '../src/sim/geometry.ts';
import { addCompany, addRoad, addTown } from '../src/sim/spawn.ts';
import { assignWorkers } from '../src/sim/systems/economy.ts';
import { laneCost } from '../src/sim/systems/roads.ts';
import { conquestClock } from '../src/sim/systems/victory.ts';
import type { Company, GiftKind, Good, Town } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

/** Ticks a nation must hold every rival's seat. */
const CLOCK = BALANCE.victory.conquestSeconds * 10;
const staff = (t: Town, good: Good): number => t.worksites.reduce((n, s) => n + (s.good === good ? s.workers : 0), 0);
const bury = (t: Town, ...kinds: GiftKind[]): void => { t.layers.push({ age: 0, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) }); };
const put = (c: Company, x: number, z: number): Company => Object.assign(c, { x, z, order: { type: 'hold' } });
const colony = (b: Bench): Town => { const t = addTown(b.world, 0, b.town.x, b.town.z > 256 ? b.town.z - 120 : b.town.z + 120, false, 0); addRoad(b.world, b.ctx, t, b.town); return t; };

test('people leave a full store for the goods that are short', () => {
  const t = new Bench().town; t.people = 30;
  assignWorkers(t, { grain: 200, timber: 200, clay: 200, metal: 200 });
  const farmers = staff(t, 'grain'), loggers = staff(t, 'timber');
  assignWorkers(t, { grain: 3000, timber: 0, clay: 200, metal: 200 });
  expect(staff(t, 'grain')).toBeLessThan(farmers);
  expect(staff(t, 'timber')).toBeGreaterThan(loggers);
  expect(t.worksites.reduce((n, s) => n + s.workers, 0)).toBe(30);
});

test('a town with an empty store feeds itself first, whatever its priority', () => {
  const b = new Bench(); b.town.people = 40; b.town.priority = 'war';
  Object.assign(b.world.players[0].goods, { grain: 0, timber: 0, clay: 0, metal: 0 });
  b.run(1200);
  expect(b.world.players[0].goods.grain).toBeGreaterThan(20);
  expect(b.town.hungry).toBe(false);
});

test('an enemy beside a field stops its work, and people come back when it leaves', () => {
  const b = new Bench(), field = b.town.worksites.find(s => s.good === 'grain')!; b.town.people = 60;
  b.run(20); expect(field.workers).toBeGreaterThan(0);
  const c = put(addCompany(b.world, b.ctx, b.world.towns[1], 'spears', false, 0), field.x, field.z);
  b.run(20); expect(field.workers).toBe(0);
  b.world.companies = b.world.companies.filter(o => o !== c);
  b.run(20); expect(field.workers).toBeGreaterThan(0);
});

test('a second road takes another way, and carries on when the first is cut', () => {
  const b = new Bench(12).rich(), t = colony(b);
  b.run(1, { type: 'build-road', player: 0, fromId: t.id, toId: b.town.id });
  const [first, second] = b.world.roads, mid = { x: 0, z: 0 }, other = { x: 0, z: 0 };
  expect(second).toBeDefined();
  alongLine(first.line, first.length / 2, mid);
  let nearest = Infinity;
  for (let at = 0; at < second.length; at += 2) { alongLine(second.line, at, other); nearest = Math.min(nearest, dist(mid.x, mid.z, other.x, other.z)); }
  expect(nearest).toBeGreaterThan(25);
  expect(b.run(1, { type: 'build-road', player: 0, fromId: t.id, toId: b.town.id })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
  t.waiting.clay = 500; first.cutUntil = 1e9; b.run(100);
  expect(b.world.carts.length).toBeGreaterThan(0);
  expect(b.world.carts.every(c => c.roadId === second.id)).toBe(true);
});

test('each lane costs more than the last', () => {
  const b = new Bench(), t = colony(b), road = b.world.roads[0];
  const one = laneCost(b.world, road).clay!; road.lanes = 3;
  expect(laneCost(b.world, road).clay!).toBeGreaterThan(one * 1.7);
  expect(t.id).toBe(road.a);
});

test('a raid stings: the goods wait, and most still arrive', () => {
  const income = (raid: boolean): number => {
    const b = new Bench(), t = colony(b), road = b.world.roads[0]; b.town.people = 0; b.run(10);
    const had = b.world.players[0].goods.clay, at = { x: 0, z: 0 };
    let c: Company | null = null;
    for (let i = 0; i < 180; i++) {
      t.waiting.clay += 20 / 3;
      if (raid && i === 30) { alongLine(road.line, road.length / 2, at); c = put(addCompany(b.world, b.ctx, b.world.towns[1], 'riders', false, 0), at.x, at.z); }
      if (i === 60) b.world.companies = b.world.companies.filter(o => o !== c);
      b.run(10);
    }
    return b.world.players[0].goods.clay - had;
  };
  const quiet = income(false), raided = income(true);
  expect(raided).toBeLessThan(quiet * 0.97);
  expect(raided).toBeGreaterThan(quiet * 0.65);
});

test('a camp needs a company, feeds friends nearby and is restocked by carts', () => {
  const b = new Bench(3).rich(), far = { x: 256, z: 256 }, order = { type: 'build-depot' as const, player: 0, ...far };
  b.world.towns[1].people = 0;
  expect(b.run(1, order)).toContainEqual(expect.objectContaining({ type: 'rejected' }));
  const c = put(addCompany(b.world, b.ctx, b.town, 'spears', false, 0), far.x + 5, far.z);
  // Nobody owns the middle of the land, so this company lives on what it is sent.
  expect(b.run(1, order).filter(e => e.type === 'rejected')).toEqual([]);
  b.run(250);
  expect(b.world.depots[0].progress).toBe(1);
  b.world.depots[0].grain = 30;
  b.run(3000);
  expect(c.bread).toBeGreaterThan(BALANCE.bread.carried * 0.9);
  expect(b.world.depots[0].grain).toBeGreaterThan(BALANCE.bread.cartGrain);
  expect(b.seen.some(e => e.type === 'hungry')).toBe(false);
});

test('raiders burn a camp and carry off half its grain', () => {
  const b = new Bench(3), rival = b.world.towns[1];
  b.world.players[0].goods.grain = 0; b.town.people = rival.people = 0;
  b.world.depots.push({ id: b.world.nextId++, owner: 0, x: 256, z: 256, progress: 1, health: BALANCE.depot.health, grain: 100 });
  const had = b.world.players[1].goods.grain;
  put(addCompany(b.world, b.ctx, rival, 'riders', false, 0), 258, 256);
  b.run(400);
  expect(b.world.depots).toHaveLength(0);
  expect(b.world.players[1].goods.grain - had).toBeGreaterThan(20);
  expect(b.seen).toContainEqual(expect.objectContaining({ type: 'depot-lost', owner: 0, by: 1 }));
});

test('a buried market pays tolls, and a second one pays as much again', () => {
  const earned = (n: number): number => {
    const b = new Bench(); b.town.people = 0; b.town.worksites = [];
    if (n) bury(b.town, ...Array<GiftKind>(n).fill('market'));
    const sum = (): number => Object.values(b.world.players[0].goods).reduce((a, x) => a + x, 0), had = sum();
    b.run(1200); return sum() - had;
  };
  // The people eat the same every time, so what is left over is the toll.
  const none = earned(0), one = earned(1) - none;
  expect(one).toBeGreaterThan(10);
  expect(earned(2) - none).toBeCloseTo(one * 2, 3);
});

test('a town with a buried well keeps growing on an empty store', () => {
  const b = new Bench(); bury(b.town, 'well'); b.town.worksites = []; b.world.players[0].goods.grain = 0;
  b.run(900);
  expect(b.town.people).toBeGreaterThan(17);
});

test('holding a rival’s first capital for two minutes wins, and winning it back stops the clock', () => {
  const b = new Bench(), seat = b.world.towns[1]; b.world.players[1].goods.grain = 1e5;
  const heir = addTown(b.world, 1, 60, 60, false, 10);
  expect(conquestClock(b.world)).toBeNull();
  const take = (by: number): void => { seat.owner = by; seat.capital = false; heir.capital = true; seat.resistsUntil = b.world.tick + BALANCE.town.resists * 10; };
  take(0); b.run(CLOCK - 100);
  expect(b.world.outcome).toBeNull();
  expect(conquestClock(b.world)).toMatchObject({ team: 0 });
  take(1); b.run(20); expect(conquestClock(b.world)).toBeNull();
  b.run(200); expect(b.world.outcome).toBeNull();
  take(0); b.run(CLOCK + 30);
  expect(b.world.outcome).toMatchObject({ how: 'conquest', team: 0 });
});

test('with three nations it takes every living rival’s seat, and only a living nation wins', () => {
  const p = (team: number) => ({ name: 'x', people: 'oru' as const, team, controller: 'human' as const, difficulty: 'fair' as const });
  const b = new Bench(5, { players: [p(0), p(1), p(2)] }), [seat, one, two] = b.world.towns;
  // Everyone keeps a village, so nobody is out.
  for (const [i, x] of [60, 350, 640].entries()) addTown(b.world, i, x, 60, false, 5);
  const clock = () => { b.run(10); return conquestClock(b.world); };
  one.owner = 0; expect(clock()).toBeNull();
  two.owner = 0; expect(clock()).toMatchObject({ team: 0 });
  seat.owner = 1; expect(clock()).toMatchObject({ team: 0 });
  two.owner = 2; expect(clock()).toBeNull();
  // Player 1 takes both rivals' seats though its own is lost, and then gives up.
  two.owner = 1; expect(clock()).toMatchObject({ team: 1 });
  b.run(1, { type: 'resign', player: 1 }); expect(clock()).toBeNull();
  b.run(2000); expect(b.world.outcome).toBeNull();
});

test('a rival who resigns starts the clock rather than ending the match', () => {
  const p = (team: number) => ({ name: 'x', people: 'oru' as const, team, controller: 'human' as const, difficulty: 'fair' as const });
  const b = new Bench(5, { players: [p(0), p(1), p(2)] });
  addTown(b.world, 1, 60, 60, false, 5); b.world.towns[1].owner = 0;
  b.run(2500); b.run(1, { type: 'resign', player: 2 }); b.run(60);
  expect(b.world.outcome).toBeNull();
  expect(conquestClock(b.world)!.ticksLeft).toBeGreaterThan(CLOCK - 100);
});

test('farmers feed a captured town that still resists', () => {
  const b = new Bench(), prize = addTown(b.world, 0, 60, 60, false, 40);
  b.town.people = 30; b.town.age = 1; prize.resistsUntil = 1e9;
  b.world.players[0].goods.grain = 100;
  let hungry = 0;
  for (let i = 0; i < 180; i++) { b.run(10); if (b.town.hungry) hungry++; }
  expect(hungry).toBeLessThan(10);
});

test('near-empty carts pay next to no toll', () => {
  const earned = (lanes: number): number => {
    const b = new Bench(), t = colony(b), road = b.world.roads[0]; b.town.people = 0; b.town.worksites = []; bury(b.town, 'market'); bury(t, 'market');
    b.world.players[0].goods.grain = 1000; road.lanes = lanes; road.laneFreeAt = Array(lanes).fill(0);
    const had = b.world.players[0].goods.clay + b.world.players[0].goods.metal + b.world.players[0].goods.timber;
    for (let i = 0; i < 300; i++) { t.waiting.clay += 1; b.run(10); }
    return b.world.players[0].goods.clay + b.world.players[0].goods.metal + b.world.players[0].goods.timber - had;
  };
  expect(earned(4)).toBeLessThan(earned(1) * 1.1);
});

test('two routes between the same towns never run side by side in open country', () => {
  let laid = 0;
  for (const map of ['two-rivers', 'broken-ridge', 'seven-ruins'] as const) for (const seed of [1, 2, 3, 4]) {
    const b = new Bench(seed, { map }), t = addTown(b.world, 0, b.town.x > 256 ? b.town.x - 140 : b.town.x + 140, b.town.z, false, 0);
    const first = addRoad(b.world, b.ctx, t, b.town), second = first && addRoad(b.world, b.ctx, t, b.town);
    if (!first || !second) continue;
    laid++;
    const p = { x: 0, z: 0 }, q = { x: 0, z: 0 };
    for (let i = 0; i < second.length; i += 5) {
      alongLine(second.line, i, p);
      if (Math.min(dist(p.x, p.z, t.x, t.z), dist(p.x, p.z, b.town.x, b.town.z)) < 55) continue;
      for (let j = 0; j < first.length; j += 5) { alongLine(first.line, j, q); expect(dist(p.x, p.z, q.x, q.z), `${map} ${seed}`).toBeGreaterThan(15); }
    }
  }
  expect(laid).toBeGreaterThan(5);
});

test('an ally eats at a camp, and a rival does not', () => {
  const p = (team: number) => ({ name: 'x', people: 'oru' as const, team, controller: 'human' as const, difficulty: 'fair' as const });
  const bread = (team: number): number => {
    const b = new Bench(5, { players: [p(0), p(team), p(2)] }), m = b.world.map.size * 2;
    b.world.players[1].goods.grain = 0; b.world.towns[1].people = 0;
    b.world.depots.push({ id: b.world.nextId++, owner: 0, x: m, z: m, progress: 1, health: 1e6, grain: 200 });
    const c = put(addCompany(b.world, b.ctx, b.world.towns[1], 'spears', false, 0), m + 15, m);
    b.run(600); return c.bread;
  };
  expect(bread(0)).toBeGreaterThan(170);
  expect(bread(1)).toBeLessThan(130);
});

test('a road says once that it is full, and again only after it has cleared', () => {
  const b = new Bench(), t = colony(b), told = (): number => b.seen.filter(e => e.type === 'road-full').length;
  b.town.people = 0; b.run(20); expect(told()).toBe(0);
  t.waiting.clay = 600; b.run(300); expect(told()).toBe(1);
  t.waiting.clay = 0; b.run(20); expect(told()).toBe(1);
  t.waiting.clay = 600; b.run(20); expect(told()).toBe(2);
});

const ringed = (o: { well?: boolean; defenders?: number } = {}): { b: Bench; guard: Company } => {
  const b = new Bench().rich(), t = b.town, rival = b.world.towns[1];
  b.world.players[1].goods.grain = 1e6; t.people = 40; t.age = 1; t.walls = Array(8).fill(300); t.worksites = [];
  if (o.well) bury(t, 'well');
  let guard!: Company;
  for (let i = 0; i < (o.defenders ?? 1); i++) guard = put(addCompany(b.world, b.ctx, t, 'spears', false, 0), t.x + i * 8 - 8, t.z);
  for (let i = 0; i < 3; i++) put(addCompany(b.world, b.ctx, rival, 'spears', false, 0), t.x - 20 + i * 20, t.z + 95);
  return { b, guard };
};

test('a town ringed by a stronger enemy is cut off and starves, but not one on a buried well', () => {
  const people = (o: Parameters<typeof ringed>[0]): number => { const { b } = ringed(o); b.run(900); return b.town.people; };
  expect(people({})).toBeLessThan(28);
  expect(people({ well: true })).toBeGreaterThanOrEqual(40);
  // With as many defenders outside as attackers, the way in stays open.
  expect(people({ defenders: 3 })).toBeGreaterThanOrEqual(40);
});

test('soldiers in a town that is cut off eat what they carry, and relief feeds them again', () => {
  const { b, guard } = ringed();
  b.run(900);
  expect(guard.bread).toBeLessThan(BALANCE.bread.carried - 40);
  expect(b.seen.filter(e => e.type === 'cut-off')).toHaveLength(1);
  b.world.companies = b.world.companies.filter(c => c.owner === 0);
  b.run(200);
  expect(guard.bread).toBe(BALANCE.bread.carried);
  const left = b.town.people; b.run(300);
  expect(b.town.people).toBeGreaterThanOrEqual(left);
});

test('besiegers who step out for a moment do not relieve the town, and leaving does', () => {
  const { b } = ringed(), foes = b.world.companies.filter(c => c.owner === 1);
  b.run(400); expect(b.town.cutOff).toBe(true);
  for (let i = 0; i < 6; i++) { for (const c of foes) c.z += 200; b.run(10); for (const c of foes) c.z -= 200; b.run(30); }
  expect(b.town.cutOff).toBe(true);
  expect(b.seen.filter(e => e.type === 'cut-off')).toHaveLength(1);
  b.world.companies = b.world.companies.filter(c => c.owner === 0); b.run(120);
  expect(b.town.cutOff).toBe(false);
});

test('soldiers at home in their own town ring no neighbour', () => {
  const { b } = ringed();
  addTown(b.world, 1, b.town.x, b.town.z + 125, false, 10); b.run(700);
  expect(b.town.cutOff).toBeFalsy();
});

test('an army abroad gets its bread from a town that is not cut off', () => {
  const b = new Bench().rich(), near = b.town, x = 256, z = 256; b.world.towns[1].people = 0;
  addTown(b.world, 0, near.x > 256 ? 60 : 450, near.z, false, 5); near.ringed = 300; near.cutOff = true;
  const c = put(addCompany(b.world, b.ctx, near, 'spears', false, 0), x, z); c.bread = 60; b.run(25);
  const cart = b.world.carts.find(k => k.toId === c.id);
  expect(cart).toBeDefined();
  expect(dist(cart!.line[0], cart!.line[1], near.x, near.z)).toBeGreaterThan(100);
});

test('no camp can be pitched inside the ring, and a freed or captured town is no longer cut off', () => {
  const { b } = ringed(); b.run(400);
  expect(b.run(1, { type: 'build-depot', player: 0, x: b.town.x, z: b.town.z + 45 })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
  b.town.free = true; b.run(2); expect(b.town.cutOff).toBe(false);
});
