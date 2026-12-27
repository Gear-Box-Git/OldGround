/**
 * The machine that runs a network match. It keeps the lobby, puts everyone's
 * commands in one order, and sends each tick's commands to everyone. It also
 * plays: for the match loop it is a TurnSource like any other.
 *
 * It never waits for the network itself. Something outside calls `pulse` about
 * twice a second, which also lets tests run it on a pretend clock.
 */
import { validateCommand, type Command, type CommandBody, type MatchConfig, type PlayerId, type World } from '../sim/index.ts';
import { saveWorld } from '../sim/index.ts';
import { differences, fingerprint } from './prints.ts';
import type { TurnSource } from './turns.ts';
import { configFor } from './room.ts';
import { cleanLine, fromGuest, MAX_SEATS, type GuestMessage, type HostMessage, type Link, type Room, type Seat } from './wire.ts';

/** Ticks a guest may fall behind before everyone waits for them. */
const MOST_BEHIND = 40;
/** Ticks behind, besides the time a message takes, at which someone who came back counts as caught up. */
const CAUGHT_UP = 8;
const SILENT_MS = 15_000, LOAD_MS = 60_000, HELLO_MS = 10_000, PING_MS = 2_000;
/** How long everyone waits for one player in all, and how fast that comes back while nobody waits. A machine a quarter too slow can just keep its seat. */
const PATIENCE_MS = 30_000, PATIENCE_BACK = 0.25;
/** Each return costs the host a saved world, so a seat has this many at once and one more every ten seconds. */
const RETURNS = 5, RETURN_MS = 10_000;
/** Connections that have not said hello yet. */
const STRANGERS = 8;
/** Commands and chat a guest may send at once, and how many a second come back. */
const BURST = 150, REFILL = 40;
/** Someone who drifts this often in a match is not going to stop. */
const MOST_DRIFTS = 4, MOST_PAUSES = 5;
const KEEP_PRINTS = 6;
/**
 * The pace follows the slowest machine, so that it keeps up instead of making everyone stop and go.
 * Beyond this many ticks behind it slows down, below that many it recovers, by so much a second, and never below the least.
 */
const LAGS = 12, KEEPS_UP = 7, SLOWER = 0.1, FASTER = 0.03, LEAST_PACE = 0.5;
const TICK_MS = 100, TELL_PACE_MS = 15_000;

const LOOKS = ['oru', 'keth', 'tamsi', 'veyle'] as const;

export interface HostHooks {
  /** The room, the seats or the pings changed. */
  changed?(): void;
  /** `from` is null when the match itself has news. */
  said?(from: string | null, text: string): void;
  /** Make the match now, and give its world to `run`. */
  start?(config: MatchConfig, me: PlayerId, world?: World): void;
}
/** A network match that was kept, to go on with. */
export interface Kept { world: World; /** Orders that were on their way. */ pending: readonly Command[]; /** Who played each nation, '' for computers. The first is the host. */ names: readonly string[] }
export interface Drift { tick: number; name: string; where: string[] }

/** What a seat has used up. It belongs to the seat, so that connecting again does not wipe it clean. */
interface Allowance { budget: number; pauses: number; drifts: number; patience: number; returns: number; /** Milliseconds for which this one slowed the match down, since it last ran at full pace. */ slow: number; /** Everyone was told of it. */ blamed: boolean }
const fresh = (): Allowance => ({ budget: BURST, pauses: 0, drifts: 0, patience: PATIENCE_MS, returns: RETURNS, slow: 0, blamed: false });

interface Guest {
  link: Link;
  /** -1 until it has said hello properly. */
  seat: number;
  heard: number;
  /** Starts sent. See GuestMessage 'at'. */
  epoch: number;
  loaded: boolean;
  at: number;
  /** When `at` last moved. */
  moved: number;
  /** Came back or was put right, and is still running through what it missed. Nobody waits for it. */
  catching: boolean;
  pinged: number;
}

