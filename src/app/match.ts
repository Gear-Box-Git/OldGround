/** Runs one match: turns in, simulation steps, events out. No screen, so tools and tests use it too. */
import { createBot, type Bot } from '../ai/index.ts';
import { LocalTurns, type Recording, type TurnSource } from '../net/turns.ts';
import { createWorld, hashWorld, loadWorld, makeContext, saveWorld, step, WORLD_VERSION, type Command, type MatchConfig, type SimContext, type SimEvent, type World } from '../sim/index.ts';

export interface MatchOptions { turns?: TurnSource; world?: World; /** Off for replays and for guests in a network match. */ bots?: boolean }

export class Match {
  readonly world: World;
  readonly turns: TurnSource;
  readonly ctx: SimContext = makeContext();
  private readonly bots = new Map<number, Bot>();
  private readonly thinks: boolean;

  constructor(config: MatchConfig, options: MatchOptions = {}) {
    this.world = options.world ?? createWorld(config);
    this.turns = options.turns ?? new LocalTurns();
    this.thinks = options.bots !== false;
  }

  /** One tick, or null when the turn source is still waiting for someone. */
  tick(): SimEvent[] | null {
    const commands = this.turns.take(this.world.tick + 1);
    if (!commands) return null;
    const events = step(this.world, commands, this.ctx);
    // Asked every tick, because a player who leaves is handed to a bot in the middle of a match.
    if (this.thinks) for (const p of this.world.players) if (p.controller === 'computer') {
      let bot = this.bots.get(p.id);
      if (!bot) this.bots.set(p.id, bot = createBot(p.id, p.difficulty));
      for (const body of bot.think(this.world, this.ctx)) this.turns.submit(p.id, body);
    }
    if (this.turns.report && this.world.tick % 50 === 0) this.turns.report(this.world.tick, hashWorld(this.world));
    return events;
  }
}

/** A match on this machine, or one that this machine hosts. */
export const canSave = (match: Match): boolean => !!match.turns.pending;

/** A match as text, with the orders that are on their way, and back again. */
export function saveMatch(match: Match): string {
  const turns = match.turns;
  if (!turns.pending) throw new Error('Only the host can save this match');
  // A host keeps no recording.
  return JSON.stringify({ version: 1, world: saveWorld(match.world), pending: turns.pending, recording: turns instanceof LocalTurns ? turns.recording : { version: 1, turns: [] } });
}
export function loadMatch(text: string): Match {
  const s = JSON.parse(text) as { version: number; world: string; pending: Command[]; recording: Recording };
  const world = loadWorld(s.world);
  if (s.version !== 1 || world.version !== WORLD_VERSION) throw new Error('This save is from another version of the game');
  return new Match(world.config, { world, turns: new LocalTurns(s.pending, s.recording) });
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
