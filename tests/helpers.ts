import { Match, quickMatch } from '../src/app/match.ts';
import { createWorld, makeContext, step, type Command, type MatchConfig, type SimContext, type SimEvent, type World } from '../src/sim/index.ts';

/** A world with two people and nobody thinking, plus a hand to drive it. */
export class Bench {
  readonly world: World;
  readonly ctx: SimContext = makeContext();
  readonly seen: SimEvent[] = [];
  constructor(seed = 7, options: Partial<MatchConfig> = {}) { this.world = createWorld(quickMatch(seed, options)); this.run(1); }
  run(ticks: number, ...commands: Command[]): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) out.push(...step(this.world, i === 0 ? commands : [], this.ctx));
    this.seen.push(...out);
    return out;
  }
  rich(player = 0): this { Object.assign(this.world.players[player].goods, { grain: 5000, timber: 5000, clay: 5000, metal: 5000 }); return this; }
  get town() { return this.world.towns[0]; }
  /** Raises finished buildings on the first free plots. */
  build(...kinds: Extract<Command, { type: 'build' }>['kind'][]): this { for (const kind of kinds) this.town.plots[this.town.plots.indexOf(null)] = { kind, progress: 1, health: 300 }; return this; }
}

export function botMatch(seed: number): Match {
  const c = quickMatch(seed);
  for (const p of c.players) p.controller = 'computer';
  return new Match(c);
}
