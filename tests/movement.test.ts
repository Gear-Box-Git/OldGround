/** Armies should march like armies: quickly, together, and without sticking. */
import { expect, test } from 'vitest';
import { quickMatch } from '../src/app/match.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step, type Command } from '../src/sim/index.ts';
import { MARCH } from '../src/sim/data/march.ts';
import { cellOf, WALL_RADIUS } from '../src/sim/geometry.ts';
import { canStand, Finder, gates, WALL_PARTS } from '../src/sim/path.ts';
import { addCompany, addRoad, addTown } from '../src/sim/spawn.ts';
import { Ground, type Company, type UnitKind } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

/** On seed 12 of Two Rivers the rivers run north to south, and a ford lies near (192, 258) between these two places. */
const RIVERS = 12, WEST = [135, 255] as const, EAST = [258, 172] as const;
const peace = (b: Bench): Bench => { for (const p of b.world.players) p.goods.grain = 1e6; return b; };
const squad = (b: Bench, n: number, [x, z]: readonly [number, number], kind: UnitKind = 'spears', town = 0): Company[] =>
  Array.from({ length: n }, (_, i) => Object.assign(addCompany(b.world, b.ctx, b.world.towns[town], kind, false, 0), { x: x + ((i % 6) - (Math.min(n, 6) - 1) / 2) * 14, z: z + Math.floor(i / 6) * 12 }));
const go = (who: Company[], [x, z]: readonly [number, number], fx: number, fz: number): Command => ({ type: 'move', player: who[0].owner, companyIds: who.map(c => c.id), x, z, fx, fz, queue: false });
const resting = (who: Company[]): boolean => who.every(c => c.order.type === 'hold');
const until = (b: Bench, done: () => boolean, most: number): number => { let t = 0; while (!done() && t < most) { b.run(1); t++; } return t; };

/** Every company stands in one of two straight rows across the facing (1, 0). */
function formed(who: Company[], x: number): void {
  for (const c of who) { expect(Math.min(Math.abs(c.x - x), Math.abs(c.x - x + MARCH.row))).toBeLessThan(2); expect(c.fx).toBeCloseTo(1); }
  for (const a of who) for (const b of who) if (a !== b) expect(dist(a.x, a.z, b.x, b.z)).toBeGreaterThan(8);
}

test('a line of twelve crosses a ford and forms up again', () => {
  const b = peace(new Bench(RIVERS)), who = squad(b, 12, WEST);
  b.run(1, go(who, EAST, 1, 0));
  let spread = 0;
  const t = until(b, () => {
    for (const c of who) expect(canStand(b.world, b.ctx, c.x, c.z)).toBe(true);
    spread = Math.max(spread, Math.max(...who.map(c => c.x)) - Math.min(...who.map(c => c.x)));
    return resting(who);
  }, 800);
  expect(t).toBeLessThan(700);
  expect(spread).toBeLessThan(110);
  formed(who, EAST[0]);
});

test('two armies of one side pass each other in a ford', () => {
  const b = peace(new Bench(RIVERS)), east = squad(b, 8, EAST), west = squad(b, 8, WEST);
  b.run(1, go(west, EAST, 1, 0), go(east, WEST, -1, 0));
  expect(until(b, () => resting(west) && resting(east), 1200)).toBeLessThan(1000);
  formed(west, EAST[0]);
});

test('a mixed group stays together, with archers behind spears and riders on the wings', () => {
  const b = peace(new Bench(RIVERS)), who = [...squad(b, 4, WEST), ...squad(b, 4, [WEST[0], WEST[1] - 12], 'archers'), ...squad(b, 2, [WEST[0], WEST[1] - 24], 'riders')];
  b.run(1, go(who, EAST, 1, 0));
  b.run(150);
  expect(Math.max(...who.map(c => c.x)) - Math.min(...who.map(c => c.x))).toBeLessThan(75);
  until(b, () => resting(who), 900);
  const [spears, archers, riders] = (['spears', 'archers', 'riders'] as const).map(k => who.filter(c => c.kind === k));
  for (const a of archers) for (const s of spears) expect(a.x).toBeLessThan(s.x - 8);
  expect(Math.min(...riders.map(c => c.z))).toBeLessThan(Math.min(...spears.map(c => c.z)));
  expect(Math.max(...riders.map(c => c.z))).toBeGreaterThan(Math.max(...spears.map(c => c.z)));
});

