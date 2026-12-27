/** Pacts, and what they cost to break. */
import { expect, test } from 'vitest';
import { quickMatch } from '../src/app/match.ts';
import { PACTS } from '../src/sim/data/pacts.ts';
import { allied, atPeace, pactOf, sharesSight } from '../src/sim/geometry.ts';
import type { Command } from '../src/sim/index.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { hasMet, tradeLost } from '../src/sim/systems/pacts.ts';
import { canSee } from '../src/sim/view.ts';
import { Bench } from './helpers.ts';

const three = (): Bench => {
  const b = new Bench(5, { players: (['oru', 'veyle', 'keth'] as const).map((people, team) => ({ name: `P${team}`, people, team, controller: 'human' as const, difficulty: 'fair' as const })) });
  for (const p of b.world.players) p.known = b.world.towns.map(t => t.id);
  return b;
};
const offer = (player: number, to: number, kind: 'trade' | 'sight' | 'ally'): Command => ({ type: 'offer-pact', player, to, kind, why: null });
const answer = (player: number, from: number, kind: 'trade' | 'sight' | 'ally', accept = true): Command => ({ type: 'answer-pact', player, from, kind, accept, why: null });
const end = (player: number, to: number): Command => ({ type: 'break-pact', player, to, why: null });
const sign = (b: Bench, kind: 'trade' | 'sight' | 'ally'): void => { b.run(1, offer(0, 1, kind)); b.run(1, answer(1, 0, kind)); expect(pactOf(b.world, 0, 1)?.kind).toBe(kind); };
const refused = (b: Bench, c: Command): string => { const e = b.run(1, c).find(e => e.type === 'rejected'); return e?.type === 'rejected' ? e.reason : ''; };

test('a pact needs two, and each step includes the ones before it', () => {
  const b = three(), w = b.world;
  expect(refused(b, answer(1, 0, 'trade'))).toMatch(/no longer stands/);
  b.run(1, offer(0, 1, 'trade'));
  expect(pactOf(w, 0, 1)).toBeUndefined();
  b.run(1, answer(1, 0, 'trade'));
  expect([atPeace(w, 0, 1), sharesSight(w, 0, 1), allied(w, 0, 1), atPeace(w, 0, 2)]).toEqual([true, false, false, false]);
  expect(canSee(w, 0, w.towns[1])).toBe(false);
  sign(b, 'sight'); b.run(10);
  expect([atPeace(w, 0, 1), sharesSight(w, 0, 1), allied(w, 0, 1)]).toEqual([true, true, false]);
  expect(canSee(w, 0, w.towns[1])).toBe(true);
  sign(b, 'ally');
  expect(allied(w, 0, 1)).toBe(true);
  expect(w.pacts).toHaveLength(1);
  expect(refused(b, offer(0, 1, 'trade'))).toMatch(/already/);
});

test('two who offer each other the same have agreed', () => {
  const b = three();
  b.run(1, offer(0, 1, 'trade')); b.run(1, offer(1, 0, 'trade'));
  expect(pactOf(b.world, 0, 1)?.kind).toBe('trade'); expect(b.world.offers).toEqual([]);
});

test('nobody can talk to a nation they have not found', () => {
  const b = three(); b.world.players[0].known = [b.town.id];
  expect(hasMet(b.world, 0, 1)).toBe(false);
  expect(refused(b, offer(0, 1, 'trade'))).toMatch(/Find a town/);
});

test('a no holds for a while, for that and anything bigger', () => {
  const b = three();
  b.run(1, offer(0, 1, 'sight')); b.run(1, answer(1, 0, 'sight', false));
  expect(refused(b, offer(0, 1, 'ally'))).toMatch(/said no/);
  expect(refused(b, offer(0, 1, 'trade'))).toBe('');
  b.run((PACTS.answer + PACTS.again) * 10 + 5);
  expect(refused(b, offer(0, 1, 'ally'))).toBe('');
  // Silence is a no as well.
  b.run(PACTS.answer * 10 + 1);
  expect(refused(b, offer(0, 1, 'ally'))).toMatch(/said no/);
});

test('trade sends carts both ways, and a third nation can rob them', () => {
  const b = three(), w = b.world;
  sign(b, 'trade'); b.run(PACTS.every * 10 + 1);
  expect(w.carts.filter(c => c.cargo === 'trade').map(c => c.owner).sort()).toEqual([0, 1]);
  const cart = w.carts.find(c => c.owner === 0)!;
  const friend = addCompany(w, b.ctx, w.towns[1], 'riders', false, 0), thief = addCompany(w, b.ctx, w.towns[2], 'riders', false, 0);
  const beside = (c: typeof friend): void => { for (let i = 0; i < 30; i++) { Object.assign(c, { x: cart.x, z: cart.z, state: 'ready', timer: 0, bread: 100, nerve: 100 }); b.run(1); } };
  beside(friend); expect(w.carts).toContain(cart);
  Object.assign(friend, { x: 20, z: 20 });
  const other = w.carts.find(c => c.owner === 1)!;
  beside(thief); expect(w.carts).not.toContain(cart);
  Object.assign(thief, { x: 20, z: 20 });
  b.seen.length = 0;
  for (let i = 0; i < 2500 && w.carts.includes(other); i++) b.run(1);
  expect(b.seen).toContainEqual(expect.objectContaining({ type: 'goods-arrived', townId: w.towns[0].id, amount: PACTS.load }));
});

