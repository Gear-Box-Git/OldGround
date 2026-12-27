/** Battles and sieges: who beats whom, what breaks nerve, and how towns fall. */
import { expect, test } from 'vitest';
import { BATTLE } from '../src/sim/data/battle.ts';
import { heightAt, shapeMound } from '../src/sim/geometry.ts';
import { addCompany, addTown, fullWalls } from '../src/sim/spawn.ts';
import { giftLevel } from '../src/sim/town.ts';
import type { Company, UnitKind } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

/** A flat, open field far from the towns, with bread for everyone. */
class Field extends Bench {
  readonly x = 256; readonly z = 256;
  constructor(flat = true) {
    super(7);
    const m = this.world.map;
    if (flat) { m.height.fill(9); m.ground.fill(0); m.version++; }
    for (const p of this.world.players) p.goods.grain = 1e6;
  }
  /** Side 0 stands to the west and faces east, side 1 the other way round. */
  put(side: number, kind: UnitKind, x: number, z: number, faceX = side === 0 ? 1 : -1): Company {
    const c = addCompany(this.world, this.ctx, this.world.towns[side], kind, false, 0);
    return Object.assign(c, { x: this.x + x, z: this.z + z, fx: faceX, fz: 0 });
  }
  attack(c: Company, e: Company | { id: number }): void { c.order = { type: 'attack', targetId: e.id }; }
  beaten(c: Company): boolean { return c.state === 'broken' || c.men <= 0 || !this.world.companies.includes(c); }
  /** Fights until one side has nobody left who stands. Returns the winner and the seconds it took. */
  fight(a: Company[], b: Company[], most = 200): { winner: number; seconds: number } {
    for (let t = 0; t < most * 10; t++) {
      for (const c of this.world.companies) c.bread = 180;
      this.run(1);
      const x = a.every(c => this.beaten(c)), y = b.every(c => this.beaten(c));
      if (x || y) return { winner: x && y ? -1 : x ? 1 : 0, seconds: t / 10 };
    }
    return { winner: -1, seconds: most };
  }
}

/** One company of each kind, `gap` metres apart. The first attacks. */
function duel(first: UnitKind, second: UnitKind, gap = 60): { winner: number; seconds: number } {
  const f = new Field(), a = f.put(0, first, -gap / 2, 0), b = f.put(1, second, gap / 2, 0);
  f.run(6);
  f.attack(a, b);
  return f.fight([a], [b]);
}

test('spears beat riders, riders beat archers and archers beat spears, whoever attacks', () => {
  for (const [strong, weak] of [['spears', 'riders'], ['riders', 'archers'], ['archers', 'spears']] as const) {
    expect(duel(strong, weak).winner, `${strong} attack ${weak}`).toBe(0);
    expect(duel(weak, strong).winner, `${weak} attack ${strong}`).toBe(1);
  }
});

test('a front holds: equal lines face to face fight for half a minute', () => {
  const { seconds } = duel('spears', 'spears', 20);
  expect(seconds).toBeGreaterThan(22);
  expect(seconds).toBeLessThan(50);
});

test('an equal force that is flanked loses, and quickly', () => {
  const f = new Field(), a = [f.put(0, 'spears', -4, -6), f.put(0, 'spears', -4, 6), f.put(0, 'riders', 40, 0, -1)];
  const b = [f.put(1, 'spears', 4, -6), f.put(1, 'spears', 4, 6), f.put(1, 'riders', 14, 60)];
  f.attack(a[2], b[0]);
  const { winner, seconds } = f.fight(a, b.slice(0, 2));
  expect(winner).toBe(0);
  expect(seconds).toBeLessThan(20);
  expect(a.slice(0, 2).every(c => !f.beaten(c))).toBe(true);
});

