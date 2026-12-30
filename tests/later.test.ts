/** What ages four to seven change: the bell, pay, guns, rails, factories, aircraft, radar and new gear for old companies. */
import { expect, test } from 'vitest';
import { BATTLE } from '../src/sim/data/battle.ts';
import { LATER } from '../src/sim/data/later.ts';
import { flies, unitAt, unitOf } from '../src/sim/data/units.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { cellOf } from '../src/sim/geometry.ts';
import { addCompany, addRoad, addTown, fullWalls } from '../src/sim/spawn.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step, type Company, type UnitKind } from '../src/sim/index.ts';
import { aloft } from '../src/sim/systems/air.ts';
import { roadCapacity } from '../src/sim/systems/roads.ts';
import { refitOffer } from '../src/sim/systems/refit.ts';
import { homesIn } from '../src/sim/town.ts';
import type { Age } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

function at(age: Age, seed = 5): Bench {
  const b = new Bench(seed, { maxAge: 6 }).rich().rich(1);
  for (const t of b.world.towns) { t.age = age; t.walls = fullWalls(age); t.people = 60; for (let i = 0; i < 3; i++) t.layers.push({ age: i as Age, buried: (['granary', 'well', 'kiln'] as const).map(kind => ({ kind, broken: false, studied: false })) }); }
  return b;
}
function place(b: Bench, owner: number, kind: UnitKind, gear: Age, x: number, z: number): Company {
  const c = addCompany(b.world, b.ctx, b.world.towns.find(t => t.owner === owner)!, kind, false, 0);
  return Object.assign(c, { gear, x, z, state: 'ready', timer: 0, path: [], bread: 1e6 } satisfies Partial<Company>);
}
const no = (b: Bench, c: Parameters<Bench['run']>[1], why: RegExp): void => { expect(b.run(1, c).find(e => e.type === 'rejected')).toMatchObject({ reason: expect.stringMatching(why) }); };

test('the bell empties the fields, mans the wall, and falls silent when nobody is near', () => {
  const b = at(3), t = b.town;
  b.run(20);
  expect(t.worksites.some(s => s.workers > 0)).toBe(true);
  expect(b.run(1, { type: 'ring-bell', player: 0, townId: t.id })).toContainEqual({ type: 'bell', townId: t.id, ringing: true });
  b.run(20);
  expect(t.worksites.every(s => s.workers === 0)).toBe(true);
  const foe = place(b, 1, 'spears', 3, t.x, t.z + 60);
  b.run(300);
  expect(t.sheltering).toBe(true);
  b.world.companies = b.world.companies.filter(c => c !== foe);
  b.run(LATER.bell.calm * 10 + 1);
  expect(t.sheltering).toBe(false);
  const early = at(2);
  no(early, { type: 'ring-bell', player: 0, townId: early.town.id }, /Bell Age/);
});

test('the bell cannot hold a square for ever', () => {
  const b = at(3), t = b.town, ring = { type: 'ring-bell', player: 0, townId: t.id } as const;
  // Four companies are too few against 100 people while the bell rings, and enough when it does not.
  t.people = 100; t.walls = t.walls.map(() => 0);
  const foes = [-6, -2, 2, 6].map(dx => place(b, 1, 'spears', 3, t.x + dx, t.z + 4)), men = foes.reduce((n, f) => n + f.men, 0);
  expect(men).toBeGreaterThan((100 / BATTLE.siege.townsfolk) * BATTLE.siege.odds); expect(men).toBeLessThan((100 / LATER.bell.townsfolk) * BATTLE.siege.odds);
  b.run(1, ring, { type: 'attack', player: 1, companyIds: foes.map(f => f.id), targetId: t.id, queue: false });
  b.run(LATER.bell.holds * 10 - 20);
  expect(t).toMatchObject({ sheltering: true, storm: null });
  b.run(30);
  expect(t.sheltering).toBe(false); no(b, ring, /Drive the enemy out/);
  b.run(BATTLE.siege.storm * 10);
  expect(t.owner).toBe(1); expect(t.held).toBeUndefined();
  // Once the square is free the bell can ring again.
  const c = at(3), foe = place(c, 1, 'spears', 3, c.town.x, c.town.z + 4);
  c.town.walls = c.town.walls.map(() => 0); c.town.held = LATER.bell.holds * 10; c.town.people = 200; foe.order = { type: 'attack', targetId: c.town.id };
  no(c, { ...ring, townId: c.town.id }, /Drive the enemy out/);
  c.world.companies = []; c.run(1);
  expect(c.run(1, { ...ring, townId: c.town.id })).toContainEqual({ type: 'bell', townId: c.town.id, ringing: true });
});

