/** The three ways to win: each ends a match, and each can be stopped. */
import { expect, test } from 'vitest';
import { BALANCE } from '../src/sim/data/balance.ts';
import { loadWorld, makeContext, saveWorld, step } from '../src/sim/index.ts';
import { addTown } from '../src/sim/spawn.ts';
import { clocksOf, victory, viewShare, waysOf } from '../src/sim/systems/victory.ts';
import { GIFT_KINDS, type Age } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const V = BALANCE.victory;
const layers = () => ([0, 1, 2, 3, 4, 5] as Age[]).map(age => ({ age, buried: [0, 1, 2].map(i => ({ kind: GIFT_KINDS[(age + i) % 6], broken: false, studied: false })) }));
const rooted = (): Bench => { const b = new Bench(4, { maxAge: 6 }); b.town.layers = layers(); b.town.age = 6; b.run(10); return b; };
const how = (b: Bench): string[] => b.world.clocks.map(c => c.how);

test('Deep roots wins after eight minutes, and everyone learns of it and where', () => {
  const b = rooted(), w = b.world;
  expect(w.clocks).toMatchObject([{ how: 'deep-roots', team: 0, townId: b.town.id }]);
  expect(b.seen).toContainEqual({ type: 'victory-clock', how: 'deep-roots', team: 0, running: true });
  expect(w.players[1].known).toContain(b.town.id);
  b.run(V.deepRootsSeconds * 10 - 20); expect(w.outcome).toBeNull();
  b.run(30); expect(w.outcome).toMatchObject({ how: 'deep-roots', team: 0 });
});

test('one broken gift or a lost capital stops Deep roots, and it starts again from nothing', () => {
  const b = rooted(), w = b.world, gift = b.town.layers[2].buried[1];
  b.run(2000);
  gift.broken = true; b.run(10); expect(how(b)).toEqual([]);
  gift.broken = false; b.run(10);
  expect(clocksOf(w)[0].ticksLeft).toBeGreaterThan(V.deepRootsSeconds * 10 - 20);
  b.town.age = 5; b.run(10); expect(how(b)).toEqual([]);
  b.town.age = 6; b.run(10); expect(how(b)).toEqual(['deep-roots']);
  b.town.owner = 1; b.town.capital = false; b.run(10); expect(how(b)).not.toContain('deep-roots');
});

test('the World Clock shortens its owner’s countdown and lengthens everyone else’s', () => {
  const b = rooted(), w = b.world, add = (owner: number): void => { w.landmarks = [{ id: w.nextId++, kind: 'world-clock', owner, townId: b.town.id, x: 0, z: 0, progress: 1, health: 1 }]; };
  const full = clocksOf(w)[0].ticksLeft;
  add(0); expect(clocksOf(w)[0].ticksLeft).toBe(full - V.deepRootsSeconds * 2.5);
  add(1); expect(clocksOf(w)[0].ticksLeft).toBe(full + V.deepRootsSeconds * 2.5);
});

test('the short match has no Deep roots to offer', () => {
  const b = new Bench();
  expect(waysOf(b.world, 0).roots).toBeNull();
  expect(waysOf(b.world, 0).conquest).toEqual({ have: 0, need: 1 });
});

/** Towns enough to see most of the map, in the last age. */
function watched(): Bench {
  const b = new Bench(4), w = b.world, n = w.map.size * 4;
  for (const [x, z] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.5, 0.5]]) if (waysOf(w, 0).view.have < viewShare(w)) { const t = addTown(w, 0, n * x, n * z, false, 20); t.layers = layers().slice(0, 4); b.run(20); }
  w.towns.find(t => t.owner === 0 && t.capital)!.age = 2;
  b.run(30);
  return b;
}

test('Long view wins once it has been held, and losing a town stops it', () => {
  const b = watched(), w = b.world;
  expect(waysOf(w, 0).view.have).toBeGreaterThan(viewShare(w));
  expect(how(b)).toEqual(['long-view']);
  b.run(V.longViewSeconds * 10 - 60); expect(w.outcome).toBeNull();
  b.run(60); expect(w.outcome).toMatchObject({ how: 'long-view', team: 0 });

  // Until the last age all that land wins nothing.
  const young = watched();
  young.world.towns.find(t => t.owner === 0 && t.capital)!.age = 1; young.run(10);
  expect(young.world.clocks).toEqual([]);

  const c = watched();
  for (const t of c.world.towns.slice(3)) t.owner = 1;
  c.run(10); expect(c.world.clocks.filter(k => k.team === 0)).toEqual([]);
});

/** A match of so many sides, each on its own. */
const sides = (n: number): Bench => new Bench(4, { players: Array.from({ length: n }, (_, team) => ({ name: `Side ${team}`, people: 'oru' as const, team, controller: 'computer' as const, difficulty: 'fair' as const })) });

