/** Times the simulation under load: npm run bench -- [companies on each side] [--limit]. With --limit it fails when a tick takes so long that the picture would visibly stop. */
import { createWorld, makeContext, step } from '../src/sim/index.ts';
import { quickMatch } from '../src/app/match.ts';
import { addCompany } from '../src/sim/spawn.ts';

const each = Number(process.argv[2] ?? 40), w = createWorld(quickMatch(7)), ctx = makeContext(), kinds = ['spears', 'archers', 'riders'] as const;
for (const t of w.towns) { w.players[t.owner].goods.grain = 1e6; for (let i = 0; i < each; i++) addCompany(w, ctx, t, kinds[i % 3], false, 0); }
const orders = w.towns.map((t, i) => ({ type: 'attack' as const, player: t.owner, companyIds: w.companies.filter(c => c.owner === t.owner).map(c => c.id), targetId: w.towns[1 - i].id, queue: false }));
// The first ticks look around for the first time. That happens while a match opens, not in play.
for (let i = 0; i < 20; i++) step(w, [], ctx);
const times: number[] = [];
for (let i = 0; i < 1200; i++) { const t = performance.now(); step(w, i === 0 ? orders : [], ctx); times.push(performance.now() - t); }
const first = times.shift()!; times.sort((a, b) => a - b);
console.log(`${each * 2} companies. Order tick ${first.toFixed(1)} ms, median ${times[600].toFixed(2)} ms, slowest in 100 ${times[1187].toFixed(2)} ms, worst ${times.at(-1)!.toFixed(1)} ms. A tick has 100 ms.`);
// Test machines are about half as fast as a laptop, so the limits are twice what we want.
if (process.argv.includes('--limit') && (first > 60 || times[1187] > 25)) { console.log('Too slow: an order may take 60 ms and an ordinary tick 25 ms.'); process.exit(1); }