test('more stones fly from a wall while the bell rings', () => {
  const hurt = (ring: boolean): number => {
    const b = at(3), t = b.town, foes = [-9, 0, 9].map(dx => place(b, 1, 'spears', 3, t.x + dx, t.z + 38));
    t.people = 80;
    b.run(60, { type: 'attack', player: 1, companyIds: foes.map(f => f.id), targetId: t.id, queue: false }, ...(ring ? [{ type: 'ring-bell', player: 0, townId: t.id } as const] : []));
    return foes.reduce((n, f) => n + f.maxMen - f.men + f.wound, 0);
  };
  expect(hurt(true)).toBeGreaterThan(hurt(false) * 1.7);
});

test('standing troops cost more, need no homes, draw pay, and leave without it', () => {
  const b = at(3).build('barracks'), t = b.town, w = b.world;
  no(at(2).build('barracks'), { type: 'muster', player: 0, townId: 15, kind: 'spears', standing: true }, /./);
  b.run(1, { type: 'muster', player: 0, townId: t.id, kind: 'spears', standing: true });
  const c = w.companies[0];
  expect(c).toMatchObject({ standing: true, rank: LATER.standing.rank });
  b.run(150);
  const before = w.players[0].goods.metal; w.towns[0].worksites.forEach(s => { if (s.good === 'metal') s.maxWorkers = 0; }); b.run(600);
  expect(before - w.players[0].goods.metal).toBeGreaterThan(LATER.standing.pay.metal * 0.8);
  for (const s of t.worksites) s.maxWorkers = 0;
  Object.assign(w.players[0].goods, { metal: 0 });
  b.run(100);
  expect(b.seen.filter(e => e.type === 'unpaid')).toHaveLength(1);
  b.run(LATER.standing.patience * 10 + 200);
  expect(w.companies).toHaveLength(0);
});

test('cannons break a wall from beyond the reach of stones, and rams cannot', () => {
  for (const gear of [2, 3] as const) {
    const b = at(3), t = b.world.towns[1], g = place(b, 0, 'siege', gear, t.x, t.z + 85);
    t.layers = []; // Buried kilns would mend the wall meanwhile.
    b.run(500, { type: 'attack', player: 0, companyIds: [g.id], targetId: t.id, queue: false });
    expect(Math.min(...t.walls)).toBeLessThan(1300);
    if (gear === 3) { expect(dist(g.x, g.z, t.x, t.z)).toBeGreaterThan(60); expect(g.men).toBe(12); } else expect(dist(g.x, g.z, t.x, t.z)).toBeLessThan(45);
  }
});