export class Host implements TurnSource {
  readonly room: Room;
  readonly drifts: Drift[] = [];
  phase: 'lobby' | 'match' | 'closed' = 'lobby';
  private readonly guests = new Set<Guest>();
  private readonly tokens: string[] = Array(MAX_SEATS).fill('');
  private readonly used: Allowance[] = Array.from({ length: MAX_SEATS }, fresh);
  /** Player in the match for each seat, or -1. */
  private players: PlayerId[] = [];
  private config: MatchConfig | null = null;
  private world: World | null = null;
  pending: Command[] = [];
  private sealed = 0;
  private pausedBy = -1;
  private why: string | null = null;
  private pace = 1;
  private nextAt = -Infinity;
  private slowFor = 0;
  private readonly prints = new Map<number, { hash: number; prints: Record<string, number> }>();
  private lastPulse: number;
  private lastPing = -Infinity;
  private pings = 0;
  private readonly build: string;
  private readonly hooks: HostHooks;
  private readonly clock: () => number;

  constructor(name: string, build: string, hooks: HostHooks = {}, clock: () => number = () => performance.now(), kept?: Kept) {
    this.build = build; this.hooks = hooks; this.clock = clock; this.lastPulse = clock();
    const seat = (i: number): Seat => ({ kind: 'open', name: '', people: LOOKS[i % 4], team: i, difficulty: 'fair', ready: false, away: false, ping: 0, kept: '' });
    this.room = { map: 'two-rivers', maxAge: 2, seed: crypto.getRandomValues(new Uint32Array(1))[0] % 1e9, alike: false, saved: null, seats: Array.from({ length: MAX_SEATS }, (_, i) => seat(i)) };
    Object.assign(this.room.seats[0], { kind: 'human', name: cleanLine(name, 20) || 'Host', ready: true });
    if (kept) this.goOn(kept);
  }

  /** Sets the table as it was. Everyone's seat waits for them, and computers have theirs. */
  private goOn({ world, pending, names }: Kept): void {
    const { config, players, tick } = world;
    this.world = world; this.pending = [...pending]; this.sealed = tick;
    Object.assign(this.room, { map: config.map, maxAge: config.maxAge, seed: config.seed, alike: !config.peoples, saved: tick });
    this.room.seats.forEach((s, i) => {
      const p = players[i], kept = names[i] ?? '';
      if (!p) { s.kind = 'closed'; return; }
      Object.assign(s, { people: config.players[i].people, team: p.team, difficulty: p.difficulty, kept: p.alive ? kept : '' });
      // Whoever is out of the match has nothing to come back to.
      if (i > 0) this.empty(i, kept && p.alive ? 'open' : 'computer');
    });
  }

  // ------------------------------------------------------------------ lobby

  /** A new connection. It has to say hello before it counts. */
  connect(link: Link): void {
    const now = this.clock();
    const g: Guest = { link, seat: -1, heard: now, epoch: 0, loaded: false, at: 0, moved: now, catching: false, pinged: 0 };
    if (this.phase === 'closed') { this.refuse(g, 'The host has ended the match'); return; }
    // Silent strangers must not keep out a player who is coming back.
    const strangers = [...this.guests].filter(o => o.seat < 0);
    if (strangers.length >= STRANGERS) this.hangUp(strangers[0]);
    this.guests.add(g);
    link.onText = raw => { if (this.guests.has(g)) this.hear(g, raw); };
    link.onClose = () => this.lose(g, 'has left');
  }

  /** The host changes a seat. Giving a person's seat away sends them out. */
  setSeat(i: number, patch: Partial<Pick<Seat, 'kind' | 'people' | 'team' | 'difficulty'>>): void {
    const s = this.room.seats[i];
    if (this.phase !== 'lobby' || !s) return;
    if (this.room.saved !== null) {
      // The match is as it was. Only who plays a nation can change.
      if (s.kind === 'closed' || (patch.kind !== 'open' && patch.kind !== 'computer')) return;
      patch = { kind: patch.kind };
    }
    if (patch.kind && patch.kind !== s.kind) {
      if (i === 0 || patch.kind === 'human') return;
      if (s.kind === 'human') this.kick(i);
      this.empty(i, patch.kind);
    }
    Object.assign(s, patch, { kind: s.kind });
    if (s.kind === 'human' && s.people === 'any') s.people = LOOKS[i % 4];
    this.tellRoom();
  }
  setMatch(patch: Partial<Pick<Room, 'map' | 'maxAge' | 'seed' | 'alike'>>): void { if (this.phase === 'lobby' && this.room.saved === null) { Object.assign(this.room, patch); this.tellRoom(); } }

