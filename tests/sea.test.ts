import { describe, expect, it } from 'vitest';
import { SEA } from '../src/sim/data/sea.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { cellOf, PLOTS, plotPosition, shapeMound } from '../src/sim/geometry.ts';
import { checkCommand, createWorld, hashWorld, loadWorld, makeContext, saveWorld, step, type MapKind } from '../src/sim/index.ts';
import { addCompany, addTown } from '../src/sim/spawn.ts';
import { findPath } from '../src/sim/path.ts';
import { giftCost, isShut, layerFor } from '../src/sim/systems/sea.ts';
import { Ground, type Company, type PeopleKind, type Town, type World } from '../src/sim/types.ts';
import { afloat, bodyAt, nearestWater, quaysOf, sails, watersOf } from '../src/sim/water.ts';
import { Match, quickMatch } from '../src/app/match.ts';
import type { SimEvent } from '../src/sim/index.ts';
import type { Game } from '../src/ui/panel.ts';
import { seaOffers } from '../src/ui/sea.ts';
import { Bench } from './helpers.ts';

/** You are Oru on an island, they are Veyle on a bay, and nobody thinks. */
const shores = (seed = 3): Bench => new Bench(seed, { peoples: true });
const fleet = (b: Bench, town: Town, count = 1): Company[] => Array.from({ length: count }, () => Object.assign(addCompany(b.world, b.ctx, town, 'ships', false, 0), { state: 'ready' }));
/** Puts boats on the water off a pier of a town. */
const before = (w: World, boats: Company[], town: Town, away = 20): void => boats.forEach((c, i) => {
  const q = quaysOf(w.map, town)[0], at = nearestWater(w.map, q.x + q.dx * away + i * 9, q.z + q.dz * away, q.body)!;
  Object.assign(c, at);
});
const LAYER = { age: 0 as const, buried: [{ kind: 'well' as const, broken: false, studied: false }, { kind: 'kiln' as const, broken: false, studied: false }, { kind: 'market' as const, broken: false, studied: false }] };

describe('the shores', () => {
  it('give every seat what it needs, on every map', () => {
    for (const map of ['two-rivers', 'broken-ridge', 'seven-ruins'] as MapKind[]) for (let seed = 1; seed <= 8; seed++) {
      const b = new Bench(seed, { peoples: true, map, scouts: true }), [oru, veyle] = b.world.towns;
      const name = `${map} ${seed}`;
      for (const t of [oru, veyle]) {
        expect(quaysOf(b.world.map, t).length, name).toBe(3);
        expect(t.worksites.filter(s => s.good === 'grain').length, name).toBeGreaterThanOrEqual(3);
        for (const good of ['clay', 'metal', 'timber'] as const) expect(t.worksites.some(s => s.good === good), `${name} ${good}`).toBe(true);
      }
      expect(findPath(b.world, b.ctx, oru.x, oru.z, veyle.x, veyle.z, 0), name).not.toBeNull();
      expect(bodyAt(b.world.map, quaysOf(b.world.map, oru)[0].x, quaysOf(b.world.map, oru)[0].z), name).toBe(quaysOf(b.world.map, veyle)[0].body);
      for (const d of [...b.world.map.deposits, ...b.world.map.finds!]) expect(b.world.map.ground[cellOf(b.world.map, d.x, d.z)], name).not.toBe(Ground.Water);
    }
  });

  it('are left alone in a match where all peoples play alike', () => {
    const plain = createWorld(new Bench(3).world.config), b = shores();
    expect(plain.towns[0].plots.length).toBe(PLOTS);
    expect(plain.towns[1].plots.every(p => p === null)).toBe(true);
    expect(b.world.map.height).not.toEqual(plain.map.height);
  });
});

