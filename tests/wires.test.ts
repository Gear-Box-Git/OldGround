/** The same match over real sockets on this machine. */
import { afterEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { isNear, toUrl, Wires } from '../electron/wires.ts';
import { Match } from '../src/app/match.ts';
import { Desktop, type Bridge } from '../src/net/desktop.ts';
import { Guest } from '../src/net/guest.ts';
import { Host } from '../src/net/host.ts';
import { fromHost } from '../src/net/wire.ts';
import { hashWorld } from '../src/sim/index.ts';

const open: Wires[] = [];
afterEach(() => { for (const w of open.splice(0)) w.stop(); });
/** A machine: its page and its desktop program. */
function machine(port: number): { desktop: Desktop; wires: Wires } {
  let hear: Parameters<Bridge['listen']>[0] = () => {};
  const wires = new Wires(e => hear(e), port);
  open.push(wires);
  const bridge: Bridge = { host: b => wires.host(b), open: () => wires.open(), join: a => wires.join(a), find: () => wires.find(300), describe: b => wires.describe(b), stop: () => void wires.stop(), send: (i, t) => wires.send(i, t), close: i => wires.close(i), listen: h => { hear = h; } };
  return { desktop: new Desktop(bridge), wires };
}
const until = async (what: () => boolean): Promise<void> => { for (let i = 0; i < 400 && !what(); i++) await new Promise(r => setTimeout(r, 10)); expect(what()).toBe(true); };
const beacon = { name: 'Ada', build: 'v1', players: 1, seats: 8 };

test('host, find, join, play, break and come back over real sockets', async () => {
  const a = machine(48700), b = machine(48700);
  let mine: Match | null = null, theirs: Match | null = null, starts = 0;
  const host = new Host('Ada', 'v1', { start: c => { mine = new Match(c, { turns: host }); host.run(mine.world); } });
  const { port } = await a.desktop.host(beacon, link => host.connect(link));
  const found = await b.desktop.find();
  expect(found).toContainEqual(expect.objectContaining({ ...beacon, address: expect.stringContaining(`:${port}`) }));

  const guest = new Guest('Bo', 'v1', () => b.desktop.join(`127.0.0.1:${port}`), { start: s => { starts++; theirs = new Match(s.config, { turns: s.turns, world: s.world, bots: false }); s.turns.run(theirs.world); } });
  await until(() => guest.phase === 'lobby');
  guest.choose({ ready: true });
  await until(() => host.problem() === null);
  host.start(7);
  const play = (to: number): Promise<void> => until(() => {
    host.pulse(); guest.pulse();
    for (let i = 0; i < 20 && mine!.world.tick < to; i++) if (!mine!.tick()) break;
    while (theirs?.tick());
    return mine!.world.tick === to && theirs?.world.tick === to;
  });
  await play(200);
  expect(hashWorld(theirs!.world)).toBe(hashWorld(mine!.world));
  (b.wires as unknown as { links: Map<number, WebSocket> }).links.forEach(ws => ws.terminate());
  await until(() => { host.pulse(); return host.room.seats[1].away; });
  await play(400);
  expect(starts).toBe(2);
  expect(hashWorld(theirs!.world)).toBe(hashWorld(mine!.world));
  host.close();
  await until(() => guest.phase === 'over');
}, 20_000);

test('web pages, huge messages and closed doors get nowhere', async () => {
  const a = machine(48720), b = machine(48720), links: { closed: boolean }[] = [];
  const { port } = await a.desktop.host(beacon, link => { const l = { closed: false }; links.push(l); link.onClose = () => { l.closed = true; }; });
  const page = new WebSocket(`ws://127.0.0.1:${port}`, { origin: 'https://example.com' });
  expect(await new Promise(done => { page.on('open', () => done('open')); page.on('error', () => done('refused')); })).toBe('refused');
  expect(links).toHaveLength(0);
  const link = await b.desktop.join(`127.0.0.1:${port}`);
  link.send('x'.repeat(300_000));
  await until(() => links[0]?.closed);
  a.desktop.stop();
  await expect(b.desktop.join(`127.0.0.1:${port}`)).rejects.toThrow('Nobody answers');
  await expect(b.desktop.join('what is this')).rejects.toThrow('not an address');
});

test('a second host on one machine takes the next port', async () => {
  const one = await machine(48740).desktop.host(beacon, () => {}), two = await machine(48740).desktop.host(beacon, () => {});
  expect(two.port).toBe(one.port + 1);
});

test('addresses', () => {
  expect(toUrl(' 192.168.1.20 ')).toBe('ws://192.168.1.20:47624/');
  expect(toUrl('friend.example:9000')).toBe('ws://friend.example:9000/');
  expect(toUrl('fe80::1')).toBe('ws://[fe80::1]:47624/');
  expect(toUrl('[::1]:5')).toBe('ws://[::1]:5/');
  for (const bad of ['', 'a b', 'a:0', 'a:99999', 'http://x', 'a/b', 'user@host', '[zz]:1', '999.1.1.1']) expect(toUrl(bad), bad).toBeNull();
  expect(isNear('192.168.0.4')).toBe(true); expect(isNear('8.8.8.8')).toBe(false);
});

test('calling off hosting or joining half way leaves nothing open', async () => {
  const { wires } = machine(48760), other = machine(48760);
  const hosting = wires.host(beacon); wires.stop();
  expect(await hosting).toHaveProperty('error');
  const first = wires.host(beacon), second = wires.host(beacon);
  expect(await first).toHaveProperty('error'); const { port } = await second as { port: number };
  const joining = other.wires.join(`127.0.0.1:${port}`); other.wires.stop();
  expect(await joining).toHaveProperty('error');
  wires.stop();
  await expect(other.desktop.join(`127.0.0.1:${port}`)).rejects.toThrow('Nobody answers');
});

test('a host whose page is stuck still tells its guests that it is over', async () => {
  const host = machine(48780), guest = machine(48780), heard: string[] = [];
  const { port } = await host.desktop.host(beacon, () => {});
  const link = await guest.desktop.join(`127.0.0.1:${port}`);
  link.onText = t => heard.push(t); link.onClose = () => heard.push('closed');
  await host.wires.stop();
  await until(() => heard.length === 2);
  expect(fromHost(heard[0])).toEqual({ t: 'bye', reason: 'The host has closed the game' });
  expect(heard[1]).toBe('closed');
});

test('what a host says at once is heard in order', async () => {
  let hear: Parameters<Bridge['listen']>[0] = () => {};
  const d = new Desktop({ join: async () => { hear({ id: 1, type: 'text', text: 'no' }); return { id: 1 }; }, listen: (h: typeof hear) => { hear = h; } } as unknown as Bridge), heard: string[] = [];
  const link = await d.join('x'); link.onText = t => heard.push(t); link.onClose = () => heard.push('closed');
  hear({ id: 1, type: 'close' });
  await new Promise(r => setTimeout(r, 5));
  expect(heard).toEqual(['no', 'closed']);
});
