/**
 * Plays many computer matches at once and says how the game is balanced.
 * npm run balance -- [matches] [minutes] [--from seed] [--map two-rivers] [--levels hard,fair] [--ages 2] [--gifts] [--peoples oru,veyle] [--json file]
 *
 * --levels sets how good each seat is. The seats swap every other match, and the report says how often the first level wins.
 * --ages is the last age of the match: 2 for the short one, 6 for all seven.
 * --peoples plays each people by its own rules, and says which of the two wins. They swap seats every other match. 'plain' in place of a people is one without rules of its own.
 * --gifts puts three gifts drawn by lot into each side's first Turning, whatever the computer buried. That measures what the
 * gifts are worth, not which ones the computer likes.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Match, quickMatch } from '../src/app/match.ts';
import { PEOPLES } from '../src/sim/data/peoples.ts';
import { FORKS, openForks } from '../src/sim/data/ideas.ts';
import { hash2 } from '../src/sim/core/rng.ts';
import { GIFT_KINDS, GOODS, type Age, type GiftKind, type Goods, type MapKind, type PeopleKind } from '../src/sim/types.ts';
import { peopleOf } from '../src/sim/town.ts';
import { roadLoad } from '../src/sim/systems/roads.ts';
import { isShut } from '../src/sim/systems/sea.ts';

/** What one match came to. Times are in minutes, and -1 means it never happened. */
interface Report {
  seed: number; length: number; winner: number; how: string;
  /** Each player's first Turning, second Turning and second town. */
  bronze: number[]; road: number[]; second: number[];
  /** First fight that broke a company, and first time a capital fell. */
  blood: number; capitalFell: number;
  /** Whether the first nation to lose a town still won. */
  comeback: boolean | null;
  gifts: GiftKind[][];
  /** Goods in store, people and companies of both players, every five minutes. */
  marks: { at: number; goods: Goods; people: number; companies: number }[];
  cartsSent: number; cartsLost: number; lanes: number; hungry: number;
  /** Share of road-seconds spent full. */
  full: number;
  /** Each player's docks, war boats, bought gifts that came home, seconds of shut port, and trade ships sunk. */
  sea: { docks: number; boats: number; gifts: number; shut: number; sunk: number }[];
  /** Each player's towns that set out on their wagons, and gifts taken off them on the road. */
  treks: { moves: number; robbed: number }[];
  /** Every idea that was chosen, and what became of landmarks: finished, lost to a faster rival, burnt. */
  ideas: string[]; landmarks: { kind: string; end: 'done' | 'late' | 'burnt'; owner: number; at: number }[];
}
type Level = 'easy' | 'fair' | 'hard';
interface Job { seed: number; minutes: number; map: MapKind; levels: Level[]; lots: boolean; ages: Age; peoples: PeopleKind[] | null }

/** What `plain` stands for: a people that is not in the match, on its own land and without its rules. */
function plainFor(asked: string[]): PeopleKind {
  const as = asked.includes('tamsi') ? 'veyle' : 'tamsi', { name, of, way, towns } = PEOPLES[as];
  PEOPLES[as] = { name, of, way, towns, effects: {} };
  return as;
}