  /** Sends someone out for good. */
  kick(seat: number): void {
    this.tokens[seat] = '';
    if (this.phase === 'match') this.room.seats[seat].kept = '';
    for (const g of this.guests) if (g.seat === seat) { this.send(g, { t: 'bye', reason: this.phase === 'match' ? 'The host has given your nation to a computer' : 'The host has closed your seat' }); this.lose(g, 'was sent out'); }
  }

  /** Why the match cannot start yet, or null. */
  problem(): string | null {
    const missing = this.room.saved === null ? [] : this.room.seats.filter(s => s.kind === 'open').map(s => s.kept || 'someone');
    if (missing.length) return `Waiting for ${missing.join(', ')}. A computer can play for them until they come`;
    const taken = this.room.seats.filter(s => s.kind === 'human' || s.kind === 'computer');
    if (taken.length < 2) return 'Fill at least two seats';
    if (new Set(taken.map(s => s.team)).size < 2) return 'Everyone is on the same team';
    const slow = taken.filter(s => s.kind === 'human' && !s.ready);
    return slow.length ? `Waiting for ${slow.map(s => s.name).join(', ')} to be ready` : null;
  }

  start(seed = this.room.seed): string | null {
    const problem = this.phase === 'lobby' ? this.problem() : 'The match has started already';
    if (problem) return problem;
    if (this.room.saved !== null) { this.startAgain(this.world!); return null; }
    this.room.seed = seed;
    let next = 0;
    this.players = this.room.seats.map(s => (s.kind === 'human' || s.kind === 'computer' ? next++ : -1));
    const config: MatchConfig = this.config = configFor(this.room);
    this.phase = 'match';
    for (const g of this.guests) if (g.seat < 0) this.refuse(g, 'That match has just started'); else this.begin(g);
    this.hooks.start?.(structuredClone(config), 0);
    return null;
  }

  private startAgain(world: World): void {
    const { seats } = this.room;
    this.config = world.config;
    this.players = seats.map((_, i) => (i < world.players.length ? i : -1));
    seats.forEach((s, i) => {
      if (this.players[i] < 0) return;
      const here = s.kind === 'human';
      // Someone may have taken over a friend's nation. This is before anyone has the world, so it is the same for all.
      if (here) world.players[i].name = s.name;
      if (world.players[i].alive && world.players[i].controller !== (here ? 'human' : 'computer')) this.hand(i, here ? 'human' : 'computer');
      // Those who are late find their seat by their name.
      if (!here && s.kept && world.players[i].alive) Object.assign(s, { kind: 'human', name: s.kept, away: true });
    });
    this.phase = 'match';
    for (const g of this.guests) if (g.seat < 0) this.refuse(g, 'That match has just started'); else this.begin(g, world, true);
    this.hooks.start?.(structuredClone(world.config), 0, world);
    this.tellRoom();
  }

  /** Who plays each nation, for a save. */
  names(): string[] { return this.players.flatMap((p, i) => (p < 0 ? [] : [this.room.seats[i].kind === 'human' ? this.room.seats[i].name : ''])); }

  /** The world this match runs in. Whoever makes the match hands it over before the first tick. */
  run(world: World): void { this.world = world; }

  say(text: string): void { const line = cleanLine(text, 200); if (line) this.tellSaid(this.room.seats[0].name, line); }

  close(reason = 'The host has ended the match'): void {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    for (const g of [...this.guests]) { this.guests.delete(g); this.send(g, { t: 'bye', reason }); g.link.close(); }
  }

  // ------------------------------------------------------------------ turns

