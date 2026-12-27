/**
 * A machine that joined someone else's match. It sends its player's commands to
 * the host and runs only what the host sends back. When the connection breaks it
 * tries again, and the host sends the whole world so it can catch up.
 */
import { loadWorld, saveWorld, WORLD_VERSION, type Command, type CommandBody, type MatchConfig, type PeopleKind, type PlayerId, type World } from '../sim/index.ts';
import { fingerprint } from './prints.ts';
import { LocalTurns, type Recording, type TurnSource } from './turns.ts';
import { cleanLine, fromHost, type GuestMessage, type HostMessage, type Link, type Room } from './wire.ts';

/** Longer than the host allows a guest, because a host that is making its match is busy. */
const SILENT_MS = 25_000, GIVE_UP_MS = 60_000;
/** While catching up, tell the host how far we are this often, in ticks. */
const TELL_EVERY = 5;
const KEEP_PRINTS = 4;

export interface GuestStart { config: MatchConfig; me: PlayerId; turns: GuestTurns; /** Set when it goes on from the middle of a match. */ world?: World }
export interface GuestHooks {
  /** The room or your seat in it changed. */
  changed?(): void;
  said?(from: string | null, text: string): void;
  /** Make the match now, in place of any earlier one, and give its world to `turns.run`. */
  start?(start: GuestStart): void;
  /** Keep this: with it, the same seat can be had back. */
  token?(token: string): void;
  /** It is over with this host, and why. `final` when the host said so, and the seat is gone. Else only the line broke. Called once. */
  lost?(reason: string, final: boolean): void;
}

/** The turns of one start. After a fresh start the old ones never give another tick. */
export class GuestTurns implements TurnSource {
  private readonly queue: Command[][] = [];
  private first: number;
  private world: World | null = null;
  private readonly prints = new Map<number, Record<string, number>>();
  private readonly epoch: number;
  private readonly guest: Guest;

  constructor(guest: Guest, epoch: number, first: number) { this.guest = guest; this.epoch = epoch; this.first = first; }

  /** The match is ready to run in this world. */
  run(world: World): void { this.world = world; this.guest.tell({ t: 'at', e: this.epoch, n: this.first - 1 }); }

  /** False when a turn is missing. */
  add(n: number, commands: Command[]): boolean {
    if (n !== this.first + this.queue.length) return false;
    this.queue.push(commands);
    return true;
  }
  submit(_player: PlayerId, body: CommandBody): void { this.guest.tell({ t: 'cmd', body }); }
  take(tick: number): Command[] | null {
    if (this.guest.turns !== this || tick !== this.first || !this.queue.length) return null;
    const commands = this.queue.shift()!;
    this.first++;
    // Told before the tick has run, which is a tick early and does no harm.
    if (!this.queue.length || tick % TELL_EVERY === 0) this.guest.tell({ t: 'at', e: this.epoch, n: tick });
    return commands;
  }
  report(tick: number, hash: number): void {
    if (!this.world || this.guest.turns !== this) return;
    this.prints.set(tick, fingerprint(this.world));
    for (const t of this.prints.keys()) if (this.prints.size > KEEP_PRINTS) this.prints.delete(t); else break;
    this.guest.tell({ t: 'hash', e: this.epoch, n: tick, h: hash });
  }
  explain(tick: number): void { const prints = this.prints.get(tick); if (prints) this.guest.tell({ t: 'prints', n: tick, prints }); }
  behind(): number { return this.queue.length; }
  waiting(): string | null { return this.queue.length ? null : this.guest.why(); }
  pause(on: boolean): void { this.guest.tell({ t: 'pause', on }); }
  /** A session that makes way for a fresh start of the same match must not end the match. */
  close(): void { if (this.guest.turns === this) this.guest.close(); }
}

export class Guest {
  phase: 'joining' | 'lobby' | 'match' | 'over' = 'joining';
  room: Room | null = null;
  seat = -1;
  turns: GuestTurns | null = null;
  private link: Link | null = null;
  private token: string;
  private heard: number;
  private lostAt = 0;
  private tryAt = 0;
  private tries = 0;
  private dialling = false;
  /** This connection has sent us a start. */
  private started = false;
  private lastPulse: number;
  private hostWaits: string | null = null;
  private readonly name: string;
  private readonly build: string;
  private readonly dial: () => Promise<Link>;
  private readonly hooks: GuestHooks;
  private readonly clock: () => number;

  /** `dial` opens a connection to the host, and is used again after a break. */
  constructor(name: string, build: string, dial: () => Promise<Link>, hooks: GuestHooks = {}, token = '', clock: () => number = () => performance.now()) {
    this.name = cleanLine(name, 20) || 'Guest'; this.build = build; this.dial = dial; this.hooks = hooks; this.token = token; this.clock = clock;
    this.heard = this.lastPulse = clock();
    void this.connect();
  }