describe('Oru', () => {
  it('have plots on the water that can be built on', () => {
    const b = shores().rich(), t = b.town;
    expect(t.plots.length).toBe(PLOTS + 4);
    for (let i = PLOTS; i < t.plots.length; i++) { const p = plotPosition(t, i); expect(b.world.map.ground[cellOf(b.world.map, p.x, p.z)]).toBe(Ground.Water); }
    b.run(1, { type: 'build', player: 0, townId: t.id, plot: PLOTS + 1, kind: 'house' });
    b.run(200);
    expect(t.plots[PLOTS + 1]?.progress).toBe(1);
  });

  it('lose what stands on a raft to enemy warships, and nothing on the mound', () => {
    const b = shores(), t = b.town, [, veyle] = b.world.towns;
    for (const i of [0, PLOTS]) t.plots[i] = { kind: 'house', progress: 1, health: 200 };
    const boats = fleet(b, veyle, 2), p = plotPosition(t, PLOTS);
    for (const c of boats) Object.assign(c, nearestWater(b.world.map, p.x, p.z));
    b.run(300);
    expect(t.plots[PLOTS]).toBeNull();
    expect(t.plots[0]).not.toBeNull();
    expect(b.seen.some(e => e.type === 'raft-lost' && e.kind === 'house' && e.by === 1)).toBe(true);
  });
});

describe('ships', () => {
  it('keep to the water all the way to an enemy port, and shut it', () => {
    const b = shores(), [oru, veyle] = b.world.towns, [boat] = fleet(b, oru);
    b.run(1, { type: 'attack', player: 0, companyIds: [boat.id], targetId: veyle.id, queue: false });
    for (let i = 0; i < 3000 && !isShut(veyle); i++) { b.run(1); expect(sails(b.world.map, boat.x, boat.z)).toBe(true); }
    expect(isShut(veyle)).toBe(true);
    expect(b.seen.some(e => e.type === 'blockade' && e.townId === veyle.id && e.shut)).toBe(true);
  });

  it('go with an army by their own way, and a march inland leaves them on the water', () => {
    const b = shores(), [oru] = b.world.towns, [boat] = fleet(b, oru), foot = addCompany(b.world, b.ctx, oru, 'spears', false, 0);
    b.run(600, { type: 'move', player: 0, companyIds: [boat.id, foot.id], x: 256, z: 256, fx: 0, fz: 1, queue: false });
    expect(sails(b.world.map, boat.x, boat.z)).toBe(true);
    expect(sails(b.world.map, foot.x, foot.z) && b.world.map.ground[cellOf(b.world.map, foot.x, foot.z)] === Ground.Water).toBe(false);
  });

  it('are out of reach of spears, and not of bows', () => {
    const b = shores(), [oru, veyle] = b.world.towns, [boat] = fleet(b, veyle);
    before(b.world, [boat], oru);
    const spears = addCompany(b.world, b.ctx, oru, 'spears', false, 0), bows = addCompany(b.world, b.ctx, oru, 'archers', false, 0);
    expect(checkCommand(b.world, { type: 'attack', player: 0, companyIds: [spears.id], targetId: boat.id, queue: false }, b.ctx)).toMatch(/bows and boats/);
    const order = { type: 'attack' as const, player: 0, companyIds: [bows.id], targetId: boat.id, queue: false };
    expect(checkCommand(b.world, order, b.ctx)).toBeNull();
    b.run(500, order);
    expect(boat.men).toBeLessThan(16);
  });

  it('come home to a pier, and their crew goes back to work', () => {
    const b = shores(), [oru] = b.world.towns, [boat] = fleet(b, oru), people = oru.people;
    before(b.world, [boat], b.world.towns[1], 30);
    b.run(1, { type: 'send-home', player: 0, companyIds: [boat.id], queue: false });
    b.run(2500);
    expect(b.world.companies.includes(boat)).toBe(false);
    expect(oru.people).toBeGreaterThanOrEqual(people + 16);
  });
});