  submit(player: PlayerId, body: CommandBody): void { this.pending.push({ ...body, player } as Command); }

  take(tick: number): Command[] | null {
    if (this.phase !== 'match') return null;
    if (tick !== this.sealed + 1) throw new Error(`Tick ${tick} was asked for, but ${this.sealed + 1} is next`);
    this.tellWhy(this.holdup());
    if (this.why) return null;
    if (this.pace < 1) {
      const now = this.clock();
      if (now < this.nextAt) return null;
      this.nextAt = Math.max(this.nextAt, now - TICK_MS) + TICK_MS / this.pace;
    }
    const text = JSON.stringify({ t: 'turn', n: tick, c: this.pending } satisfies HostMessage);
    this.pending = []; this.sealed = tick;
    for (const g of this.guests) if (g.epoch) g.link.send(text);
    // Run what the others will read, so a -0 or a missing field cannot differ here.
    return (JSON.parse(text) as { c: Command[] }).c;
  }

  report(tick: number, hash: number): void {
    if (!this.world) return;
    this.prints.set(tick, { hash, prints: fingerprint(this.world) });
    for (const t of this.prints.keys()) if (this.prints.size > KEEP_PRINTS) this.prints.delete(t); else break;
  }

  waiting(): string | null { return this.why; }
  pause(on: boolean): void { this.setPause(0, on); }

  /** Call this about twice a second, whatever the match is doing. */
  pulse(): void {
    if (this.phase === 'closed') return;
    const now = this.clock(), passed = Math.max(0, now - this.lastPulse) / 1000;
    this.lastPulse = now;
    // This machine itself stood still, so nobody else was silent.
    if (passed > 5) for (const g of this.guests) { g.heard = now; g.moved = now; }
    const slow = this.phase === 'match' && this.pausedBy < 0 ? this.slow() : [];
    for (const u of this.used) {
      u.budget = Math.min(BURST, u.budget + passed * REFILL);
      u.returns = Math.min(RETURNS, u.returns + passed * 1000 / RETURN_MS);
      u.patience = Math.min(PATIENCE_MS, u.patience + passed * 1000 * PATIENCE_BACK);
    }
    for (const g of [...this.guests]) {
      if (g.seat < 0) { if (now - g.heard > HELLO_MS) this.hangUp(g); continue; }
      const u = this.used[g.seat], loading = this.phase === 'match' && !g.loaded;
      if (slow.includes(g) && g.loaded && passed <= 5) u.patience -= passed * 1000 * (1 + PATIENCE_BACK);
      // Someone who loads is busy and cannot answer, so they are only silent once that has taken too long.
      if (loading || g.catching ? now - g.moved > LOAD_MS : now - g.heard > SILENT_MS) this.lose(g, 'has lost the connection');
      else if (u.patience <= 0) { u.patience = PATIENCE_MS / 2; this.lose(g, 'could not keep up'); }
    }
    if (this.phase === 'match' && this.pausedBy < 0) this.setPace(Math.min(1, passed));
    if (now - this.lastPing >= PING_MS) {
      this.lastPing = now; this.pings++;
      for (const g of this.guests) if (g.seat >= 0) { g.pinged = now; this.send(g, { t: 'ping', i: this.pings }); }
      this.tellRoom();
    }
  }

  /** The guest who is furthest behind and has us slow down, or -1. The host can go on without them. */
  slowest(): number { const [stops] = this.slow(); return stops ? stops.seat : this.pace < 0.9 ? this.slower() : -1; }
  /** Whoever is a moment behind just now need not be the reason, so this asks who was the reason for longest. */
  private slower(): number { const most = Math.max(...this.used.map(u => u.slow)); return most > 0 ? this.used.findIndex(u => u.slow === most) : -1; }
  private late(g: Guest): number { return this.sealed - g.at - this.room.seats[g.seat].ping / TICK_MS; }
  private last(): Guest | null { return [...this.guests].filter(g => g.seat >= 0 && !g.catching).sort((a, b) => this.late(b) - this.late(a))[0] ?? null; }