test('heavy guns crack a mound from the top, and it settles when they stop', () => {
  const b = at(4), t = b.world.towns[1], guns = [-14, 0, 14].map(dx => place(b, 0, 'siege', 4, t.x + dx, t.z + 100)), ids = guns.map(g => g.id);
  no(b, { type: 'crack', player: 0, companyIds: [place(b, 0, 'siege', 3, t.x, t.z + 120).id], townId: t.id, queue: false }, /heavy guns/);
  b.run(300, { type: 'crack', player: 0, companyIds: ids, townId: t.id, queue: false });
  expect(t.crack).toBeGreaterThan(0);
  expect(t.walls.every(h => h === t.walls[0])).toBe(true);
  b.run(700);
  expect(t.layers[2].buried.filter(x => x.broken).length).toBeGreaterThan(0);
  expect(t.layers[0].buried.some(x => x.broken)).toBe(false);
  expect(b.seen.some(e => e.type === 'gift-lost' && e.by === 0)).toBe(true);
  t.crack = 100; b.run(60, { type: 'halt', player: 0, companyIds: ids });
  expect(t.crack).toBeUndefined();
});

test('guns that have broken everything stop', () => {
  const b = at(4), t = b.world.towns[1], g = place(b, 0, 'siege', 4, t.x, t.z + 100);
  t.layers = [{ age: 0, buried: [{ kind: 'well', broken: false, studied: false }] }]; t.crack = LATER.crack.gift - 30;
  b.run(60, { type: 'crack', player: 0, companyIds: [g.id], townId: t.id, queue: false });
  expect(t.layers[0].buried[0].broken).toBe(true);
  expect(g.order.type).toBe('hold');
  no(b, { type: 'crack', player: 0, companyIds: [g.id], townId: t.id, queue: false }, /lost already/);
});

/** A second town with a road to the capital. */
function joined(age: Age): Bench {
  const b = at(age), t = b.town, w = b.world;
  for (const [dx, dz] of [[0, 130], [130, 0], [-130, 0], [0, -130]]) {
    if (t.x + dx < 50 || t.z + dz < 50) continue;
    const o = addTown(w, 0, t.x + dx, t.z + dz, false, 30);
    if (addRoad(w, b.ctx, o, t)) return b;
    w.towns = w.towns.filter(x => x !== o);
  }
  throw new Error('no road');
}
test('rails carry more than the widest road, and are laid while carts go on', () => {
  const b = joined(4), w = b.world, r = w.roads[0];
  r.lanes = 4; r.laneFreeAt = [0, 0, 0, 0];
  const wide = roadCapacity(w, r);
  b.run(1, { type: 'plan', player: 0, work: { type: 'lay-rails', roadId: r.id }, now: true });
  expect(r.rails).toBeGreaterThanOrEqual(0);
  no(b, { type: 'add-lane', player: 0, roadId: r.id }, /Rails are being laid/);
  b.run(LATER.rails.seconds * 10 + 5);
  expect(r).toMatchObject({ way: 'rail', lanes: 2 });
  expect(r.laneFreeAt).toHaveLength(2);
  expect(roadCapacity(w, r)).toBeGreaterThan(wide);
  const early = joined(3);
  no(early, { type: 'lay-rails', player: 0, roadId: early.world.roads[0].id }, /Engine Age/);
});

test('armies go faster on rails than on a road', () => {
  const walk = (rail: boolean): number => {
    const b = joined(4), r = b.world.roads[0], c = place(b, 0, 'spears', 4, r.line[0], r.line[1]);
    if (rail) r.way = 'rail';
    b.run(150, { type: 'move', player: 0, companyIds: [c.id], x: b.town.x, z: b.town.z, fx: 0, fz: 1, queue: false });
    return dist(c.x, c.z, r.line[0], r.line[1]);
  };
  expect(walk(true)).toBeGreaterThan(walk(false) * 1.25);
});

test('a factory makes everyone at work make a quarter more', () => {
  const made = (factory: boolean): number => { const b = at(4); if (factory) b.build('factory'); for (const t of b.world.towns) t.priority = 'building'; const was = b.world.players[0].goods.clay; b.run(300); return b.world.players[0].goods.clay - was; };
  expect(made(true) / made(false)).toBeCloseTo(1.25, 1);
});

