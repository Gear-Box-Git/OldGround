/**
 * What machines say to each other, and how each side makes sure it heard sense.
 * Everything that arrives is only text until `fromGuest` or `fromHost` has looked at it.
 */
import type { Command, CommandBody, MatchConfig } from '../sim/index.ts';
import { AGES } from '../sim/data/ages.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { DIFFICULTIES, type Age, type Difficulty, type MapKind, type PeopleKind } from '../sim/types.ts';

/** Where a host listens, for guests (TCP) and for the question "is anyone there?" (UDP). */
export const PORT = 47624;
export const MAX_SEATS = 8;
export const MAPS: readonly MapKind[] = ['two-rivers', 'broken-ridge', 'seven-ruins'];
const KINDS = Object.keys(PEOPLES) as PeopleKind[];

/** One open connection. It keeps messages in order, and `onClose` is called once. */
export interface Link {
  send(text: string): void;
  close(): void;
  onText: (text: string) => void;
  onClose: () => void;
}

export interface Seat {
  kind: 'open' | 'closed' | 'human' | 'computer';
  name: string;
  /** Computers can have theirs drawn by lot. */
  people: PeopleKind | 'any';
  team: number;
  difficulty: Difficulty;
  ready: boolean;
  /** A computer plays for them until they return. */
  away: boolean;
  /** Milliseconds there and back, or 0 while unknown. */
  ping: number;
  /** In a saved match: who played here before, or '' for a computer. The seat waits for them. */
  kept: string;
}
/** Seat 0 is the host's. */
export interface Room {
  map: MapKind;
  maxAge: Age;
  /** With the seats, this decides the land, so everyone can look at it before the match. */
  seed: number;
  /** All peoples play by the same rules, and differ only in their looks. */
  alike: boolean;
  seats: Seat[];
  /** The tick from which a saved match goes on, or null for a new one. Nothing but who sits where can change then. */
  saved: number | null;
}

export type GuestMessage =
  | { t: 'hello'; build: string; name: string; token: string }
  /** `move`: takes another seat that is open. */
  | { t: 'seat'; move?: number; people?: PeopleKind; team?: number; ready?: boolean }
  | { t: 'cmd'; body: CommandBody }
  /** Has run every tick up to `n`. `e` counts the starts a guest was sent, so news from before a fresh start is not mistaken for new. */
  | { t: 'at'; e: number; n: number }
  | { t: 'hash'; e: number; n: number; h: number }
  | { t: 'prints'; n: number; prints: Record<string, number> }
  | { t: 'pong'; i: number }
  | { t: 'say'; text: string }
  | { t: 'pause'; on: boolean };

export type HostMessage =
  | { t: 'no'; reason: string }
  | { t: 'welcome'; token: string }
  | { t: 'room'; room: Room; you: number }
  /** Begin a match, or begin again from `world`, a saved one. */
  | { t: 'start'; e: number; config: MatchConfig; you: number; world?: string }
  | { t: 'turn'; n: number; c: Command[] }
  | { t: 'ask'; n: number }
  | { t: 'wait'; why: string | null }
  | { t: 'ping'; i: number }
  | { t: 'said'; from: string | null; text: string }
  | { t: 'bye'; reason: string };

type Bag = Record<string, unknown>;
const whole = (v: unknown, below = 0x80000000): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < below;
const text = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
const flag = (v: unknown): v is boolean => typeof v === 'boolean';
const among = <T extends string>(v: unknown, of: readonly T[]): v is T => of.includes(v as T);
const bag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);

function open(raw: string): Bag | null {
  try { const m: unknown = JSON.parse(raw); return bag(m) ? m : null; } catch { return null; }
}

/** Names and chat as one clean line, without control or direction-changing characters. */
export function cleanLine(raw: string, most: number): string {
  return Array.from(raw.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, most).join('').trim();
}