  private setPace(passed: number): void {
    const g = this.last(), lag = g ? this.late(g) : 0;
    // Once everyone stands still for them, going slower would not help.
    if (g && lag > LAGS && !this.why) { this.pace = Math.max(LEAST_PACE, this.pace - SLOWER * passed); this.used[g.seat].slow += passed * 1000; }
    else if (lag < KEEPS_UP) this.pace = Math.min(1, this.pace + FASTER * passed);
    this.slowFor = this.pace < 0.9 ? this.slowFor + passed * 1000 : 0;
    if (this.pace === 1) for (const u of this.used) u.slow = 0;
    const seat = this.slowFor > TELL_PACE_MS ? this.slower() : -1;
    if (seat > 0 && !this.used[seat].blamed && !this.room.seats[seat].away) { this.used[seat].blamed = true; this.tellSaid(null, `The match runs a little slower now, so that ${this.room.seats[seat].name} can keep up`); }
  }

  // ------------------------------------------------------------------ hearing guests

  private hear(g: Guest, raw: string): void {
    g.heard = g.seat < 0 ? g.heard : this.clock();
    const m = fromGuest(raw);
    if (!m) return;
    if (m.t === 'hello') { if (g.seat < 0) this.hello(g, m); return; }
    if (g.seat < 0) return;
    const seat = this.room.seats[g.seat];
    switch (m.t) {
      case 'seat':
        if (this.phase !== 'lobby') return;
        if (!this.spend(g)) return;
        if (m.move !== undefined) { this.move(g, m.move); return; }
        if (this.room.saved !== null) { if (m.ready !== undefined) seat.ready = m.ready; this.tellRoom(); return; }
        if (m.people) seat.people = m.people;
        if (m.team !== undefined) seat.team = m.team;
        if (m.ready !== undefined) seat.ready = m.ready;
        this.tellRoom();
        return;
      case 'cmd': {
        if (this.phase !== 'match' || !this.spend(g)) return;
        // The player is whoever holds this connection, whatever the message says.
        const cmd = validateCommand({ ...m.body, player: this.players[g.seat] });
        if (cmd && 'why' in cmd) cmd.why = null;
        if (cmd && cmd.type !== 'set-controller') this.pending.push(cmd);
        return;
      }
      case 'at':
        if (m.e !== g.epoch || !g.epoch || m.n > this.sealed || (g.loaded && m.n <= g.at)) return;
        g.loaded = true; g.at = m.n; g.moved = this.clock();
        if (g.catching && this.sealed - g.at <= CAUGHT_UP + Math.ceil(seat.ping / 100)) {
          g.catching = false;
          if (seat.away) { seat.away = false; this.hand(g.seat, 'human'); this.tellSaid(null, `${seat.name} is back`); this.tellRoom(); }
        }
        return;
      case 'hash': this.compare(g, m); return;
      case 'prints': {
        const ours = this.prints.get(m.n);
        const drift = this.drifts.findLast(d => d.tick === m.n && d.name === seat.name && !d.where.length);
        if (ours && drift) drift.where = differences(ours.prints, m.prints);
        return;
      }
      case 'pong': if (m.i === this.pings) seat.ping = Math.max(1, Math.round(this.clock() - g.pinged)); return;
      case 'say': { const line = cleanLine(m.text, 200); if (line && this.spend(g, 5)) this.tellSaid(seat.name, line); return; }
      case 'pause':
        if (this.phase !== 'match') return;
        if (m.on && this.pausedBy < 0 && this.used[g.seat].pauses++ >= MOST_PAUSES) { if (this.spend(g, 5)) this.send(g, { t: 'said', from: null, text: 'You have used all five of your pauses' }); return; }
        if (this.spend(g)) this.setPause(g.seat, m.on);
        return;
    }
  }