test('a company goes round friends who stand in its way, and settles beside one who has its place', () => {
  const b = peace(new Bench(7)), [c] = squad(b, 1, [250, 300]), wall = squad(b, 5, [0, 0]);
  wall.forEach((w, i) => Object.assign(w, { x: 260, z: 282 + i * 9 }));
  b.run(1, go([c], [295, 300], 1, 0));
  expect(until(b, () => resting([c]), 400)).toBeLessThan(300);
  expect(dist(c.x, c.z, 295, 300)).toBeLessThan(1);
  const [d] = squad(b, 1, [250, 330]);
  b.run(1, go([d], [c.x, c.z], 1, 0));
  expect(until(b, () => resting([d]), 500)).toBeLessThan(400);
  expect(dist(d.x, d.z, c.x, c.z)).toBeLessThan(20);
});

test('people use the gate of a walled town', () => {
  const b = peace(new Bench(7)), t = b.town, who = squad(b, 6, [t.x, t.z - 5]);
  t.age = 1; t.walls = Array(8).fill(300);
  who.forEach((c, i) => Object.assign(c, { x: t.x - 10 + (i % 3) * 10, z: t.z - 5 + Math.floor(i / 3) * 10 }));
  b.run(1, go(who, [t.x + 20, t.z + 75], 0, 1));
  until(b, () => {
    for (const c of who) if (Math.abs(dist(c.x, c.z, t.x, t.z) - WALL_RADIUS) < 1) expect(Math.min(Math.abs(c.x - t.x), Math.abs(c.z - t.z))).toBeLessThan(8);
    return resting(who);
  }, 700);
  expect(resting(who)).toBe(true);
  for (const c of who) expect(c.z).toBeGreaterThan(t.z + 60);
});

test('a gate stands wherever a road comes in, and every gate can be walked through', () => {
  const b = peace(new Bench(7)), t = b.town;
  t.age = 1; t.walls = Array(8).fill(300);
  expect(gates(b.world, t)).toEqual([0]);
  for (let g = 2; g < WALL_PARTS - 1; g++) {
    const a = (g / WALL_PARTS) * Math.PI * 2, x = t.x + Math.sin(a) * 40, z = t.z + Math.cos(a) * 40;
    if (!canStand(b.world, b.ctx, x, z)) continue;
    b.world.roads = [{ id: 9000 + g, owner: 0, way: 'road', a: t.id, b: -1, line: [t.x, t.z, x, z], length: 40, lanes: 1, laneProgress: -1, laneFreeAt: [0], cutUntil: 0 }];
    expect(gates(b.world, t)).toEqual([0, g]);
    const f = new Finder(b.world, b.ctx), way = f.alone(f.grid(0, 'spears', x, z), t.x, t.z, x, z).path!;
    let long = 0, px = t.x, pz = t.z;
    for (let i = 0; i < way.length; i += 2) { long += dist(px, pz, way[i], way[i + 1]); px = way[i]; pz = way[i + 1]; }
    expect(long, `gate ${g}`).toBeLessThan(48);
  }
});

test('attackers go round to the section that has fallen', () => {
  const b = peace(new Bench(7)), e = b.world.towns[1], who = squad(b, 4, [e.x, e.z + 75]);
  e.age = 1; e.people = 0; e.walls = Array(8).fill(300); e.walls[4] = 0;
  b.run(1, { type: 'attack', player: 0, companyIds: who.map(c => c.id), targetId: e.id, queue: false });
  expect(until(b, () => who.some(c => dist(c.x, c.z, e.x, e.z) < 15), 900)).toBeLessThan(800);
});

test('an enemy in good order bars the way', () => {
  const b = peace(new Bench(7)), [c] = squad(b, 1, [250, 300]), foes = squad(b, 3, [0, 0], 'spears', 1);
  foes.forEach((f, i) => Object.assign(f, { x: 280, z: 286 + i * 14, fx: -1, fz: 0 }));
  b.run(1, go([c], [310, 300], 1, 0));
  b.run(150);
  expect(c.x).toBeLessThan(280);
  expect(c.state).toBe('fighting');
});

