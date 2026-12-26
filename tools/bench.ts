/** Times the simulation under load: npm run bench -- [companies on each side] */
import { createWorld, makeContext, step } from '../src/sim/index.ts';
import { quickMatch } from '../src/app/match.ts';
import { addCompany } from '../src/sim/spawn.ts';

const each = Number(process.argv[2] ?? 40), w = createWorld(quickMatch(7)), ctx = makeContext(), kinds = ['spears', 'archers', 'riders'] as const;
for (const t of w.towns) { w.players[t.owner].goods.grain = 1e6; for (let i = 0; i < each; i++) addCompany(w, ctx, t, kinds[i % 3], false, 0); }
const orders = w.towns.map((t, i) => ({ type: 'attack' as const, player: t.owner, companyIds: w.companies.filter(c => c.owner === t.owner).map(c => c.id), targetId: w.towns[1 - i].id, queue: false }));
const times: number[] = [];
for (let i = 0; i < 1200; i++) { const t = performance.now(); step(w, i === 0 ? orders : [], ctx); times.push(performance.now() - t); }
const first = times.shift()!; times.sort((a, b) => a - b);
console.log(`${each * 2} companies. Order tick ${first.toFixed(1)} ms, median ${times[600].toFixed(2)} ms, slowest in 100 ${times[1187].toFixed(2)} ms, worst ${times.at(-1)!.toFixed(1)} ms. A tick has 100 ms.`);
