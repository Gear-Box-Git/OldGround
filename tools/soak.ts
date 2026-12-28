/**
 * Plays one network match on several machines at once, as fast as it will go:
 * npm run soak -- [players] [minutes] [seed]
 * Each player is a process of its own with real sockets, delay, and a line that breaks now and then.
 */
import { fork } from 'node:child_process';
import { Wires } from '../electron/wires.ts';
import { createBot } from '../src/ai/index.ts';
import { Match } from '../src/app/match.ts';
import { Desktop, type Bridge } from '../src/net/desktop.ts';
import { Guest } from '../src/net/guest.ts';
import { Host } from '../src/net/host.ts';
import type { Link } from '../src/net/wire.ts';
import { hashWorld } from '../src/sim/index.ts';

const [players = 8, minutes = 60, seed = 7, role = -1] = process.argv.slice(2).map(Number);
const PORT = 48800, goal = minutes * 600;

let hear: Parameters<Bridge['listen']>[0] = () => {};
const wires = new Wires(e => hear(e), PORT);
const desktop = new Desktop({ host: b => wires.host(b), open: () => wires.open(), join: a => wires.join(a), find: () => wires.find(), describe: b => wires.describe(b), stop: () => void wires.stop(), send: (i, t) => wires.send(i, t), close: i => wires.close(i), listen: h => { hear = h; } });
const pause = (ms = 0): Promise<void> => new Promise(r => { if (ms) setTimeout(r, ms); else setImmediate(r); });
const clock = (tick: number): string => `${Math.floor(tick / 600)}:${String(Math.floor(tick / 10) % 60).padStart(2, '0')}`;

/** Holds everything back for a while, in order. */
function slow(link: Link, ms: number): Link {
  const out: Link = { send: t => { setTimeout(() => link.send(t), ms); }, close: () => link.close(), onText: () => {}, onClose: () => {} };
  link.onText = t => { setTimeout(() => out.onText(t), ms); };
  link.onClose = () => { setTimeout(() => out.onClose(), ms); };
  return out;
}

async function lead(): Promise<void> {
  let match: Match | null = null;
  const host = new Host('Host', 'soak', { start: c => { match = new Match(c, { turns: host }); host.run(match.world); }, said: (_f, t) => console.log(match ? clock(match.world.tick) : 'lobby', t) });
  host.setMatch({ map: 'seven-ruins' });
  await desktop.host({ name: 'Host', build: 'soak', players: 1, seats: 8 }, link => host.connect(link));
  const ends = new Map<number, { tick: number; hash: number }>();
  for (let i = 1; i < players; i++) fork(process.argv[1], [String(players), String(minutes), String(seed), String(i)], { execArgv: process.execArgv }).on('message', m => ends.set(i, m as { tick: number; hash: number }));
  while (host.room.seats.filter(s => s.kind === 'human' && s.ready).length < players) { host.pulse(); await pause(50); }
  console.log(host.start(seed) ?? `${players} players, ${minutes} minutes, seed ${seed}`);
  const m = match as unknown as Match, bot = createBot(0, 'hard'), began = performance.now();
  let next = 6000;
  while (m.world.tick < goal && !m.world.outcome) {
    host.pulse();
    // One tick for each turn of the event loop, so the sockets get their share.
    if (m.tick()) for (const body of bot.think(m.world, m.ctx)) host.submit(0, body);
    if (m.world.tick >= next) { console.log(clock(m.world.tick), `towns ${m.world.towns.length}, companies ${m.world.companies.length}, alive ${m.world.players.filter(p => p.alive).length}`); next += 6000; }
    await pause(host.waiting() ? 2 : 0);
  }
  const hash = hashWorld(m.world), wait = performance.now();
  while (ends.size < players - 1 && performance.now() - wait < 60_000) { host.pulse(); await pause(20); }
  const same = [...ends.values()].filter(e => e.tick === m.world.tick && e.hash === hash).length;
  console.log(`${same + 1} of ${players} ended at ${clock(m.world.tick)} with hash ${hash}. Out of step on the way: ${host.drifts.length}. ${((performance.now() - began) / 1000).toFixed(0)} s.`, m.world.outcome ?? '');
  for (const d of host.drifts) console.log(d);
  host.close(); await pause(500);
  process.exit(same === players - 1 && !host.drifts.length ? 0 : 1);
}

async function follow(): Promise<void> {
  let match: Match | null = null, me = 0, link: Link | null = null, bot = createBot(0, 'hard'), told = false;
  const guest = new Guest(`Guest ${role}`, 'soak', async () => link = slow(await desktop.join(`127.0.0.1:${PORT}`), 10 + role * 8), {
    start: s => { match = new Match(s.config, { turns: s.turns, world: s.world, bots: false }); s.turns.run(match.world); me = s.me; bot = createBot(me, 'hard'); },
    lost: r => { if (!told) console.log(`Guest ${role}: ${r}`); process.exit(0); },
  });
  let breaks = goal / 8 * role;
  for (;;) {
    guest.pulse();
    if (guest.phase === 'lobby' && !guest.room!.seats[guest.seat].ready) { guest.choose({ ready: true }); await pause(100); }
    const m = match as Match | null;
    if (m && !told) {
      let ran = 0;
      while (ran < 20 && m.tick()) { ran++; for (const body of bot.think(m.world, m.ctx)) m.turns.submit(me, body); }
      if (m.world.tick >= breaks && link) { breaks = Infinity; (link as Link).close(); }
      if ((m.world.tick >= goal || m.world.outcome) && !m.turns.behind!()) { told = true; process.send!({ tick: m.world.tick, hash: hashWorld(m.world) }); }
      await pause(ran ? 0 : 2);
    } else await pause(20);
  }
}
await (role < 0 ? lead() : follow());