/** A second town of yours by the water, with a dock at each end. */
function joined(b: Bench): Town {
  const w = b.world, home = b.town;
  let second: Town | undefined;
  for (let x = 60; x < 450 && !second; x += 12) for (let z = 60; z < 450 && !second; z += 12) {
    const q = quaysOf(w.map, { x, z });
    if (q.length === 3 && w.map.ground[cellOf(w.map, x, z)] === Ground.Grass && w.towns.every(t => dist(t.x, t.z, x, z) > 140)) second = addTown(w, 0, x, z, false, 20);
  }
  home.plots[0] = { kind: 'dock', progress: 1, health: 350 }; second!.plots[0] = { kind: 'dock', progress: 1, health: 350 };
  return second!;
}

describe('sea roads', () => {
  it('need a dock at both ends and carry goods to the capital', () => {
    const b = shores().rich(), second = joined(b);
    const order = { type: 'open-sea-road' as const, player: 0, fromId: second.id, toId: b.town.id };
    second.plots[0] = null;
    expect(checkCommand(b.world, order, b.ctx)).toMatch(/needs a dock/);
    second.plots[0] = { kind: 'dock', progress: 1, health: 350 };
    b.run(1, order);
    expect(b.world.roads.map(r => r.way)).toEqual(['sea']);
    expect(checkCommand(b.world, order, b.ctx)).toMatch(/already/);
    second.waiting.clay = 300;
    let sailed = false;
    for (let i = 0; i < 1500; i++) { b.run(1); for (const c of b.world.carts) if (c.roadId !== null) { sailed = true; const at = nearestWater(b.world.map, c.x, c.z)!; expect(afloat(b.world, c)).toBe(true); expect(dist(at.x, at.z, c.x, c.z)).toBeLessThan(5); } }
    expect(sailed).toBe(true);
    expect(b.seen.some(e => e.type === 'goods-arrived' && e.townId === b.town.id && e.amount > 40)).toBe(true);
  });

  it('stop within seconds of a blockade, and go on once it is broken', () => {
    const b = shores().rich(), second = joined(b), veyle = b.world.towns[1];
    expect(b.run(1, { type: 'open-sea-road', player: 0, fromId: second.id, toId: b.town.id }).some(e => e.type === 'sea-road-opened' && e.owner === 0)).toBe(true);
    const [boat] = fleet(b, veyle);
    before(b.world, [boat], b.town);
    b.run(100);
    expect(isShut(b.town)).toBe(true);
    second.waiting.clay = 500; b.world.carts = [];
    b.run(200);
    expect(b.world.carts.filter(c => c.owner === 0).length).toBe(0);
    // Two boats of our own are more than their one.
    const own = fleet(b, b.town, 2);
    before(b.world, own, b.town, 10);
    b.run(1, { type: 'attack', player: 0, companyIds: own.map(c => c.id), targetId: boat.id, queue: false });
    b.run(300);
    expect(isShut(b.town)).toBe(false);
    expect(b.world.carts.some(c => c.roadId !== null)).toBe(true);
    expect(b.seen.filter(e => e.type === 'blockade' && e.townId === b.town.id).map(e => (e as { shut: boolean }).shut)).toEqual([true, false]);
  });
});

