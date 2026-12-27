/** The first hour: what to try next, playing without a mouse, and the list of towns. */
import { expect, test } from 'vitest';
import { readSettings } from '../src/app/settings.ts';
import { nextStop, passed, STOPS, type Ended } from '../src/ui/path.ts';
import { configFor, setupProblem } from '../src/ui/setup.ts';
import { myTowns, stateOf } from '../src/ui/towns.ts';
import { waysOf } from '../src/sim/systems/victory.ts';
import { handsShort } from '../src/sim/town.ts';
import { DIFFICULTIES } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';
import { ahead } from '../src/ui/walk.ts';

const match: Ended = { first: false, won: true, ages: 2, peoples: false, map: 'two-rivers', chronicle: false, sides: 2, hardest: 'easy' };

test('the way through the game goes from the first match to the hardest rival, one step at a time', () => {
  const done: string[] = [], play = (m: Partial<Ended>): string | undefined => { done.push(...passed(done, { ...match, ...m })); return nextStop(done)?.id; };
  expect(nextStop(done)?.id).toBe('first');
  // The first match counts even when it was lost or left.
  expect(play({ first: true, won: false })).toBe('own');
  expect(play({ won: false })).toBe('own');
  expect(play({})).toBe('whole');
  expect(play({ ages: 6 })).toBe('fair');
  expect(play({ hardest: 'calm' })).toBe('fair');
  expect(play({ hardest: 'steady' })).toBe('chronicle');
  // A chapter counts even when it was lost, because the story goes on.
  expect(play({ chronicle: true, won: false })).toBe('many');
  expect(play({ hardest: 'fair', sides: 4 })).toBe('hard');
  expect(play({ hardest: 'hard' })).toBe('hard');
  expect(play({ hardest: 'fierce' })).toBeUndefined();
  expect(new Set(done).size).toBe(done.length);
});

test('every step can be started as it stands, and winning it is what passes it', () => {
  for (const s of STOPS) if (s.choice) {
    expect(setupProblem(s.choice)).toBeNull();
    const c = configFor(s.choice, 5);
    const ended: Ended = { first: false, won: true, ages: c.maxAge, peoples: c.peoples === true, map: c.map, chronicle: false, sides: new Set(c.players.map(p => p.team)).size, hardest: DIFFICULTIES[Math.max(...c.players.slice(1).map(p => DIFFICULTIES.indexOf(p.difficulty)))] };
    expect(s.is(ended), s.id).toBe(true);
  }
});

test('arrows go to the button that lies nearest in their direction', () => {
  const at = (left: number, top: number) => ({ left, top, width: 40, height: 20 }), all = [at(0, 0), at(50, 0), at(200, 0), at(50, 60)];
  expect(ahead(all[0], all, 'ArrowRight')).toBe(1);
  expect(ahead(all[1], all, 'ArrowRight')).toBe(2);
  expect(ahead(all[1], all, 'ArrowDown')).toBe(3);
  expect(ahead(all[3], all, 'ArrowUp')).toBe(1);
  expect(ahead(all[0], all, 'ArrowLeft')).toBe(-1);
});

test('a player from before there was a way through the game keeps the first match', () => {
  const kept = (raw: object): string[] => { (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => JSON.stringify(raw) }; try { return readSettings().done; } finally { delete (globalThis as { localStorage?: unknown }).localStorage; } };
  expect(kept({ taught: true })).toEqual(['first']);
  expect(kept({ taught: true, done: ['first', 'own', 7] })).toEqual(['first', 'own']);
  expect(kept({})).toEqual([]);
});

test('the list of towns says which one needs you, and why', () => {
  const b = new Bench(), w = b.world, [mine, theirs] = w.towns;
  expect(stateOf(w, mine).bad).toBe(false);
  Object.assign(theirs, { owner: 0, capital: false, captor: null, resistsUntil: 0 });
  w.roads = [];
  expect(stateOf(w, theirs)).toMatchObject({ bad: true, text: expect.stringContaining('No road') });
  expect(myTowns({ world: w, me: 0 }).map(t => t.id)).toEqual([mine.id, theirs.id]);
});

test('people who cannot be spared are counted out loud', () => {
  const b = new Bench(), w = b.world, [t] = w.towns;
  t.people = 60; expect(handsShort(w, t, 20, 4)).toBeNull();
  t.people = 6; expect(handsShort(w, t, 20, 4)).toMatch(/^Needs 20 people and 4 to stay behind\. 6 are at home/);
});

test('a rival who is out of the match still counts among the capitals to hold', () => {
  const b = new Bench(), w = b.world;
  expect(waysOf(w, 0).conquest).toEqual({ have: 0, need: 1 });
  w.players.push({ ...structuredClone(w.players[1]), id: 2, team: 2, role: 'away', alive: false });
  expect(waysOf(w, 0).conquest, 'a nation with no part in the war').toEqual({ have: 0, need: 1 });
  w.towns[1].owner = 0; w.players[1].alive = false;
  expect(waysOf(w, 0).conquest).toEqual({ have: 1, need: 1 });
});
