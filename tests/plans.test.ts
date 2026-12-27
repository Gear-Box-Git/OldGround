/** Planned work and orders that wait behind others. */
import { expect, test } from 'vitest';
import { loadMatch, Match, quickMatch, saveMatch } from '../src/app/match.ts';
import { checkCommand, hashWorld, validateCommand, type Command, type CommandBody } from '../src/sim/index.ts';
import { BUILDINGS } from '../src/sim/data/buildings.ts';
import { addCompany, addRoad, addTown } from '../src/sim/spawn.ts';
import { MOST_PLANS, outlook } from '../src/sim/systems/plans.ts';
import type { BuildingKind, Goods, Work } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const plan = (work: Work): Command => ({ type: 'plan', player: 0, work, now: false });
const house = (b: Bench, plot: number, kind: BuildingKind = 'house'): Work => ({ type: 'build', townId: b.town.id, plot, kind });
const spears = (b: Bench): Work => ({ type: 'muster', townId: b.town.id, kind: 'spears', standing: false });
const store = (b: Bench, g: Partial<Goods>): void => { Object.assign(b.world.players[0].goods, { grain: 500, timber: 0, clay: 0, metal: 0 }, g); };
/** Nobody works, so the store holds only what the test puts there. */
const idle = (b: Bench): Bench => { for (const s of b.town.worksites) s.maxWorkers = 0; b.run(10); return b; };
const plans = (b: Bench) => b.world.players[0].plans;
const why = (b: Bench): (string | null)[] => outlook(b.world, 0, b.ctx).map(o => o.why);

test('a plan costs nothing until it starts, and starts by itself', () => {
  const b = idle(new Bench()); store(b, { timber: 39 });
  b.run(20, plan(house(b, 0)));
  expect(b.town.plots[0]).toBeNull(); expect(b.world.players[0].goods.timber).toBe(39); expect(why(b)).toEqual(['Needs 1 more timber']);
  b.world.players[0].goods.timber = 41; b.run(6);
  expect(b.town.plots[0]?.kind).toBe('house'); expect(b.world.players[0].goods.timber).toBe(1); expect(plans(b)).toEqual([]);
});

test('earlier plans get the goods first, and later ones live on what is left over', () => {
  const b = idle(new Bench()); store(b, { timber: 60, clay: 40 });
  // The barracks saves up timber. The house would eat it, the well needs only clay.
  b.run(10, plan(house(b, 0, 'barracks')), plan(house(b, 1)), plan(house(b, 2, 'well')));
  expect(b.town.plots.slice(0, 3).map(p => p?.kind)).toEqual([undefined, undefined, 'well']);
  expect(why(b)).toEqual(['Needs 10 more timber', 'Needs 50 more timber, with what stands above it']);
  b.run(10, { type: 'plan-first', player: 0, planId: plans(b)[1].id });
  expect(b.town.plots[1]?.kind).toBe('house'); expect(plans(b)).toHaveLength(1);
  b.run(10, { type: 'unplan', player: 0, planId: plans(b)[0].id });
  expect(plans(b)).toEqual([]);
});

test('a barracks and its first companies can be planned together', () => {
  const b = idle(new Bench().build('house')); store(b, { timber: 70 });
  expect(checkCommand(b.world, plan(spears(b)), b.ctx)).toBe('Needs a barracks');
  b.town.people = 24;
  b.run(6, plan(house(b, 1, 'barracks'))); b.run(6, plan(spears(b)), plan(spears(b)));
  expect(why(b)).toEqual(['Needs a barracks', 'Waits for the company above it']);
  b.world.players[0].goods.timber = 60;
  b.run(BUILDINGS.barracks.time * 10 + 10);
  expect(b.world.companies.filter(c => c.owner === 0)).toHaveLength(1); expect(plans(b)).toHaveLength(1);
});

