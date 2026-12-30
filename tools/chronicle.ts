/**
 * Plays whole Chronicles between computers and says how they go.
 * npm run chronicle -- [stories] [--from seed] [--difficulty fair] [--seat steady] [--people oru] [--minutes 70] [--until 7] [--part 1/3] [--json file] [--read folder] [--tell]
 *
 * The player's seat is a computer as good as its rivals, so it should win about half of its matches. --seat gives it a level of its own. --tell prints each story.
 * It ends with an error when a match throws, a story does not get to its end, or the map between two matches makes no sense.
 */
import { fork } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Match } from '../src/app/match.ts';
import { wholeGifts } from '../src/campaign/growth.ts';
import { chronicleRules as rules, sidesOf } from '../src/campaign/rules.ts';
import { faultsOf } from '../src/campaign/faults.ts';
import { MATCHES } from '../src/campaign/types.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { hash2 } from '../src/sim/core/rng.ts';
import { landShare, seatOf, viewShare } from '../src/sim/systems/victory.ts';
import { DIFFICULTIES, type Difficulty, type PeopleKind, type World } from '../src/sim/types.ts';

interface Played {
  match: number; march: string; rivals: number; allies: number; length: number; won: boolean; how: string; age: number;
  /** Shares of the land when it began and when it ended, ours and theirs, against the share that wins. */
  land: [number, number]; ends: [number, number]; goal: number;
  /** Strength of the armies of both sides at the start, in companies, and towns that take orders. */
  armies: [number, number]; towns: [number, number];
  /** Metres between the capital and the nearest rival's. */
  apart: number;
  /** Countdowns that ran in the first two minutes. */
  early: string[];
  /** Towns whose road to the capital could not be laid. */
  roadless: number;
  seatFell: boolean; milliseconds: number;
}
interface Report { seed: number; people: PeopleKind; map: string; played: Played[]; end: { towns: number; free: number; ruins: number; from: number; veterans: number; oldest: number; gifts: number; nations: number; gone: number }; faults: string[]; story: string[] }
interface Job { seed: number; difficulty: Difficulty; seat?: Difficulty; people: PeopleKind; minutes: number; until: number }

