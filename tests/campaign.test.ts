import { expect, test } from 'vitest';
import { Match } from '../src/app/match.ts';
import { MemoryChronicles } from '../src/app/saves.ts';
import { remains, type Remains } from '../src/campaign/remains.ts';
import { sampleChronicle } from '../src/campaign/sample.ts';
import { checkCommand, createWorld, landFor, loadWorld, makeContext, saveWorld, type MatchConfig, type Setup } from '../src/sim/index.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { cellX, cellZ } from '../src/sim/geometry.ts';

const LAND = sampleChronicle().land;
/** A match on the land of the sample, with every nation in its own seat. */
const config = (more: Partial<MatchConfig> = {}): MatchConfig => ({
  seed: 1, map: LAND.map, maxAge: 6, scouts: true, peoples: true, land: LAND,
  players: (['oru', 'oru', 'veyle'] as const).map((people, i) => ({ name: `N${i}`, people, team: i, controller: 'computer', difficulty: 'fair' })), ...more,
});
/** What is left is brought to the next match just as it is. The Chronicle's own rules will change some of it on the way. */
const next = (r: Remains, more: Partial<MatchConfig> = {}): MatchConfig => {
  const c = config({ ...more, ruins: r.ruins });
  c.players.forEach((p, i) => {
    const mine = r.towns.filter(t => t.owner === i), order = [...mine.filter(t => t.capital), ...mine.filter(t => !t.capital)], at = (n: number): number => order.indexOf(r.towns[n]);
    p.setup = { capital: order[0], towns: order.slice(1), roads: r.roads.filter(x => x.owner === i && at(x.a) >= 0 && at(x.b) >= 0).map(x => ({ ...x, a: at(x.a), b: at(x.b) })), companies: r.companies.filter(x => x.owner === i) } satisfies Setup;
  });
  return c;
};
const sample = (): MatchConfig => {
  const s = sampleChronicle();
  return next({
    towns: s.towns.map(({ nation, ...t }) => ({ ...t, owner: nation })), roads: s.roads.map(r => ({ ...r, a: s.towns.findIndex(t => t.id === r.a), b: s.towns.findIndex(t => t.id === r.b), owner: 0 })),
    ruins: s.ruins, companies: s.veterans.map(v => ({ ...v, owner: 0 })),
  });
};
const sorted = (r: Remains): Remains => ({ ...r, towns: [...r.towns].sort((a, b) => a.x - b.x || a.z - b.z), roads: r.roads.map(x => ({ ...x, a: 0, b: 0 })) });

test('the land of a Chronicle stays the same, whoever plays on it and for how long', () => {
  let id = 1;
  const of = (c: MatchConfig) => landFor(c, () => id++), a = of(config()), b = of(config({ seed: 99, maxAge: 2, scouts: false, players: config().players.slice(1) })), c = of(sample());
  for (const o of [b, c]) { expect(o.map.height).toEqual(a.map.height); expect(o.map.ground).toEqual(a.map.ground); expect(o.map.deposits.map(({ good, x, z }) => [good, x, z])).toEqual(a.map.deposits.map(({ good, x, z }) => [good, x, z])); }
  expect(a.ruins.length).toBeGreaterThan(0);
  // The Chronicle keeps the ruins from then on.
  expect(c.ruins).toEqual([]);
  expect(() => of(config({ land: { ...LAND, places: ['oru', 'keth'] } }))).toThrow();
});

test('towns, roads, ruins and veterans stand where they were left', () => {
  const w = createWorld(sample()), [home, tarn] = w.towns;
  expect(w.towns.map(t => [t.name, t.owner, t.folk, t.age, t.people, t.capital])).toEqual([['Orumai', 0, 'oru', 2, 70, true], ['Tarn', 0, 'veyle', 1, 40, false], ['Hollin', 1, 'oru', 1, 45, true], ['Vess', 2, 'veyle', 2, 60, true]]);
  expect(home.plots.slice(0, 5).map(b => b?.kind ?? null)).toEqual(['house', 'house', 'granary', 'barracks', null]);
  expect(tarn.walls.length).toBeGreaterThan(0);
  expect(w.roads).toHaveLength(1); expect(w.roads[0]).toMatchObject({ a: tarn.id, b: home.id, lanes: 2 }); expect(w.roads[0].laneFreeAt).toHaveLength(2);
  expect(w.companies.find(c => !c.scouts)).toMatchObject({ name: 'First Orumai Spears', gear: 2, rank: 3, homeId: home.id });
  expect(w.ruins.map(r => [r.name, r.was])).toEqual([['Sedgemoor', 0], ['Luthen', null]]);
  // Every town has work, and nobody's fields lie under another town.
  for (const t of w.towns) { expect(t.worksites.filter(s => s.good === 'grain').length, t.name).toBeGreaterThan(1); for (const s of t.worksites) for (const o of w.towns) expect(dist(s.x, s.z, o.x, o.z), `${t.name} by ${o.name}`).toBeGreaterThan(40); }
  expect(checkCommand(w, { type: 'muster', player: 0, townId: home.id, kind: 'spears', standing: false }, makeContext())).toBeNull();
});

test('what a match leaves behind can begin the next one, and nothing is lost on the way', () => {
  const m = new Match(sample());
  for (let i = 0; i < 3000; i++) m.tick();
  const w = m.world, left = remains(w), again = createWorld(next(left, { seed: 2 })), back = remains(again);
  expect(left.towns.length).toBeGreaterThan(3);
  expect(sorted(back).towns).toEqual(sorted(left).towns);
  expect(new Set([...left.towns, ...left.ruins].map(t => t.name)).size).toBe(left.towns.length + left.ruins.length);
  expect(back.ruins).toEqual(left.ruins);
  expect(back.companies).toHaveLength(left.companies.length);
  expect(back.roads).toHaveLength(left.roads.length);
  // The hills are where they were, away from the towns.
  let moved = 0;
  for (let c = 0; c < w.map.ground.length; c++) if ([...w.towns, ...w.ruins].every(t => dist(t.x, t.z, cellX(w.map, c), cellZ(w.map, c)) > 90) && w.map.ground[c] !== again.map.ground[c]) moved++;
  expect(moved).toBeLessThan(w.map.ground.length / 100);
  const later = new Match(again.config, { world: loadWorld(saveWorld(again)) });
  for (let i = 0; i < 600; i++) later.tick();
  expect(later.world.towns.length).toBeGreaterThan(3);
});

test('pacts can hold from the first tick', () => {
  const w = createWorld(config({ pacts: [{ a: 0, b: 1, kind: 'ally' }] }));
  expect(w.pacts).toEqual([{ a: 0, b: 1, kind: 'ally', since: 0, brokenBy: null }]);
});

test('a Chronicle is kept whole, as plain data', async () => {
  const shelf = new MemoryChronicles(), c = sampleChronicle();
  await shelf.put(c); await shelf.put({ ...c, played: 5 });
  expect(await shelf.list()).toEqual([{ ...c, played: 5 }]);
  expect(JSON.parse(JSON.stringify(c))).toEqual(c);
  await shelf.remove(c.id); expect(await shelf.list()).toEqual([]);
});