describe('Veyle', () => {
  it('start with a dock, and merchants bring them what they lack', () => {
    const b = shores(), veyle = b.world.towns[1], goods = b.world.players[1].goods;
    expect(veyle.plots.filter(p => p?.kind === 'dock').length).toBe(1);
    goods.clay = 0; goods.grain = 900; goods.timber = 900;
    b.run(1200);
    expect(b.seen.filter(e => e.type === 'goods-arrived' && e.townId === veyle.id).length).toBeGreaterThanOrEqual(3);
  });

  it('get nothing by sea while warships lie before the port, and lose ships to them', () => {
    const b = shores(), [oru, veyle] = b.world.towns, [boat] = fleet(b, oru);
    before(b.world, [boat], veyle);
    b.run(300);
    const arrived = b.seen.length;
    b.run(1200);
    expect(b.seen.slice(arrived).some(e => e.type === 'goods-arrived' && e.townId === veyle.id)).toBe(false);
  });

  /** A ruin in the middle of the land, and a capital that has turned once. */
  function market(): { b: Bench; veyle: Town; ruinId: number } {
    const b = shores().rich(1), veyle = b.world.towns[1], at = b.world.map.deposits[4];
    veyle.layers.push(structuredClone(LAYER));
    b.world.ruins.push({ id: b.world.nextId++, name: 'Old Hill', was: null, x: at.x, z: at.z, baseHeight: 9, layers: [structuredClone(LAYER)] });
    return { b, veyle, ruinId: b.world.ruins[0].id };
  }

  it('buy a gift out of a ruin, and it comes to lie under the capital', () => {
    const { b, veyle, ruinId } = market(), order = { type: 'buy-gift' as const, player: 1, ruinId, layer: 0, slot: 1 }, first = giftCost(b.world, 1);
    expect(checkCommand(b.world, { ...order, player: 0 }, b.ctx)).toMatch(/do not buy/);
    b.run(1, order);
    expect(checkCommand(b.world, order, b.ctx)).toMatch(/no gift there/);
    expect(giftCost(b.world, 1).clay).toBeGreaterThan(first.clay!);
    b.run(2500);
    expect(b.seen.some(e => e.type === 'gift-landed' && e.townId === veyle.id)).toBe(true);
    expect(veyle.layers[0].buried.map(g => g.kind)).toEqual(['well', 'kiln', 'market', 'kiln']);
  });

  it('can buy nothing with the port shut or soldiers at the ruin, and only as much as there is room for', () => {
    const { b, veyle, ruinId } = market(), order = { type: 'buy-gift' as const, player: 1, ruinId, layer: 0, slot: 0 };
    const guard = addCompany(b.world, b.ctx, b.town, 'spears', false, 0), { x, z } = b.world.ruins[0];
    Object.assign(guard, { x, z });
    expect(checkCommand(b.world, order, b.ctx)).toMatch(/soldiers/);
    b.world.companies = fleet(b, b.town);
    before(b.world, b.world.companies, veyle);
    b.run(100);
    expect(checkCommand(b.world, order, b.ctx)).toMatch(/shut the port/);
    veyle.layers[0].buried = Array.from({ length: SEA.gift.layer }, () => ({ kind: 'well', broken: false, studied: false }));
    expect(layerFor(veyle)).toBe(-1);
  });
});

describe('a dock', () => {
  it('needs open water, and there is room for three', () => {
    const b = new Bench(2, { map: 'broken-ridge' }).rich();
    b.town.age = 1;
    expect(checkCommand(b.world, { type: 'build', player: 0, townId: b.town.id, plot: 0, kind: 'dock' }, b.ctx)).toMatch(/water/);
    const s = shores().rich();
    s.town.age = 1;
    for (let i = 0; i < 3; i++) s.run(1, { type: 'build', player: 0, townId: s.town.id, plot: i, kind: 'dock' });
    expect(checkCommand(s.world, { type: 'build', player: 0, townId: s.town.id, plot: 4, kind: 'dock' }, s.ctx)).toMatch(/no room/);
  });
});

it('a match on the water plays on the same from a save', () => {
  const b = shores(5).rich().rich(1), second = joined(b), people: PeopleKind[] = b.world.players.map(p => p.people), [boat] = fleet(b, b.town);
  expect(people).toEqual(['oru', 'veyle']);
  second.waiting.clay = 200;
  b.run(1, { type: 'open-sea-road', player: 0, fromId: second.id, toId: b.town.id });
  b.run(300, { type: 'attack', player: 0, companyIds: [boat.id], targetId: b.world.towns[1].id, queue: false });
  const copy = loadWorld(saveWorld(b.world)), ctx = makeContext();
  for (let i = 0; i < 900; i++) step(copy, [], ctx);
  b.run(900);
  expect(hashWorld(copy)).toBe(hashWorld(b.world));
});