test('archers sent at a company stop where they can shoot', () => {
  const b = peace(new Bench(7)), [a] = squad(b, 1, [230, 300], 'archers'), [f] = squad(b, 1, [320, 300], 'spears', 1);
  b.run(1, { type: 'attack', player: 0, companyIds: [a.id], targetId: f.id, queue: false });
  b.run(170);
  expect(dist(a.x, a.z, f.x, f.z)).toBeGreaterThan(30);
  expect(f.men).toBeLessThan(20);
});

test('roads are faster from the Road Age, and only for their owner', () => {
  const b = peace(new Bench(7)), t = b.town, o = addTown(b.world, 0, t.x > 256 ? t.x + 5 : t.x - 5, t.z > 256 ? t.z - 125 : t.z + 125, false, 0);
  addRoad(b.world, b.ctx, o, t);
  const trip = (): number => { const [c] = squad(b, 1, [0, 0]); Object.assign(c, { x: o.x, z: o.z }); b.run(1, go([c], [t.x, t.z], 1, 0)); const n = until(b, () => resting([c]), 1500); b.world.companies = []; return n; };
  const slow = trip();
  b.world.towns.find(x => x.owner === 0 && x.capital)!.age = 2;
  expect(trip()).toBeLessThan(slow * 0.85);
  const f = new Finder(b.world, b.ctx);
  expect(f.grid(0, 'spears', t.x, t.z).road).not.toBeNull();
  expect(f.grid(1, 'spears', t.x, t.z).road).toBeNull();
});

test('a steep mound slows riders badly', () => {
  const b = peace(new Bench(7)), t = b.town, m = b.world.map, w = m.size + 1;
  // One even slope of 3 in 4 up to the north, away from everything.
  for (let z = 0; z < w; z++) for (let x = 0; x < w; x++) m.height[z * w + x] = 8 + Math.max(0, 90 - z) * 3;
  m.ground.fill(0); m.version++;
  const climb = (kind: UnitKind): number => { const [c] = squad(b, 1, [0, 0], kind); Object.assign(c, { x: t.x, z: 350 }); b.run(1, go([c], [t.x, 310], 0, -1)); const n = until(b, () => resting([c]), 900); b.world.companies = []; return n; };
  const spears = climb('spears'), riders = climb('riders');
  expect(riders).toBeGreaterThan(spears);
});

test('a mass order is spread over ticks, and a save in the middle of it plays on the same', () => {
  const config = quickMatch(7), b = peace(new Bench(7, { players: Array.from({ length: 8 }, (_, i) => ({ ...config.players[i % 2], team: i })) })), w = b.world;
  for (const t of w.towns) for (let i = 0; i < 40; i++) addCompany(w, b.ctx, t, (['spears', 'archers', 'riders'] as const)[i % 3], false, 0);
  const orders = w.towns.map((t, i): Command => ({ type: 'move', player: t.owner, companyIds: w.companies.filter(c => c.owner === t.owner).map(c => c.id), x: w.towns[(i + 1) % 8].x + 60, z: w.towns[(i + 1) % 8].z, fx: 1, fz: 0, queue: false }));
  b.run(2, ...orders);
  expect(w.pathQueue.length).toBeGreaterThan(100);
  const copy = loadWorld(saveWorld(w)), ctx = makeContext();
  for (let i = 0; i < 60; i++) { b.run(1); step(copy, [], ctx); }
  expect(w.pathQueue.length).toBe(0);
  expect(hashWorld(copy)).toBe(hashWorld(w));
  expect(w.companies.filter(c => c.path.length > 0).length).toBeGreaterThan(300);
});

test('one search for a group finds ways as good as searching for each', () => {
  const b = new Bench(RIVERS), f = new Finder(b.world, b.ctx), g = f.grid(0, 'spears', ...EAST);
  const time = (x: number, z: number, path: number[]): number => { let sum = 0; for (let i = 0; i < path.length; i += 2) { sum += f.line(g, x, z, path[i], path[i + 1]); x = path[i]; z = path[i + 1]; } return sum; };
  for (let i = 0; i < 12; i++) {
    const x = 200 + (i % 4) * 25, z = 240 + Math.floor(i / 4) * 40;
    if (g.cost[cellOf(b.world.map, x, z)] === 0) continue;
    const one = time(x, z, f.alone(g, x, z, ...EAST).path!), all = time(x, z, f.shared(g, x, z, ...EAST, ...EAST).path!);
    expect(all).toBeLessThan(one * 1.08); expect(one).toBeLessThan(all * 1.08);
  }
});

