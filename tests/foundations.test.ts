/** The shared pieces that every area of stage 2 stands on. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Match, quickMatch } from '../src/app/match.ts';
import { hashWorld, loadWorld, saveWorld, step, makeContext } from '../src/sim/index.ts';
import { BUILDINGS } from '../src/sim/data/buildings.ts';
import { STATS, type Effects, type Stat } from '../src/sim/data/effects.ts';
import { FORKS, IDEAS, type IdeaKind } from '../src/sim/data/ideas.ts';
import { LANDMARKS, type LandmarkKind } from '../src/sim/data/landmarks.ts';
import { PEOPLES } from '../src/sim/data/peoples.ts';
import { RARES_DATA } from '../src/sim/data/rares.ts';
import { FORMS, unitAt, unitOf, UNITS } from '../src/sim/data/units.ts';
import { isSoon } from '../src/sim/data/soon.ts';
import { boost } from '../src/sim/effects.ts';
import { moundFoot, plotPosition, stepsOf } from '../src/sim/geometry.ts';
import { musterCost } from '../src/sim/systems/combat.ts';
import { buildCost, foundCost } from '../src/sim/systems/towns.ts';
import { UNIT_KINDS, type Age } from '../src/sim/types.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { Bench } from './helpers.ts';

/** Promised by an idea, a landmark or a rare good, and waiting for the area that builds the thing it changes. Take a line away when the stat is read. */
const WAITING: readonly Stat[] = ['air-range', 'dig', 'listen', 'roots-time'];

const code = (dir: string): string => readdirSync(dir, { withFileTypes: true }).map(f => (f.isDirectory() ? code(`${dir}/${f.name}`) : readFileSync(`${dir}/${f.name}`, 'utf8'))).join('\n');