function play({ seed, minutes, map, levels, lots, ages, peoples }: Job): Report {
  const config = quickMatch(seed, { map, maxAge: ages, scouts: true });
  if (peoples) config.peoples = true;
  config.players.forEach((p, i) => { p.controller = 'computer'; p.difficulty = levels[i]; if (peoples) p.people = (peoples[i] as string) === 'plain' ? plainFor(peoples) : peoples[i]; });
  const match = new Match(config), w = match.world, now = (): number => w.tick / 600;
  const r: Report = { seed, length: minutes, winner: -1, how: 'no winner', bronze: [-1, -1], road: [-1, -1], second: [-1, -1], blood: -1, capitalFell: -1, comeback: null, gifts: [[], []], marks: [], cartsSent: 0, cartsLost: 0, lanes: 0, hungry: 0, full: 0, ideas: [], landmarks: [], treks: [0, 1].map(() => ({ moves: 0, robbed: 0 })), sea: [0, 1].map(() => ({ docks: 0, boats: 0, gifts: 0, shut: 0, sunk: 0 })) };
  let capitals = w.towns.map(t => t.id), firstLoser = -1, roadSeconds = 0, fullSeconds = 0;
  const first = [...capitals], turnings = [0, 0];
  while (w.tick < minutes * 600 && !w.outcome) {
    for (const e of match.tick()!) {
      if (e.type === 'turning-finished') {
        const seat = first.indexOf(e.townId);
        if (seat >= 0 && capitals[seat] === e.townId) {
          if (turnings[seat]++ === 0) { r.bronze[seat] = now(); 
            const { buried } = w.towns.find(t => t.id === e.townId)!.layers[0];
            if (lots) buried.forEach((b, i) => { b.kind = GIFT_KINDS[Math.floor(hash2(seed, seat * 3 + i, 77) * 6)]; });
            r.gifts[seat] = buried.map(b => b.kind); }
          else if (turnings[seat] === 2) r.road[seat] = now();
        }
      } else if (e.type === 'town-founded') { const o = w.towns.find(t => t.id === e.townId)!.owner; if (r.second[o] < 0) r.second[o] = now(); }
      else if (e.type === 'town-captured') {
        if (firstLoser < 0) firstLoser = e.from;
        if (capitals.includes(e.townId) && r.capitalFell < 0) r.capitalFell = now();
        capitals = capitals.map(id => (id === e.townId ? -1 : id));
      } else if (e.type === 'broke' && r.blood < 0) r.blood = now();
      else if (e.type === 'goods-arrived') r.cartsSent++;
      else if (e.type === 'cart-lost') { r.cartsLost++; r.cartsSent++; if (e.ship) r.sea[e.owner].sunk++; }
      else if (e.type === 'gift-landed') r.sea[w.towns.find(t => t.id === e.townId)!.owner].gifts++;
      else if (e.type === 'mustered') { const c = w.companies.find(c => c.id === e.companyId); if (c?.kind === 'ships') r.sea[c.owner].boats++; }
      else if (e.type === 'town-moving' || e.type === 'wagon-robbed') { const t = w.towns.find(t => t.id === e.townId); if (t) r.treks[t.owner][e.type === 'town-moving' ? 'moves' : 'robbed']++; }
      else if (e.type === 'lane-finished') r.lanes++;
      else if (e.type === 'hungry') r.hungry++;
      else if (e.type === 'idea-chosen') r.ideas.push(e.idea);
      else if (e.type === 'landmark-finished') { const l = w.landmarks.find(l => l.id === e.landmarkId); if (l) r.landmarks.push({ kind: l.kind, end: 'done', owner: l.owner, at: now() }); }
      else if (e.type === 'landmark-lost') r.landmarks.push({ kind: e.kind, end: e.by === null ? 'burnt' : 'late', owner: e.owner, at: now() });
    }
    if (w.tick % 10 === 0) for (const t of w.towns) { const s = r.sea[t.owner]; if (isShut(t)) s.shut++; s.docks = Math.max(s.docks, t.plots.filter(p => p?.kind === 'dock').length); }
    if (w.tick % 10 === 0) for (const road of w.roads) { roadSeconds++; if (roadLoad(w, road) >= 0.95) fullSeconds++; }
    if (w.tick % 3000 === 0) for (const p of w.players) r.marks.push({ at: now(), goods: { ...p.goods }, people: w.towns.reduce((n, t) => n + (t.owner === p.id ? peopleOf(w, t) : 0), 0), companies: w.companies.filter(c => c.owner === p.id).length });
  }
  r.length = now(); r.full = roadSeconds ? fullSeconds / roadSeconds : 0;
  if (w.outcome) { r.winner = w.outcome.team ?? -1; r.how = w.outcome.how; }
  if (firstLoser >= 0 && r.winner >= 0) r.comeback = firstLoser === r.winner;
  return r;
}