describe('computers at sea', () => {
  const duel = (seed = 3): Match => { const c = quickMatch(seed, { peoples: true, scouts: true }); c.players.forEach(p => { p.controller = 'computer'; p.difficulty = 'hard'; }); return new Match(c); };
  const cues = (m: Match, ticks: number, stop: (e: SimEvent) => boolean): boolean => { for (let i = 0; i < ticks; i++) if (m.tick()!.some(stop)) return true; return false; };
  /** A Bronze Age port with an enemy on the water before it. */
  const besieged = (): { m: Match; t: Town } => {
    const m = duel(), { world: w, ctx } = m, [foe, t] = w.towns;
    for (const o of [t, foe]) { o.age = 1; o.people = 70; }
    before(w, [Object.assign(addCompany(w, ctx, foe, 'ships', false, 0), { state: 'ready' })], t);
    w.players[0].controller = 'human'; w.config.players[0].controller = 'human';
    Object.assign(w.players[1].goods, { grain: 600, timber: 600, clay: 600, metal: 600 });
    return { m, t };
  };
  it('call up war boats when their port is shut, and open it again', () => {
    const { m, t } = besieged();
    expect(cues(m, 200, e => e.type === 'blockade' && e.shut)).toBe(true);
    expect(cues(m, 1800, e => e.type === 'blockade' && !e.shut)).toBe(true);
    expect(isShut(t)).toBe(false);
  });
  it('buy gifts, build docks and shut the ports of others', () => {
    // One match may end before its merchants have bought anything, so a few are played, until all of it has been seen.
    const wanted = ['gift-bought', 'gift-landed', 'ships', 'blockade'], seen = new Set<string>();
    for (let seed = 3; seed < 7 && wanted.some(x => !seen.has(x)); seed++) for (let m = duel(seed), i = 0; i < 12_000 && !m.world.outcome; i++) for (const e of m.tick()!) seen.add(e.type === 'mustered' ? m.world.companies.find(c => c.id === e.companyId)?.kind ?? '' : e.type);
    for (const what of wanted) expect(seen, what).toContain(what);
  }, 60_000);
});

describe('buttons for the sea', () => {
  const game = (b: Bench, menu = 'none'): Game => ({ world: b.world, me: 1, menu }) as unknown as Game;
  it('show what is for sale only as far as it can be seen', () => {
    const b = shores(), t = b.world.towns[1]; t.layers = [structuredClone(LAYER)];
    const ids = (menu: string): string[] => seaOffers(game(b, menu), { type: 'town', town: t }).map(o => o.label);
    b.world.ruins = [{ id: 900, name: 'Old Hill', was: null, x: t.x, z: t.z + 90, baseHeight: 0, layers: [structuredClone(LAYER)] }];
    expect(ids('none')).toContain('Buy a gift');
    b.world.players[1].sight[cellOf(b.world.map, t.x, t.z + 90)] = 1;
    expect(ids('gifts').filter(l => l.includes('Old Hill'))).toEqual(['Unknown gift, Old Hill']);
    b.world.players[1].sight[cellOf(b.world.map, t.x, t.z + 90)] = 2;
    expect(ids('gifts').filter(l => l.includes('Old Hill'))).toEqual(['Well, Old Hill', 'Kiln, Old Hill', 'Market, Old Hill']);
  });
  it('offer a sea road only between towns on the same water', () => {
    const b = shores(), t = b.world.towns[1], q = quaysOf(b.world.map, t)[0];
    const far = addTown(b.world, 1, q.x - q.dx * 60 + 90, q.z - q.dz * 60, false, 20), label = (o: Town): boolean => seaOffers(game(b), { type: 'town', town: o }).some(x => x.id === 'open-sea-road');
    expect(label(t)).toBe(false);
    expect(label(far)).toBe(quaysOf(b.world.map, far)[0]?.body === q.body);
  });
});

