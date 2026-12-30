/**
 * What to try next. A handful of matches lead from the first to the whole game, one new
 * thing at a time. Nobody has to follow them: every other match stays open.
 */
import type { World } from '../sim/index.ts';
import { DIFFICULTIES, type Difficulty } from '../sim/types.ts';
import { el } from './dom.ts';
import { FIRST_CHOICE, type Choice } from './setup.ts';

export interface Stop {
  id: string;
  /** On the button, after "Next". */
  title: string;
  /** What is new in it, in one or two sentences. */
  why: string;
  /** The match to set up. Null for the first, which has a land of its own, and for the Chronicle, which has a map. */
  choice: Choice | null;
  /** Whether a match that ended like this counts as this stop. */
  is(m: Ended): boolean;
}
/** What is remembered of a match that is over. */
export interface Ended { first: boolean; won: boolean; ages: number; peoples: boolean; map: string; sides: number; chronicle: boolean; hardest: Difficulty }

const rivals = (...of: Choice['rivals'][number]['difficulty'][]): Choice['rivals'] => of.map((difficulty, i) => ({ people: 'any', difficulty, team: i + 1 }));
const beats = (m: Ended, least: Ended['hardest']): boolean => m.won && DIFFICULTIES.indexOf(m.hardest) >= DIFFICULTIES.indexOf(least);

export const STOPS: readonly Stop[] = [
  { id: 'first', title: 'Your first match', why: 'It shows you everything as you go, in about 20 minutes.', choice: null, is: m => m.first },
  { id: 'own', title: 'A match of your own', why: 'New land, the same three ages, and an easy rival. Nobody leads you now, but what is new to you is still explained.', choice: FIRST_CHOICE, is: m => !m.first && m.won },
  { id: 'whole', title: 'All seven ages', why: 'On to rifles, aircraft and rockets, as a people with a way of its own. Take about 45 minutes. Short lessons come up when something new matters.', choice: { ...FIRST_CHOICE, length: 'whole', people: 'veyle' }, is: m => m.won && m.ages > 2 },
  { id: 'fair', title: 'A rival who fights back', why: 'Three ages against a steady opponent, who builds up an army and comes for your towns.', choice: { ...FIRST_CHOICE, rivals: rivals('steady') }, is: m => beats(m, 'steady') },
  { id: 'chronicle', title: 'The Chronicle', why: 'Seven matches on one land. What you build, bury and lose in one is still there in the next.', choice: null, is: m => m.chronicle },
  { id: 'many', title: 'Three rivals at once', why: 'You need not fight them all. Trade with one, share sight with another, and watch who gets close to winning.', choice: { ...FIRST_CHOICE, length: 'whole', people: 'oru', map: 'broken-ridge', rivals: rivals('fair', 'fair', 'fair') }, is: m => beats(m, 'fair') && m.sides > 3 },
  { id: 'hard', title: 'The hardest rival', why: 'It is quick, it scouts your army, and it strikes while your gates stand open.', choice: { ...FIRST_CHOICE, length: 'whole', people: 'keth', rivals: rivals('fierce') }, is: m => beats(m, 'fierce') },
];

export function endedAs(w: World, me: number, first: boolean): Ended {
  const mine = w.players[me].team;
  return { first, won: w.outcome?.team === mine, ages: w.config.maxAge, peoples: w.config.peoples === true, map: w.config.map, chronicle: w.config.chronicle !== undefined, sides: new Set(w.players.map(p => p.team)).size,
    hardest: DIFFICULTIES[Math.max(0, ...w.players.filter(p => p.team !== mine).map(p => DIFFICULTIES.indexOf(p.difficulty)))] };
}

/** The stops this match adds to those behind the player. */
export const passed = (done: readonly string[], m: Ended): string[] => STOPS.filter(s => !done.includes(s.id) && s.is(m)).map(s => s.id);
/** The first stop still ahead, or null when the player has seen it all. Whoever has won anything else has no more need of the first match. */
export const nextStop = (done: readonly string[]): Stop | null => STOPS.find(s => !done.includes(s.id) && !(s.id === 'first' && done.length)) ?? null;

/** The card that offers it. */
export function nextCard(stop: Stop, go: (s: Stop) => void): HTMLElement {
  const b = el('button', 'choice next', el('em', '', 'Next'), el('b', '', stop.title), el('span', '', stop.why));
  b.dataset.next = stop.id;
  b.addEventListener('click', () => { go(stop); });
  return b;
}