function tell({ seed, difficulty, seat = difficulty, people, minutes, until }: Job): Report {
  let c = rules.begin({ people, difficulty, seed }, `s${seed}`, 0);
  const r: Report = { seed, people, map: c.land.map, played: [], end: null as never, faults: [], story: [] };
  const check = (when: string): void => { for (const f of faultsOf(c)) r.faults.push(`${when}: ${f}`); };
  check('at the beginning');
  while (c.chapters.length < until && c.marches.length) {
    const no = c.chapters.length + 1, march = c.marches[Math.floor(hash2(seed, no, 3) * c.marches.length)], sides = sidesOf(c, march.id), config = rules.matchFor(c, march.id);
    config.players[0].controller = 'computer'; config.players[0].difficulty = seat;
    r.story.push(`Match ${no}. ${c.marches.map(m => `${m === march ? '>' : ' '} ${m.title}: ${m.text}`).join('\n           ')}`);
    const began = performance.now(), m = new Match(config), w = m.world, ours = [0, ...sides.allies], early = new Set<string>();
    const men = (side: readonly number[]): number => w.companies.filter(k => side.includes(k.owner) && !k.scouts).reduce((n, k) => n + 1 + k.rank * 0.15, 0), led = (side: readonly number[]): number => w.towns.filter(t => side.includes(t.owner) && !t.free).length;
    const seats = [0, ...sides.rivals].map(p => seatOf(w, p)!), start = { armies: [men(ours), men(sides.rivals)] as [number, number], towns: [led(ours), led(sides.rivals)] as [number, number], roadless: w.towns.filter(t => !t.capital && !t.free && !w.players[t.owner].role && !w.roads.some(o => o.a === t.id)).length };
    let land: [number, number] = [0, 0], goal = 1, fell = false;
    const shares = (world: World): [number, number] => [landShare(world, 0), landShare(world, 1)];
    while (!w.outcome && w.tick < minutes * 600 && w.players[0].alive) {
      m.tick();
      if (w.tick === 30) { land = shares(w); goal = viewShare(w); }
      if (w.tick < 1200) for (const k of w.clocks) early.add(`${k.how} ${k.team}`);
      if (w.tick % 50 === 0 && seatOf(w, 0)?.owner !== 0) fell = true;
    }
    c = rules.after(c, w, 0);
    const told = c.chapters.at(-1);
    if (told?.match !== no) { r.faults.push(`match ${no} was not told`); break; }
    if (rules.after(c, w, 0) !== c) r.faults.push(`match ${no} was told twice`);
    r.played.push({ match: no, march: march.id.split('-')[0], rivals: sides.rivals.length, allies: sides.allies.length, length: w.tick / 600, won: told.won, how: w.outcome?.how ?? (w.players[0].alive ? 'no winner' : 'out'), age: told.age, land, ends: shares(w), goal, ...start, apart: Math.round(Math.min(...seats.slice(1).map(s => dist(s.x, s.z, seats[0].x, seats[0].z)))), early: [...early], seatFell: fell, milliseconds: performance.now() - began });
    r.story.push(`        ${told.won ? 'Won' : 'Lost'} by ${r.played.at(-1)!.how} after ${(w.tick / 600).toFixed(0)} minutes. ${told.lines.join(' ')}`);
    if (!w.outcome && w.players[0].alive) r.faults.push(`match ${no} had no winner after ${minutes} minutes`);
    check(`after match ${no}`);
  }
  if (until >= MATCHES && c.chapters.length !== MATCHES) r.faults.push('the story did not end');
  const mine = c.towns.filter(t => t.nation === 0), marks = new Set([...c.towns.flatMap(t => [t.since, t.taken?.match ?? 0]), ...c.ruins.map(u => u.fell ?? 0), ...c.veterans.map(v => v.since)].filter(n => n > 0 && n <= MATCHES));
  r.end = { towns: mine.length, free: mine.filter(t => t.free).length, ruins: c.ruins.filter(u => u.fell !== null).length, from: marks.size, veterans: c.veterans.length, oldest: c.veterans.length ? Math.min(...c.veterans.map(v => v.since)) : 0, gifts: wholeGifts(c.towns.find(t => t.nation === 0 && t.capital)!.layers), nations: c.nations.filter((_, i) => c.towns.some(t => t.nation === i)).length, gone: c.nations.filter(n => n.gone).length };
  return r;
}