test('the list takes only what waiting can bring about', () => {
  const b = new Bench(), no = (w: Work): string | null => checkCommand(b.world, plan(w), b.ctx);
  b.run(1, plan(house(b, 3, 'barracks')));
  store(b, {});
  expect(no(house(b, 3))).toMatch(/planned there|taken/); expect(no(house(b, 99))).toBe('There is no such plot'); expect(no(house(b, 4, 'stable'))).toBe('Orumai must reach the Bronze Age first');
  expect(no({ ...house(b, 4), townId: b.world.towns[1].id } as Work)).toBe('That is not your town');
  expect(no({ type: 'found-town', fromId: b.town.id, x: b.town.x + 5, z: b.town.z })).toBe('Too close to another town');
  for (let i = 0; i < 40; i++) b.run(1, plan(spears(b)));
  expect(plans(b)).toHaveLength(MOST_PLANS);
});

test('a lane can be planned behind the one being laid, but not past the widest road', () => {
  const b = idle(new Bench()), t = addTown(b.world, 0, b.town.x + 125, b.town.z, false, 8); addRoad(b.world, b.ctx, t, b.town);
  const lane: Work = { type: 'add-lane', roadId: b.world.roads[0].id };
  b.rich().run(6, plan(lane), plan(lane), plan(lane));
  expect(b.world.roads[0].laneProgress).toBeGreaterThanOrEqual(0); expect(why(b)[0]).toBe('A lane is being laid already');
  expect(checkCommand(b.world, plan(lane), b.ctx)).toBe('This road is as wide as it can be');
  b.run(1300); expect(b.world.roads[0].lanes).toBe(4); expect(plans(b)).toEqual([]);
});

test('a planned town is founded once it can be paid for', () => {
  const b = idle(new Bench()); store(b, {}); b.town.people = 20;
  let work: Work | null = null;
  for (let a = 0; a < 80 && !work; a++) { const w: Work = { type: 'found-town', fromId: b.town.id, x: Math.round(b.town.x + Math.sin(a) * (112 + a / 2)), z: Math.round(b.town.z + Math.cos(a) * (112 + a / 2)) }; if (!checkCommand(b.world, plan(w), b.ctx)) work = w; }
  b.run(6, plan(work!)); expect(b.world.towns).toHaveLength(2);
  expect(checkCommand(b.world, plan(work!), b.ctx)).toBe('Too close to a town you have planned');
  b.rich().run(6); expect(b.world.towns).toHaveLength(3);
});

test('plans go with the town, move over for other buildings, and wait while a computer fills in', () => {
  const b = idle(new Bench()); store(b, {});
  b.run(1, plan(house(b, 0)), plan(house(b, 1)));
  b.town.plots[0] = { kind: 'well', progress: 1, health: 100 }; b.run(6);
  expect(plans(b).map(p => p.work.type === 'build' && p.work.plot)).toEqual([2, 1]);
  b.world.players[0].controller = 'computer'; b.rich().run(20); expect(plans(b)).toHaveLength(2);
  b.world.players[0].controller = 'human'; store(b, {}); b.town.owner = 1; b.run(6); expect(plans(b)).toEqual([]);
});

test('a saved match keeps its plans and orders, and plays on the same', () => {
  const a = new Match(quickMatch(5)), t = a.world.towns[0], say = (body: CommandBody): void => a.turns.submit(0, body);
  for (const [i, kind] of (['kiln', 'granary', 'barracks', 'well', 'house', 'market'] as const).entries()) say({ type: 'plan', now: false, work: { type: 'build', townId: t.id, plot: i, kind } });
  for (let i = 0; i < 3; i++) a.tick();
  say({ type: 'plan', now: false, work: { type: 'muster', townId: t.id, kind: 'spears', standing: false } });
  for (let i = 0; i < 40; i++) a.tick();
  expect(a.world.players[0].plans.length).toBeGreaterThan(2);
  const c = loadMatch(saveMatch(a));
  for (let i = 0; i < 3000; i++) { a.tick(); c.tick(); }
  expect(hashWorld(c.world)).toBe(hashWorld(a.world)); expect(a.world.players[0].plans).toEqual([]);
});

