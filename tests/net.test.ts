import { expect, test } from 'vitest';
import { Match } from '../src/app/match.ts';
import { carryOn } from '../src/net/guest.ts';
import { Host } from '../src/net/host.ts';
import { cleanLine, fromGuest, type Room } from '../src/net/wire.ts';
import { hashWorld, type World } from '../src/sim/index.ts';
import { Player, Table } from './net-table.ts';

test('computers think on the host only, and guests see the same', async () => {
  const t = new Table({ delay: 30, jitter: 10, loss: 0 }), [bo] = await t.sit('Bo');
  t.host.setSeat(2, { kind: 'computer', difficulty: 'hard' });
  await t.begin();
  await t.run(600);
  t.host.pause(true); await t.run(30);
  expect(t.match!.world.towns.find(o => o.owner === 2)!.plots.some(p => p)).toBe(true);
  expect(hashWorld(bo.match!.world)).toBe(hashWorld(t.match!.world));
});

test('a world that drifts is found, named and put right', async () => {
  const t = new Table({ delay: 20, jitter: 0, loss: 0 }), [bo] = await t.sit('Bo');
  await t.begin();
  await t.run(60);
  bo.match!.world.towns[1].people += 1;
  await t.run(120);
  expect(t.host.drifts).toHaveLength(1);
  expect(t.host.drifts[0]).toMatchObject({ name: 'Bo', where: expect.arrayContaining([`towns ${t.match!.world.towns[1].id}`]) });
  expect(bo.starts).toBe(2);
  t.host.pause(true); await t.run(20);
  expect(hashWorld(bo.match!.world)).toBe(hashWorld(t.match!.world));
});

test('a guest can only give orders for itself', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(10);
  const w = t.match!.world, [mine, theirs] = w.towns;
  const send = (m: unknown): void => bo.link!.send(JSON.stringify(m));
  send({ t: 'cmd', body: { type: 'set-priority', townId: mine.id, priority: 'war', player: 0 } });
  send({ t: 'cmd', body: { type: 'set-controller', controller: 'computer', player: 0 } });
  send({ t: 'cmd', body: { type: 'set-controller', controller: 'computer' } });
  send({ t: 'cmd', body: { type: 'resign', player: 0 } });
  await t.run(10);
  expect(mine.priority).not.toBe('war');
  expect(w.players.map(p => p.controller)).toEqual(['human', 'human']);
  expect(w.players.map(p => p.alive)).toEqual([true, false]); // it gave up for itself, not for the host
  expect(theirs).toBeDefined();
});

test('nonsense and floods from a guest do no harm', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(10);
  for (const raw of ['', '{', '[]', 'null', '7', '{"t":"hello"}', '{"t":"at","e":1,"n":999999}', '{"t":"hash","e":1,"n":50}', '{"t":"prints","n":1,"prints":[]}', '{"t":"__proto__"}', '{"t":"cmd","body":null}', '{"t":"cmd","body":{"type":"constructor"}}', '{"t":"seat","team":99,"people":"x"}']) bo.link!.send(raw);
  const town = t.match!.world.towns[1];
  for (let i = 0; i < 5000; i++) bo.link!.send(JSON.stringify({ t: 'cmd', body: { type: 'set-priority', townId: town.id, priority: 'war' } }));
  let most = 0;
  const take = t.host.take.bind(t.host);
  t.host.take = n => { const c = take(n); most = Math.max(most, c?.length ?? 0); return c; };
  await t.run(20);
  expect(most).toBeGreaterThan(0); expect(most).toBeLessThanOrEqual(150);
  t.host.pause(true); await t.run(10);
  expect(hashWorld(bo.match!.world)).toBe(hashWorld(t.match!.world));
});