describe('what the review of the sea found', () => {
  it('ports lie on open water with any number of players, and stay there as mounds grow', () => {
    for (const map of ['two-rivers', 'broken-ridge', 'seven-ruins'] as MapKind[]) for (const n of [2, 4, 6, 8]) for (let seed = 1; seed <= 9; seed += n > 4 ? 4 : 2) {
      const w = createWorld({ seed, map, maxAge: 2, scouts: true, peoples: true, players: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, people: i % 2 ? 'veyle' as const : 'oru' as const, team: i, controller: 'human' as const, difficulty: 'fair' as const })) });
      for (let layers = 0; layers < 3; layers++) {
        if (layers) { for (const t of w.towns) shapeMound(w.map, t.x, t.z, t.baseHeight, layers); w.map.version++; }
        const waters = watersOf(w.map), sea = waters.size.indexOf(Math.max(...waters.size));
        for (const t of w.towns) {
          const name = `${map} ${n} ${seed} ${t.name} ${layers}`;
          expect(quaysOf(w.map, t)[0]?.body, name).toBe(sea);
          for (const q of quaysOf(w.map, t)) for (const r of t.rafts ?? []) expect(dist(q.x, q.z, r.x, r.z), name).toBeGreaterThanOrEqual(SEA.quayGap);
          if (!layers) for (const good of ['clay', 'metal'] as const) expect(t.worksites.some(s => s.good === good), `${name} ${good}`).toBe(true);
        }
      }
    }
  }, 60_000);

  /** Veyle with one layer below and two full ruins that they can see. */
  const shop = (): Bench => {
    const b = shores().rich(1), t = b.world.towns[1];
    t.layers = [structuredClone(LAYER)];
    b.world.ruins = [0, 1].map(i => ({ id: 900 + i, name: `Hill ${i}`, was: null, x: t.x, z: t.z + 90 + i, baseHeight: 0, layers: [structuredClone(LAYER)] }));
    b.world.players[1].sight.fill(2);
    return b;
  };
  it('nobody can pay for a gift that has no room to lie in', () => {
    const b = shop(), said: string[] = [];
    for (let i = 0; i < 6; i++) for (const e of b.run(1, { type: 'buy-gift', player: 1, ruinId: 900 + Math.floor(i / 3), layer: 0, slot: i % 3 })) if (e.type === 'rejected') said.push(e.reason);
    expect(b.world.carts.filter(c => c.cargo === 'gift').length).toBe(3);
    expect(said).toEqual(Array(3).fill('There is no room for more gifts under your capital'));
  });
  it('only bought gifts make the next one dearer, and they do so in a broken room as well', () => {
    const b = shop(), [layer] = b.world.towns[1].layers, first = giftCost(b.world, 1);
    layer.buried.push({ kind: 'well', broken: false, studied: false });
    expect(giftCost(b.world, 1)).toEqual(first);
    layer.buried[0] = { kind: 'kiln', broken: false, studied: false, bought: true };
    expect(giftCost(b.world, 1).timber).toBe(SEA.gift.cost.timber * 1.5);
  });
  it('a ship stays a ship when its road is given up', () => {
    const b = shores(), t = b.world.towns[1], q = quaysOf(b.world.map, t)[0], line = [q.x + q.dx * 60, q.z + q.dz * 60, q.x, q.z].map((v, i) => (i < 2 ? Math.max(6, v) : v));
    b.world.carts = [{ id: 950, owner: 1, cargo: 'goods', load: { grain: 0, timber: 10, clay: 0, metal: 0 }, roadId: 12345, toId: t.id, line, at: 0, health: 80, x: line[0], z: line[1] }];
    before(b.world, fleet(b, b.world.towns[0]), t, 30);
    const lost = b.run(80).find(e => e.type === 'cart-lost');
    expect(lost).toMatchObject({ owner: 1, ship: true });
  });
  it('a sea road follows its piers after a Turning', () => {
    const b = shores().rich(1), w = b.world, t = w.towns[1], q = quaysOf(w.map, t)[0];
    t.age = 1; t.people = 60; t.plots = t.plots.map((_, i) => (i < 3 ? { kind: 'well', progress: 1, health: 300 } : i === 3 ? { kind: 'dock', progress: 1, health: 350 } : null));
    w.roads = [{ id: 951, owner: 1, way: 'sea', a: t.id, b: t.id, line: [q.x, q.z, q.x, q.z], length: 1, lanes: 1, laneProgress: -1, laneFreeAt: [0], cutUntil: 0 }];
    b.run(1, { type: 'turn', player: 1, townId: t.id, bury: [0, 1, 2] }); b.run(420);
    expect(t.age).toBe(2);
    const now = quaysOf(w.map, t)[0];
    expect(w.roads.filter(r => r.id === 951).every(r => r.line[0] === now.x && r.line[1] === now.z)).toBe(true);
  });
  it('a dock pulled down under blockade is no news of a port that opens', () => {
    const b = shores(), t = b.world.towns[1];
    before(b.world, fleet(b, b.world.towns[0], 2), t);
    b.run(80); expect(isShut(t)).toBe(true);
    t.plots = t.plots.map(p => (p?.kind === 'dock' ? null : p));
    expect(b.run(60).filter(e => e.type === 'blockade')).toEqual([]);
    expect(t.blockade).toBeUndefined();
  });
  it('a beaten boat without a harbour is lost', () => {
    const b = shores(), [oru] = b.world.towns, [boat] = fleet(b, oru);
    oru.owner = 1; boat.state = 'broken'; boat.order = { type: 'home' }; boat.nerve = 0;
    b.run(5);
    expect(b.world.companies).not.toContain(boat);
  });
});

