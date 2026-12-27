/** A table of players on a pretend network, for tests. */
import { expect } from 'vitest';
import { loadMatch, Match, saveMatch } from '../src/app/match.ts';
import { Guest, type GuestStart } from '../src/net/guest.ts';
import { Host, type Kept } from '../src/net/host.ts';
import type { Link } from '../src/net/wire.ts';
import { hashWorld } from '../src/sim/index.ts';
import { PretendNet, type Weather } from './net-sim.ts';

const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

export class Player {
  guest!: Guest;
  match: Match | null = null;
  me = -1;
  token = '';
  lost: string | null = null;
  said: string[] = [];
  starts = 0;
  link: Link | null = null;
  reachable = true;
  /** Hash at every tick it ran. */
  readonly hashes = new Map<number, number>();
  readonly table: Table;
  readonly name: string;
  constructor(table: Table, name: string) { this.table = table; this.name = name; this.join(); }
  join(token = '', build = 'v1'): void {
    this.lost = null; this.match = null;
    this.guest = new Guest(this.name, build, async () => {
      if (!this.reachable) throw new Error('Nobody answers');
      const [mine, theirs] = this.table.net.pair();
      this.table.host.connect(theirs);
      return this.link = mine;
    }, {
      token: t => { this.token = t; }, said: (_f, t) => { this.said.push(t); }, lost: r => { this.lost = r; },
      start: (s: GuestStart) => { this.starts++; this.me = s.me; this.match = new Match(s.config, { turns: s.turns, world: s.world, bots: false }); s.turns.run(this.match.world); },
    }, token, this.table.net.clock);
  }
  tick(): void {
    if (!this.match || this.match.world.outcome) return;
    const late = this.match.turns.behind!();
    for (let n = late > 3 ? 12 : 1; n > 0 && this.match.tick(); n--) if (this.table.keep(this.match.world.tick)) this.hashes.set(this.match.world.tick, hashWorld(this.match.world));
  }
}

export class Table {
  readonly net: PretendNet;
  readonly host: Host;
  match: Match | null = null;
  readonly hashes = new Map<number, number>();
  readonly players: Player[] = [];
  said: string[] = [];
  constructor(weather?: Weather, kept?: Kept) {
    this.net = new PretendNet(weather);
    this.host = new Host('Ada', 'v1', { said: (_f, t) => { this.said.push(t); }, start: (c, _me, world) => { this.match = new Match(c, { turns: this.host, world }); this.host.run(this.match.world); } }, this.net.clock, kept);
  }
  keep(tick: number): boolean { return tick % 25 === 0; }
  async sit(...names: string[]): Promise<Player[]> { const made = names.map(n => new Player(this, n)); this.players.push(...made); await this.run(20); return made; }
  /** Tenths of a second. */
  async run(tenths: number, each?: (i: number) => void): Promise<void> {
    for (let i = 0; i < tenths; i++) {
      this.net.pass(100);
      if (i % 5 === 0) { this.host.pulse(); for (const p of this.players) p.guest.pulse(); }
      await settle();
      each?.(i);
      if (this.match && !this.match.world.outcome && this.match.tick() && this.keep(this.match.world.tick)) this.hashes.set(this.match.world.tick, hashWorld(this.match.world));
      for (const p of this.players) p.tick();
    }
  }
  /** The host saves and everyone goes home. Another evening, with the same save. */
  async another(): Promise<Table> {
    const names = this.host.names(), text = saveMatch(this.match!);
    this.host.close(); await this.run(5);
    const { world, turns } = loadMatch(text);
    return new Table(this.net.weather, { world, pending: turns.pending!, names });
  }
  async begin(seed = 7): Promise<void> { for (const p of this.players) p.guest.choose({ ready: true }); await this.run(20); expect(this.host.start(seed)).toBeNull(); }
  /** Every hash a guest has is the host's hash for that tick. */
  agree(p: Player): number { for (const [t, h] of p.hashes) if (this.hashes.has(t)) expect(h, `${p.name} at tick ${t}`).toBe(this.hashes.get(t)); return p.hashes.size; }
}