test('peace stops the fighting, and an attack needs notice', () => {
  const b = three(), w = b.world, rival = w.towns[1], c = addCompany(w, b.ctx, b.town, 'spears', false, 0);
  Object.assign(c, { x: rival.x + 40, z: rival.z, state: 'ready', timer: 0, order: { type: 'attack', targetId: rival.id } });
  sign(b, 'trade');
  b.run(600);
  expect(rival.owner).toBe(1); expect(rival.storm).toBeNull();
  const go: Command = { type: 'attack', player: 0, companyIds: [c.id], targetId: rival.id, queue: false };
  expect(refused(b, go)).toMatch(/pact/);
  b.run(1, end(0, 1));
  b.run(PACTS.notice * 10 - 10); expect(refused(b, go)).toMatch(/pact/);
  b.run(12); expect(refused(b, go)).toBe('');
});

test('breaking early costs the trade for good, and ending it later costs nothing', () => {
  const b = three(), w = b.world;
  sign(b, 'sight');
  b.run(1, end(0, 1));
  expect(refused(b, end(1, 0))).toMatch(/already/);
  expect(refused(b, offer(1, 0, 'ally'))).toMatch(/ends in/);
  b.run(PACTS.notice * 10 + 1);
  expect(atPeace(w, 0, 1)).toBe(false); expect(tradeLost(w, 1, 0)).toBe(true);
  expect(refused(b, offer(1, 0, 'trade'))).toMatch(/never trade again/);
  // They may still make peace, but no cart goes between them.
  sign(b, 'sight'); b.run(PACTS.every * 20);
  expect(w.carts.filter(c => c.cargo === 'trade')).toEqual([]);

  const d = three();
  sign(d, 'trade'); d.run(PACTS.promise * 10); d.run(1, end(1, 0)); d.run(PACTS.notice * 10 + 1);
  expect(d.world.pacts).toEqual([]); expect(tradeLost(d.world, 0, 1)).toBe(false);
});

test('a friend standing in the square is outside the wall when an alliance ends', () => {
  const b = three(), w = b.world, t = w.towns[1];
  t.age = 1; t.walls = Array(8).fill(300);
  sign(b, 'ally');
  const c = addCompany(w, b.ctx, b.town, 'spears', false, 0);
  Object.assign(c, { x: t.x + 3, z: t.z, state: 'ready', timer: 0, order: { type: 'hold' } });
  b.run(20); expect(Math.hypot(c.x - t.x, c.z - t.z)).toBeLessThan(20);
  b.run(1, end(0, 1)); b.run(PACTS.notice * 10 + 5);
  expect(Math.hypot(c.x - t.x, c.z - t.z)).toBeGreaterThan(30);
  expect(t.owner).toBe(1);
});

test('a nation that goes out takes its pacts with it', () => {
  const b = three(); sign(b, 'trade'); b.run(1, offer(2, 1, 'trade'));
  b.run(1, { type: 'resign', player: 1 });
  expect(b.world.pacts).toEqual([]); expect(b.world.offers).toEqual([]);
});

test('a reason has to be one that everyone knows', () => {
  const b = three();
  for (const why of [{ reason: 'because', third: null }, { reason: 'goods' }, { reason: 'goods', third: null, more: 1 }, 'goods', undefined]) b.run(1, { ...offer(0, 1, 'trade'), why } as Command);
  expect(b.world.offers).toEqual([]);
  expect(quickMatch(1).players).toHaveLength(2);
});

test('soldiers at peace leave each other’s lookouts alone', () => {
  const b = three(), w = b.world, t = w.towns[1], at = { x: t.x + 60, z: t.z };
  const c = addCompany(w, b.ctx, w.towns[0], 'spears', true, 0);
  w.lookouts.push({ id: w.nextId++, owner: 1, ...at, progress: 1, health: 150 });
  sign(b, 'trade');
  Object.assign(c, at); b.run(50);
  expect(w.lookouts[0].health).toBe(150);
  w.pacts = []; Object.assign(c, at); b.run(20);
  expect(w.lookouts[0]?.health ?? 0).toBeLessThan(150);
});