test('a charge from behind hits harder than a walk, and a charge onto set spears hurts the riders', () => {
  const time = (charge: boolean): number => {
    const f = new Field(), a = f.put(0, 'riders', -30, 0), b = f.put(1, 'spears', 0, 0, 1);
    b.order = { type: 'move', x: f.x + 200, z: f.z, fx: 1, fz: 0 };
    f.attack(a, b); a.charging = charge;
    return f.fight([a], [b]).seconds;
  };
  expect(time(true)).toBeLessThan(time(false));
  const f = new Field(), r = f.put(0, 'riders', -30, 0), s = f.put(1, 'spears', 0, 0);
  f.attack(r, s); r.charging = true;
  expect(f.fight([r], [s]).winner).toBe(1);
});

test('a charge wears out, and standing companies charge the nearest enemy in sight', () => {
  const f = new Field(), a = f.put(0, 'riders', -20, 0), b = f.put(1, 'archers', 20, 0), c = f.put(0, 'spears', -100, 0);
  f.run(10);
  c.order = { type: 'move', x: f.x - 100, z: f.z + 230, fx: 0, fz: 1 };
  f.run(1, { type: 'charge', player: 0, companyIds: [a.id, c.id] });
  expect(a.order).toEqual({ type: 'attack', targetId: b.id });
  f.run(700);
  expect(c.charging).toBe(false);
  expect(c.nerve).toBeGreaterThan(40);
});

test('riflemen hold their ground where hand gunners step back', () => {
  const gives = (kind: 'spears' | 'archers'): number => {
    const f = new Field(), a = f.put(0, kind, 0, 0), b = f.put(1, 'spears', 25, 0);
    a.gear = 4; a.bread = b.bread = 1e6;
    f.attack(b, a); f.run(40);
    return -a.x;
  };
  const line = gives('spears'), guns = gives('archers');
  expect(guns - line).toBeGreaterThan(1.5);
});

test('archers stop at their reach, give ground to foot soldiers and hold a hill', () => {
  const f = new Field(), a = f.put(0, 'archers', -60, 0), b = f.put(1, 'spears', 20, 0);
  f.run(6);
  f.attack(a, b);
  f.run(140);
  expect(Math.abs(b.x - a.x)).toBeGreaterThan(38);
  expect(b.men).toBeLessThan(20);
  const x = a.x;
  f.attack(b, a); b.men = 20; b.nerve = 100;
  f.run(90);
  expect(a.x).toBeLessThan(x - 2);

  const h = new Field(), up = h.put(0, 'archers', 0, 0), low = h.put(1, 'spears', 50, 0);
  const m = h.world.map, w = m.size + 1;
  for (let z = 0; z < w; z++) for (let i = 0; i < w; i++) m.height[z * w + i] = Math.min(21, Math.max(9, 21 - (i * 4 - h.x) * 0.3));
  m.version++;
  h.run(6);
  expect(heightAt(m, up.x, up.z)).toBeGreaterThan(20);
  const men = low.men;
  h.run(60);
  expect(low.men, 'high ground gives longer reach').toBeLessThan(men);
  h.attack(low, up); h.run(60);
  expect(up.x).toBeCloseTo(h.x, 0);
});

test('a holding company meets an enemy who comes near, and one ordered away can leave', () => {
  const f = new Field(), a = f.put(0, 'spears', -7, 0), b = f.put(1, 'spears', 7, 0);
  f.run(40);
  expect(a.state).toBe('fighting');
  expect(Math.abs(a.x - b.x)).toBeLessThan(BATTLE.contact);
  f.run(1, { type: 'move', player: 0, companyIds: [a.id], x: f.x - 80, z: f.z, fx: -1, fz: 0, queue: false });
  f.run(150);
  expect(a.x).toBeLessThan(f.x - 40);
  expect(f.beaten(a)).toBe(false);
});

test('nobody marches through an enemy line', () => {
  const f = new Field(), a = f.put(0, 'spears', -20, 0), b = f.put(1, 'spears', 0, 0);
  a.order = { type: 'move', x: f.x + 80, z: f.z, fx: 1, fz: 0 };
  f.run(150);
  expect(a.x).toBeLessThan(b.x);
});

test('three companies on one do not stand in each other', () => {
  const f = new Field(), b = f.put(1, 'spears', 0, 0), a = [-1, 0, 1].map(i => f.put(0, 'spears', -20 - i, i * 2));
  for (const c of a) f.attack(c, b);
  f.run(80);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z)).toBeGreaterThan(5);
});

