/** Times the simulation under load: npm run bench -- [companies on each side] [--late] [--limit]. --late is the war of the Signal Age: tanks, guns, aircraft and standing troops, with computers giving the orders. With --limit it fails when a tick takes so long that the picture would visibly stop. */
import { createWorld, makeContext, step } from '../src/sim/index.ts';
import { quickMatch } from '../src/app/match.ts';
import { addCompany, fullWalls } from '../src/sim/spawn.ts';
import { createBot } from '../src/ai/index.ts';

const each = Number(process.argv[2] ?? 40), late = process.argv.includes('--late'), w = createWorld(quickMatch(7, late ? { maxAge: 6 } : {})), ctx = makeContext();
const kinds = late ? (['spears', 'archers', 'riders', 'siege', 'spears', 'archers', 'riders', 'planes'] as const) : (['spears', 'archers', 'riders'] as const);
if (late) for (const t of w.towns) { t.age = 6; t.people = 100; t.walls = fullWalls(6); w.players[t.owner].goods = { grain: 1e6, timber: 1e6, clay: 1e6, metal: 1e6 }; }
for (const t of w.towns) { w.players[t.owner].goods.grain = 1e6; for (let i = 0; i < each; i++) addCompany(w, ctx, t, kinds[i % kinds.length], late && i % 2 === 0, 0); }
const orders = w.towns.map((t, i) => ({ type: 'attack' as const, player: t.owner, companyIds: w.companies.filter(c => c.owner === t.owner).map(c => c.id), targetId: w.towns[1 - i].id, queue: false }));
// The first ticks look around for the first time. That happens while a match opens, not in play.
for (let i = 0; i < 20; i++) step(w, [], ctx);
const times: number[] = [], bots = late ? w.players.map(p => createBot(p.id, 'hard')) : [];
for (let i = 0; i < 1200; i++) { const t = performance.now(); step(w, i === 0 ? orders : bots.flatMap(b => b.think(w, ctx).map(c => ({ ...c, player: b.player }))), ctx); times.push(performance.now() - t); }
const first = times.shift()!; times.sort((a, b) => a - b);
console.log(`${each * 2} companies. Order tick ${first.toFixed(1)} ms, median ${times[600].toFixed(2)} ms, slowest in 100 ${times[1187].toFixed(2)} ms, worst ${times.at(-1)!.toFixed(1)} ms. A tick has 100 ms.`);
// With computers thinking as well, a late war may take twice that. A tick still has 100 ms.
const most = late ? 50 : 25;
// Test machines are about half as fast as a laptop, so the limits are twice what we want.
if (process.argv.includes('--limit') && (first > 60 || times[1187] > most)) { console.log(`Too slow: an order may take 60 ms and an ordinary tick ${most} ms.`); process.exit(1); }