// One test for each bug the review of this work proved.

test('one friend standing in a gate or a ford stops nobody', () => {
  const b = peace(new Bench(RIVERS)), t = b.town;
  const pass = (from: readonly [number, number], to: readonly [number, number], friend: [number, number]): void => {
    b.world.companies = [];
    squad(b, 1, friend); const who = squad(b, 1, from);
    b.run(1, go(who, to, 1, 0));
    expect(until(b, () => resting(who), 1200), `friend at ${friend}`).toBeLessThan(1200);
  };
  for (const x of [180, 187, 194, 201]) for (const z of [253, 262]) pass(WEST, EAST, [x, z]);
  t.age = 1; t.walls = Array(8).fill(300);
  for (const off of [-4, 0, 4]) for (const r of [24, 27, 30]) pass([t.x, t.z], [t.x, t.z + 60], [t.x + off, t.z + r]);
});

test('in a war round many walled towns, a save plays on the same', () => {
  const config = quickMatch(7), b = peace(new Bench(7, { players: Array.from({ length: 8 }, (_, i) => ({ ...config.players[i % 2], team: i })) })), w = b.world;
  for (const t of w.towns) { t.age = 1; t.walls = Array(8).fill(300); for (let i = 0; i < 20; i++) addCompany(w, b.ctx, t, i % 3 ? 'spears' : 'riders', false, 0); }
  const orders = w.towns.flatMap((t, i): Command[] => [1, 2, 3, 4].map(k => ({ type: 'attack', player: t.owner, companyIds: w.companies.filter(c => c.owner === t.owner).slice(k * 5 - 5, k * 5).map(c => c.id), targetId: w.towns[(i + k) % 8].id, queue: false })));
  b.run(1, ...orders);
  for (let i = 0; i < 6; i++) {
    const copy = loadWorld(saveWorld(w)), ctx = makeContext();
    for (let k = 0; k < 3; k++) { b.run(1); step(copy, [], ctx); }
    expect(hashWorld(copy)).toBe(hashWorld(w));
  }
});

test('a march into a shut enemy town ends at the wall, and the next order follows', () => {
  const b = peace(new Bench(RIVERS)), e = b.world.towns[1], [c] = squad(b, 1, [e.x, e.z + 70]);
  e.age = 1; e.walls = Array(8).fill(300);
  b.run(1, go([c], [e.x, e.z], 0, -1), { ...go([c], [e.x, e.z + 80], 0, 1), queue: true } as Command);
  expect(until(b, () => resting([c]) && !c.queue.length, 600)).toBeLessThan(500);
  expect(dist(c.x, c.z, e.x, e.z + 80)).toBeLessThan(2);
});

test('waiting orders are kept, up to a limit', () => {
  const b = peace(new Bench(7)), [c] = squad(b, 1, [250, 300]), later = (x: number): Command => ({ ...go([c], [x, 300], 1, 0), queue: true } as Command);
  b.run(1, go([c], [256, 300], 1, 0), later(262), later(268));
  until(b, () => c.order.type === 'hold', 100);
  expect(c.queue).toHaveLength(2);
  b.run(1, later(274));
  expect(c.queue.length).toBeGreaterThanOrEqual(2);
  const out = b.run(1, ...Array.from({ length: 40 }, () => later(280)));
  expect(c.queue.length).toBeLessThanOrEqual(MARCH.queue);
  expect(out).toContainEqual(expect.objectContaining({ type: 'rejected', reason: expect.stringContaining('remember') }));
});

test('rock in front of every gate opens another one, so nobody is sealed in', () => {
  const b = peace(new Bench(7)), t = b.town, { map } = b.world;
  t.age = 1; t.walls = Array(8).fill(300);
  for (let x = t.x - 14; x <= t.x + 14; x += 2) for (let z = t.z + 29; z <= t.z + 40; z += 2) map.ground[cellOf(map, x, z)] = Ground.Water;
  map.version++;
  const open = gates(b.world, t), a = (open[open.length - 1] / WALL_PARTS) * Math.PI * 2, x = t.x + Math.sin(a) * 40, z = t.z + Math.cos(a) * 40;
  expect(open.length).toBeGreaterThan(1);
  const f = new Finder(b.world, b.ctx);
  expect(f.alone(f.grid(0, 'spears', x, z), t.x, t.z, x, z).path).not.toBeNull();
});