test('fighting makes veterans, and hitting them behind still breaks them', () => {
  const f = new Field(), a = f.put(0, 'archers', 0, 0);
  for (let i = 0; i < 4; i++) f.put(1, 'spears', 30 + i * 6, 0);
  f.run(400);
  expect(a.record.felled).toBeGreaterThanOrEqual(BATTLE.felled[1]);
  expect(a.rank).toBeGreaterThanOrEqual(1);
  expect(f.seen).toContainEqual(expect.objectContaining({ type: 'ranked', companyId: a.id }));
});

// ---------------------------------------------------------------- sieges

function siege(people = 30): { f: Field; t: Field['town'] } {
  const f = new Field(false), t = f.world.towns[1];
  t.age = 1; t.walls = fullWalls(1); t.people = people;
  return { f, t };
}
const camp = (f: Field, t: { x: number; z: number; id: number }, kind: UnitKind, count: number, dx: number): Company[] =>
  Array.from({ length: count }, (_, i) => { const c = f.put(0, kind, 0, 0); c.x = t.x + dx; c.z = t.z + (i - (count - 1) / 2) * 6; f.attack(c, t); return c; });
/** Seconds until something happens, feeding everyone. */
function until(f: Field, done: () => boolean, most = 400): number {
  for (let i = 0; i < most * 10; i++) { if (done()) return i / 10; for (const c of f.world.companies) c.bread = 180; f.run(1); }
  return Infinity;
}

test('rams open a wall far sooner than spears do, and people on the wall throw stones', () => {
  const time = (kind: UnitKind): number => { const { f, t } = siege(10); camp(f, t, kind, 1, t.x > 256 ? -36 : 36); return until(f, () => t.walls.some(h => h <= 0) || f.world.companies.length === 0 || f.world.companies.every(c => c.state === 'broken')) + (t.walls.some(h => h <= 0) ? 0 : 1000); };
  const rams = time('siege');
  expect(rams).toBeGreaterThan(20);
  expect(rams).toBeLessThan(70);
  expect(time('spears')).toBeGreaterThan(rams * 2);
});

test('attackers go round to the breach and storm the town through it', () => {
  const { f, t } = siege(20), dx = t.x > 256 ? -40 : 40;
  // The wall is down on the far side from the army.
  t.walls[dx < 0 ? 2 : 6] = 0;
  const army = camp(f, t, 'spears', 3, dx);
  let through = 0;
  const seconds = until(f, () => {
    for (const c of army) { const d = Math.hypot(c.x - t.x, c.z - t.z); if (d < 34 && d > 30 && (c.x - t.x) * dx > 0) through++; }
    return t.owner === 0;
  }, 120);
  expect(seconds).toBeLessThan(120);
  expect(through).toBe(0);
});

test('a town behind sound walls laughs at an army, and the same town in a Turning falls', () => {
  const run = (turning: boolean): number => {
    const { f, t } = siege(40), dx = t.x > 256 ? -48 : 48;
    if (turning) t.turning = { to: 2, bury: [], ticks: 400, ticksLeft: 400 };
    f.put(1, 'spears', 0, 0); Object.assign(f.world.companies[0], { x: t.x, z: t.z });
    camp(f, t, 'spears', 4, dx);
    return until(f, () => t.owner === 0, 40);
  };
  expect(run(true)).toBeLessThan(40);
  expect(run(false)).toBe(Infinity);
});

test('archers wait for the wall to fall out of reach of stones', () => {
  const { f, t } = siege(40), [a] = camp(f, t, 'archers', 1, t.x > 256 ? -60 : 60);
  until(f, () => false, 40);
  expect(a.men).toBe(20);
  expect(Math.hypot(a.x - t.x, a.z - t.z)).toBeLessThan(46);
});

test('nobody crosses weapons through a wall', () => {
  const { f, t } = siege(0), inside = f.put(1, 'spears', 0, 0), out = f.put(0, 'spears', 0, 0);
  Object.assign(inside, { x: t.x + 28, z: t.z }); Object.assign(out, { x: t.x + 35, z: t.z });
  f.run(20);
  expect(inside.men).toBe(20);
  expect(inside.state).not.toBe('fighting');
});