function wing(b: Bench, age: Age = 5): Company {
  b.build('airfield');
  b.run(1, { type: 'muster', player: 0, townId: b.town.id, kind: 'planes', standing: false });
  const c = b.world.companies.find(flies)!;
  b.run(125);
  expect(c.gear).toBe(age); expect(c.state).toBe('ready');
  return c;
}
test('aircraft watch a place, come back for fuel and set out again', () => {
  const b = at(5), c = wing(b), t = b.town, x = t.x - 180, z = t.z + 120, w = b.world;
  expect(dist(c.x, c.z, t.x, t.z)).toBeLessThan(25);
  b.run(1, { type: 'move', player: 0, companyIds: [c.id], x, z, fx: 0, fz: 1, queue: false });
  let near = 0, landed = 0, was = false;
  for (let i = 0; i < 2000; i++) { b.run(1); if (dist(c.x, c.z, x, z) < 60) near++; if (was && !aloft(c)) landed++; was = aloft(c); }
  expect(near).toBeGreaterThan(500);
  expect(landed).toBeGreaterThanOrEqual(2);
  expect(c.order.type).toBe('move');
  expect(c.men).toBe(6);
  no(b, { type: 'move', player: 0, companyIds: [c.id], x: 20, z: w.map.size * 4 - 20, fx: 0, fz: 1, queue: false }, /too far/);
});

test('from the air no hill hides anything', () => {
  /** Places within a company's sight that it cannot see, at spots all over a hilly land. */
  const hidden = (up: boolean): number => {
    const b = new Bench(3, { maxAge: 6, map: 'broken-ridge' }).rich(), t = b.town, w = b.world; t.age = 5; t.people = 60;
    const c = up ? wing(b) : place(b, 0, 'spears', 5, t.x, t.z);
    let n = 0;
    for (let x = 100; x < 420; x += 80) for (let z = 100; z < 420; z += 80) {
      Object.assign(c, { x, z, state: up ? 'marching' : 'ready', bread: 40, path: [], order: up ? { type: 'move', x, z, fx: 0, fz: 1 } : { type: 'hold' } });
      b.run(6);
      for (let dx = -48; dx <= 48; dx += 4) for (let dz = -48; dz <= 48; dz += 4) if (dx * dx + dz * dz < 48 * 48 && w.players[0].sight[cellOf(w.map, c.x + dx, c.z + dz)] !== 2) n++;
    }
    return n;
  };
  expect(hidden(true)).toBe(0);
  expect(hidden(false)).toBeGreaterThan(20);
});

test('aircraft bomb soldiers who cannot answer, and fall to those who can', () => {
  const raid = (kind: UnitKind, gear: Age): { planes: number; foes: number } => {
    const b = at(5), c = wing(b), t = b.town, foe = place(b, 1, kind, gear, t.x - 130, t.z + 130);
    b.run(700, { type: 'attack', player: 0, companyIds: [c.id], targetId: foe.id, queue: false });
    return { planes: c.men, foes: foe.men };
  };
  const spears = raid('spears', 3), guns = raid('archers', 6);
  expect(spears.planes).toBe(6); expect(spears.foes).toBeLessThan(20);
  expect(guns.planes).toBeLessThan(6);
});

test('an airfield holds two companies, and without one they are lost', () => {
  const b = at(5), w = b.world; wing(b);
  b.town.people = 60;
  b.run(1, { type: 'muster', player: 0, townId: b.town.id, kind: 'planes', standing: false });
  no(b, { type: 'muster', player: 0, townId: b.town.id, kind: 'planes', standing: false }, /airfield holds/);
  b.run(130);
  b.town.plots = b.town.plots.map(p => (p?.kind === 'airfield' ? null : p)); b.run(2);
  expect(w.companies.filter(flies)).toHaveLength(0);
});

