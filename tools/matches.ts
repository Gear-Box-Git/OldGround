/**
 * Plays whole matches between computers and looks for trouble: npm run matches -- [how many] [minutes].
 * Each is saved and opened again halfway, and both copies must end alike. The matches are shared out over the processors.
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { loadMatch, Match, quickMatch, saveMatch } from '../src/app/match.ts';
import { hashWorld, type World } from '../src/sim/index.ts';

interface Result { seed: number; minutes: string; how: string; winner: string; slowest: string; trouble: string[] }

function look(w: World): string | null {
  const bad = (v: unknown, path: string): string | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? null : `${path} is ${v}`;
    if (v instanceof Uint8Array || typeof v !== 'object' || v === null) return null;
    if (v instanceof Float32Array) return v.every(Number.isFinite) ? null : `${path} holds a broken number`;
    for (const [k, x] of Object.entries(v)) { const b = bad(x, `${path}.${k}`); if (b) return b; }
    return null;
  };
  for (const p of w.players) for (const [g, n] of Object.entries(p.goods)) if (n < -1e-6) return `player ${p.id} owes ${-n} ${g}`;
  return bad(w, 'world');
}

function play(seed: number, minutes: number): Result {
  const config = quickMatch(seed, { map: (['two-rivers', 'broken-ridge', 'seven-ruins'] as const)[seed % 3] });
  for (const p of config.players) p.controller = 'computer';
  const m = new Match(config), w = m.world, trouble: string[] = [], end = minutes * 600;
  let slowest = 0, copy: Match | null = null;
  try {
    while (w.tick < end && !w.outcome) {
      const t = performance.now(); m.tick(); slowest = Math.max(slowest, performance.now() - t);
      if (copy) { copy.tick(); if (w.tick % 500 === 0 && hashWorld(copy.world) !== hashWorld(w)) { trouble.push(`the saved copy went its own way by tick ${w.tick}`); copy = null; } }
      if (w.tick === end / 2) copy = loadMatch(saveMatch(m));
      if (w.tick % 200 === 0) { const b = look(w); if (b) { trouble.push(`tick ${w.tick}: ${b}`); break; } }
    }
  } catch (e) { trouble.push(`tick ${w.tick}: ${e instanceof Error ? e.stack : e}`); }
  return { seed, minutes: (w.tick / 600).toFixed(1), how: w.outcome?.how ?? 'no winner yet', winner: w.players.find(p => p.team === w.outcome?.team)?.name ?? '-', slowest: `${slowest.toFixed(0)} ms`, trouble };
}

if (isMainThread) {
  const count = Number(process.argv[2] ?? 12), minutes = Number(process.argv[3] ?? 25), results: Result[] = [];
  let next = 1;
  await Promise.all(Array.from({ length: Math.min(count, availableParallelism()) }, () => new Promise<void>((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: minutes });
    const more = (): void => { if (next <= count) w.postMessage(next++); else void w.terminate().then(() => done()); };
    w.on('message', (r: Result) => { results.push(r); more(); }); w.on('error', fail); more();
  })));
  results.sort((a, b) => a.seed - b.seed);
  console.table(results.map(({ trouble, ...r }) => ({ ...r, trouble: trouble.length })));
  for (const r of results) for (const t of r.trouble) console.log(`seed ${r.seed}: ${t}`);
  process.exit(results.some(r => r.trouble.length) ? 1 : 0);
} else parentPort!.on('message', (seed: number) => parentPort!.postMessage(play(seed, workerData as number)));
