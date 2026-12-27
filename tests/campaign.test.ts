import { expect, test } from 'vitest';
import { Match } from '../src/app/match.ts';
import { MemoryChronicles } from '../src/app/saves.ts';
import { remains, type Remains } from '../src/campaign/remains.ts';
import { sampleChronicle } from '../src/campaign/sample.ts';
import { checkCommand, createWorld, landFor, loadWorld, makeContext, saveWorld, type MatchConfig, type Setup } from '../src/sim/index.ts';
import { Ground } from '../src/sim/types.ts';
import { BALANCE } from '../src/sim/data/balance.ts';
import { viewShare } from '../src/sim/systems/victory.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { atPeace, cellOf, cellX, cellZ } from '../src/sim/geometry.ts';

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
    p.setup = { capital: order[0], towns: order.slice(1), roads: r.roads.filter(x => x.owner === i && at(x.a) >= 0 && at(x.b) >= 0).map(x => ({ ...x, a: at(x.a), b: at(x.b) })), companies: r.companies.filter(x => x.owner === i).map(x => ({ ...x, home: x.home === undefined ? 0 : at(x.home) })) } satisfies Setup;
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
}, 20_000);

test('ships start on water, or not at all, and companies in the town they come from', () => {
  const ship = { kind: 'ships' as const, name: 'Old Hull', rank: 1, record: { fights: 0, felled: 0, since: 0 as const } }, inland = { x: 500, z: 500 };
  const of = (setup: Setup): MatchConfig => { const c = config({ ruins: [] }); c.players[0].setup = setup; return c; };
  const none = createWorld(of({ capital: inland, companies: [ship] }));
  expect(none.companies.filter(c => c.kind === 'ships')).toEqual([]);
  const port = { ...sampleChronicle().towns[0], name: 'Port' }, w = createWorld(of({ capital: inland, towns: [port], companies: [ship, { ...ship, kind: 'spears', name: 'Guard', home: 1 }] })), hull = w.companies.find(c => c.name === 'Old Hull')!;
  expect(w.map.ground[cellOf(w.map, hull.x, hull.z)]).toBe(Ground.Water);
  expect(w.companies.find(c => c.name === 'Guard')!.homeId).toBe(w.towns.find(t => t.name === 'Port')!.id);
});

test('no name stands twice, and nobody digs under the next capital', () => {
  const seven = config({ ruins: [], players: Array.from({ length: 7 }, (_, i) => ({ name: `N${i}`, people: 'oru', team: i, controller: 'computer', difficulty: 'fair' })) });
  seven.players[6].setup = { capital: { name: 'Orumai' } };
  const names = createWorld(seven).towns.map(t => t.name);
  expect(new Set(names).size).toBe(7); expect(names[6]).toBe('Orumai');
  const near = config({ ruins: [] }); near.players[0].setup = { capital: { x: 600, z: 700 } }; near.players[1].setup = { capital: { x: 600, z: 811 } };
  const w = createWorld(near);
  for (const t of w.towns) for (const s of t.worksites) for (const o of w.towns) expect(dist(s.x, s.z, o.x, o.z)).toBeGreaterThan(40);
});

test('a town that rolls and a cracked house are not lost when the match ends', () => {
  const c = config({ ruins: [] }); c.players[0].people = 'tamsi';
  c.players[0].setup = { towns: [{ name: 'Ashfold', x: 188, z: 860, age: 0, layers: [], people: 20, plots: ['house', 'house'] }] };
  const w = createWorld(c), t = w.towns.find(t => t.name === 'Ashfold')!, road = w.roads[0];
  t.plots[1]!.progress = 0.8;
  t.trek = { line: [t.x, t.z, t.x + 100, t.z], at: 5, robbed: 0, roads: [{ a: road.a, b: road.b, way: road.way, lanes: 2, laneProgress: -1 }], from: { x: t.x, z: t.z, walls: [] } };
  w.roads = []; t.x += 50;
  const r = remains(w), a = r.towns.find(t => t.name === 'Ashfold')!;
  expect(a).toMatchObject({ x: 188, z: 860 }); expect(a.plots!.slice(0, 2)).toEqual(['house', { kind: 'house', progress: 0.8 }]);
  expect(r.roads).toHaveLength(1);
  expect(createWorld(next(r)).roads).toHaveLength(1);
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

test('a nation that stands aside lives on in peace and decides nothing', () => {
  const c = sample(); c.mapped = true;
  c.players[1].role = 'aside';
  c.players.push({ ...c.players[2], name: 'N3', people: 'keth', team: 3, role: 'away', setup: undefined });
  const w = createWorld(c), hollin = w.towns.find(t => t.name === 'Hollin')!;
  expect(w.players.map(p => p.alive)).toEqual([true, false, true, false]);
  expect(w.towns.some(t => t.owner === 3)).toBe(false);
  expect(w.companies.some(k => k.owner === 1)).toBe(false);
  // Everyone knows the land from before.
  for (const p of w.players) expect(p.known).toEqual(w.towns.map(t => t.id));
  expect(atPeace(w, 0, 1)).toBe(true); expect(atPeace(w, 0, 2)).toBe(false);
  const spears = w.companies.find(k => k.owner === 0 && !k.scouts)!;
  expect(checkCommand(w, { type: 'attack', player: 0, companyIds: [spears.id], targetId: hollin.id, queue: false }, makeContext())).not.toBeNull();
  expect(checkCommand(w, { type: 'offer-pact', player: 0, to: 1, kind: 'trade', why: null }, makeContext())).toContain('no part');
  // Two sides are left, so it is won like a match of two.
  expect(viewShare(w)).toBe(BALANCE.victory.longViewShare[2]);
  const m = new Match(c, { world: w });
  for (let i = 0; i < 300; i++) m.tick();
  expect(w.outcome).toBeNull(); expect(hollin.owner).toBe(1); expect(hollin.people).toBeGreaterThan(40);
  w.towns = w.towns.filter(t => t.owner !== 2);
  for (let i = 0; i < 20; i++) m.tick();
  expect(w.outcome).toMatchObject({ how: 'conquest', team: 0 });
});