test('every promise that an idea, a landmark or a people makes is kept by some rule', () => {
  const text = code('src/sim');
  // `work-${good}` names four at once.
  const read = (s: Stat): boolean => new RegExp(`boosts?\\([^;\n]*'${s}'`).test(text) || (s.startsWith('work-') && /`work-\$\{/.test(text));
  const all = Object.keys(STATS) as Stat[];
  expect(all.filter(s => !read(s) && !WAITING.includes(s))).toEqual([]);
  expect(WAITING.filter(read), 'no longer waiting').toEqual([]);
});

test('nothing is offered in the game before the rule it changes is there', () => {
  for (const [name, d] of [...Object.entries(IDEAS), ...Object.entries(LANDMARKS)]) if (Object.keys(d.effects).some(s => WAITING.includes(s as Stat))) expect(isSoon(d), name).toBe(true);
});

test('every idea has one place in the forks, and each landmark age has three', () => {
  expect(Object.values(FORKS).flat(2).sort()).toEqual((Object.keys(IDEAS) as IdeaKind[]).sort());
  for (let age = 0; age < 7; age++) expect(Object.values(LANDMARKS).filter(l => l.age === age)).toHaveLength(3);
  // Amber and horses open something instead of changing a number (area L2).
  const sources: [string, Effects][] = [...Object.entries(IDEAS), ...Object.entries(LANDMARKS), ...Object.entries(RARES_DATA).filter(([, d]) => Object.keys(d.effects).length)].map(([k, d]) => [k, d.effects]);
  for (const [name, effects] of sources) { expect(Object.keys(effects).length, name).toBeGreaterThan(0); for (const by of Object.values(effects)) { expect(by, name).toBeGreaterThan(0); expect(by, name).not.toBe(1); } }
});

test('boosts multiply, and an unfinished landmark does nothing', () => {
  const b = new Bench(), w = b.world, was = foundCost(w, 0).timber!;
  expect(boost(w, 0, 'found-cost')).toBe(PEOPLES[w.players[0].people].effects['found-cost'] ?? 1);
  w.players[0].ideas.push('light-packs', 'shared-tools', 'quartermasters');
  expect(foundCost(w, 0).timber).toBeLessThan(was);
  expect(foundCost(w, 1).timber).toBe(was);
  expect(buildCost(w, 0, 'granary').timber).toBe(Math.round(BUILDINGS.granary.cost.timber! * 0.8));
  expect(musterCost(w, 0, 'spears', 0).timber).toBe(Math.round(UNITS.spears.cost.timber! * 0.8));

  const kind = (Object.keys(LANDMARKS) as LandmarkKind[]).find(k => 'growth' in LANDMARKS[k].effects)!, by = LANDMARKS[kind].effects.growth!;
  w.landmarks.push({ id: w.nextId++, kind, owner: 0, townId: b.town.id, x: 0, z: 0, progress: 0.5, health: 1 });
  expect(boost(w, 0, 'growth')).toBe(1);
  w.landmarks[0].progress = 1;
  expect(boost(w, 0, 'growth')).toBeCloseTo(by);
});

test('a company is what its gear makes it, and every age has a form', () => {
  for (const kind of UNIT_KINDS) {
    for (const f of FORMS[kind]) expect(f.since, `${kind} ${f.name}`).toBeGreaterThan(UNITS[kind].age);
    expect(unitAt(kind, UNITS[kind].age)).toBe(UNITS[kind]);
  }
  expect(unitAt('spears', 4).name).toBe('Rifles');
  // What a later form leaves out it keeps from the one before.
  expect(unitAt('riders', 6).engine).toBe(true);
  const b = new Bench(3, { maxAge: 6 }).rich().build('barracks');
  b.town.people = 60; b.town.age = 4;
  b.run(1, { type: 'muster', player: 0, townId: b.town.id, kind: 'spears', standing: false });
  const c = b.world.companies[0];
  expect(unitOf(c).name).toBe('Rifles');
  b.town.age = 6; b.run(5);
  expect(unitOf(c).name, 'old soldiers keep old rifles until someone refits them').toBe('Rifles');
});

/** Puts a company somewhere, fed and ready to fight. */
const place = (b: Bench, owner: number, kind: 'spears' | 'siege', gear: Age, x: number, z: number) => {
  const c = addCompany(b.world, b.ctx, b.world.towns[owner], kind, false, 0);
  return Object.assign(c, { gear, x, z, state: 'ready', timer: 0, path: [], bread: 1e6 });
};

test('guns of every age come up to a shut wall and break it', () => {
  for (const gear of [2, 3, 4, 6] as const) {
    const b = new Bench(5, { maxAge: 6 }), t = b.world.towns[1];
    t.age = 3; t.walls = t.walls.length ? t.walls : Array(8).fill(550); t.walls.fill(550);
    const crews = [-6, 0, 6].map(dx => place(b, 0, 'siege', gear, t.x + dx, t.z + 60));
    b.run(600, { type: 'attack', player: 0, companyIds: crews.map(c => c.id), targetId: t.id, queue: false });
    expect(Math.min(...t.walls), `gear ${gear}`).toBeLessThan(550);
  }
});

test('at forty companies a planned one holds nothing up', () => {
  const b = new Bench(4).build('barracks'), w = b.world;
  b.town.people = 80;
  for (let i = 0; i < 40; i++) place(b, 0, 'spears', 0, b.town.x, b.town.z + 40);
  Object.assign(w.players[0].goods, { grain: 0, timber: BUILDINGS.house.cost.timber!, clay: 0, metal: 0 });
  b.run(1, { type: 'plan', player: 0, now: false, work: { type: 'muster', townId: b.town.id, kind: 'spears', standing: false } });
  b.run(1, { type: 'plan', player: 0, now: false, work: { type: 'build', townId: b.town.id, plot: 3, kind: 'house' } });
  b.run(20);
  expect(b.town.plots[3]?.kind).toBe('house');
});

test('what has no rules yet cannot be ordered, and says so', () => {
  const b = new Bench(3, { maxAge: 6 }).rich().build('workshop');
  b.town.age = 6; b.town.people = 100;
  const no = (c: Parameters<Bench['run']>[1]): void => { expect(b.run(1, c)).toContainEqual(expect.objectContaining({ type: 'rejected' })); };
  no({ type: 'muster', player: 0, townId: b.town.id, kind: 'miners', standing: false });
  no({ type: 'build', player: 0, townId: b.town.id, plot: 5, kind: 'factory' });
  no({ type: 'move-town', player: 0, townId: b.town.id, x: 100, z: 100 });
});

test('a town on wagons raises no mound, and rafts lie off the shore', () => {
  const b = new Bench(), t = b.town;
  t.layers.push({ age: 0, buried: [] }, { age: 1, buried: [] });
  expect(stepsOf(t)).toBe(2);
  t.wagons = true;
  expect(moundFoot(stepsOf(t))).toBe(moundFoot(0));
  const n = t.plots.length;
  t.plots.push(null); t.rafts = [{ x: 200, z: 210 }];
  expect(plotPosition(t, n)).toMatchObject({ x: 200, z: 210 });
});

test('computers play on through all seven ages, and a save carries every one', () => {
  const config = quickMatch(11, { maxAge: 6, players: (['oru', 'keth', 'tamsi', 'veyle'] as const).map((people, team) => ({ name: people, people, team, controller: 'computer' as const, difficulty: 'fair' as const })) });
  const match = new Match(config), w = match.world;
  for (let age = 1; age < 7; age++) {
    // Nobody waits an hour here: each age arrives after two minutes, with goods to spend.
    for (let i = 0; i < 1200; i++) match.tick();
    for (const t of w.towns) if (!t.turning) t.age = age as Age;
    for (const p of w.players) for (const g of ['grain', 'timber', 'clay', 'metal'] as const) p.goods[g] += 800;
  }
  expect(w.companies.some(c => c.gear >= 3)).toBe(true);
  const again = loadWorld(saveWorld(w)), a = makeContext(), c = makeContext();
  for (let i = 0; i < 50; i++) { step(w, [], a); step(again, [], c); }
  expect(hashWorld(again)).toBe(hashWorld(w));
}, 60_000);