test('the more sides began, the less land the Long view asks for, and nobody\'s fall changes that', () => {
  const need = (n: number): number => waysOf(sides(n).world, 0).view.need;
  expect(need(2)).toBe(0.6);
  expect(need(3)).toBeLessThan(need(2));
  expect(need(4)).toBeLessThan(need(3));
  const b = sides(4), before = viewShare(b.world);
  b.world.players[3].alive = false;
  expect(viewShare(b.world)).toBe(before);
});

test('with four sides a small loss of land does not start the Long view over', () => {
  const V4 = V.longViewShare[4], K4 = V.longViewKeeps[4];
  expect(K4).toBeLessThan(V4);
  expect(V.longViewKeeps[2]).toBe(V.longViewShare[2]);
  const b = sides(4), w = b.world;
  // With more than two sides it opens with the last age, even in a short match.
  expect(waysOf(w, 0).view.waits).toBe(2);
  w.towns[0].age = 2;
  /** Gives the first side this share of the land, and lets the referee look. */
  const own = (share: number): number | undefined => {
    for (let i = 0; i < w.land.length; i++) w.land[i] = i < share * w.land.length ? 1 : 0;
    w.tick += 10 - (w.tick % 10); victory.run!(w, b.ctx);
    return w.clocks[0]?.since;
  };
  const between = (V4 + K4) / 2, since = own(V4 + 0.01);
  expect(since).toBeDefined();
  expect(own(between)).toBe(since);
  expect(own(K4 - 0.02)).toBeUndefined();
  expect(own(between)).toBeUndefined();
});

test('in a match of seven ages the Long view opens with the Signal Age', () => {
  const b = watched(), w = b.world;
  w.config.maxAge = 6; b.run(10);
  expect(how(b)).toEqual([]);
  expect(waysOf(w, 0).view.waits).toBe(6);
  b.town.age = 6; b.run(10);
  expect(how(b)).toEqual(['long-view']);
});

test('a countdown goes on the same after a save', () => {
  const b = rooted(); b.run(500);
  const again = loadWorld(saveWorld(b.world)), ctx = makeContext();
  for (let i = 0; i < 100; i++) step(again, [], ctx);
  b.run(100);
  expect(clocksOf(again)).toEqual(clocksOf(b.world));
});

test('a town founded while the clock runs is told to everyone too', () => {
  const b = watched(), w = b.world, n = w.map.size * 4;
  const t = addTown(w, 0, n * 0.4, n * 0.6, false, 20);
  b.run(10);
  expect(w.players[1].known).toContain(t.id);
});

test('the longer a war of a Chronicle lasts, the less land settles it', () => {
  const b = sides(2), w = b.world, W = V.longViewWar, need = (minutes: number): number => { w.tick = minutes * 600; return viewShare(w); };
  // Any other match asks for less only when it has gone on for long: seven ages later than three.
  const L = V.longViewLate;
  expect(need(0)).toBe(0.6); expect(need(L.from.short)).toBe(0.6); expect(need(L.from.short + 20)).toBeCloseTo(0.6 - 20 * L.perMinute); expect(need(300)).toBe(L.least);
  w.config.maxAge = 6; expect(need(L.from.long)).toBe(0.6); expect(need(L.from.long + 20)).toBeCloseTo(0.6 - 20 * L.perMinute); w.config.maxAge = 2;
  w.config.chronicle = { id: 'a', match: 4 };
  expect(need(0)).toBeCloseTo(0.6 + W.more); expect(need(20)).toBeCloseTo(0.6 + W.more - 20 * W.perMinute); expect(need(W.anyAge + 10)).toBeCloseTo(0.6 + W.more - (W.anyAge + 20) * W.perMinute); expect(need(200)).toBe(W.least);
  // And at last the age no longer matters.
  w.tick = 0; expect(waysOf(w, 0).view.waits).toBe(2); w.config.maxAge = 6;
  expect(waysOf(w, 0).view.waits).toBe(6); w.tick = W.anyAge * 600; expect(waysOf(w, 0).view.waits).toBeNull();
  w.config.maxAge = 2; w.tick = 200 * 600;
  // Late in the war both sides may own enough. Then only the one with more can win.
  w.towns[0].age = 2;
  const own = (one: number, two: number): number[] => {
    for (let i = 0; i < w.land.length; i++) w.land[i] = i < one * w.land.length ? 1 : i < (one + two) * w.land.length ? 2 : 0;
    w.tick += 10; victory.run!(w, b.ctx);
    return w.clocks.filter(c => c.how === 'long-view').map(c => c.team);
  };
  expect(own(0.5, 0.4)).toEqual([0]); expect(own(0.4, 0.5)).toEqual([1]); expect(own(W.least - 0.03, 0.01)).toEqual([]); expect(own(0.25, 0.25)).toEqual([]);
  // A count that runs outlasts a short moment in which the other owns a little more, but not a real loss.
  expect(own(0.3, 0.2)).toEqual([0]); expect(own(0.3, 0.3 + V.longViewSlack / 2)).toEqual([0, 1]); expect(own(0.3, 0.32 + V.longViewSlack)).toEqual([1]);
});