test('the lobby: names, seats, versions, teams and being ready', async () => {
  const t = new Table(), [bo, twin] = await t.sit('  Bo\u202e\n ', 'bo');
  const seats = (): Room['seats'] => t.host.room.seats;
  expect(seats().slice(1, 3).map(s => s.name)).toEqual(['Bo', 'bo 2']);
  expect(twin.guest.seat).toBe(2);
  const old = new Player(t, 'Old'); old.guest.close(); old.join('', 'v0'); t.players.push(old); await t.run(5);
  expect(old.lost).toMatch('You have version v0 and the host has v1');
  expect(t.host.start(1)).toMatch(/Bo, bo 2/);
  bo.guest.choose({ ready: true, team: 0, people: 'keth' }); twin.guest.choose({ ready: true, team: 0 }); await t.run(5);
  expect(seats()[1]).toMatchObject({ people: 'keth', team: 0, ready: true });
  expect(bo.guest.room).toEqual(t.host.room);
  expect(t.host.start(1)).toMatch(/same team/);
  t.host.kick(2); await t.run(5);
  expect(twin.lost).toMatch(/closed your seat/);
  expect(seats()[2].kind).toBe('open');
  for (let i = 2; i < 8; i++) t.host.setSeat(i, { kind: i === 2 ? 'computer' : 'closed' });
  t.host.setSeat(2, { team: 1 });
  const late = new Player(t, 'Late'); t.players.push(late); await t.run(5);
  expect(late.lost).toMatch(/no room/);
  expect(t.host.start(1)).toBeNull();
  await t.run(5);
  expect(bo.match!.world.config.players.map(p => [p.name, p.people, p.controller])).toEqual([['Ada', 'oru', 'human'], ['Bo', 'keth', 'human'], ['Computer 2', 'tamsi', 'computer']]);
  const stranger = new Player(t, 'Eve'); t.players.push(stranger); await t.run(5);
  expect(stranger.lost).toMatch(/started already/);
});

test('leaving the lobby frees the seat', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  bo.guest.close(); await t.run(5);
  expect(t.host.room.seats[1]).toMatchObject({ kind: 'open', name: '' });
});

test('everyone waits for a slow machine, then goes on', async () => {
  const t = new Table(), [bo, cy] = await t.sit('Bo', 'Cy');
  await t.begin(); await t.run(20);
  const tick = cy.tick.bind(cy); cy.tick = () => {};
  await t.run(80);
  expect(t.host.waiting()).toBe('Waiting for Cy');
  expect(bo.match!.turns.waiting!()).toBe('Waiting for Cy');
  const stood = t.match!.world.tick;
  await t.run(20);
  expect(t.match!.world.tick).toBe(stood);
  cy.tick = tick; await t.run(30);
  expect(t.host.waiting()).toBeNull();
  expect(t.match!.world.tick).toBeGreaterThan(stood);
});

test('a machine that hangs is handed to a computer and the match goes on', async () => {
  const t = new Table(), [, cy] = await t.sit('Bo', 'Cy');
  await t.begin(); await t.run(20);
  cy.tick = () => {}; cy.guest.pulse = () => {};
  await t.run(450);
  expect(t.host.room.seats[2].away).toBe(true);
  expect(t.host.waiting()).toBeNull();
});

test('a silent connection counts as broken on both sides', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(20);
  bo.link!.send = () => {}; bo.link!.close = () => {}; bo.link!.onText = () => {}; bo.reachable = false;
  await t.run(200);
  expect(t.host.room.seats[1].away).toBe(true);
  expect(bo.match!.turns.waiting!()).toMatch(/Trying again/);
  bo.reachable = true;
  await t.run(300);
  expect(t.host.room.seats[1].away).toBe(false);
  expect(bo.starts).toBe(2);
});

test('anyone can pause and anyone can go on', async () => {
  const t = new Table(), [bo, cy] = await t.sit('Bo', 'Cy');
  await t.begin(); await t.run(20);
  bo.match!.turns.pause!(true); await t.run(5);
  const stood = t.match!.world.tick; await t.run(400);
  expect(t.match!.world.tick).toBe(stood);
  expect(cy.match!.turns.waiting!()).toBe('Paused by Bo');
  expect([bo.starts, cy.starts]).toEqual([1, 1]);
  cy.match!.turns.pause!(false); await t.run(10);
  expect(t.match!.world.tick).toBeGreaterThan(stood);
  await t.run(30);
  expect([bo.starts, cy.starts]).toEqual([1, 1]);
  expect(t.host.room.seats.some(s => s.away)).toBe(false);
  bo.match!.turns.pause!(true); await t.run(5); bo.guest.close(); await t.run(10);
  expect(t.host.waiting()).toBeNull();
});

test('when the host ends it, a guest can play on alone from the same world', async () => {
  const t = new Table(), [bo] = await t.sit('Bo', 'Cy');
  await t.begin(); await t.run(50);
  t.host.close(); await t.run(5);
  expect(bo.lost).toMatch(/ended the match/);
  const world: World = bo.match!.world, m = new Match(world.config, { world, turns: carryOn(world, bo.me) });
  m.tick();
  expect(world.players.map(p => p.controller)).toEqual(['computer', 'human', 'computer']);
});