test('aircraft take no town, stop no work and stand in nobody’s way', () => {
  const b = at(5), c = wing(b), e = b.world.towns[1], w = b.world;
  e.walls = []; e.people = 5; b.town.x += 0;
  Object.assign(c, { x: e.x, z: e.z, state: 'marching', bread: 1e4 }); c.order = { type: 'attack', targetId: e.id };
  for (let i = 0; i < 200; i++) { Object.assign(c, { x: e.x, z: e.z, path: [] }); b.run(1); }
  expect(e.owner).toBe(1); expect(e.storm).toBeNull(); expect(e.ringed ?? 0).toBe(0);
  expect(w.companies).toContain(c);
});

test('radar leaves no blind spot near a town', () => {
  const holes = (age: Age): number => {
    const b = new Bench(3, { maxAge: 6, map: 'broken-ridge' }), t = b.town; t.age = age; b.run(6);
    let n = 0; for (let dx = -110; dx <= 110; dx += 4) for (let dz = -110; dz <= 110; dz += 4) if (dx * dx + dz * dz < 110 * 110 && t.x + dx > 0 && t.z + dz > 0 && b.world.players[0].sight[cellOf(b.world.map, t.x + dx, t.z + dz)] !== 2) n++;
    return n;
  };
  expect(holes(5)).toBeGreaterThan(0);
  expect(holes(6)).toBe(0);
});

test('a Bronze Age company ends the match in trucks, with its name and record', () => {
  const b = at(1), t = b.town, w = b.world, c = place(b, 0, 'spears', 1, t.x, t.z + 50);
  c.rank = 2; c.record = { fights: 5, felled: 50, since: 1 }; c.men = 11;
  const { name, id } = c;
  for (const age of [3, 4, 6] as const) {
    t.age = age; t.people = 60;
    const offer = refitOffer(w, c); expect(offer).toMatchObject({ better: true });
    const out = b.run(LATER.refit.seconds * 10 + 2, { type: 'refit', player: 0, companyIds: [id] });
    expect(out).toContainEqual({ type: 'refitted', companyId: id, gear: age });
    expect(unitOf(c)).toBe(unitAt('spears', age));
  }
  expect(unitOf(c).name).toBe('Motor infantry');
  expect(c).toMatchObject({ name, rank: 2, men: 20, record: { fights: 5, felled: 50, since: 1 }, state: 'ready' });
  no(b, { type: 'refit', player: 0, companyIds: [id] }, /nothing newer/);
  Object.assign(c, { x: w.towns[1].x, z: w.towns[1].z + 90, gear: 1 });
  no(b, { type: 'refit', player: 0, companyIds: [id] }, /one of your towns/);
});

test('a refit is paid for, and only as many as can be paid', () => {
  const b = at(4), t = b.town, cs = [-20, 0, 20].map(dx => place(b, 0, 'spears', 1, t.x + dx, t.z + 50));
  Object.assign(b.world.players[0].goods, { timber: 32, metal: 32 });
  b.run(1, { type: 'refit', player: 0, companyIds: cs.map(c => c.id) });
  expect(cs.filter(c => c.state === 'mustering')).toHaveLength(2);
});

test('a save in the middle of it all plays on the same', () => {
  const b = joined(5), c = wing(b), t = b.town, e = b.world.towns[1], w = b.world;
  const g = place(b, 0, 'siege', 5, e.x, e.z + 100), old = place(b, 0, 'spears', 1, t.x, t.z + 50);
  b.run(120, { type: 'move', player: 0, companyIds: [c.id], x: t.x - 150, z: t.z + 100, fx: 0, fz: 1, queue: false }, { type: 'crack', player: 0, companyIds: [g.id], townId: e.id, queue: false },
    { type: 'refit', player: 0, companyIds: [old.id] }, { type: 'lay-rails', player: 0, roadId: w.roads[0].id }, { type: 'ring-bell', player: 1, townId: e.id });
  const copy = loadWorld(saveWorld(w)), x = makeContext();
  for (let i = 0; i < 400; i++) { b.run(1); step(copy, [], x); }
  expect(hashWorld(copy)).toBe(hashWorld(w));
});

