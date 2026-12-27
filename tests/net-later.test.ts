/** Going on with a network match, following the slowest machine, and guests who send odd things. */
import { expect, test } from 'vitest';
import { Match, quickMatch } from '../src/app/match.ts';
import { configFor } from '../src/net/room.ts';
import { otherVersion } from '../src/net/host.ts';
import { checkCommand, hashWorld, landFor, type Command, type World } from '../src/sim/index.ts';
import { COMMANDS, WORK, validateCommand } from '../src/sim/validate.ts';
import { BUILDINGS } from '../src/sim/data/buildings.ts';
import { IDEAS } from '../src/sim/data/ideas.ts';
import { LANDMARKS } from '../src/sim/data/landmarks.ts';
import { UNITS } from '../src/sim/data/units.ts';
import type { Age, GiftKind, Setup } from '../src/sim/types.ts';
import { Player, Table } from './net-table.ts';

const inStep = async (t: Table): Promise<void> => {
  t.host.pause(true); await t.run(40);
  for (const p of t.players) if (p.guest.phase === 'match') expect(hashWorld(p.match!.world), p.name).toBe(hashWorld(t.match!.world));
};

test('a match is saved and the same people go on another evening', async () => {
  const one = new Table({ delay: 30, jitter: 20, loss: 0.02 });
  await one.sit('Bo'); await one.sit('Cy');
  one.host.setSeat(3, { kind: 'computer', difficulty: 'hard' });
  await one.begin(); await one.run(200);
  const tick = one.match!.world.tick, people = one.match!.world.players.map(p => p.people);
  const two = await one.another();
  expect(two.host.room.seats.slice(0, 5).map(s => [s.kind, s.kept])).toEqual([['human', 'Ada'], ['open', 'Bo'], ['open', 'Cy'], ['computer', ''], ['closed', '']]);
  expect(two.host.problem()).toMatch(/Waiting for Bo, Cy/);
  // They come in another order, and each gets their own seat.
  const [cy] = await two.sit('cy'), [bo] = await two.sit('Bo');
  expect([cy.guest.seat, bo.guest.seat]).toEqual([2, 1]);
  bo.guest.choose({ team: 0, people: 'veyle' }); two.host.setSeat(1, { team: 0 }); two.host.setMatch({ map: 'seven-ruins' }); await two.run(5);
  expect(two.host.room.seats[1]).toMatchObject({ team: 1, people: people[1], kind: 'human' });
  expect(two.host.room.map).toBe('two-rivers');
  await two.begin(); await two.run(100);
  expect(two.match!.world.tick).toBeGreaterThan(tick + 60);
  expect(two.match!.world.players.map(p => p.controller)).toEqual(['human', 'human', 'human', 'computer']);
  await inStep(two);
});

test('someone who is late finds their seat, and a friend can take over another', async () => {
  const one = new Table();
  for (const n of ['Bo', 'Cy', 'Di']) await one.sit(n); await one.begin(); await one.run(50);
  const two = await one.another(), [zed] = await two.sit('Zed');
  expect(zed.guest.seat).toBe(1);
  zed.guest.choose({ move: 3 }); await two.run(5);
  expect(zed.guest.seat).toBe(3);
  expect(two.host.room.seats.slice(1, 4).map(s => [s.kind, s.kept, s.name])).toEqual([['open', 'Bo', ''], ['open', 'Cy', ''], ['human', 'Di', 'Zed']]);
  zed.guest.choose({ move: 0 }); zed.guest.choose({ move: 7 }); await two.run(5);
  expect(zed.guest.seat).toBe(3);
  two.host.setSeat(1, { kind: 'computer' }); two.host.setSeat(2, { kind: 'computer' });
  await two.begin(); await two.run(50);
  expect(two.match!.world.players.map(p => [p.name, p.controller])).toEqual([['Ada', 'human'], ['Bo', 'computer'], ['Cy', 'computer'], ['Zed', 'human']]);
  const eve = new Player(two, 'Eve'), bo = new Player(two, 'Bo'); two.players.push(eve, bo); await two.run(50);
  expect(eve.lost).toMatch(/started already/);
  expect(bo.me).toBe(1);
  expect(two.match!.world.players[1].controller).toBe('human');
  // Now the seat is his, and a name is not enough any more.
  const twin = new Player(two, 'Bo'); two.players.push(twin); await two.run(10);
  expect(twin.lost).toMatch(/started already/);
  // Saved again, it still knows whose the empty seat is.
  expect(two.host.names()).toEqual(['Ada', 'Bo', 'Cy', 'Zed']);
  await inStep(two);
});

