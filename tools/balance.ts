/**
 * Plays many computer matches at once and says how the game is balanced.
 * npm run balance -- [matches] [minutes] [--from seed] [--map two-rivers] [--players 2] [--teams] [--levels fierce,hard] [--ages 2] [--gifts] [--favour 0] [--peoples oru,veyle] [--json file]
 *
 * --players seats up to eight, each for themselves, or in two teams with --teams. --map all takes the three maps in turn.
 * --set plays one of the sets below, the ones we judge the game by: npm run balance -- --set long
 * --part 2/3 plays every third match from the second on, and --read adds up the --json files in a folder. GitHub Actions uses both.
 *
 * --levels sets how good each seat is. The seats swap every other match, and once more when every pair of peoples has had its turn, and the report says how often the first level wins.
 * --ages is the last age of the match: 2 for the short one, 6 for all seven.
 * --peoples plays each people by its own rules, and says how often each wins. They take turns on the seats. `all` lets every people meet every other. 'plain' in place of a people is one without rules of its own.
 * --gifts puts three gifts drawn by lot into each side's first Turning, whatever the computer buried. That measures what the
 * gifts are worth, not which ones the computer likes.
 * --favour gives one side a landmark for nothing as soon as it reaches the age of it, each landmark from that age on in turn. Whoever leads builds the
 * most landmarks, so wins with each say little. This says what one is worth.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Match, quickMatch } from '../src/app/match.ts';
import { PEOPLES } from '../src/sim/data/peoples.ts';
import { FORKS, openForks } from '../src/sim/data/ideas.ts';
import { hash2 } from '../src/sim/core/rng.ts';
import { GIFT_KINDS, GOODS, type Age, type Difficulty, type GiftKind, type Goods, type MapKind, type PeopleKind } from '../src/sim/types.ts';
import { LANDMARKS, openLandmarks, type LandmarkKind } from '../src/sim/data/landmarks.ts';
import { peopleOf } from '../src/sim/town.ts';
import { landShare } from '../src/sim/systems/victory.ts';
import { AGES } from '../src/sim/data/ages.ts';
import { roadLoad } from '../src/sim/systems/roads.ts';
import { isShut } from '../src/sim/systems/sea.ts';

/** What one match came to. Times are in minutes, and -1 means it never happened. */
interface Report {
  seed: number; length: number; winner: number; how: string;
  /** How good each seat was. */
  levels: Level[];
  /** Each player's first Turning, second Turning and second town. */
  bronze: number[]; road: number[]; second: number[];
  /** First fight that broke a company, and first time a capital fell. */
  blood: number; capitalFell: number;
  /** Whether the first nation to lose a town still won. */
  comeback: boolean | null;
  gifts: GiftKind[][];
  /** The people on each seat, and the minute in which each seat's capital reached each age. */
  folk: PeopleKind[]; ages: number[][];
  /** Every victory countdown: what for, whose team, and for how many minutes it ran. */
  clocks: { how: string; team: number; at: number; ran: number }[];
  /** Seats play in two teams. */
  teams: boolean;
  /** Minutes at which someone was knocked out, and what else happened: gifts broken, tunnels, pacts made, towns taken. */
  outs: number[]; broken: number; tunnels: number; pacts: number; taken: number;
  /** Share of the map each side owned at the end. */
  land: number[];
  /** Goods in store, people and companies of both players, every five minutes. */
  marks: { at: number; goods: Goods; people: number; companies: number }[];
  cartsSent: number; cartsLost: number; lanes: number; hungry: number;
  /** Share of road-seconds spent full. */
  full: number;
  /** Each player's docks, war boats, bought gifts that came home, seconds of shut port, and trade ships sunk. */
  sea: { docks: number; boats: number; gifts: number; shut: number; sunk: number }[];
  /** The landmark one seat was given, and whether it got far enough to get it. */
  favour: { kind: LandmarkKind; seat: number; had: boolean } | null;
  /** Each player's towns that set out on their wagons, and gifts taken off them on the road. */
  treks: { moves: number; robbed: number }[];
  /** Every idea that was chosen, and what became of landmarks: finished, lost to a faster rival, burnt. */
  ideas: { idea: string; owner: number }[]; landmarks: { kind: string; end: 'done' | 'late' | 'burnt'; owner: number; at: number }[];
}
type Level = Difficulty;
interface Job { seed: number; minutes: number; map: MapKind; levels: Level[]; lots: boolean; ages: Age; peoples: PeopleKind[] | null; players: number; teams: boolean; favour: { kind: LandmarkKind; seat: number } | null }