test('nothing strange gets into the world inside a plan', () => {
  const work = { type: 'build', townId: 1, plot: 0, kind: 'house' };
  expect(validateCommand({ type: 'plan', player: 0, now: false, work: { ...work, evil: [1], player: 3 } })).toEqual({ type: 'plan', player: 0, work, now: false });
  for (const bad of [null, 7, 'build', {}, { ...work, kind: 'palace' }, { type: 'resign' }, { type: 'plan', work }, [work]]) expect(validateCommand({ type: 'plan', player: 0, now: false, work: bad })).toBeNull();
});

test('orders wait their turn, the last can be taken back, and none waits behind one that never ends', () => {
  const b = new Bench(), c = addCompany(b.world, b.ctx, b.town, 'spears', false, 0), ids = { player: 0, companyIds: [c.id] }, { x, z } = c;
  const go = (dx: number, queue: boolean): Command => ({ type: 'move', ...ids, x: x + dx, z: z + 30, fx: 0, fz: 1, queue });
  b.run(1, go(20, false), go(-20, true), { type: 'send-home', ...ids, queue: true });
  expect([c.order, ...c.queue].map(o => o.type)).toEqual(['move', 'move', 'home']);
  b.run(1, go(0, true)); expect([c.order, ...c.queue].map(o => o.type)).toEqual(['move', 'move', 'move']);
  b.run(1, { type: 'drop-order', ...ids }); expect(c.queue).toHaveLength(1);
  b.run(1, { type: 'drop-order', ...ids }); expect(checkCommand(b.world, { type: 'drop-order', ...ids }, b.ctx)).toBe('They have no order waiting');
  b.run(1, { type: 'guard', ...ids, targetId: b.town.id, queue: false }, go(10, true)); expect(c.order.type).toBe('move'); expect(c.queue).toEqual([]);
  b.run(1, { type: 'send-home', ...ids, queue: true });
  const people = b.town.people; b.run(400);
  expect(b.world.companies).not.toContain(c); expect(b.town.people).toBeGreaterThan(people);
});

test('a plan that waiting cannot help holds nothing up', () => {
  const b = idle(new Bench().build('house', 'house', 'barracks')); store(b, {}); b.town.people = 40;
  b.run(6, plan(spears(b)), plan(house(b, 5)));
  b.town.plots[2] = null; store(b, { timber: 45 }); b.run(6);
  expect(b.town.plots[5]?.kind).toBe('house'); expect(why(b)).toEqual(['Needs a barracks']);
  // It starts after all once there is a barracks again.
  b.build('barracks'); store(b, { timber: 30 }); b.run(6);
  expect(plans(b)).toEqual([]); expect(b.world.companies).toHaveLength(1);
});

test('two quick clicks give one now and one planned', () => {
  const b = idle(new Bench()); store(b, { timber: 45 });
  b.run(1, { ...plan(house(b, 0)), now: true } as Command, { ...plan(house(b, 1)), now: true } as Command);
  expect(b.town.plots[0]?.kind).toBe('house'); expect(plans(b)).toHaveLength(1);
});

test('the same road is never planned twice, nor laid again after it was built', () => {
  const b = idle(new Bench()), t = addTown(b.world, 0, b.town.x + 125, b.town.z, false, 8), road: Work = { type: 'build-road', fromId: t.id, toId: b.town.id };
  store(b, {}); b.run(1, plan(road)); expect(checkCommand(b.world, plan(road), b.ctx)).toBe('That road is planned already');
  b.rich().run(1, { ...plan(road), now: true } as Command); b.run(20);
  expect(b.world.roads).toHaveLength(1); expect(plans(b)).toEqual([]);
});

test('an attack that waited for a town we have taken since is passed over', () => {
  const b = new Bench(), c = addCompany(b.world, b.ctx, b.town, 'spears', false, 0), foe = addTown(b.world, 1, b.town.x + 125, b.town.z, false, 8), ids = { player: 0, companyIds: [c.id] };
  b.run(1, { type: 'move', ...ids, x: c.x + 20, z: c.z + 30, fx: 1, fz: 0, queue: false }, { type: 'attack', ...ids, targetId: foe.id, queue: true }, { type: 'send-home', ...ids, queue: true });
  foe.owner = 0; b.run(400);
  expect(b.world.companies.find(o => o.id === c.id)?.order.type ?? 'home').toBe('home');
});