  private hello(g: Guest, m: Extract<GuestMessage, { t: 'hello' }>): void {
    if (m.build !== this.build) { this.refuse(g, otherVersion(m.build, this.build)); return; }
    let seat = m.token ? this.tokens.indexOf(m.token) : -1;
    const name = cleanLine(m.name, 20) || 'Guest', waits = (s: Seat): boolean => s.kept !== '' && s.kept.toLowerCase() === name.toLowerCase();
    let known = true;
    if (this.phase === 'match') {
      // In a match that goes on, a seat nobody has taken yet knows its owner by name.
      if (seat < 0) { seat = this.room.seats.findIndex((s, i) => s.away && !this.tokens[i] && waits(s)); known = false; }
      if (seat < 0) { this.refuse(g, 'That match has started already'); return; }
      if (this.world?.outcome) { this.refuse(g, 'That match is over'); return; }
      // Hanging up without a reason makes them try again a little later.
      if (!this.world || this.used[seat].returns < 1) { this.hangUp(g); return; }
      this.used[seat].returns--;
      // Only now: someone who was hung up on above has to be found by name again.
      if (!known) m.token = this.tokens[seat] = newToken();
      this.replace(seat);
      g.seat = seat; g.heard = this.clock();
      this.send(g, { t: 'welcome', token: m.token });
      this.begin(g, this.world);
      this.tellRoom();
      return;
    }
    if (seat >= 0) this.replace(seat);
    if (seat < 0) seat = this.room.seats.findIndex(s => s.kind === 'open' && waits(s));
    if (seat < 0) seat = this.room.seats.findIndex(s => s.kind === 'open');
    if (seat < 0) { this.refuse(g, 'There is no room left in this match'); return; }
    this.used[seat] = fresh();
    const token = this.tokens[seat] = newToken(); g.seat = seat; g.heard = this.clock();
    Object.assign(this.room.seats[seat], { kind: 'human', name: this.freeName(name, seat), ready: false, away: false, ping: 0 });
    this.send(g, { t: 'welcome', token });
    this.tellRoom();
  }

  /** Takes another open seat. In a saved match that means another nation. */
  private move(g: Guest, to: number): void {
    const from = g.seat, { seats } = this.room;
    if (seats[to].kind !== 'open') return;
    const { name, ready } = seats[from], { people, team } = seats[from];
    this.tokens[to] = this.tokens[from]; this.used[to] = this.used[from]; this.used[from] = fresh();
    this.empty(from, 'open');
    g.seat = to;
    Object.assign(seats[to], { kind: 'human', name, ready, ...(this.room.saved === null ? { people, team } : {}) });
    this.tellRoom();
  }

  private freeName(name: string, seat: number): string {
    const taken = (n: string): boolean => this.room.seats.some((s, i) => i !== seat && s.kind === 'human' && s.name.toLowerCase() === n.toLowerCase());
    let out = name;
    for (let i = 2; taken(out); i++) out = `${name} ${i}`;
    return out;
  }

  private compare(g: Guest, m: Extract<GuestMessage, { t: 'hash' }>): void {
    const ours = this.prints.get(m.n);
    if (m.e !== g.epoch || !ours || ours.hash === m.h || !this.world) return;
    const name = this.room.seats[g.seat].name;
    this.drifts.push({ tick: m.n, name, where: [] });
    if (++this.used[g.seat].drifts > MOST_DRIFTS) {
      this.tokens[g.seat] = '';
      this.send(g, { t: 'bye', reason: 'Your game could not stay in step with the host' });
      this.lose(g, 'could not stay in step');
      return;
    }
    // Ask first: the answer is in the guest's memory only until it starts again.
    this.send(g, { t: 'ask', n: m.n });
    this.begin(g, this.world);
    this.tellSaid(null, `${name} was out of step and has been put right`);
  }

  // ------------------------------------------------------------------ helpers

  /** `together`: everyone starts here at once, so all wait for all. */
  private begin(g: Guest, world?: World, together = false): void {
    Object.assign(g, { epoch: g.epoch + 1, loaded: false, at: world ? world.tick : 0, moved: this.clock(), catching: !!world && !together });
    this.send(g, { t: 'start', e: g.epoch, config: this.config!, you: this.players[g.seat], ...(world ? { world: saveWorld(world) } : {}) });
    this.send(g, { t: 'wait', why: this.why });
  }