  choose(seat: { move?: number; people?: PeopleKind; team?: number; ready?: boolean }): void { this.tell({ t: 'seat', ...seat }); }
  say(text: string): void { const line = cleanLine(text, 200); if (line) this.tell({ t: 'say', text: line }); }
  tell(m: GuestMessage): void { this.link?.send(JSON.stringify(m)); }
  why(): string | null { return this.link ? this.hostWaits : 'The connection broke. Trying again'; }

  /** Leaves. A computer plays on for you. */
  close(): void { this.phase = 'over'; this.drop(); }

  /** Call this about twice a second. */
  pulse(): void {
    if (this.phase === 'over') return;
    const now = this.clock();
    // This machine itself stood still, and what the host said meanwhile is still to be read.
    if (now - this.lastPulse > 5000) this.heard = now;
    this.lastPulse = now;
    if (this.link) { if (now - this.heard > SILENT_MS) this.broke(); return; }
    if (this.phase !== 'match' || this.dialling) return;
    if (now - this.lostAt > GIVE_UP_MS) this.end('The connection to the host is gone');
    else if (now >= this.tryAt) void this.connect();
  }

  private async connect(): Promise<void> {
    this.dialling = true;
    let link: Link;
    try { link = await this.dial(); } catch (e) {
      this.dialling = false;
      if (this.phase === 'joining') this.end(e instanceof Error && e.message ? e.message : 'Nobody answers at that address');
      else this.later();
      return;
    }
    this.dialling = false;
    if (this.phase === 'over') { link.close(); return; }
    this.link = link; this.heard = this.clock(); this.started = false;
    link.onText = raw => { if (this.link === link) this.hear(raw); };
    link.onClose = () => { if (this.link === link) this.broke(); };
    this.tell({ t: 'hello', build: this.build, name: this.name, token: this.token });
  }

  private hear(raw: string): void {
    this.heard = this.clock();
    const m = fromHost(raw);
    if (m) this.act(m);
  }

  private act(m: HostMessage): void {
    switch (m.t) {
      case 'no': case 'bye': this.end(m.reason, true); return;
      case 'welcome': this.token = m.token; this.hooks.token?.(m.token); return;
      case 'room':
        // A host that puts us in a lobby has begun something new, and knows nothing of the match we were in.
        if (this.phase === 'match' && !this.started) { this.end(m.room.saved === null ? 'The host has left that match' : 'The host has opened this match again. Choose “Play together” to join it', true); return; }
        this.room = m.room; this.seat = m.you;
        if (this.phase === 'joining') this.phase = 'lobby';
        this.hooks.changed?.();
        return;
      case 'start': {
        let world: World | undefined;
        try { if (m.world !== undefined) world = loadWorld(m.world); } catch { /* Told below. */ }
        if (m.world !== undefined && world?.version !== WORLD_VERSION) { this.end('The host sent a match that cannot be read'); return; }
        this.phase = 'match'; this.started = true; this.tries = 0; this.hostWaits = null;
        const turns = this.turns = new GuestTurns(this, m.e, world ? world.tick + 1 : 1);
        this.hooks.start?.({ config: m.config, me: m.you, turns, world });
        return;
      }
      // A gap cannot be mended, but a fresh start can.
      case 'turn': if (!this.turns?.add(m.n, m.c)) this.broke(); return;
      case 'ask': this.turns?.explain(m.n); return;
      case 'wait': this.hostWaits = m.why; return;
      case 'ping': this.tell({ t: 'pong', i: m.i }); return;
      case 'said': this.hooks.said?.(m.from, m.text); return;
    }
  }

  private broke(): void {
    this.drop();
    if (this.phase !== 'match') { this.end(this.phase === 'joining' ? 'The host hung up' : 'The connection to the host is gone'); return; }
    if (!this.tries) this.lostAt = this.clock();
    this.later();
  }
  private later(): void { this.tryAt = this.clock() + Math.min(10_000, 500 * 2 ** this.tries++); }
  private drop(): void { const link = this.link; this.link = null; link?.close(); }
  private end(reason: string, final = false): void {
    if (this.phase === 'over') return;
    this.phase = 'over'; this.drop();
    this.hooks.lost?.(reason, final);
  }
}

/** When the host is gone for good, a guest still has the whole world, and can play on with computers in the others' places. */
export function carryOn(world: World, me: PlayerId): LocalTurns {
  const wanted = (id: PlayerId): 'human' | 'computer' => (id === me ? 'human' : 'computer');
  const recording: Recording = { version: 1, start: saveWorld(world), turns: [] };
  return new LocalTurns(world.players.filter(p => p.alive && p.controller !== wanted(p.id)).map(p => ({ type: 'set-controller', controller: wanted(p.id), player: p.id })), recording);
}