// Found in the first review of these rules.
test('tanks go in and take an open town', () => {
  const b = at(6), t = b.world.towns[1], tanks = [-14, 0, 14].map(dx => place(b, 0, 'riders', 6, t.x + dx, t.z + 90));
  t.walls = t.walls.map(() => 0); t.people = 4;
  b.run(900, { type: 'attack', player: 0, companyIds: tanks.map(c => c.id), targetId: t.id, queue: false });
  expect(t.owner).toBe(0);
});

test('standing troops who come home never fill a town past its houses', () => {
  const b = at(3).build('barracks'), t = b.town;
  t.people = 50;
  b.run(1, { type: 'muster', player: 0, townId: t.id, kind: 'spears', standing: true });
  t.people = 45;
  b.run(400, { type: 'send-home', player: 0, companyIds: [b.world.companies[0].id], queue: false });
  expect(b.world.companies).toHaveLength(0);
  expect(t.people).toBeLessThanOrEqual(homesIn(t));
});

test('nobody keeps an unpaid company by telling it to halt', () => {
  const b = at(3).build('barracks'), t = b.town, w = b.world;
  b.run(1, { type: 'muster', player: 0, townId: t.id, kind: 'spears', standing: true });
  const c = w.companies[0];
  b.run(200);
  for (const s of t.worksites) s.maxWorkers = 0;
  w.players[0].goods.metal = 0;
  for (let i = 0; i < 100 && w.companies.length; i++) b.run(10, { type: 'halt', player: 0, companyIds: [c.id] });
  expect(w.companies).toHaveLength(0);
});

test('a damaged airfield still takes its aircraft back, and none at all loses them', () => {
  const b = at(5).build('airfield');
  b.run(1, { type: 'muster', player: 0, townId: b.town.id, kind: 'planes', standing: false });
  const field = b.town.plots.find(p => p?.kind === 'airfield')!;
  field.progress = 0.4;
  b.run(5);
  expect(b.world.companies).toHaveLength(1);
  b.town.plots = b.town.plots.map(p => (p === field ? null : p));
  b.run(1);
  expect(b.world.companies).toHaveLength(0);
});

test('aircraft take waiting orders one by one, and drop those out of reach', () => {
  const b = at(5).build('airfield'), t = b.town;
  b.run(1, { type: 'muster', player: 0, townId: t.id, kind: 'planes', standing: false }); b.run(400);
  const c = b.world.companies[0], one = place(b, 1, 'spears', 5, t.x + 60, t.z + 60), two = place(b, 1, 'spears', 5, t.x + 90, t.z + 60);
  for (const [i, e] of [one, two].entries()) b.run(1, { type: 'attack', player: 0, companyIds: [c.id], targetId: e.id, queue: i > 0 });
  b.world.companies = b.world.companies.filter(e => e !== one);
  b.run(2);
  expect(c.order).toMatchObject({ type: 'attack', targetId: two.id });
  c.order = { type: 'move', x: t.x, z: t.z + 2000, fx: 0, fz: 1 };
  b.run(1);
  expect(c.order.type).toBe('hold');
});

test('refits wait for the Bell Age, and do not tell of an enemy nobody sees', () => {
  const early = at(2), old = place(early, 0, 'spears', 2, early.town.x, early.town.z + 40);
  old.men = 5;
  expect(refitOffer(early.world, old)).toMatch(/Bell Age/);
  const b = at(4), c = place(b, 0, 'spears', 2, b.town.x, b.town.z + 40), foe = place(b, 1, 'spears', 4, b.town.x, b.town.z + 90);
  b.world.players[0].sight.fill(2);
  expect(refitOffer(b.world, c)).toMatch(/enemy/);
  b.world.players[0].sight[cellOf(b.world.map, foe.x, foe.z)] = 1;
  expect(refitOffer(b.world, c)).toMatchObject({ better: true });
});