/** A command's insides are checked by `validateCommand`, which also needs the player, and only the connection knows that. */
export function fromGuest(raw: string): GuestMessage | null {
  const m = open(raw);
  if (!m) return null;
  switch (m.t) {
    case 'hello': return text(m.build, 80) && text(m.name, 200) && text(m.token, 80) ? { t: 'hello', build: m.build, name: m.name, token: m.token } : null;
    case 'seat': {
      const out: GuestMessage = { t: 'seat' };
      if (whole(m.move, MAX_SEATS)) out.move = m.move;
      if (among(m.people, KINDS)) out.people = m.people;
      if (whole(m.team, MAX_SEATS)) out.team = m.team;
      if (flag(m.ready)) out.ready = m.ready;
      return out;
    }
    case 'cmd': return bag(m.body) ? { t: 'cmd', body: m.body as CommandBody } : null;
    case 'at': return whole(m.e) && whole(m.n) ? { t: 'at', e: m.e, n: m.n } : null;
    case 'hash': return whole(m.e) && whole(m.n) && whole(m.h, 0x100000000) ? { t: 'hash', e: m.e, n: m.n, h: m.h } : null;
    case 'prints': return whole(m.n) && bag(m.prints) && goodPrints(m.prints) ? { t: 'prints', n: m.n, prints: m.prints as Record<string, number> } : null;
    case 'pong': return whole(m.i) ? { t: 'pong', i: m.i } : null;
    case 'say': return text(m.text, 2000) ? { t: 'say', text: m.text } : null;
    case 'pause': return flag(m.on) ? { t: 'pause', on: m.on } : null;
    default: return null;
  }
}

const goodPrints = (p: Bag): boolean => { const all = Object.entries(p); return all.length <= 5000 && all.every(([k, v]) => k.length <= 60 && whole(v, 0x100000000)); };
const goodSeat = (s: unknown): boolean => bag(s) && among(s.kind, ['open', 'closed', 'human', 'computer']) && text(s.name, 80) && text(s.kept, 80) && (s.people === 'any' || among(s.people, KINDS))
  && whole(s.team, MAX_SEATS) && among(s.difficulty, DIFFICULTIES) && flag(s.ready) && flag(s.away) && typeof s.ping === 'number';
const goodRoom = (r: unknown): boolean => bag(r) && among(r.map, MAPS) && whole(r.maxAge, AGES.length) && whole(r.seed) && flag(r.alike) && (r.saved === null || whole(r.saved)) && Array.isArray(r.seats) && r.seats.length === MAX_SEATS && r.seats.every(goodSeat);
const goodConfig = (c: unknown): boolean => bag(c) && whole(c.seed, 2 ** 53) && among(c.map, MAPS) && whole(c.maxAge, AGES.length) && Array.isArray(c.players) && c.players.length > 0 && c.players.length <= MAX_SEATS
  && c.players.every(p => bag(p) && text(p.name, 80) && among(p.people, KINDS) && whole(p.team, MAX_SEATS) && among(p.controller, ['human', 'computer']) && among(p.difficulty, DIFFICULTIES));

/** A guest trusts its host to run the match, but not to be free of mistakes. Commands are checked again when they run. */
export function fromHost(raw: string): HostMessage | null {
  const m = open(raw);
  if (!m) return null;
  const ok = ((): boolean => {
    switch (m.t) {
      case 'no': case 'bye': return text(m.reason, 400);
      case 'welcome': return text(m.token, 80);
      case 'room': return goodRoom(m.room) && whole(m.you, MAX_SEATS);
      case 'start': return whole(m.e) && goodConfig(m.config) && whole(m.you, (m.config as MatchConfig).players.length) && (m.world === undefined || typeof m.world === 'string');
      case 'turn': return whole(m.n) && Array.isArray(m.c);
      case 'ask': return whole(m.n);
      case 'wait': return m.why === null || text(m.why, 400);
      case 'ping': return whole(m.i);
      case 'said': return (m.from === null || text(m.from, 80)) && text(m.text, 400);
      default: return false;
    }
  })();
  return ok ? m as unknown as HostMessage : null;
}