/** What `plain` stands for: a people that is not in the match, on its own land and without its rules. */
function plainFor(asked: string[]): PeopleKind {
  const as = asked.includes('tamsi') ? 'veyle' : 'tamsi', { name, of, way, towns } = PEOPLES[as];
  PEOPLES[as] = { name, of, way, towns, effects: {} };
  return as;
}

function play({ seed, minutes, map, levels, lots, ages, peoples, players, teams, favour }: Job): Report {
  const config = quickMatch(seed, { map, maxAge: ages, scouts: true });
  if (peoples) config.peoples = true;
  const [a, b] = config.players;
  config.players = Array.from({ length: players }, (_, i) => ({ ...(i % 2 ? b : a), name: `Seat ${i + 1}`, team: teams ? i % 2 : i, controller: 'computer', difficulty: levels[i % levels.length], ...(peoples && { people: (peoples[i] as string) === 'plain' ? plainFor(peoples) : peoples[i] }) }));
  const match = new Match(config), w = match.world, seats = config.players, none = (): number[] => seats.map(() => -1), now = (): number => w.tick / 600;
  const r: Report = { seed, levels: seats.map(p => p.difficulty), length: minutes, winner: -1, how: 'no winner', bronze: none(), road: none(), second: none(), folk: peoples ?? seats.map(p => p.people), ages: seats.map(() => []), clocks: [], teams, outs: [], broken: 0, tunnels: 0, pacts: 0, taken: 0, land: [], blood: -1, capitalFell: -1, comeback: null, gifts: seats.map(() => []), marks: [], cartsSent: 0, cartsLost: 0, lanes: 0, hungry: 0, full: 0, ideas: [], landmarks: [], favour: favour && { ...favour, had: false }, treks: seats.map(() => ({ moves: 0, robbed: 0 })), sea: seats.map(() => ({ docks: 0, boats: 0, gifts: 0, shut: 0, sunk: 0 })) };
  let capitals = w.towns.map(t => t.id), firstLoser = -1, roadSeconds = 0, fullSeconds = 0;
  const first = [...capitals], turnings = seats.map(() => 0);
  while (w.tick < minutes * 600 && !w.outcome) {
    for (const e of match.tick()!) {
      if (e.type === 'turning-finished') {
        const seat = first.indexOf(e.townId);
        if (seat >= 0 && capitals[seat] === e.townId) {
          r.ages[seat].push(now());
          if (turnings[seat]++ === 0) { r.bronze[seat] = now(); 
            const { buried } = w.towns.find(t => t.id === e.townId)!.layers[0];
            if (lots) buried.forEach((b, i) => { b.kind = GIFT_KINDS[Math.floor(hash2(seed, seat * 3 + i, 77) * 6)]; });
            r.gifts[seat] = buried.map(b => b.kind); }
          else if (turnings[seat] === 2) r.road[seat] = now();
        }
      } else if (e.type === 'town-founded') { const o = w.towns.find(t => t.id === e.townId)!.owner; if (r.second[o] < 0) r.second[o] = now(); }
      else if (e.type === 'town-captured') {
        r.taken++;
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
      else if (e.type === 'gift-lost') r.broken++;
      else if (e.type === 'tunnel-started') r.tunnels++;
      else if (e.type === 'pact' && e.made) r.pacts++;
      else if (e.type === 'player-out') r.outs.push(now());
      else if (e.type === 'victory-clock') { if (e.running) r.clocks.push({ how: e.how, team: e.team, at: now(), ran: -1 }); else { const c = r.clocks.findLast(c => c.how === e.how && c.team === e.team && c.ran < 0); if (c) c.ran = now() - c.at; } }
      else if (e.type === 'hungry') r.hungry++;
      else if (e.type === 'idea-chosen') r.ideas.push({ idea: e.idea, owner: e.player });
      else if (e.type === 'landmark-finished') { const l = w.landmarks.find(l => l.id === e.landmarkId); if (l) r.landmarks.push({ kind: l.kind, end: 'done', owner: l.owner, at: now() }); }
      else if (e.type === 'landmark-lost') r.landmarks.push({ kind: e.kind, end: e.by === null ? 'burnt' : 'late', owner: e.owner, at: now() });
    }
    if (w.tick % 10 === 0) for (const t of w.towns) { const s = r.sea[t.owner]; if (isShut(t)) s.shut++; s.docks = Math.max(s.docks, t.plots.filter(p => p?.kind === 'dock').length); }
    if (w.tick % 10 === 0) for (const road of w.roads) { roadSeconds++; if (roadLoad(w, road) >= 0.95) fullSeconds++; }
    const gets = r.favour, home = gets && !gets.had && w.tick % 10 === 0 ? w.towns.find(t => t.capital && t.owner === gets.seat && t.age >= LANDMARKS[gets.kind].age) : undefined;
    // It stands in a corner of the map, in nobody's way.
    if (gets && home) { gets.had = true; w.landmarks = w.landmarks.filter(l => l.kind !== gets.kind); w.landmarks.push({ id: w.nextId++, owner: gets.seat, kind: gets.kind, townId: home.id, x: 14, z: 14, progress: 1, health: LANDMARKS[gets.kind].health }); w.map.version++; }
    if (w.tick % 3000 === 0) for (const p of w.players) r.marks.push({ at: now(), goods: { ...p.goods }, people: w.towns.reduce((n, t) => n + (t.owner === p.id ? peopleOf(w, t) : 0), 0), companies: w.companies.filter(c => c.owner === p.id).length });
  }
  r.length = now(); r.full = roadSeconds ? fullSeconds / roadSeconds : 0;
  for (const c of r.clocks) if (c.ran < 0) c.ran = now() - c.at;
  r.land = [...new Set(seats.map(p => p.team))].map(t => landShare(w, t));
  if (w.outcome) { r.winner = w.outcome.team ?? -1; r.how = w.outcome.how; }
  if (firstLoser >= 0 && r.winner >= 0) r.comeback = w.players[firstLoser].team === r.winner;
  return r;
}

/** The sets we judge the game by, as the arguments one would type. The workflow in .github/workflows/balance.yml plays them on several machines. */
const SETS: Record<string, string> = {
  short: '144 40 --peoples all --map all',
  long: '96 80 --ages 6 --map all',
  four: '36 80 --ages 6 --players 4 --map all',
  'short-four': '48 60 --players 4 --map all',
  ruins: '96 40 --map seven-ruins',
  landmarks: '800 80 --ages 6 --map all --favour 0',
  'late-landmarks': '320 80 --ages 6 --map all --favour 4',
  // Each level against the one below it, in both lengths of match.
  'calm-easy': '120 60 --peoples all --map all --levels calm,easy',
  'steady-calm': '120 60 --peoples all --map all --levels steady,calm',
  'fair-steady': '120 60 --peoples all --map all --levels fair,steady',
  'hard-fair': '120 60 --peoples all --map all --levels hard,fair',
  'fierce-hard': '120 60 --peoples all --map all --levels fierce,hard',
  'long-calm-easy': '72 90 --ages 6 --peoples all --map all --levels calm,easy',
  'long-steady-calm': '72 90 --ages 6 --peoples all --map all --levels steady,calm',
  'long-fair-steady': '72 90 --ages 6 --peoples all --map all --levels fair,steady',
  'long-hard-fair': '72 90 --ages 6 --peoples all --map all --levels hard,fair',
  'long-fierce-hard': '72 90 --ages 6 --peoples all --map all --levels fierce,hard',
  'short-eight': '24 90 --players 8 --map all',
  eight: '24 100 --ages 6 --players 8 --map all',
  gifts: '200 40 --gifts',
  wagons: '120 80 --ages 6 --map all --peoples tamsi,plain',
  peoples: '216 80 --ages 6 --peoples all --map all',
};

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
  const count = (list: string[]): string => { const n = new Map<string, number>(); for (const k of list) n.set(k, (n.get(k) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${c}`).join(', ') || 'none'; };
  line('Matches', `${all.length}, with a winner ${percent(won.length, all.length)}, seat 1 wins ${percent(won.filter(r => r.winner === 0).length, won.length)}`);
  line('15 to 25 minutes', percent(won.filter(r => r.length >= 15 && r.length <= 25).length, all.length));
  out.push('Minutes, as low tenth / middle / high tenth');
  line('  Length', spread(all.map(r => (r.winner < 0 ? -1 : r.length))));
  line('Won by', count(all.map(r => r.how)));
  line('  Bronze Age', spread(all.flatMap(r => r.bronze)));
  line('  Second town', spread(all.flatMap(r => r.second)));
  line('  Road Age', spread(all.flatMap(r => r.road)));
  for (let a = 3; a <= AGES.length - 1; a++) if (all.some(r => r.ages.some(x => x.length >= a))) line(`  ${AGES[a].name}`, `${spread(all.map(r => Math.min(...r.ages.map(x => x[a - 1] ?? 999))).map(x => (x === 999 ? -1 : x)))}, by every seat left ${percent(all.filter(r => r.ages.every(x => x.length >= a)).length, all.length)}`);
  line('  First company broken', spread(all.map(r => r.blood)));
  line('  First capital falls', spread(all.map(r => r.capitalFell)));
  line('First to lose a town wins', percent(all.filter(r => r.comeback).length, all.filter(r => r.comeback !== null).length));
  line('Roads', `full ${percent(mean(all.map(r => r.full)), 1)} of the time, ${mean(all.map(r => r.lanes)).toFixed(1)} lanes a match, ${percent(mean(all.map(r => r.cartsLost)), mean(all.map(r => r.cartsSent)))} of carts lost, ${mean(all.map(r => r.hungry)).toFixed(1)} companies went hungry`);
  const clocks = all.flatMap(r => r.clocks);
  line('Countdowns', (['conquest', 'deep-roots', 'long-view'] as const).map(h => { const c = clocks.filter(c => c.how === h); return `${h} ${c.length} (${all.filter(r => r.how === h && r.clocks.some(c => c.how === h)).length} won)`; }).join(', '));
  line('In a match', `${mean(all.map(r => r.taken)).toFixed(1)} towns taken, ${mean(all.map(r => r.tunnels)).toFixed(1)} tunnels, ${mean(all.map(r => r.broken)).toFixed(1)} gifts broken, ${mean(all.map(r => r.pacts)).toFixed(1)} pacts, ${mean(all.map(r => r.outs.length)).toFixed(1)} knocked out`);
  for (const at of [5, 10, 15, 20, 25, 30, 40, 50, 60]) {
    const m = all.flatMap(r => r.marks.filter(k => k.at === at));
    if (m.length) line(`At ${at} minutes`, `${GOODS.map(g => `${g} ${Math.round(mean(m.map(k => k.goods[g])))}`).join(', ')}, people ${Math.round(mean(m.map(k => k.people)))}, companies ${mean(m.map(k => k.companies)).toFixed(1)}`);
  }
  const picks = won.map(r => r.gifts[r.winner]).filter(g => g?.length);
  line('Winners\' first burials', GIFT_KINDS.map(k => `${k} ${percent(picks.filter(g => g.includes(k)).length, picks.length)}`).join(', '));
  const sides = all.flatMap(r => (r.winner < 0 ? [] : r.gifts.map((g, i) => ({ g, won: r.winner === i })))).filter(s => s.g.length);
  line('Wins with each buried', GIFT_KINDS.map(k => { const s = sides.filter(x => x.g.includes(k)); return `${k} ${s.length ? percent(s.filter(x => x.won).length, s.length) : '-'}`; }).join(', '));
  // How often whoever had it won. The two sides of a fork should be close, whatever both are.
  const won1 = (r: Report, seat: number): boolean => r.winner >= 0 && (r.teams ? seat % 2 : seat) === r.winner, rate = (list: boolean[]): string => (list.length ? `${percent(list.filter(Boolean).length, list.length)} of ${list.length}` : 'never');
  line('Ideas, and wins with each', `${(mean(all.map(r => r.ideas.length))).toFixed(1)} a match`);
  for (const [kind] of Object.entries(FORKS)) line(`  ${kind}`, openForks(kind as GiftKind).map(f => f.map(i => `${i} ${rate(all.flatMap(r => r.ideas.filter(x => x.idea === i).map(x => won1(r, x.owner))))}`).join(' or ')).join(', '));
  const marks = all.flatMap(r => r.landmarks);
  line('Landmarks', (['done', 'late', 'burnt'] as const).map(e => `${e} ${(marks.filter(l => l.end === e).length / all.length).toFixed(1)}`).join(', ') + ' a match');
  line('  wins with each', [...new Set(marks.map(l => l.kind))].map(k => `${k} ${rate(all.flatMap(r => r.landmarks.filter(l => l.kind === k && l.end === 'done').map(l => won1(r, l.owner))))}`).join(', '));
  for (const e of ['done', 'late', 'burnt'] as const) line(`  ${e}`, count(marks.filter(l => l.end === e).map(l => l.kind)));
  const more = won.filter(r => r.folk.length === 2).map(r => ({ r, n: [0, 1].map(o => r.landmarks.filter(l => l.end === 'done' && l.owner === o).length) })).filter(x => x.n[0] !== x.n[1]);
  line('Wins with more landmarks', percent(more.filter(x => x.n[x.r.winner] > x.n[1 - x.r.winner]).length, more.length));
  return out.join('\n');
}

if (process.send) process.on('message', (job: Job) => process.send!(play(job)));
else {
  const given = process.argv.slice(2), set = given.includes('--set') ? SETS[given[given.indexOf('--set') + 1]] : '';
  if (set === undefined) throw new Error(`The sets are ${Object.keys(SETS).join(', ')}`);
  // What is typed comes after the set, so it wins.
  const { values: o, positionals } = parseArgs({ args: [...set.split(' ').filter(Boolean), ...given], allowPositionals: true, options: { set: { type: 'string' }, part: { type: 'string', default: '1/1' }, read: { type: 'string' }, from: { type: 'string', default: '1' }, map: { type: 'string', default: 'two-rivers' }, levels: { type: 'string', default: 'hard,hard' }, ages: { type: 'string', default: '2' }, gifts: { type: 'boolean', default: false }, favour: { type: 'string' }, peoples: { type: 'string' }, players: { type: 'string', default: '2' }, teams: { type: 'boolean', default: false }, json: { type: 'string' } } });
  const [part, parts] = o.part.split('/').map(Number), count = Number(positionals[0] ?? 200), minutes = Number(positionals[1] ?? 40), pair = o.levels.split(',') as Level[];
  const seats = Number(o.players), folk = o.peoples ? (o.peoples === 'all' ? (['oru', 'keth', 'tamsi', 'veyle'] as PeopleKind[]) : (o.peoples.split(',') as PeopleKind[])) : null;
  const maps: MapKind[] = o.map === 'all' ? ['two-rivers', 'broken-ridge', 'seven-ruins'] : [o.map as MapKind];
  /** Pairs of two take turns until everyone has met everyone else on both seats. More players simply move round the table. */
  const pairs = folk && seats === 2 ? (folk.length === 2 ? [[folk[0], folk[1]], [folk[1], folk[0]]] : folk.flatMap(a => folk.filter(b => b !== a).map(b => [a, b]))) : null;
  const seated = (i: number): PeopleKind[] | null => (pairs ? pairs[i % pairs.length] : folk && Array.from({ length: seats }, (_, s) => folk[(s + i) % folk.length]));
  const tried = o.favour === undefined ? [] : openLandmarks().filter(k => LANDMARKS[k].age >= Number(o.favour));
  const jobs: Job[] = Array.from({ length: count }, (_, i) => ({ seed: Number(o.from) + i, minutes, map: maps[Math.floor(i / (pairs?.length ?? 1)) % maps.length], players: seats, teams: o.teams, levels: (i + Math.floor(i / (pairs?.length ?? count))) % 2 ? [pair[1], pair[0]] : pair, lots: o.gifts, ages: Number(o.ages) as Age, peoples: seated(i), favour: tried.length ? { kind: tried[(i >> 1) % tried.length], seat: i % 2 } : null })).filter((_, i) => i % parts === part - 1);
  const done: Report[] = [], began = performance.now();
  if (o.read) for (const f of readdirSync(o.read).filter(f => f.endsWith('.json'))) done.push(...(JSON.parse(readFileSync(join(o.read, f), 'utf8')) as Report[]));
  else await Promise.all(Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url)), next = (): void => { const job = jobs.shift(); if (job) child.send(job); else { child.disconnect(); resolve(); } };
    child.on('message', (r: Report) => { done.push(r); console.error(`${done.length} of ${done.length + jobs.length}+: seed ${r.seed}, ${r.length.toFixed(1)} minutes, ${r.how}`); next(); });
    child.on('exit', code => { if (code) reject(new Error(`A match crashed with code ${code}`)); });
    next();
  })));
  done.sort((a, b) => a.seed - b.seed);
  if (o.json) writeFileSync(o.json, JSON.stringify(done));
  console.log(summary(done));
  if (pair[0] !== pair[1]) {
    const won = done.filter(r => r.winner >= 0);
    console.log(`${pair[0]} beats ${pair[1]}`.padEnd(26), percent(won.filter(r => r.levels[r.winner] === pair[0]).length, won.length), `of ${won.length}. ${done.length - won.length} never ended`);
  }
  // Whoever comes to a late age is ahead already, so the wins of everyone who got there stand beside it.
  const reached = (age: number): string => { const there = done.filter(r => r.winner >= 0).flatMap(r => r.ages.flatMap((a, seat) => (a.length >= age ? [seat === r.winner] : []))); return percent(there.filter(Boolean).length, there.length); };
  for (const kind of tried) {
    const had = done.filter(r => r.winner >= 0 && r.favour?.kind === kind && r.favour.had);
    console.log(`  given ${kind}`.padEnd(26), `wins ${percent(had.filter(r => r.winner === r.favour!.seat).length, had.length)} of ${had.length}, everyone of that age ${reached(LANDMARKS[kind].age)}`);
  }
  if (folk) for (const f of new Set(folk)) {
    // One seat of each match against another people. With more than two players a fair share of the wins is less than half.
    const met = done.filter(r => r.winner >= 0 && r.folk.includes(f) && r.folk.some(x => x !== f)), wins = met.filter(r => r.folk.some((x, i) => x === f && (o.teams ? i % 2 : i) === r.winner)).length;
    const s = done.flatMap(r => r.sea.filter((_, i) => r.folk[i] === f)), n = (k: keyof (typeof s)[number]): string => mean(s.map(x => x[k])).toFixed(1);
    const by = [...new Set(folk)].filter(x => x !== f && seats === 2).map(x => { const m = met.filter(r => r.folk.includes(x)); return `${x} ${percent(m.filter(r => r.folk[r.winner] === f).length, m.length)}`; }).join(', ');
    console.log(`${f} wins`.padEnd(26), `${percent(wins, met.length)} of ${met.length}${by && `, against ${by}`}. At sea ${n('docks')} docks, ${n('boats')} war boats, ${n('gifts')} gifts bought, port shut ${n('shut')} s, ${n('sunk')} trade ships sunk`);
    const t = done.flatMap(r => r.treks.filter((_, i) => r.folk[i] === f));
    if (t.some(x => x.moves)) console.log(`${f} on the road`.padEnd(26), `${mean(t.map(x => x.moves)).toFixed(1)} moves, ${mean(t.map(x => x.robbed)).toFixed(1)} gifts robbed`);
  }
  console.log(`${((performance.now() - began) / 1000).toFixed(0)} seconds`);
}