describe('what the playtest of the sea found', () => {
  it('boats sent onto land stay on their own shore', () => {
    const b = shores(), t = b.world.towns[1], [boat] = fleet(b, t);
    before(b.world, [boat], t);
    const from = { x: boat.x, z: boat.z }, q = quaysOf(b.world.map, t)[0];
    for (const [x, z] of [[t.x, t.z], [t.x - q.dx * 50, t.z - q.dz * 50], [t.x + q.dz * 50 - q.dx * 30, t.z + q.dx * 50 - q.dz * 30]]) {
      b.run(1, { type: 'move', player: 1, companyIds: [boat.id], x, z, fx: 1, fz: 0, queue: false });
      const o = boat.order;
      if (o.type !== 'move') continue;
      expect(sails(b.world.map, o.x, o.z)).toBe(true);
      expect(dist(o.x, o.z, from.x, from.z)).toBeLessThan(170);
    }
  });

  it('a pact opens a port that is shut, and spares the ships and rafts behind it', () => {
    const b = shores(), [oru, veyle] = b.world.towns;
    for (const t of [oru, veyle]) t.plots[0] = { kind: 'dock', progress: 1, health: 300 };
    const boats = fleet(b, veyle, 2); before(b.world, boats, oru); b.world.players[veyle.owner].known.push(oru.id); b.run(60);
    expect(isShut(oru)).toBe(true);
    const lie = (): string[] => seaOffers({ world: b.world, me: veyle.owner, menu: 'none' } as unknown as Game, { type: 'army', companies: boats }).map(o => (o.does as { none: string }).none);
    expect(lie()[0]).toMatch(/Point at an enemy town/);
    b.world.pacts.push({ a: oru.owner, b: veyle.owner, kind: 'trade', since: b.world.tick, brokenBy: null });
    b.run(60);
    expect(isShut(oru)).toBe(false);
    expect(lie()[0]).toMatch(/not found an enemy port/);
    const health = oru.plots.map(p => p?.health); b.seen.length = 0; b.run(100);
    expect(oru.plots.map(p => p?.health)).toEqual(health);
    expect(b.seen.filter(e => e.type === 'cart-lost' || e.type === 'raft-lost' || e.type === 'blockade')).toEqual([]);
  });

  it('a port can be shut with a click on its town, and only one with a dock', () => {
    const b = shores(), [, foe] = b.world.towns, boats = fleet(b, b.world.towns[0]), w = b.world;
    w.players[0].known.push(foe.id);
    const game = { world: w, me: 0, menu: 'none' } as unknown as Game, body = (): unknown => { const does = seaOffers(game, { type: 'army', companies: boats })[0].does; return typeof does === 'object' && 'body' in does ? does.body(foe, game) : null; };
    expect(body()).toMatchObject({ type: 'move' });
    foe.plots = foe.plots.map(() => null);
    expect(body()).toBeNull();
  });
});