  /** Those everyone has to wait for. */
  private slow(): Guest[] { return [...this.guests].filter(g => g.seat >= 0 && !g.catching && (!g.loaded || this.sealed - g.at > MOST_BEHIND)); }

  private holdup(): string | null {
    const seats = this.room.seats;
    if (this.pausedBy >= 0) return `Paused by ${seats[this.pausedBy].name}`;
    const slow = this.slow();
    return slow.length ? `Waiting for ${slow.map(g => seats[g.seat].name).join(', ')}` : null;
  }

  private setPause(seat: number, on: boolean): void {
    if (this.phase !== 'match' || on === this.pausedBy >= 0) return;
    this.tellSaid(null, `${this.room.seats[seat].name} has ${on ? 'paused' : 'resumed'} the match`);
    this.pausedBy = on ? seat : -1;
    this.tellWhy(this.holdup());
  }

  /** A seat's owner has connected again. The old connection may not have noticed that it is dead, or it may be a second copy of the game. */
  private replace(seat: number): void {
    for (const old of this.guests) if (old.seat === seat) {
      this.send(old, { t: 'bye', reason: 'You have joined this match from somewhere else' });
      if (this.phase === 'match') this.lose(old, 'has lost the connection'); else this.hangUp(old);
    }
  }
  private hangUp(g: Guest): void { this.guests.delete(g); g.link.close(); }

  private lose(g: Guest, how: string): void {
    if (!this.guests.delete(g)) return;
    g.link.close();
    if (g.seat < 0 || this.phase === 'closed') return;
    const seat = this.room.seats[g.seat];
    if (this.phase === 'lobby') { this.empty(g.seat, 'open'); this.tellRoom(); return; }
    if (this.pausedBy === g.seat) this.pausedBy = -1;
    this.used[g.seat].slow = 0;
    if (!seat.away) {
      seat.away = true; seat.ping = 0;
      this.hand(g.seat, 'computer');
      this.tellSaid(null, `${seat.name} ${how}. A computer plays on for them`);
    }
    this.tellRoom();
  }

  private empty(i: number, kind: Seat['kind']): void {
    this.tokens[i] = '';
    Object.assign(this.room.seats[i], { kind, name: kind === 'computer' ? `Computer ${i}` : '', ready: kind === 'computer', away: false, ping: 0 });
    // As in a match of one's own, computers are drawn by lot unless the host says otherwise.
    if (this.room.saved === null) this.room.seats[i].people = kind === 'computer' ? 'any' : LOOKS[i % 4];
  }

  private hand(seat: number, controller: 'human' | 'computer'): void { this.pending.push({ type: 'set-controller', controller, player: this.players[seat] }); }
  private spend(g: Guest, n = 1): boolean { const u = this.used[g.seat]; if (u.budget < n) return false; u.budget -= n; return true; }
  private send(g: Guest, m: HostMessage): void { g.link.send(JSON.stringify(m)); }
  private refuse(g: Guest, reason: string): void { this.guests.delete(g); this.send(g, { t: 'no', reason }); g.link.close(); }
  private tellRoom(): void { for (const g of this.guests) if (g.seat >= 0) this.send(g, { t: 'room', room: this.room, you: g.seat }); this.hooks.changed?.(); }
  private tellSaid(from: string | null, text: string): void { for (const g of this.guests) if (g.seat >= 0) this.send(g, { t: 'said', from, text }); this.hooks.said?.(from, text); }
  private tellWhy(why: string | null): void {
    if (why === this.why) return;
    this.why = why;
    for (const g of this.guests) if (g.epoch) this.send(g, { t: 'wait', why });
  }
}

const newToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
/** A build is a version and what follows a slash. Players know the first. */
export function otherVersion(theirs: string, ours: string): string {
  const [a, b] = [theirs, ours].map(v => cleanLine(v.split('/')[0], 20));
  return a === b ? 'Your copy of the game is not the same as the host’s. Everyone needs the same download' : `You have version ${a} and the host has ${b}. Everyone needs the same one, so one of you has to download it`;
}