const mean = (a: number[]): number => a.reduce((n, x) => n + x, 0) / (a.length || 1), percent = (n: number, of = 1): string => `${Math.round((n / (of || 1)) * 100)}%`;
const spread = (a: number[]): string => { const s = [...a].sort((x, y) => x - y), at = (q: number): string => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(0) : '-'); return `${at(0.1)} / ${at(0.5)} / ${at(0.9)}`; };
const count = (list: string[]): string => { const n = new Map<string, number>(); for (const k of list) n.set(k, (n.get(k) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${c}`).join(', ') || 'none'; };

function summary(all: Report[]): string {
  const out: string[] = [], line = (name: string, value: string): void => { out.push(`${name.padEnd(22)} ${value}`); }, played = all.flatMap(r => r.played);
  line('Chronicles', `${all.length}, ${all.filter(r => r.played.length === MATCHES && !r.faults.length).length} to the end without a fault. The player's seat won ${percent(played.filter(p => p.won).length, played.length)} of ${played.length} matches`);
  for (let n = 1; n <= MATCHES; n++) {
    const p = played.filter(p => p.match === n), pair = (of: (x: Played) => [number, number], show: (x: number) => string): string => `${show(mean(p.map(x => of(x)[0])))} to ${show(mean(p.map(x => of(x)[1])))}`;
    if (!p.length) continue;
    line(`Match ${n}`, `won ${percent(p.filter(x => x.won).length, p.length)}, minutes ${spread(p.map(x => x.length))}, by ${count(p.map(x => x.how))}, capital fell ${percent(p.filter(x => x.seatFell).length, p.length)}`);
    line('  at the start', `towns ${pair(x => x.towns, x => x.toFixed(1))}, companies ${pair(x => x.armies, x => x.toFixed(1))}, land ${pair(x => x.land, x => percent(x))} (at most ${percent(Math.max(...p.map(x => Math.max(...x.land) / x.goal)))} of what wins), ${Math.round(mean(p.map(x => x.apart)))} m apart`);
    line('  marches', `${count(p.map(x => x.march))}. Early countdowns: ${count(p.flatMap(x => x.early))}. Roads missing ${p.reduce((s, x) => s + x.roadless, 0)}`);
  }
  // Whoever has won should not simply go on winning.
  const next = all.flatMap(r => r.played.slice(1).map((p, i) => ({ before: r.played[i].won, won: p.won })));
  line('After a win', `${percent(next.filter(x => x.before && x.won).length, next.filter(x => x.before).length)} of the next are won, after a defeat ${percent(next.filter(x => !x.before && x.won).length, next.filter(x => !x.before).length)}`);
  line('Wins in a story', count(all.map(r => String(r.played.filter(p => p.won).length))));
  const end = (of: (e: Report['end']) => number): string => mean(all.map(r => of(r.end))).toFixed(1);
  line('At the end', `${end(e => e.towns)} towns (${end(e => e.free)} free), ${end(e => e.ruins)} ruins of the story, ${end(e => e.veterans)} veterans, the oldest from match ${end(e => e.oldest)}, ${end(e => e.gifts)} gifts under the capital, ${end(e => e.nations)} nations stand and ${end(e => e.gone)} are gone`);
  line('Matches on the map', `${end(e => e.from)} of 7 left something that can be seen, ${Math.min(...all.map(r => r.end.from))} at least`);
  for (const r of all) for (const f of r.faults) line(`FAULT, seed ${r.seed}`, f);
  return out.join('\n');
}

if (process.send) process.on('message', (job: Job) => { process.send!(tell(job)); });
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { from: { type: 'string', default: '1' }, difficulty: { type: 'string', default: 'fair' }, seat: { type: 'string' }, people: { type: 'string' }, minutes: { type: 'string', default: '70' }, until: { type: 'string', default: '7' }, part: { type: 'string', default: '1/1' }, json: { type: 'string' }, read: { type: 'string' }, tell: { type: 'boolean', default: false } } });
  if (![o.difficulty, o.seat ?? o.difficulty].every(d => (DIFFICULTIES as readonly string[]).includes(d))) throw new Error(`The strengths are ${DIFFICULTIES.join(', ')}`);
  const [part, parts] = o.part.split('/').map(Number), folk: PeopleKind[] = o.people ? [o.people as PeopleKind] : ['oru', 'keth', 'tamsi', 'veyle'], done: Report[] = [], began = performance.now();
  const jobs: Job[] = Array.from({ length: Number(positionals[0] ?? 4) }, (_, i) => ({ seed: Number(o.from) + i, difficulty: o.difficulty as Difficulty, seat: (o.seat ?? o.difficulty) as Difficulty, people: folk[i % folk.length], minutes: Number(o.minutes), until: Number(o.until) })).filter((_, i) => i % parts === part - 1);
  if (o.read) for (const f of readdirSync(o.read).filter(f => f.endsWith('.json'))) done.push(...(JSON.parse(readFileSync(join(o.read, f), 'utf8')) as Report[]));
  else await Promise.all(Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url)), next = (): void => { const job = jobs.shift(); if (job) child.send(job); else { child.disconnect(); resolve(); } };
    child.on('message', (r: Report) => { done.push(r); console.error(`seed ${r.seed}, ${r.people} on ${r.map}: ${r.played.map(p => `${p.won ? 'won' : 'lost'} ${p.length.toFixed(0)}`).join(', ')}, ${Math.round(r.played.reduce((s, p) => s + p.milliseconds, 0) / 1000)} s${r.faults.length ? `, ${r.faults.length} faults` : ''}`); next(); });
    child.on('exit', code => { if (code) reject(new Error(`A Chronicle crashed with code ${code}`)); });
    next();
  })));
  done.sort((a, b) => a.seed - b.seed);
  if (o.json) writeFileSync(o.json, JSON.stringify(done));
  if (o.tell) for (const r of done) console.log(`\n${r.people} on ${r.map}, seed ${r.seed}\n${r.story.join('\n')}`);
  console.log(`\n${summary(done)}\n${((performance.now() - began) / 1000).toFixed(0)} seconds`);
  if (done.some(r => r.faults.length)) process.exitCode = 1;
}
