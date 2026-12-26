/** Runs one match: turns in, simulation steps, events out. No screen, so tools and tests use it too. */
import { createBot, type Bot } from '../ai/index.ts';
import { LocalTurns, type TurnSource } from '../net/turns.ts';
import { createWorld, hashWorld, makeContext, step, type MatchConfig, type SimContext, type SimEvent, type World } from '../sim/index.ts';

export interface MatchOptions { turns?: TurnSource; world?: World; /** Off for replays and for guests in a network match. */ bots?: boolean }

export class Match {
  readonly world: World;
  readonly turns: TurnSource;
  readonly ctx: SimContext = makeContext();
  private readonly bots: Bot[];

  constructor(config: MatchConfig, options: MatchOptions = {}) {
    this.world = options.world ?? createWorld(config);
    this.turns = options.turns ?? new LocalTurns();
    this.bots = options.bots === false ? [] : this.world.players.filter(p => p.controller === 'computer').map(p => createBot(p.id, p.difficulty));
  }

  /** One tick, or null when the turn source is still waiting for someone. */
  tick(): SimEvent[] | null {
    const commands = this.turns.take(this.world.tick + 1);
    if (!commands) return null;
    const events = step(this.world, commands, this.ctx);
    for (const bot of this.bots) for (const body of bot.think(this.world, this.ctx)) this.turns.submit(bot.player, body);
    if (this.turns.report && this.world.tick % 50 === 0) this.turns.report(this.world.tick, hashWorld(this.world));
    return events;
  }
}

/** One person against computers, on the 20-minute three-age match. */
export function quickMatch(seed: number, options: Partial<MatchConfig> = {}): MatchConfig {
  return {
    seed, map: 'two-rivers', maxAge: 2,
    players: [
      { name: 'You', people: 'oru', team: 0, controller: 'human', difficulty: 'fair' },
      { name: 'Vess', people: 'veyle', team: 1, controller: 'computer', difficulty: 'fair' },
    ],
    ...options,
  };
}
