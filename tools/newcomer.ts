/**
 * A newcomer who plays the first match by its lessons, against each level: npm run newcomer -- [seeds] [levels] [--from seed].
 * It says how steep the levels are for people, which matches between computers cannot. Easy should be won nearly always, and the next level sometimes.
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Match } from '../src/app/match.ts';
import { checkCommand, type Command, type CommandBody } from '../src/sim/index.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { cellOf } from '../src/sim/geometry.ts';
import { homesIn, peopleOf } from '../src/sim/town.ts';
import { DIFFICULTIES, GIFT_KINDS, type Difficulty, type UnitKind } from '../src/sim/types.ts';
import { current, newSeen, STEPS, watch, type Lesson } from '../src/ui/guide.ts';
import { firstConfig } from '../src/ui/setup.ts';

/** Someone who does what the lesson says and little else, with an order every `pause` ticks. Returns the minute each step was done. */
export function follow(minutes: number, pause = 30, seed = 7, level: Difficulty = 'easy'): { times: Record<string, number>; match: Match } {
  const config = firstConfig(seed);
  config.players[1].difficulty = level;
  const match = new Match(config), w = match.world, times: Record<string, number> = {};
  const l: Lesson = { world: w, me: 0, selected: new Set(), seen: newSeen() };
  const send = (body: CommandBody): boolean => { if (checkCommand(w, { ...body, player: 0 } as Command, match.ctx)) return false; match.turns.submit(0, body); return true; };
  let step = 0;
  while (w.tick < minutes * 600 && !w.outcome) {
    match.tick(); watch(l);
    while (step < STEPS.length && STEPS[step].done(l)) times[STEPS[step++].id] = w.tick / 600;
    // People are slow: one thing every few seconds.
    if (w.tick % pause || step >= STEPS.length) continue;
    const id = current(l, step)!.id, t = w.towns.find(t => t.owner === 0 && t.capital);
    if (!t) break;
    const mine = w.companies.filter(c => c.owner === 0 && !c.scouts && c.state !== 'broken' && c.state !== 'mustering'), companyIds = mine.map(c => c.id);
    const put = (kind: Extract<CommandBody, { type: 'build' }>['kind']): boolean => send({ type: 'build', townId: t.id, plot: t.plots.indexOf(null), kind });
    const call = (kind: UnitKind): boolean => send({ type: 'muster', townId: t.id, kind, standing: false });
    // Told once, a player goes on to the next smoke, and sends the scouts home after the last.
    const eyes = w.companies.find(c => c.owner === 0 && c.scouts && c.state === 'ready' && c.order.type === 'hold'), smoke = eyes && [...w.map.finds!].sort((a, b) => dist(a.x, a.z, eyes.x, eyes.z) - dist(b.x, b.z, eyes.x, eyes.z))[0];
    if (eyes && (id === 'scouts' || times.scouts)) { if (!smoke) send({ type: 'send-home', companyIds: [eyes.id], queue: false }); else if (dist(smoke.x, smoke.z, eyes.x, eyes.z) > 12) send({ type: 'move', companyIds: [eyes.id], x: smoke.x, z: smoke.z, fx: 0, fz: 1, queue: false }); }
    if (id === 'look') l.seen.moved = true;
    else if (id === 'town') l.selected = new Set([t.id]);
    else if (id === 'cut') l.seen.cut = true;
    else if (id.startsWith('build-')) put(id.slice(6) as 'kiln');
    else if (id === 'bury') { const at = (k: string): number => t.plots.findIndex(p => p?.kind === k); send({ type: 'turn', townId: t.id, bury: [at('kiln'), at('granary'), at('well')] }); }
    else if (id === 'again') {
      if (peopleOf(w, t) >= homesIn(t) && t.plots.every(p => !p || p.progress >= 1)) put('house');
      const ready = t.plots.map((p, i) => ({ p, i })).filter(x => x.p && x.p.progress >= 1 && x.p.kind !== 'barracks' && (GIFT_KINDS as readonly string[]).includes(x.p.kind)).map(x => x.i), next = GIFT_KINDS.find(k => k !== 'barracks' && !t.plots.some(p => p?.kind === k));
      if (ready.length >= 3) send({ type: 'turn', townId: t.id, bury: ready.slice(0, 3) }); else if (next) put(next);
    }
    else if (id === 'spears') call('spears');
    else if (id === 'found') { for (let a = 0; a < 40; a++) if (send({ type: 'found-town', fromId: t.id, x: Math.round(t.x + Math.sin(a) * (112 + a)), z: Math.round(t.z + Math.cos(a) * (112 + a)) })) break; }
    else if (id === 'road') l.selected = new Set(w.roads.filter(r => r.owner === 0).map(r => r.id));
    else if (id === 'lane') send({ type: 'add-lane', roadId: w.roads.find(r => r.owner === 0)?.id ?? 0 });
    else if (id === 'march') {
      const out = [...Array(60).keys()].map(i => ({ x: t.x + Math.sin(i + w.tick / 300) * (100 + i * 3), z: t.z + Math.cos(i + w.tick / 300) * (100 + i * 3) })).find(p => p.x > 20 && p.z > 20 && p.x < 490 && p.z < 490 && w.land[cellOf(w.map, p.x, p.z)] === 0 && w.map.ground[cellOf(w.map, p.x, p.z)] < 3);
      if (out && mine.every(c => c.order.type === 'hold' && dist(c.x, c.z, out.x, out.z) > 20)) send({ type: 'move', companyIds, ...out, fx: 1, fz: 0, queue: false });
    } else if (id === 'army' || id === 'win') {
      const siege = w.companies.filter(c => c.owner === 0 && c.kind === 'siege').length, all = w.companies.filter(c => c.owner === 0 && !c.scouts).length;
      if (id === 'army' && mine.some(c => c.order.type === 'hold' && dist(c.x, c.z, t.x, t.z) > 60)) send({ type: 'move', companyIds, x: t.x, z: t.z + 45, fx: 0, fz: 1, queue: false });
      if (peopleOf(w, t) >= homesIn(t) && t.plots.every(p => !p || p.progress >= 1)) put('house');
      if (siege < 2) call('siege'); else if (all < 10) { if (!call('spears')) call('archers'); }
      // The second town gives its people too, as the lesson says.
      const second = w.towns.find(o => o.owner === 0 && !o.capital && !o.free);
      if (second && all < 10) {
        const kind = !second.plots.some(p => p?.kind === 'barracks') ? 'barracks' : peopleOf(w, second) >= homesIn(second) && second.plots.every(p => !p || p.progress >= 1) ? 'house' : null;
        if (kind) send({ type: 'build', townId: second.id, plot: second.plots.indexOf(null), kind }); else send({ type: 'muster', townId: second.id, kind: 'spears', standing: false });
      }
      const idle = mine.filter(c => c.order.type === 'hold'), foe = w.towns.find(o => o.owner !== 0), far = idle.filter(c => dist(c.x, c.z, t.x, t.z) > 60).map(c => c.id);
      // Everyone together, as the lesson says. After a failed attack they gather at home first.
      if (id === 'win' && foe && idle.length >= 8 && idle.some(c => c.kind === 'siege')) send({ type: 'attack', companyIds: idle.map(c => c.id), targetId: foe.id, queue: false });
      else if (id === 'win' && far.length) send({ type: 'move', companyIds: far, x: t.x, z: t.z + 45, fx: 0, fz: 1, queue: false });
    }
  }
  return { times, match };
}

