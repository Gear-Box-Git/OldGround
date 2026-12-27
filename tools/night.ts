/**
 * A night of matches of every kind between computers, to find faults: npm run night -- [how many] [--from seed] [--hours most].
 *
 * The seed alone decides how many play, on which land, for how many ages, in which teams and as which peoples. Each match
 * is played the way the screen plays it, with its ticks worked out in pieces, and is saved and opened again several times.
 * An opened copy goes on beside the match in whole ticks, and both must stay the same to the last bit.
 */
import { availableParallelism } from 'node:os';
import { getHeapStatistics } from 'node:v8';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { loadMatch, Match, quickMatch, saveMatch } from '../src/app/match.ts';
import { hash2 } from '../src/sim/core/rng.ts';
import { hashWorld } from '../src/sim/index.ts';
import { DIFFICULTIES, type Age, type MatchConfig, type PeopleKind } from '../src/sim/types.ts';
import { look } from './look.ts';

interface Result { seed: number; kind: string; minutes: string; how: string; copies: number; slowest: number; heap: number; save: number; trouble: string[] }
/** Ticks from one save to the next, and how long each copy plays on beside the match. */
const SAVE_EVERY = 4000, BESIDE = 1500;
/** A match may keep this many megabytes, and this many minutes long it may be. */
const MOST_HEAP = 250, LONGEST = { 2: 35, 6: 75 } as const;

function configOf(seed: number): MatchConfig {
  let n = 0;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(hash2(seed, n++, 311) * list.length)];
  const players = pick([2, 2, 2, 3, 4, 4, 5, 6, 7, 8]), maxAge = pick<Age>([2, 6, 6]), peoples = pick([true, true, false]), teams = players > 3 ? pick([0, 0, 2, 3]) : 0;
  const base = quickMatch(seed, { map: pick(['two-rivers', 'broken-ridge', 'seven-ruins'] as const), maxAge, scouts: pick([true, true, false]) });
  if (peoples) base.peoples = true;
  base.players = Array.from({ length: players }, (_, i) => ({ name: `Seat ${i + 1}`, people: pick<PeopleKind>(['oru', 'keth', 'tamsi', 'veyle']), team: teams ? i % teams : i, controller: 'computer', difficulty: pick(DIFFICULTIES) }));
  // Now and then somebody sits there and does nothing.
  if (pick([1, 0, 0, 0, 0, 0])) base.players[0].controller = 'human';
  return base;
}

function play(seed: number): Result {
  const config = configOf(seed), m = new Match(config), w = m.world, trouble: string[] = [], end = LONGEST[config.maxAge as 2 | 6] * 600;
  let slowest = 0, copies = 0, save = 0, heap = 0, copy: Match | null = null;
  try {
    while (w.tick < end && !w.outcome) {
      // Some ticks are begun early and broken off anywhere, as on the screen.
      if (w.tick % 3) for (let i = 0; i < w.tick % 5; i++) m.ahead(0.2);
      if (w.tick % SAVE_EVERY === 0 && w.tick > 0) { const text = saveMatch(m); save = Math.max(save, text.length / 1e6); copy = loadMatch(text); copies++; }
      const t = performance.now(); m.tick(); slowest = Math.max(slowest, performance.now() - t);
      if (copy) {
        while (copy.world.tick < w.tick) copy.tick();
        if (w.tick % 250 === 0 && hashWorld(copy.world) !== hashWorld(w)) { trouble.push(`the saved copy went its own way by tick ${w.tick}`); copy = null; }
        else if (w.tick % SAVE_EVERY === BESIDE) copy = null;
      }
      if (w.tick % 200 === 0) { const b = look(w); if (b) { trouble.push(`tick ${w.tick}: ${b}`); break; } }
      if (w.tick % 3000 === 2999) heap = Math.max(heap, getHeapStatistics().used_heap_size / 1e6);
    }
  } catch (e) { trouble.push(`tick ${w.tick}: ${e instanceof Error ? e.stack : e}`); }
  if (heap > MOST_HEAP) trouble.push(`it kept ${heap.toFixed(0)} MB`);
  return { seed, kind: `${config.players.length} on ${config.map}, ${config.maxAge + 1} ages`, minutes: (w.tick / 600).toFixed(1), how: w.outcome?.how ?? 'no winner', copies, slowest: Math.round(slowest), heap: Math.round(heap), save: +save.toFixed(1), trouble };
}

if (isMainThread) {
  const flag = (name: string, or: number): number => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : Number(process.argv[i + 1]); };
  const count = Number(process.argv[2] ?? 12), first = flag('from', 1), stop = performance.now() + flag('hours', 12) * 3.6e6, results: Result[] = [];
  let next = first;
  await Promise.all(Array.from({ length: Math.min(count, availableParallelism()) }, () => new Promise<void>((done, fail) => {
    const w = new Worker(new URL(import.meta.url));
    const more = (): void => { if (next < first + count && performance.now() < stop) w.postMessage(next++); else void w.terminate().then(() => done()); };
    w.on('message', (r: Result) => { results.push(r); console.log(`${results.length}. seed ${r.seed}: ${r.kind}, ${r.minutes} min, ${r.how}, ${r.copies} copies, slowest ${r.slowest} ms, ${r.heap} MB, save ${r.save} MB${r.trouble.map(t => `\n   TROUBLE ${t}`).join('')}`); more(); });
    w.on('error', fail); more();
  })));
  const bad = results.filter(r => r.trouble.length);
  console.log(`${results.length} matches, ${(results.reduce((a, r) => a + Number(r.minutes), 0) / 60).toFixed(0)} hours of play, ${results.reduce((a, r) => a + r.copies, 0)} saves opened again, ${results.filter(r => r.how === 'no winner').length} without a winner, ${bad.length} with trouble${bad.length ? `: seeds ${bad.map(r => r.seed).join(', ')}` : ''}.`);
  process.exit(bad.length ? 1 : 0);
} else parentPort!.on('message', (seed: number) => parentPort!.postMessage(play(seed)));
