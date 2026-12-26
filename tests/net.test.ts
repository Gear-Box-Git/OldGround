import { expect, test } from 'vitest';
import { Match } from '../src/app/match.ts';
import { carryOn, Guest, type GuestStart } from '../src/net/guest.ts';
import { Host } from '../src/net/host.ts';
import { cleanLine, fromGuest, type Link, type Room } from '../src/net/wire.ts';
import { hashWorld, type CommandBody, type World } from '../src/sim/index.ts';
import { PretendNet, type Weather } from './net-sim.ts';

const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

class Player {
  guest!: Guest;
  match: Match | null = null;
  me = -1;
  token = '';
  lost: string | null = null;
  said: string[] = [];
  starts = 0;
  link: Link | null = null;
  reachable = true;
  /** Hash at every tick it ran. */
  readonly hashes = new Map<number, number>();
  readonly table: Table;
  readonly name: string;
  constructor(table: Table, name: string) { this.table = table; this.name = name; this.join(); }
  join(token = '', build = 'v1'): void {
    this.lost = null; this.match = null;
    this.guest = new Guest(this.name, build, async () => {
      if (!this.reachable) throw new Error('Nobody answers');
      const [mine, theirs] = this.table.net.pair();
      this.table.host.connect(theirs);
      return this.link = mine;
    }, {
      token: t => { this.token = t; }, said: (_f, t) => { this.said.push(t); }, lost: r => { this.lost = r; },
      start: (s: GuestStart) => { this.starts++; this.me = s.me; this.match = new Match(s.config, { turns: s.turns, world: s.world, bots: false }); s.turns.run(this.match.world); },
    }, token, this.table.net.clock);
  }
  tick(): void {
    if (!this.match || this.match.world.outcome) return;
    const late = this.match.turns.behind!();
    for (let n = late > 3 ? 12 : 1; n > 0 && this.match.tick(); n--) if (this.table.keep(this.match.world.tick)) this.hashes.set(this.match.world.tick, hashWorld(this.match.world));
  }
}

class Table {
  readonly net: PretendNet;
  readonly host: Host;
  match: Match | null = null;
  readonly hashes = new Map<number, number>();
  readonly players: Player[] = [];
  said: string[] = [];
  constructor(weather?: Weather) {
    this.net = new PretendNet(weather);
    this.host = new Host('Ada', 'v1', { said: (_f, t) => { this.said.push(t); }, start: c => { this.match = new Match(c, { turns: this.host }); this.host.run(this.match.world); } }, this.net.clock);
  }
  keep(tick: number): boolean { return tick % 25 === 0; }
  async sit(...names: string[]): Promise<Player[]> { const made = names.map(n => new Player(this, n)); this.players.push(...made); await this.run(20); return made; }
  /** Tenths of a second. */
  async run(tenths: number, each?: (i: number) => void): Promise<void> {
    for (let i = 0; i < tenths; i++) {
      this.net.pass(100);
      if (i % 5 === 0) { this.host.pulse(); for (const p of this.players) p.guest.pulse(); }
      await settle();
      each?.(i);
      if (this.match && !this.match.world.outcome && this.match.tick() && this.keep(this.match.world.tick)) this.hashes.set(this.match.world.tick, hashWorld(this.match.world));
      for (const p of this.players) p.tick();
    }
  }
  async begin(seed = 7): Promise<void> { for (const p of this.players) p.guest.choose({ ready: true }); await this.run(20); expect(this.host.start(seed)).toBeNull(); }
  /** Every hash a guest has is the host's hash for that tick. */
  agree(p: Player): number { for (const [t, h] of p.hashes) if (this.hashes.has(t)) expect(h, `${p.name} at tick ${t}`).toBe(this.hashes.get(t)); return p.hashes.size; }
}

test('eight players stay in step through delay, loss, broken connections and a return', async () => {
  const t = new Table({ delay: 60, jitter: 80, loss: 0.08 });
  const guests = await t.sit('Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal');
  expect(t.host.room.seats.map(s => s.name)).toEqual(expect.arrayContaining(['Ada', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal']));
  await t.begin();
  let picked = 0;
  const orders = (i: number): void => {
    for (const p of guests) if (p.match && p.guest.phase === 'match' && (i + p.me) % 9 === 0) {
      const w = p.match.world, town = w.towns.find(o => o.owner === p.me)!, plot = town.plots.indexOf(null);
      const body: CommandBody = i % 2 ? { type: 'set-priority', townId: town.id, priority: (['food', 'building', 'war'] as const)[picked++ % 3] } : { type: 'build', townId: town.id, plot: Math.max(0, plot), kind: 'house' };
      p.match.turns.submit(p.me, body);
    }
  };
  await t.run(250, orders);
  guests[1].link!.close();        // the line breaks, and comes back by itself
  guests[4].guest.close();        // closes the game
  await t.run(250, orders);
  const flo = guests[4].me;
  expect(t.match!.world.players[flo].controller).toBe('computer');
  expect(t.host.room.seats[flo].away).toBe(true);
  guests[4].join(guests[4].token); // opens it again
  await t.run(450, orders);
  t.net.weather.loss = 0; t.host.pause(true);
  await t.run(80);
  expect(guests[1].starts).toBe(2);
  expect(guests[4].starts).toBe(2);
  expect(t.match!.world.players.map(p => p.controller)).toEqual(Array(8).fill('human'));
  expect(t.match!.world.tick).toBeGreaterThan(700);
  expect(t.host.drifts).toEqual([]);
  expect(picked).toBeGreaterThan(50);
  for (const p of guests) {
    expect(t.agree(p)).toBeGreaterThan(20);
    expect(p.match!.world.tick).toBe(t.match!.world.tick);
    expect(hashWorld(p.match!.world)).toBe(hashWorld(t.match!.world));
  }
}, 60_000);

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
  expect(old.lost).toMatch(/another version/);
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
  cy.match!.turns.pause!(false); await t.run(10);
  expect(t.match!.world.tick).toBeGreaterThan(stood);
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

test('a guest gives up after two minutes without a host', async () => {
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