interface Job { seed: number; level: Difficulty; pause: number }
interface Result extends Job { team: number; minutes: number }
const run = (job: Job): Result => { const { world } = follow(50, job.pause, job.seed, job.level).match; return { ...job, team: world.outcome?.team ?? -1, minutes: world.tick / 600 }; };

const here = fileURLToPath(import.meta.url);
if (process.argv[1] !== here) { /* A test wants only the newcomer. */ }
else if (process.send) process.on('message', (job: Job) => process.send!(run(job)));
else {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { from: { type: 'string', default: '1' } } });
  const seeds = Number(positionals[0] ?? 12), levels = positionals[1] ? positionals[1].split(',') as Difficulty[] : DIFFICULTIES, done: Result[] = [];
  // Quick hands and slow ones: an order every three seconds, or every eight.
  const jobs = levels.flatMap(level => Array.from({ length: seeds }, (_, i) => [30, 80].map(pause => ({ seed: Number(values.from) + i, level, pause }))).flat());
  await Promise.all(Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => new Promise<void>((resolve, reject) => {
    const child = fork(here), next = (): void => { const job = jobs.shift(); if (job) child.send(job); else { child.disconnect(); resolve(); } };
    child.on('message', (r: Result) => { done.push(r); next(); });
    child.on('exit', code => { if (code) reject(new Error(`A match crashed with code ${code}`)); });
    next();
  })));
  for (const level of levels) for (const pause of [30, 80]) {
    const all = done.filter(r => r.level === level && r.pause === pause), won = all.filter(r => r.team === 0).map(r => r.minutes).sort((a, b) => a - b);
    console.log(`${level}, an order every ${pause / 10} s`.padEnd(30), `wins ${won.length} of ${all.length}${won.length ? `, in ${won[won.length >> 1].toFixed(1)} minutes` : ''}. ${all.filter(r => r.team < 0).length} open after 50`);
  }
}
