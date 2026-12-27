/** Plays computer against computer without a screen. npm run match -- [seed] [minutes] [last age, 0 to 6] */
import { Match, quickMatch } from '../src/app/match.ts';
import { AGES } from '../src/sim/data/ages.ts';
import { hashWorld } from '../src/sim/index.ts';
import type { Age } from '../src/sim/types.ts';
import { peopleOf } from '../src/sim/town.ts';

const seed = Number(process.argv[2] ?? 1), minutes = Number(process.argv[3] ?? 25);
const config = quickMatch(seed, process.argv[4] ? { maxAge: Number(process.argv[4]) as Age } : {});
for (const p of config.players) p.controller = 'computer';
const match = new Match(config), w = match.world, began = performance.now();
const clock = (): string => `${Math.floor(w.tick / 600)}:${String(Math.floor(w.tick / 10) % 60).padStart(2, '0')}`;
while (w.tick < minutes * 600 && !w.outcome) {
  for (const e of match.tick()!) {
    if (['turning-finished', 'town-founded', 'town-captured', 'broke', 'cart-lost', 'player-out', 'match-over', 'lane-finished'].includes(e.type)) console.log(clock(), JSON.stringify(e));
  }
  if (w.tick % 1200 === 0) for (const p of w.players) {
    const towns = w.towns.filter(t => t.owner === p.id), g = p.goods;
    console.log(`${clock()}  ${p.name.padEnd(5)} ${AGES[Math.max(0, ...towns.map(t => t.age))].name}, towns ${towns.length}, people ${towns.reduce((n, t) => n + peopleOf(w, t), 0)}, companies ${w.companies.filter(c => c.owner === p.id).length}, grain ${g.grain | 0} timber ${g.timber | 0} clay ${g.clay | 0} metal ${g.metal | 0}`);
  }
}
console.log(w.outcome ?? 'no winner yet', `hash ${hashWorld(w)}`, `${((performance.now() - began) / w.tick).toFixed(3)} ms a tick`);