test('a guest gives up after a minute without a host', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(20);
  bo.reachable = false; bo.link!.close();
  await t.run(1500);
  expect(bo.lost).toMatch(/gone/);
});

test('names and messages are cleaned', () => {
  expect(cleanLine('  a\tb\u0000\u200fc  ', 20)).toBe('a b c');
  expect(cleanLine('😀'.repeat(30), 20)).toBe('😀'.repeat(20));
  expect(fromGuest('{"t":"at","e":-1,"n":2}')).toBeNull();
  expect(fromGuest('{"t":"hash","e":1,"n":2,"h":4294967295}')).toMatchObject({ h: 4294967295 });
});

// ---------------------------------------------------------------- one test for each bug the review of this code proved

test('a guest notices that its host has begun something new', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(20);
  const next = new Host('Ada', 'v1', {}, t.net.clock);
  t.host.connect = l => next.connect(l);
  bo.link!.close(); await t.run(300);
  expect(bo.lost).toMatch(/left that match/);
  expect(next.room.seats[1].kind).toBe('open');
});

test('one player cannot hold up the others for long, however they do it', async () => {
  const t = new Table(), [bo] = await t.sit('Bo', 'Cy');
  await t.begin(); await t.run(20);
  const tick = bo.tick.bind(bo); let n = 0;
  bo.tick = () => { if (n++ % 280 === 0) tick(); };
  await t.run(700);
  expect(t.said.join()).toMatch(/Bo could not keep up/);
});

test('connecting again does not give new pauses, and too many returns have to wait', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(20);
  let paused = 0;
  for (let i = 0; i < 12; i++) {
    bo.link!.send('{"t":"pause","on":true}'); await t.run(2);
    if (t.host.waiting()?.startsWith('Paused')) paused++;
    t.host.pause(false); bo.link!.close(); bo.guest.close(); bo.join(bo.token); await t.run(3);
  }
  expect(paused).toBeLessThanOrEqual(5);
  expect(bo.starts).toBeLessThanOrEqual(8);
});

test('silent strangers do not keep a player out', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(20);
  for (let i = 0; i < 40; i++) t.host.connect(t.net.pair()[1]);
  bo.guest.close(); bo.join(bo.token); await t.run(20);
  expect(bo.lost).toBeNull(); expect(bo.starts).toBe(2);
});

test('a machine that is busy loading for half a minute keeps its seat', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  t.host.start(1); bo.guest.choose({ ready: true }); await t.run(5);
  const hold = bo.guest.tell.bind(bo.guest), later: Parameters<typeof hold>[0][] = [];
  bo.guest.tell = m => { later.push(m); };
  t.host.start(1); await t.run(300);
  expect(t.host.waiting()).toBe('Waiting for Bo');
  bo.guest.tell = hold; later.forEach(hold); await t.run(30);
  expect(bo.starts).toBe(1); expect(t.host.room.seats[1].away).toBe(false);
});

test('whoever plays on alone gets their own nation back from the computer', () => {
  const m = new Match({ seed: 1, map: 'two-rivers', maxAge: 2, players: [0, 1].map(i => ({ name: `${i}`, people: 'oru' as const, team: i, controller: i ? 'computer' as const : 'human' as const, difficulty: 'fair' as const })) });
  expect(carryOn(m.world, 1).pending.map(c => [c.player, c.type === 'set-controller' && c.controller])).toEqual([[0, 'computer'], [1, 'human']]);
});

test('two copies of the game with one seat do not fight over it', async () => {
  const t = new Table(), [bo] = await t.sit('Bo');
  await t.begin(); await t.run(20);
  const twin = new Player(t, 'Bo'); twin.guest.close(); twin.join(bo.token); t.players.push(twin);
  await t.run(100);
  expect(bo.lost).toMatch(/somewhere else/);
  expect(twin.starts).toBe(1);
});

test('someone on a very slow line gets their seat back', async () => {
  const t = new Table({ delay: 600, jitter: 0, loss: 0 }), [bo] = await t.sit('Bo');
  await t.run(20); await t.begin(); await t.run(100);
  bo.link!.close(); bo.guest.close(); bo.join(bo.token); await t.run(300);
  expect(t.host.room.seats[1].away).toBe(false);
});
