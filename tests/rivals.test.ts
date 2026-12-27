/** How computers use pacts, and what they do about somebody who is close to winning. */
import { expect, test } from 'vitest';
import { Match, quickMatch } from '../src/app/match.ts';
import { PACTS } from '../src/sim/data/pacts.ts';
import { pactOf } from '../src/sim/geometry.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, type SimEvent } from '../src/sim/index.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { GIFT_KINDS, type Age, type World } from '../src/sim/types.ts';

const LAYERS = ([0, 1, 2, 3, 4, 5] as Age[]).map(age => ({ age, buried: [0, 1, 2].map(i => ({ kind: GIFT_KINDS[(age + i) % 6], broken: false, studied: false })) }));

/** Player 0 sits still. The others are computers. */
function against(rivals: number, seed = 3): Match {
  const c = quickMatch(seed, { maxAge: 6 });
  c.players = Array.from({ length: rivals + 1 }, (_, i) => ({ ...c.players[0], name: `P${i}`, team: i, controller: i ? 'computer' as const : 'human' as const, difficulty: 'hard' as const }));
  return new Match(c);
}
function run(m: Match, seconds: number, until?: (e: SimEvent) => boolean): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < seconds * 10 && !m.world.outcome; i++) { const e = m.tick()!; all.push(...e); if (until && e.some(until)) break; }
  return all;
}
/** An army ready to march, and the bread for it. */
function arm(w: World, player: number, companies: number): void {
  const ctx = makeContext(), t = w.towns.find(t => t.owner === player && t.capital)!;
  Object.assign(w.players[player].goods, { grain: 4000, timber: 3000, clay: 3000, metal: 3000 });
  for (let i = 0; i < companies; i++) addCompany(w, ctx, t, i % 7 === 6 ? 'siege' : i % 3 === 2 ? 'archers' : 'spears', true, 1);
}
const root = (w: World): void => { const t = w.towns.find(t => t.owner === 0 && t.capital)!; t.layers = structuredClone(LAYERS); t.age = 6; };
const everyoneMet = (w: World): void => { for (const p of w.players) p.known = w.towns.map(t => t.id); };

test('a computer with an army marches on a capital that is winning by Deep roots, and stops it', () => {
  const m = against(1), w = m.world;
  root(w); arm(w, 1, 16);
  const seen = run(m, 500, e => e.type === 'victory-clock' && e.how === 'deep-roots' && !e.running);
  expect(seen).toContainEqual({ type: 'victory-clock', how: 'deep-roots', team: 0, running: true });
  expect(seen).toContainEqual({ type: 'victory-clock', how: 'deep-roots', team: 0, running: false });
  // Taking the capital of the last rival may win it the match on the spot.
  expect(w.outcome?.how).not.toBe('deep-roots');
}, 60_000);

test('computers burn the lookouts that a Long view stands on', () => {
  const m = against(1), w = m.world, home = w.towns.find(t => t.owner === 0)!, foe = w.towns.find(t => t.owner === 1)!;
  home.age = 6; // The Long view opens with it.
  arm(w, 1, 8);
  const at = { x: home.x + (foe.x - home.x) * 0.5, z: home.z + (foe.z - home.z) * 0.5 };
  w.lookouts.push({ id: w.nextId++, owner: 0, ...at, progress: 1, health: 150 });
  w.clocks = [{ how: 'long-view', team: 0, since: w.tick }];
  // The land is handed to the leader again and again, so that only the lookout can be the reason to go.
  let lost = false;
  for (let i = 0; i < 1500 && !lost; i++) { w.land.fill(1); lost = m.tick()!.some(e => e.type === 'lookout-lost' && e.by === 1); }
  expect(lost).toBe(true);
}, 60_000);

test('rivals of somebody who is winning ally at once, and say so', () => {
  const m = against(2), w = m.world;
  root(w); everyoneMet(w);
  const seen = run(m, 60);
  expect(pactOf(w, 1, 2)?.kind).toBe('ally');
  expect(seen).toContainEqual(expect.objectContaining({ type: 'pact', made: true, why: { reason: 'clock', third: 0 } }));
}, 30_000);

test('with only two sides left a computer refuses a pact and tells why', () => {
  const m = against(1), w = m.world;
  everyoneMet(w);
  m.turns.submit(0, { type: 'offer-pact', to: 1, kind: 'trade', why: null });
  const seen = run(m, 20, e => e.type === 'pact-refused');
  expect(seen).toContainEqual(expect.objectContaining({ type: 'pact-refused', why: { reason: 'last-two', third: null } }));
});

test('a computer ends its alliance with whoever is about to win, though it gave its word', () => {
  const m = against(2), w = m.world;
  everyoneMet(w);
  w.pacts.push({ a: 0, b: 1, kind: 'ally', since: w.tick, brokenBy: null });
  run(m, 20);
  expect(pactOf(w, 0, 1)?.ending ?? null).toBeNull();
  root(w);
  run(m, 20);
  expect(pactOf(w, 0, 1)?.ending).toMatchObject({ why: { reason: 'winning' } });
  run(m, PACTS.notice);
  expect(pactOf(w, 0, 1)).toBeUndefined();
});

test('pacts between computers go on the same after a save', () => {
  const config = quickMatch(4, { maxAge: 6 });
  config.players = [0, 1, 2].map(i => ({ ...config.players[0], name: `P${i}`, team: i, controller: 'computer' as const, difficulty: 'hard' as const }));
  const a = new Match(config);
  root(a.world); everyoneMet(a.world);
  run(a, 60);
  while ((a.turns as unknown as { pending: unknown[] }).pending.length) a.tick();
  expect(a.world.pacts.length).toBeGreaterThan(0);
  const b = new Match(config, { world: loadWorld(saveWorld(a.world)) });
  run(a, 90); run(b, 90);
  expect(hashWorld(b.world)).toBe(hashWorld(a.world));
}, 60_000);