test('walls are mended for clay once the enemy has gone', () => {
  const b = new Bench().rich(), t = b.town;
  expect(b.run(1, { type: 'repair-walls', player: 0, townId: t.id })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
  t.age = 1; t.walls = fullWalls(1); t.walls[2] = 0; t.walls[3] = 100;
  const clay = b.world.players[0].goods.clay;
  b.run(1, { type: 'repair-walls', player: 0, townId: t.id });
  expect(clay - b.world.players[0].goods.clay).toBeGreaterThan(90);
  b.run(1100);
  expect(t.walls.every(h => h > 299.9)).toBe(true);
  expect(t.repairs).toBe(0);
});

/** Player 0 has just taken a town with one buried layer. */
function taken(): { b: Bench; t: Bench['town'] } {
  const b = new Bench().rich(), t = addTown(b.world, 1, 256, b.town.z > 256 ? 90 : 420, false, 20);
  b.town.layers = [{ age: 0, buried: [{ kind: 'granary', broken: false, studied: false }] }];
  t.layers = [{ age: 0, buried: (['well', 'kiln', 'market', 'shrine'] as const).map(kind => ({ kind, broken: false, studied: false })) }];
  const c = addCompany(b.world, b.ctx, b.town, 'spears', false, 0);
  Object.assign(c, { x: t.x, z: t.z, order: { type: 'attack', targetId: t.id } });
  for (let i = 0; i < 300 && t.owner === 1; i++) b.run(1);
  expect(t.owner).toBe(0); expect(t.captor).toBe(0);
  return { b, t };
}

test('a captured town can be kept, and is kept when nobody chooses', () => {
  const { b, t } = taken();
  b.run(BATTLE.capture.choose * 10 + 5);
  expect(t.captor).toBeNull();
  expect(giftLevel(t, 'well')).toBe(1);
  expect(b.seen).toContainEqual(expect.objectContaining({ type: 'capture-decided', choice: 'keep' }));
});

test('stripping a town sends three gifts home and leaves a ruin', () => {
  const { b, t } = taken();
  b.run(1, { type: 'capture-choice', player: 0, townId: t.id, choice: 'strip' });
  expect(b.world.towns).not.toContain(t);
  expect(b.world.ruins).toContainEqual(expect.objectContaining({ name: t.name, layers: [{ age: 0, buried: [expect.objectContaining({ kind: 'well' })] }] }));
  expect(b.town.layers[0].buried.map(x => x.kind).sort()).toEqual(['granary', 'kiln', 'market', 'shrine']);
  b.run(50);
});

test('a freed town shares its sight and takes no orders, and nobody else can choose', () => {
  const { b, t } = taken();
  expect(b.run(1, { type: 'capture-choice', player: 1, townId: t.id, choice: 'free' })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
  b.run(1, { type: 'capture-choice', player: 0, townId: t.id, choice: 'free' });
  expect(t.free).toBe(true);
  expect(b.run(1, { type: 'build', player: 0, townId: t.id, plot: 0, kind: 'house' })).toContainEqual(expect.objectContaining({ reason: 'A free town takes no orders' }));
  t.people = 20; b.run(600);
  expect(b.world.players[0].sight[Math.floor(t.z / 4) * b.world.map.size + Math.floor(t.x / 4)]).toBe(2);
});

test('an army with rams takes a defended Bronze Age town, and one without them does not', () => {
  const run = (rams: number): { fell: boolean; seconds: number } => {
    const { f, t } = siege(40), dx = t.x > 256 ? -60 : 60;
    for (const z of [-8, 8]) Object.assign(f.put(1, 'spears', 0, 0), { x: t.x, z: t.z + z });
    camp(f, t, 'spears', 4 - rams, dx); camp(f, t, 'archers', 2, dx * 1.2);
    if (rams) camp(f, t, 'siege', rams, dx * 1.1);
    const seconds = until(f, () => t.owner === 0, 150);
    return { fell: t.owner === 0, seconds };
  };
  expect(run(1).fell).toBe(true);
  expect(run(0).fell).toBe(false);
});

// ---------------------------------------------------------------- one test for each bug the review proved

test('attackers find the breach on a mound too', () => {
  for (const layers of [1, 3]) {
    const f = new Field(false), t = f.world.towns[1];
    t.age = 1; t.walls = fullWalls(1); t.people = 0;
    t.layers = Array.from({ length: layers }, () => ({ age: 0 as const, buried: [] }));
    shapeMound(f.world.map, t.x, t.z, t.baseHeight, layers);
    t.walls[0] = 0; // the south is open, and the army comes from the side
    camp(f, t, 'spears', 1, t.x > 256 ? -60 : 60);
    expect(until(f, () => t.owner === 0, 90), `${layers} layers`).toBeLessThan(90);
  }
});

test('a town that has to become the capital can no longer be stripped or freed', () => {
  const { b, t } = taken(), home = b.town;
  const e = addCompany(b.world, b.ctx, b.world.towns[1], 'spears', false, 0);
  b.world.companies = [e]; home.people = 0;
  Object.assign(e, { x: home.x, z: home.z, order: { type: 'attack', targetId: home.id } });
  for (let i = 0; i < 150 && home.owner === 0; i++) b.run(1);
  expect(home.owner).toBe(1);
  expect(t.capital).toBe(true);
  expect(t.captor).toBeNull();
  expect(b.run(1, { type: 'capture-choice', player: 0, townId: t.id, choice: 'strip' })).toContainEqual(expect.objectContaining({ type: 'rejected' }));
});

test('pressing charge again and again in a fight gains nothing', () => {
  const men = (spam: boolean): number => {
    const f = new Field(), a = f.put(0, 'spears', -4, 0), b = f.put(1, 'spears', 4, 0);
    for (let i = 0; i < 100; i++) f.run(1, ...(spam ? [{ type: 'attack' as const, player: 0, companyIds: [a.id], targetId: b.id, queue: false }, { type: 'charge' as const, player: 0, companyIds: [a.id] }] : []));
    return b.nerve;
  };
  expect(men(true)).toBeCloseTo(men(false), 0);
});

test('nobody can lead a holding company away from its post', () => {
  const f = new Field(), a = f.put(0, 'spears', 0, 0), bait = f.put(1, 'riders', 13, 0);
  for (let i = 0; i < 600; i++) { bait.x = a.x + 13; bait.z = a.z; bait.nerve = 100; f.run(1); }
  expect(Math.abs(a.x - f.x)).toBeLessThan(24);
  expect(a.order.type).toBe('hold');
});

test('companies on two banks of a river leave each other alone', () => {
  const f = new Field(), m = f.world.map, col = Math.floor(f.x / 4);
  for (let z = 0; z < m.size; z++) for (let i = col - 1; i <= col + 1; i++) m.ground[z * m.size + i] = 4;
  m.version++;
  const a = f.put(0, 'spears', -6, 0), b = f.put(1, 'spears', 9, 0);
  f.run(50);
  expect([a.state, b.state]).toEqual(['ready', 'ready']);
});

test('in a square with two rival armies the stronger one takes the town, whoever came first', () => {
  for (const swap of [false, true]) {
    const b = new Bench(7, { players: [0, 1, 2].map(i => ({ name: `P${i}`, people: 'oru' as const, team: i, controller: 'human' as const, difficulty: 'fair' as const })) });
    const t = b.world.towns[0]; t.people = 0;
    const list = [...Array(1).fill(1), ...Array(4).fill(2)].map((o, i) => Object.assign(addCompany(b.world, b.ctx, b.world.towns[o], 'spears', false, 0), { x: t.x + (i - 2) * 7, z: t.z, order: { type: 'attack', targetId: t.id } }));
    b.world.companies = swap ? list.reverse() : list;
    for (let i = 0; i < 600 && t.owner === 0; i++) b.run(1);
    expect(t.owner).toBe(2);
  }
});