test('the lobby shows the land that the match is played on', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  for (const i of [2, 3, 4]) t.host.setSeat(i, { kind: 'computer' });
  expect(t.host.room.seats[2].people).toBe('any');
  t.host.setSeat(4, { people: 'keth' }); t.host.setMatch({ seed: 99, map: 'broken-ridge' });
  bo.guest.choose({ ready: true }); await t.run(5);
  let id = 1;
  const seen = landFor(configFor(bo.guest.room!), () => id++).map;
  expect(t.host.start()).toBeNull(); await t.run(1);
  const { config, map } = t.match!.world;
  expect(config.seed).toBe(99);
  expect(config.players[4].people).toBe('keth');
  expect(new Set(config.players.map(p => p.people)).size).toBe(4);
  expect(map.starts).toEqual(seen.starts);
  expect(map.ground).toEqual(seen.ground);
  const alike = configFor({ ...bo.guest.room!, alike: true });
  expect(alike.peoples).toBeUndefined();
});

test('the pace follows the slowest machine, and recovers', async () => {
  const t = new Table({ delay: 40, jitter: 0, loss: 0 }), [bo, cy] = await t.sit('Bo', 'Cy');
  await t.begin(); await t.run(20);
  // This machine manages seven ticks a second at most.
  let can = 0;
  const tick = cy.tick.bind(cy);
  cy.tick = () => { can = Math.min(2, can + 0.7); if (can < 1 || !cy.match || !cy.match.turns.behind!()) return; can--; cy.match.tick(); };
  await t.run(300);
  let waited = 0;
  const from = t.match!.world.tick;
  await t.run(600, () => { if (t.host.waiting()) waited++; });
  expect(waited).toBe(0);
  expect(t.match!.world.tick - from).toBeGreaterThan(360);
  expect(t.said.filter(s => /so that Cy can keep up/.test(s))).toHaveLength(1);
  expect(t.said.filter(s => /can keep up/.test(s))).toHaveLength(1);
  expect(t.host.slowest()).toBe(2);
  expect(t.host.room.seats[2].away).toBe(false);
  cy.tick = tick; await t.run(400);
  const back = t.match!.world.tick; await t.run(100);
  expect(t.match!.world.tick - back).toBeGreaterThan(95);
  expect(t.host.slowest()).toBe(-1);
  // Or the host has had enough of it.
  t.host.kick(2); await t.run(10);
  expect(cy.lost).toMatch(/given your nation to a computer/);
  expect(t.match!.world.players[2].controller).toBe('computer');
  await inStep(t);
  expect(bo.starts).toBe(1);
});

test('another version is told which ones', () => {
  expect(otherVersion('0.2.1/4', '0.3.0/5')).toBe('You have version 0.2.1 and the host has 0.3.0. Everyone needs the same one, so one of you has to download it');
  expect(otherVersion('0.3.0/4', '0.3.0/5')).toMatch(/same download/);
});

test('a guest who gives reasons only computers give is not quoted', async () => {
  const t = new Table(), [bo] = await t.sit('Bo'); t.host.setMatch({ maxAge: 6 });
  await t.begin(); await t.run(10);
  const seen: Command[] = [], take = t.host.take.bind(t.host);
  t.host.take = n => { const c = take(n); seen.push(...c ?? []); return c; };
  bo.link!.send(JSON.stringify({ t: 'cmd', body: { type: 'offer-pact', to: 0, kind: 'trade', why: { reason: 'weak', third: null } } }));
  bo.link!.send(JSON.stringify({ t: 'cmd', body: { type: 'offer-pact', to: 0, kind: 'trade', why: null } }));
  await t.run(5);
  for (const c of seen) expect(c).toMatchObject({ type: 'offer-pact', why: null });
  expect(seen.length).toBeGreaterThan(0);
});