const mean = (a: number[]): number => a.reduce((n, x) => n + x, 0) / (a.length || 1);
/** Lowest tenth, middle and highest tenth. */
function spread(a: number[]): string {
  const s = a.filter(x => x >= 0).sort((x, y) => x - y), at = (q: number): string => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(1) : '-');
  return `${at(0.1)} / ${at(0.5)} / ${at(0.9)}${s.length < a.length ? `  (${a.length - s.length} of ${a.length} never)` : ''}`;
}
const percent = (n: number, of: number): string => `${of ? Math.round((n / of) * 100) : 0}%`;

function summary(all: Report[]): string {
  const won = all.filter(r => r.winner >= 0), out: string[] = [];
  const line = (name: string, value: string): void => { out.push(`${name.padEnd(26)} ${value}`); };
  line('Matches', `${all.length}, with a winner ${percent(won.length, all.length)}, seat 1 wins ${percent(won.filter(r => r.winner === 0).length, won.length)}`);
  line('15 to 25 minutes', percent(won.filter(r => r.length >= 15 && r.length <= 25).length, all.length));
  out.push('Minutes, as low tenth / middle / high tenth');
  line('  Length', spread(all.map(r => (r.winner < 0 ? -1 : r.length))));
  line('  Bronze Age', spread(all.flatMap(r => r.bronze)));
  line('  Second town', spread(all.flatMap(r => r.second)));
  line('  Road Age', spread(all.flatMap(r => r.road)));
  line('  First company broken', spread(all.map(r => r.blood)));
  line('  First capital falls', spread(all.map(r => r.capitalFell)));
  line('First to lose a town wins', percent(all.filter(r => r.comeback).length, all.filter(r => r.comeback !== null).length));
  line('Roads', `full ${percent(mean(all.map(r => r.full)), 1)} of the time, ${mean(all.map(r => r.lanes)).toFixed(1)} lanes a match, ${percent(mean(all.map(r => r.cartsLost)), mean(all.map(r => r.cartsSent)))} of carts lost, ${mean(all.map(r => r.hungry)).toFixed(1)} companies went hungry`);
  for (const at of [5, 10, 15, 20, 25]) {
    const m = all.flatMap(r => r.marks.filter(k => k.at === at));
    if (m.length) line(`At ${at} minutes`, `${GOODS.map(g => `${g} ${Math.round(mean(m.map(k => k.goods[g])))}`).join(', ')}, people ${Math.round(mean(m.map(k => k.people)))}, companies ${mean(m.map(k => k.companies)).toFixed(1)}`);
  }
  const picks = won.map(r => r.gifts[r.winner]).filter(g => g?.length);
  line('Winners\' first burials', GIFT_KINDS.map(k => `${k} ${percent(picks.filter(g => g.includes(k)).length, picks.length)}`).join(', '));
  const sides = all.flatMap(r => (r.winner < 0 ? [] : r.gifts.map((g, i) => ({ g, won: r.winner === i })))).filter(s => s.g.length);
  line('Wins with each buried', GIFT_KINDS.map(k => { const s = sides.filter(x => x.g.includes(k)); return `${k} ${s.length ? percent(s.filter(x => x.won).length, s.length) : '-'}`; }).join(', '));
  const count = (list: string[]): string => { const n = new Map<string, number>(); for (const k of list) n.set(k, (n.get(k) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${c}`).join(', ') || 'none'; };
  line('Ideas', `${(mean(all.map(r => r.ideas.length))).toFixed(1)} a match`);
  for (const [kind] of Object.entries(FORKS)) line(`  ${kind}`, openForks(kind as GiftKind).map(f => f.map(i => `${i} ${all.reduce((n, r) => n + r.ideas.filter(x => x === i).length, 0)}`).join(' or ')).join(', '));
  const marks = all.flatMap(r => r.landmarks);
  line('Landmarks', (['done', 'late', 'burnt'] as const).map(e => `${e} ${(marks.filter(l => l.end === e).length / all.length).toFixed(1)}`).join(', ') + ' a match');
  for (const e of ['done', 'late', 'burnt'] as const) line(`  ${e}`, count(marks.filter(l => l.end === e).map(l => l.kind)));
  const more = won.map(r => ({ r, n: [0, 1].map(o => r.landmarks.filter(l => l.end === 'done' && l.owner === o).length) })).filter(x => x.n[0] !== x.n[1]);
  line('Wins with more landmarks', percent(more.filter(x => x.n[x.r.winner] > x.n[1 - x.r.winner]).length, more.length));
  return out.join('\n');
}

if (process.send) process.on('message', (job: Job) => process.send!(play(job)));
else {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { from: { type: 'string', default: '1' }, map: { type: 'string', default: 'two-rivers' }, levels: { type: 'string', default: 'fair,fair' }, ages: { type: 'string', default: '2' }, gifts: { type: 'boolean', default: false }, peoples: { type: 'string' }, json: { type: 'string' } } });
  const count = Number(positionals[0] ?? 200), minutes = Number(positionals[1] ?? 40), pair = o.levels.split(',') as Level[];
  const folk = o.peoples ? (o.peoples.split(',') as PeopleKind[]) : null;
  const jobs: Job[] = Array.from({ length: count }, (_, i) => ({ seed: Number(o.from) + i, minutes, map: o.map as MapKind, levels: i % 2 ? [pair[1], pair[0]] : pair, lots: o.gifts, ages: Number(o.ages) as Age, peoples: folk && (i % 2 ? [folk[1], folk[0]] : folk) }));
  const done: Report[] = [], began = performance.now();
  await Promise.all(Array.from({ length: Math.min(count, availableParallelism()) }, () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url)), next = (): void => { const job = jobs.shift(); if (job) child.send(job); else { child.disconnect(); resolve(); } };
    child.on('message', (r: Report) => { done.push(r); next(); });
    child.on('exit', code => { if (code) reject(new Error(`A match crashed with code ${code}`)); });
    next();
  })));
  done.sort((a, b) => a.seed - b.seed);
  if (o.json) writeFileSync(o.json, JSON.stringify(done));
  console.log(summary(done));
  if (pair[0] !== pair[1]) {
    const won = done.filter(r => r.winner >= 0);
    console.log(`${pair[0]} beats ${pair[1]}`.padEnd(26), percent(won.filter(r => r.winner === (r.seed - Number(o.from)) % 2).length, won.length));
  }
  if (folk) {
    const won = done.filter(r => r.winner >= 0), seat = (r: Report, i: number): number => (r.seed - Number(o.from) + i) % 2;
    if (folk[0] !== folk[1]) console.log(`${folk[0]} beats ${folk[1]}`.padEnd(26), percent(won.filter(r => r.winner === seat(r, 0)).length, won.length));
    folk.forEach((f, i) => { const s = done.map(r => r.sea[seat(r, i)]), n = (k: keyof (typeof s)[number]): string => mean(s.map(x => x[k])).toFixed(1); console.log(`${f} at sea`.padEnd(26), `${n('docks')} docks, ${n('boats')} war boats, ${n('gifts')} gifts bought, port shut ${n('shut')} s, ${n('sunk')} trade ships sunk`); });
    folk.forEach((f, i) => { const s = done.map(r => r.treks[seat(r, i)]); if (s.some(x => x.moves)) console.log(`${f} on the road`.padEnd(26), `${mean(s.map(x => x.moves)).toFixed(1)} moves, ${mean(s.map(x => x.robbed)).toFixed(1)} gifts robbed`); });
  }
  console.log(`${((performance.now() - began) / 1000).toFixed(0)} seconds`);
}
