/**
 * Where a match gets its commands from. The match loop asks for each tick's
 * commands and waits when they are not here yet, so playing alone, replaying and
 * playing over a network all run through the same loop (ADR 4).
 */
import type { Command, CommandBody, PlayerId } from '../sim/index.ts';

export interface TurnSource {
  /** The local player gives a command. It runs a tick or more later. */
  submit(player: PlayerId, body: CommandBody): void;
  /** Commands for a tick, in an order every machine agrees on, or null to wait. */
  take(tick: number): Command[] | null;
  /** Report a hash now and then so a network source can spot a desync. */
  report?(tick: number, hash: number): void;
  /** Ticks that are here and not taken yet. When they pile up the match loop runs faster until it has caught up. Left out when it can never be late. */
  behind?(): number;
  /** Why the match stands still, in words for the screen, or null while it runs. */
  waiting?(): string | null;
  /** Stops or resumes the match for everyone. Left out when this machine can simply stop its own clock. */
  pause?(on: boolean): void;
  close?(): void;
  /** Orders given but not run yet. A save has to keep them. Left out when this machine cannot save the match. */
  readonly pending?: readonly Command[];
}

/** Every command that ran, by tick. With the match's config, or `start` when it began from a save, that is the whole match. */
export interface Recording { version: 1; /** A saved world, as text. */ start?: string; turns: { tick: number; commands: Command[] }[] }

export class LocalTurns implements TurnSource {
  pending: Command[];
  readonly recording: Recording;

  constructor(pending: Command[] = [], recording: Recording = { version: 1, turns: [] }) { this.pending = pending; this.recording = recording; }

  submit(player: PlayerId, body: CommandBody): void { this.pending.push({ ...body, player } as Command); }
  take(tick: number): Command[] {
    const commands = this.pending;
    this.pending = [];
    if (commands.length) this.recording.turns.push({ tick, commands });
    return commands;
  }
}

export class ReplayTurns implements TurnSource {
  private readonly byTick: Map<number, Command[]>;
  constructor(recording: Recording) { this.byTick = new Map(recording.turns.map(t => [t.tick, t.commands])); }
  submit(): void { /* A replay takes no new orders. */ }
  take(tick: number): Command[] { return this.byTick.get(tick) ?? []; }
}