test('every command with well-formed but absurd contents leaves a sound world', () => {
  // Late enough for guns, rails and aircraft, so that every order can be meant.
  const buried = (...kinds: GiftKind[]) => kinds.map(kind => ({ kind, broken: false, studied: false }));
  const late: Setup = {
    capital: { age: 5, people: 90, layers: [0, 1, 2, 3, 4].map(age => ({ age: age as Age, buried: buried('well', 'granary', 'barracks') })), plots: ['barracks', 'workshop', 'dock', 'factory', 'airfield', 'house', 'stable', 'shrine', 'market'] },
    companies: (['spears', 'archers', 'siege', 'siege', 'miners', 'planes', 'ships'] as const).map((kind, i) => ({ kind, name: `${kind} ${i}`, rank: 1, record: { fights: 0, felled: 0, since: 0 as Age } })),
  };
  const config = quickMatch(5, { map: 'seven-ruins', maxAge: 6, peoples: true });
  config.players = (['oru', 'keth', 'tamsi', 'veyle'] as const).map((people, i) => ({ name: people, people, team: i, controller: 'computer', difficulty: 'hard', setup: late }));
  const m = new Match(config);
  for (let i = 0; i < 900; i++) m.tick();
  const w = m.world;
  // Rich enough that a price is seldom why an order is refused.
  for (const p of w.players) for (const g of Object.keys(p.goods) as (keyof typeof p.goods)[]) p.goods[g] = 1e5;
  let seed = 11;
  const lot = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; }, one = <T>(of: readonly T[]): T => of[lot(of.length)];
  const ids = (): number[] => [...w.towns, ...w.companies, ...w.roads, ...w.ruins, ...w.depots].map(o => o.id);
  const number = (): number => one([0, 1, 2, 3, 7, 0x7fffffff, w.nextId, ...ids()]), spot = (): number => one([0, -1, 1e-300, -99999, 99999, 0.5, 256, lot(512), lot(512)]);
  const words = [...Object.keys(BUILDINGS), ...Object.keys(UNITS), ...Object.keys(IDEAS), ...Object.keys(LANDMARKS), 'food', 'war', 'building', 'keep', 'strip', 'free', 'trade', 'sight', 'ally'];
  const names = ['townId', 'plot', 'fromId', 'toId', 'ruinId', 'roadId', 'planId', 'layer', 'slot', 'targetId', 'tunnelId', 'frontage', 'to', 'from'];
  /** Mostly something of the player's own that such a name could mean, and now and then anything. */
  const fitting = (name: string, me: number): number => {
    const own = <T extends { id: number; owner: number }>(all: T[]): number => one([...all.filter(o => o.owner === me).map(o => o.id), 1]);
    if (!lot(4)) return number();
    switch (name) {
      case 'townId': return lot(5) ? own(w.towns) : one(w.towns).id;
      case 'fromId': case 'toId': return own(w.towns);
      case 'roadId': return own(w.roads);
      case 'planId': return one([...w.players[me].plans.map(p => p.id), 1]);
      case 'ruinId': return one([...w.ruins.map(r => r.id), 1]);
      case 'targetId': return one([...w.towns, ...w.companies]).id;
      case 'frontage': return 2 + lot(20);
      default: return lot(8);
    }
  };
  const troops = (me: number): number[] => { const mine = w.companies.filter(c => c.owner === me).map(c => c.id); return lot(4) && mine.length ? [one(mine), one(mine)] : Array.from({ length: lot(5) * 3 }, number); };
  const body = (type: string, me: number): Record<string, unknown> => ({
    type, ...Object.fromEntries(names.map(n => [n, fitting(n, me)])), x: spot(), z: spot(), fx: spot(), fz: spot(), queue: !!lot(2), standing: !!lot(2), accept: !!lot(2), now: !!lot(2), why: null,
    kind: one(words), priority: one(words), choice: one(words), idea: one(words), bury: [number(), number(), number()], companyIds: troops(me),
  });
  const types = COMMANDS.filter(t => t !== 'set-controller' && t !== 'resign'), ran = new Set<string>();
  const sound = (v: unknown, at: string): void => {
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`${at} is ${v}`); } else if (Array.isArray(v)) v.forEach((x, i) => sound(x, `${at}[${i}]`)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) sound(x, `${at}.${k}`);
  };
  for (let round = 0; round < 200; round++) {
    for (let i = 0; i < 80; i++) {
      const me = lot(4), raw = body(one(types), me);
      if (raw.type === 'plan') raw.work = body(one(WORK), me);
      const cmd = validateCommand({ ...raw, player: me });
      if (!cmd) continue;
      const look = i === 0, before = look ? hashWorld(w) : 0, no = checkCommand(w, cmd, m.ctx);
      if (look) expect(hashWorld(w), cmd.type).toBe(before);
      if (!no) ran.add(cmd.type);
      const { player, ...order } = cmd; m.turns.submit(player, order as never);
    }
    m.tick();
    if (round % 25 === 0) sound(w as World, 'world');
  }
  sound(w, 'world');
  expect([...ran].sort().length, [...ran].join(' ')).toBeGreaterThan(24);
}, 60_000);