describe('boats and the later armies', () => {
  const wealth = { grain: 9000, timber: 9000, clay: 9000, metal: 9000 };
  /** Both towns have a dock and are in the Engine Age. */
  const late = (): { b: Bench; oru: Town; veyle: Town } => {
    const b = shores(), [oru, veyle] = b.world.towns;
    for (const t of [oru, veyle]) { t.age = 4; t.people = 60; t.plots[0] = { kind: 'dock', progress: 1, health: 350 }; }
    for (const p of b.world.players) p.goods = { ...wealth };
    return { b, oru, veyle };
  };

  it('take new gear in the harbour, even where it lies far from the town', () => {
    const { b, oru } = late(), [boat] = fleet(b, oru); boat.gear = 1;
    before(b.world, [boat], oru, 14);
    expect(checkCommand(b.world, { type: 'refit', player: oru.owner, companyIds: [boat.id] }, b.ctx)).toBeNull();
    before(b.world, [boat], oru, 60);
    const far = quaysOf(b.world.map, oru).every(q => dist(q.x, q.z, boat.x, boat.z) >= 30) && dist(oru.x, oru.z, boat.x, boat.z) >= 75;
    if (far) expect(checkCommand(b.world, { type: 'refit', player: oru.owner, companyIds: [boat.id] }, b.ctx)).toMatch(/Bring them/);
  });

  it('with guns shell the walls from the pier, and still shut the port', () => {
    const { b, oru, veyle } = late(), boats = fleet(b, oru, 2);
    for (const c of boats) c.gear = 4;
    veyle.walls = Array(8).fill(400);
    before(b.world, boats, veyle, 40);
    b.run(300, { type: 'attack', player: oru.owner, companyIds: boats.map(c => c.id), targetId: veyle.id, queue: false });
    expect(isShut(veyle)).toBe(true);
    expect(Math.min(...veyle.walls)).toBeLessThan(400);
  });

  it('go their own way when aircraft and soldiers get the same order', () => {
    const { b, oru, veyle } = late(), [boat] = fleet(b, oru);
    oru.age = 5; oru.plots[1] = { kind: 'airfield', progress: 1, health: 500 };
    const make = (kind: 'planes' | 'spears'): Company => Object.assign(addCompany(b.world, b.ctx, oru, kind, false, 0), { state: 'ready', gear: 5, bread: 999 });
    const wing = make('planes'), foot = make('spears'); before(b.world, [boat], oru, 14);
    b.run(40, { type: 'move', player: oru.owner, companyIds: [boat.id, wing.id, foot.id], x: (oru.x + veyle.x) / 2, z: (oru.z + veyle.z) / 2, fx: 0, fz: 1, queue: false });
    expect(b.world.companies).toEqual(expect.arrayContaining([boat, wing, foot]));
    expect(sails(b.world.map, boat.x, boat.z)).toBe(true);
    expect(wing.order).toMatchObject({ type: 'move' }); expect(foot.order).toMatchObject({ type: 'move' });
    expect(wing.order).not.toHaveProperty('march');
  });

  it('are struck from the air', () => {
    const { b, oru, veyle } = late(), [boat] = fleet(b, veyle);
    oru.age = 5; oru.plots[1] = { kind: 'airfield', progress: 1, health: 500 };
    before(b.world, [boat], oru, 30);
    const wing = Object.assign(addCompany(b.world, b.ctx, oru, 'planes', false, 0), { state: 'ready', gear: 5, bread: 999 }), men = boat.men;
    b.run(300, { type: 'attack', player: oru.owner, companyIds: [wing.id], targetId: boat.id, queue: false });
    expect(boat.men).toBeLessThan(men);
  });
});
