/** Runs one match: turns in, simulation steps, events out. No screen, so tools and tests use it too. */
import { createBot, type Bot } from '../ai/index.ts';
import { LocalTurns, type Recording, type TurnSource } from '../net/turns.ts';
import { createWorld, hashWorld, loadWorld, makeContext, saveWorld, stepParts, WORLD_VERSION, type Command, type MatchConfig, type SimContext, type SimEvent, type World } from '../sim/index.ts';

export interface MatchOptions { turns?: TurnSource; world?: World; /** Off for replays and for guests in a network match. */ bots?: boolean }

export class Match {
  readonly world: World;
  readonly turns: TurnSource;
  readonly ctx: SimContext = makeContext();
  private readonly bots = new Map<number, Bot>();
  private readonly thinks: boolean;
  /** The tick under way, and what came of it once it is done and nobody has asked yet. */
  private parts: Generator<void, SimEvent[], void> | null = null;
  private done: SimEvent[] | null = null;
  /** Milliseconds a tick takes on this machine: up at once, and slowly down. */
  private cost = 0;
  private spent = 0;
  /** What a tick threw. A world left in the middle of one is never played on or saved. */
  private broken: unknown = null;

  constructor(config: MatchConfig, options: MatchOptions = {}) {
    this.world = options.world ?? createWorld(config);
    this.turns = options.turns ?? new LocalTurns();
    this.thinks = options.bots !== false;
  }

  /** The last tick that is over. While one is under way the world's own count is one ahead. */
  get shown(): number { return this.world.tick - (this.parts || this.done ? 1 : 0); }
  /** Whether a tick has begun that `tick` has not given out yet. */
  get midway(): boolean { return this.parts !== null || this.done !== null; }

  /** One tick, or null when the turn source is still waiting for someone. Finishes the one under way, if any. */
  tick(): SimEvent[] | null {
    if (!this.midway && !this.begin()) return null;
    this.settle();
    const events = this.done!;
    this.done = null;
    return events;
  }

  /**
   * Does `share` of a usual tick ahead of time, and more once that is overdue: a
   * long tick then costs a little of several pictures and not all of one. The
   * result is the same as from `tick` alone, which still has to be called.
   */
  ahead(share: number): void {
    if (this.done || (!this.parts && !this.begin())) return;
    for (const until = this.spent + Math.max(1.5, this.cost * share); this.parts && this.spent < until;) this.part();
  }

  /** Brings the world to the end of the tick under way, so that it can be saved or compared. */
  settle(): void { if (this.broken) throw this.broken; while (this.parts) this.part(); }

  private begin(): boolean {
    if (this.broken) throw this.broken;
    const commands = this.turns.take(this.world.tick + 1);
    if (commands) { this.spent = 0; this.parts = this.run(commands); }
    return !!commands;
  }

  private part(): void {
    const from = performance.now(), parts = this.parts!;
    this.parts = null;
    let p: IteratorResult<void, SimEvent[]>;
    try { p = parts.next(); } catch (e) { this.broken = e ?? new Error('The match broke off'); throw this.broken; }
    this.spent += performance.now() - from;
    if (!p.done) { this.parts = parts; return; }
    this.done = p.value;
    this.cost = Math.max(this.spent, this.cost * 0.95);
  }

  private *run(commands: Command[]): Generator<void, SimEvent[], void> {
    const events = yield* stepParts(this.world, commands, this.ctx);
    // Asked every tick, because a player who leaves is handed to a bot in the middle of a match.
    if (this.thinks) for (const p of this.world.players) if (p.controller === 'computer') {
      let bot = this.bots.get(p.id);
      if (!bot) this.bots.set(p.id, bot = createBot(p.id, p.difficulty));
      for (const body of yield* bot.thoughts(this.world, this.ctx)) this.turns.submit(p.id, body);
      yield;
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
  match.settle();
  // A host keeps no recording.
  return JSON.stringify({ version: 1, world: saveWorld(match.world), pending: turns.pending, recording: turns instanceof LocalTurns ? turns.recording : { version: 1, turns: [] } });
}
/**
 * What turns a world of one version into one of the next, by the version it starts
 * from. Whoever raises WORLD_VERSION adds a line here and a save to tests/saves:
 * since 0.3.0 nobody loses a match to an update.
 */
const UPDATES: Record<number, (world: World) => void> = {};
/** Whether a saved world of this version can be opened. */
export function canRead(version: number): boolean {
  while (version < WORLD_VERSION && UPDATES[version]) version++;
  return version === WORLD_VERSION;
}
export function loadMatch(text: string): Match {
  const s = JSON.parse(text) as { version: number; world: string; pending: Command[]; recording: Recording };
  const world = loadWorld(s.world);
  if (s.version !== 1 || !canRead(world.version)) throw new Error('This save is from another version of the game');
  for (; world.version < WORLD_VERSION; world.version++) UPDATES[world.version](world);
  return new Match(world.config, { world, turns: new LocalTurns(s.pending, s.recording) });
}

/** One person against computers, on the 20-minute three-age match. */
export function quickMatch(seed: number, options: Partial<MatchConfig> = {}): MatchConfig {
  return {
    seed, map: 'two-rivers', maxAge: 2,
    players: [
      { name: 'You', people: 'oru', team: 0, controller: 'human', difficulty: 'hard' },
      { name: 'Vess', people: 'veyle', team: 1, controller: 'computer', difficulty: 'hard' },
    ],
    ...options,
  };
}
