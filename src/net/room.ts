/** From the seats of a lobby to the match they stand for. The host starts it, and everyone draws its land from it beforehand. */
import type { MatchConfig, PeopleKind } from '../sim/index.ts';
import { makeRng, rand } from '../sim/core/rng.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import type { Room, Seat } from './wire.ts';

const KINDS = Object.keys(PEOPLES) as PeopleKind[];
export const taken = (s: Seat): boolean => s.kind === 'human' || s.kind === 'computer';

/** Players stand in the order of their seats. A saved match keeps the seats of those who are not here yet. */
export function configFor(room: Room): MatchConfig {
  const seats = room.seats.filter(s => (room.saved === null ? taken(s) : s.kind !== 'closed')), lot = makeRng(room.seed ^ 0x5e7a1e), used: PeopleKind[] = room.alike ? [] : seats.flatMap(s => (s.people === 'any' ? [] : [s.people]));
  /** Those drawn by lot are as mixed as they can be. */
  const draw = (): PeopleKind => {
    const n = (p: PeopleKind): number => used.filter(u => u === p).length, few = Math.min(...KINDS.map(n)), open = KINDS.filter(p => n(p) === few), people = room.alike ? open[0] : open[Math.floor(rand(lot) * open.length)];
    used.push(people);
    return people;
  };
  return {
    seed: room.seed, map: room.map, maxAge: room.maxAge, scouts: true, ...(room.alike ? {} : { peoples: true }),
    players: seats.map(s => ({ name: s.name || s.kept, people: room.alike || s.people === 'any' ? draw() : s.people, team: s.team, controller: s.kind === 'human' ? 'human' as const : 'computer' as const, difficulty: s.difficulty })),
  };
}

/** Everyone for themselves, or two sides as equal as can be: the first half against the second. */
export function sides(room: Room, two: boolean): number[] {
  const all = room.seats.filter(taken).length;
  let n = 0;
  return room.seats.map((s, i) => { if (!taken(s)) return two ? i % 2 : i; const t = two ? (n < Math.floor(all / 2) ? 0 : 1) : i; n++; return t; });
}
