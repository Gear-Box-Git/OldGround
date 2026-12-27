/**
 * One network match between machines, without a screen:
 *   npm run apart -- host [guests] [computers] [minutes] [speed]
 *   npm run apart -- join <address> <name> [milliseconds that each tick takes at least]
 * Start the host, then the guests on other machines. Everyone tells the hash of the same last tick, and
 * the host ends with an error unless all of them are the same. `speed` 1 is the pace of a real match.
 * tools/apart.sh puts each player on a network of its own on one Linux machine, with a real router between.
 */
import { Wires } from '../electron/wires.ts';
import { createBot } from '../src/ai/index.ts';
import { Match } from '../src/app/match.ts';
import { Desktop, type Bridge } from '../src/net/desktop.ts';
import { Guest } from '../src/net/guest.ts';
import { Host } from '../src/net/host.ts';
import { hashWorld } from '../src/sim/index.ts';

const [role, ...rest] = process.argv.slice(2);
let hear: Parameters<Bridge['listen']>[0] = () => {};
const wires = new Wires(e => hear(e));
const desktop = new Desktop({ host: b => wires.host(b), join: a => wires.join(a), open: () => wires.open(), find: () => wires.find(), describe: b => wires.describe(b), stop: () => void wires.stop(), send: (i, t) => wires.send(i, t), close: i => wires.close(i), listen: h => { hear = h; } });
const rested = (ms = 0): Promise<void> => new Promise(r => { if (ms) setTimeout(r, ms); else setImmediate(r); });
const at = (tick: number): string => `${Math.floor(tick / 600)}:${String(Math.floor(tick / 10) % 60).padStart(2, '0')}`;
/** The last thing a guest says, in the talk of the match, so that nothing but the game's own connection is needed. */
const END = 'ended ';

async function host([guests = 1, computers = 0, minutes = 5, speed = 1]: number[]): Promise<void> {
  const goal = minutes * 600, ends = new Map<string, string>(), waits = new Map<string, number>();
  let match: Match | null = null;
  const h = new Host('Host', 'apart', {
    start: (c, _me, world) => { match = new Match(c, { turns: h, world }); h.run(match.world); },
    said: (from, text) => { if (from && text.startsWith(END)) ends.set(from, text.slice(END.length)); else console.log(match ? at(match.world.tick) : 'lobby', from ?? '-', text); },
  }, () => performance.now() * speed);
  h.setMatch({ map: 'seven-ruins', maxAge: 6, seed: 7 });
  for (let i = 0; i < computers; i++) h.setSeat(7 - i, { kind: 'computer', difficulty: 'hard' });
  const { port, addresses } = await desktop.host({ name: 'Host', build: 'apart', players: 1, seats: 8 }, link => h.connect(link));
  console.log(`Port ${port} on ${addresses.join(', ')}`);
  if (process.env.WAY) console.log('The way in:', JSON.stringify(await desktop.open()));
  while (h.room.seats.filter(s => s.kind === 'human' && s.ready).length <= guests) { h.pulse(); await rested(50); }
  console.log(h.start() ?? `${guests + 1} people and ${computers} computers, ${minutes} minutes`);
  const m = match as unknown as Match, bot = createBot(0, 'fair'), began = performance.now();
  let due = performance.now(), pulsed = 0, told = 3000, slowest = 0, busy = 0;
  while (m.world.tick < goal && !m.world.outcome) {
    const now = performance.now();
    if (now - pulsed > 500 / speed) { pulsed = now; h.pulse(); }
    const why = h.waiting();
    if (now >= due) {
      if (m.tick()) { for (const body of bot.think(m.world, m.ctx)) h.submit(0, body); due = Math.max(due + 100 / speed, now - 200); const took = performance.now() - now; busy += took; slowest = Math.max(slowest, took); }
      else if (why) { waits.set(why, (waits.get(why) ?? 0) + 1); await rested(2); }
    }
    if (m.world.tick >= told) { told += 3000; console.log(at(m.world.tick), `after ${((now - began) / 1000).toFixed(0)} s: ages ${m.world.players.map(p => Math.max(0, ...m.world.towns.filter(t => t.owner === p.id).map(t => t.age)) + 1).join('')}, ${m.world.towns.length} towns, ${m.world.companies.length} companies, ${(busy / m.world.tick).toFixed(1)} ms a tick, ${slowest.toFixed(0)} at most`); }
    await rested(due - performance.now() > 2 ? 1 : 0);
  }
  const mine = `${m.world.tick} ${hashWorld(m.world)}`, people = h.room.seats.filter((s, i) => i && s.kind === 'human' && !s.away).map(s => s.name), wait = performance.now();
  // Someone may have taken a long wait for the end, and says so again later.
  while (people.some(n => ends.get(n) !== mine) && performance.now() - wait < 60_000) { h.pulse(); await rested(20); }
  const good = people.filter(n => ends.get(n) === mine);
  console.log(`Host at ${mine}. In step: ${good.join(', ') || 'nobody'}. Not: ${people.filter(n => !good.includes(n)).map(n => `${n} at ${ends.get(n) ?? '?'}`).join(', ') || 'nobody'}. Put right on the way: ${h.drifts.length}. ${((performance.now() - began) / 1000).toFixed(0)} s.`, m.world.outcome ?? '');
  for (const d of h.drifts) console.log(d);
  for (const [why, n] of waits) if (n > 20) console.log(`${why}: ${(n * 2 / 1000).toFixed(0)} s`);
  h.close(); await wires.stop();
  process.exit(good.length === guests && !h.drifts.length ? 0 : 1);
}

async function join(address: string, name: string, work: number): Promise<void> {
  let match: Match | null = null, me = 0, bot = createBot(0, 'fair'), told = false, seen = -1, still = 0;
  const g = new Guest(name, 'apart', () => desktop.join(address), {
    start: s => { match = new Match(s.config, { turns: s.turns, world: s.world, bots: false }); s.turns.run(match.world); me = s.me; bot = createBot(me, 'fair'); console.log(`${name} is in at ${at(match.world.tick)}`); },
    lost: r => { console.log(`${name}: ${r}`); process.exit(told ? 0 : 1); },
  });
  setInterval(() => g.pulse(), 500);
  for (;;) {
    if (g.phase === 'lobby' && !g.room!.seats[g.seat].ready) { g.choose({ ready: true }); await rested(200); }
    const m = match as Match | null;
    let ran = 0;
    // A slow machine is one that needs so long for a tick. Its own work counts, or a fast-forwarded match would make it slower and slower.
    for (let from = performance.now(); m && ran < 12 && m.tick(); from = performance.now()) {
      ran++; for (const body of bot.think(m.world, m.ctx)) m.turns.submit(me, body);
      while (performance.now() < from + work);
    }
    // The host stops at its last tick. Nothing new for two seconds, with the line still up, is the end.
    if (m && m.world.tick !== seen) { seen = m.world.tick; still = performance.now(); told = false; } else if (m && !told && g.why() === null && performance.now() - still > 2000) { told = true; g.say(`${END}${m.world.tick} ${hashWorld(m.world)}`); }
    await rested(ran ? 0 : 3);
  }
}
if (role === 'host') await host(rest.map(Number));
else if (role === 'join') await join(rest[0], rest[1] ?? 'Guest', Number(rest[2] ?? 0));
else { console.error('host [guests] [computers] [minutes] [speed], or join <address> <name> [work]'); process.exit(2); }
