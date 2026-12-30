import { describe, expect, it } from 'vitest';
import { BATTLE } from '../src/sim/data/battle.ts';
import { TREK } from '../src/sim/data/trek.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { alongLine, heightAt, moundFoot, moundHeight, seconds, stepsOf, TOWN_SPACING } from '../src/sim/geometry.ts';
import { checkCommand, createWorld, hashWorld, loadWorld, makeContext, saveWorld, step, type MapKind, type MatchConfig } from '../src/sim/index.ts';
import { findPath } from '../src/sim/path.ts';
import { addCompany, addRoad, addTown, joinRoad } from '../src/sim/spawn.ts';
import { seatOf } from '../src/sim/systems/victory.ts';
import { nothingToDig } from '../src/sim/systems/tunnels.ts';
import { carriedUp, giftCount, grainShare, pasture } from '../src/sim/town.ts';
import { Ground } from '../src/sim/types.ts';
import type { Company, Layer, PeopleKind, Town, UnitKind } from '../src/sim/types.ts';
import { knowsTown, landFor } from '../src/sim/view.ts';
import { quickMatch } from '../src/app/match.ts';
import type { NewsPanel } from '../src/ui/news.ts';
import { offersFor } from '../src/ui/offers.ts';
import type { Game, Placement } from '../src/ui/panel.ts';
import { groundText, trekNews, trekTag, trekText } from '../src/ui/trek.ts';
import { Bench } from './helpers.ts';

const between = (a: PeopleKind, b: PeopleKind, seed = 3, more: Partial<MatchConfig> = {}): Bench => {
  const c = quickMatch(seed, { peoples: true, ...more });
  c.players[0].people = a; c.players[1].people = b;
  return new Bench(seed, c);
};
/** You are Tamsi, they are Keth, and nobody thinks. */
const plain = (seed = 3): Bench => between('tamsi', 'keth', seed);
const layer = (age: 0 | 1 = 0): Layer => ({ age, buried: (['well', 'kiln', 'market'] as const).map(kind => ({ kind, broken: false, studied: false })) });
/** A place that the town may move to, about this far off. */
function goal(b: Bench, t: Town, far = 100): { x: number; z: number } {
  for (let i = 0; i < 40; i++) { const x = t.x + Math.sin(i * 0.7) * far, z = t.z + Math.cos(i * 0.7) * far; if (!checkCommand(b.world, { type: 'move-town', player: t.owner, townId: t.id, x, z }, b.ctx)) return { x, z }; }
  throw new Error('nowhere to go');
}
const move = (b: Bench, t: Town, to = goal(b, t)): { x: number; z: number } => { b.run(1, { type: 'move-town', player: t.owner, townId: t.id, ...to }); return to; };
const why = (b: Bench, t: Town, x: number, z: number): string | null => checkCommand(b.world, { type: 'move-town', player: t.owner, townId: t.id, x, z }, b.ctx);
const foe = (b: Bench, kind: UnitKind, x: number, z: number): Company => Object.assign(addCompany(b.world, b.ctx, b.world.towns[1], kind, false, 0), { state: 'ready', x, z });
const until = (b: Bench, done: () => boolean, most = 3000): void => { for (let i = 0; i < most && !done(); i++) b.run(1); expect(done()).toBe(true); };

describe('the home land', () => {
  it.each(['two-rivers', 'broken-ridge', 'seven-ruins'] as MapKind[])('gives every seat what it needs on %s, against every people', map => {
    for (const [a, c] of [['keth', 'tamsi'], ['keth', 'oru'], ['veyle', 'tamsi']] as [PeopleKind, PeopleKind][]) for (let seed = 1; seed <= 4; seed++) {
      const b = between(a, c, seed, { map, scouts: true }), [p, q] = b.world.towns, name = `${map} ${seed} ${a} ${c}`;
      for (const t of [p, q]) {
        expect(t.worksites.filter(s => s.good === 'grain').length, name).toBeGreaterThanOrEqual(3);
        for (const good of ['clay', 'metal', 'timber'] as const) expect(t.worksites.some(s => s.good === good), `${name} ${good}`).toBe(true);
      }
      expect(findPath(b.world, b.ctx, p.x, p.z, q.x, q.z, 0), name).not.toBeNull();
    }
  }, 20_000);

  it('is left alone in a match where all peoples play alike', () => {
    const c = quickMatch(3); c.players[0].people = 'keth'; c.players[1].people = 'tamsi';
    const w = createWorld(c), o = createWorld(quickMatch(3));
    expect(w.map.height).toEqual(o.map.height);
    for (const t of w.towns) { expect(t.steps).toBeUndefined(); expect(t.wagons).toBeUndefined(); expect(grainShare(w, t)).toBe(1); }
  });
});

describe('Keth', () => {
  it('stand high and see further from the start', () => {
    const b = plain(), [tamsi, keth] = b.world.towns, held = (p: number): number => b.world.land.filter(v => v === p + 1).length;
    expect(stepsOf(keth)).toBe(2); expect(stepsOf(tamsi)).toBe(0);
    expect(heightAt(b.world.map, keth.x, keth.z)).toBeGreaterThan(heightAt(b.world.map, tamsi.x, tamsi.z) + 8);
    expect(held(1)).toBeGreaterThan(held(0) * 1.2);
  });
  it('lose more of each harvest the higher the town grows', () => {
    const b = plain(), keth = b.world.towns[1], field = keth.worksites.find(s => s.good === 'grain')!, was = carriedUp(b.world, keth, field);
    expect(was).toBeLessThan(0.97);
    keth.layers.push(layer(), layer(1));
    expect(carriedUp(b.world, keth, field)).toBeLessThan(was - 0.05);
    expect(carriedUp(b.world, b.world.towns[0], field)).toBe(1);
  });
  it('can be dug like anyone, and leave a mound as high as they stood', () => {
    const b = plain(), keth = b.world.towns[1];
    keth.layers.push(layer()); b.world.towns[0].layers.push(layer());
    expect(nothingToDig(keth)).toBeNull();
    keth.owner = 0; keth.captor = 0; keth.capital = false; keth.chooseBy = b.world.tick + 100;
    b.run(1, { type: 'capture-choice', player: 0, townId: keth.id, choice: 'strip' });
    const r = b.world.ruins.at(-1)!;
    expect(r.baseHeight).toBeCloseTo(keth.baseHeight + moundHeight(2)); expect(heightAt(b.world.map, r.x, r.z)).toBeCloseTo(r.baseHeight + moundHeight(1));
  });
});

describe('Tamsi', () => {
  it('raise no mound, and nobody can dig for what is not in the ground', () => {
    const b = plain(), t = b.town;
    t.layers.push(layer());
    b.world.players[1].known.push(t.id);
    const miners = foe(b, 'miners', t.x + 45, t.z);
    expect(moundFoot(stepsOf(t))).toBe(moundFoot(0));
    expect(checkCommand(b.world, { type: 'dig', player: 1, companyIds: [miners.id], townId: t.id, layer: 0, slot: 0, queue: false } as never, b.ctx)).toMatch(/nothing to dig for/);
  });

  it('move everything they have, and start again on fresh grass', () => {
    const b = plain().rich().build('granary', 'house'), t = b.town, from = { x: t.x, z: t.z };
    t.layers.push(layer()); b.run(seconds(TREK.grass.seconds));
    expect(pasture(b.world, t)).toBeCloseTo(TREK.grass.eaten);
    const people = t.people, to = move(b, t);
    expect(t.walls).toEqual([]);
    until(b, () => t.trek!.at > 20);
    expect(t.worksites).toEqual([]); expect(checkCommand(b.world, { type: 'build', player: 0, townId: t.id, plot: 5, kind: 'house' }, b.ctx)).toBe('The town is on the move');
    until(b, () => !t.trek);
    expect(dist(t.x, t.z, to.x, to.z)).toBeLessThan(1); expect(dist(t.x, t.z, from.x, from.z)).toBeGreaterThan(90);
    expect(t.plots.filter(p => p).map(p => p!.kind)).toEqual(['granary', 'house']); expect(giftCount(t)).toBe(3); expect(t.people).toBeGreaterThanOrEqual(people);
    expect(t.worksites.some(s => s.good === 'grain')).toBe(true); expect(pasture(b.world, t)).toBeCloseTo(TREK.grass.fresh, 1);
    expect(seatOf(b.world, 0)).toBe(t);
    expect(b.world.clocks).toEqual([]);
  });

  it('cannot go where no town could stand, nor with the enemy at hand, nor at all when they live on a mound', () => {
    const b = plain(), t = b.town, [, keth] = b.world.towns, to = goal(b, t);
    expect(why(b, t, 10, 10)).toMatch(/edge/); expect(why(b, t, t.x + 20, t.z)).toMatch(/same grass/); expect(why(b, t, keth.x - Math.sign(keth.x - 256) * 70, keth.z)).toMatch(/Too close to another town|land of|near the water|been there/);
    b.world.players[0].sight.fill(0); expect(why(b, t, to.x, to.z)).toBe('Nobody has been there yet'); b.run(5);
    foe(b, 'spears', t.x + 60, t.z); expect(why(b, t, to.x, to.z)).toBe('The enemy is too near to pack');
    const old = addTown(b.world, 0, 256, 256, false, 10, undefined, { id: 9999, name: 'Old', was: null, x: 256, z: 256, baseHeight: 9, layers: [layer()] });
    expect(old.wagons).toBeUndefined(); expect(stepsOf(old)).toBe(1);
    expect(why(b, old, to.x, to.z)).toBe('Only a town on wagons can move');
    expect(checkCommand(b.world, { type: 'move-town', player: 1, townId: keth.id, x: to.x, z: to.z }, b.ctx)).toBe('Only a town on wagons can move');
  });

  it('are robbed on the road, one gift at a time, and the robber has to get it home', () => {
    const b = plain(), t = b.town, [, keth] = b.world.towns;
    t.layers.push(layer()); keth.layers.push(layer()); t.people = 60; move(b, t);
    until(b, () => t.trek!.at > 10);
    const riders = foe(b, 'riders', t.x + 6, t.z), at = t.trek!.at;
    b.run(seconds(TREK.robs) + 2);
    expect(t.trek!.at).toBeLessThan(at + 1);
    expect(giftCount(t)).toBe(2);
    const cart = b.world.carts.find(c => c.cargo === 'home')!;
    expect(cart).toMatchObject({ owner: 1, toId: keth.id });
    Object.assign(riders, { x: 30, z: 30 }); b.world.companies = b.world.companies.filter(c => c !== riders);
    until(b, () => !b.world.carts.includes(cart), 4000);
    expect(giftCount(keth)).toBe(4);
    expect(b.seen.filter(e => e.type === 'gift-homed')).toEqual([expect.objectContaining({ by: 1, townId: keth.id })]);
  });

  it('take a robbed gift back when they catch the cart', () => {
    const b = plain(), t = b.town;
    t.layers.push(layer()); t.people = 60; move(b, t);
    until(b, () => t.trek!.at > 10);
    foe(b, 'riders', t.x + 6, t.z); b.run(seconds(TREK.robs) + 2); b.world.companies = [];
    const cart = b.world.carts.find(c => c.cargo === 'home')!;
    const guard = Object.assign(addCompany(b.world, b.ctx, t, 'riders', false, 0), { state: 'ready' });
    for (let i = 0; i < seconds(BATTLE.capture.giftCart / 60) + 2; i++) { Object.assign(guard, { x: cart.x, z: cart.z, path: [] }); b.run(1); }
    expect(giftCount(t)).toBe(3);
  });

  it('fall to whoever holds the wagons long enough, and make camp for the captor', () => {
    const b = plain(), t = b.town, spare = addTown(b.world, 0, 256, 256, false, 12);
    t.people = 8; move(b, t); until(b, () => t.trek!.at > 10); b.world.players[1].known.push(t.id);
    for (let i = 0; i < 3; i++) { const c = foe(b, 'spears', t.x + 4 + i * 3, t.z); c.order = { type: 'attack', targetId: t.id }; }
    until(b, () => t.owner === 1, 600);
    expect(spare.capital).toBe(true);
    b.run(1, { type: 'capture-choice', player: 1, townId: t.id, choice: 'keep' });
    until(b, () => !t.trek);
    expect(t.wagons).toBe(true); expect(t.worksites.length).toBeGreaterThan(0);
    expect(b.world.towns.every(o => o === t || dist(o.x, o.z, t.x, t.z) >= TOWN_SPACING - 1)).toBe(true);
  });

  it('leave no ruin when they are stripped', () => {
    const b = plain(), t = b.town;
    t.layers.push(layer()); b.world.towns[1].layers.push(layer());
    const n = b.world.ruins.length;
    Object.assign(t, { owner: 1, captor: 1, capital: false, chooseBy: b.world.tick + 100 }); addTown(b.world, 0, 256, 256, true, 12);
    b.run(1, { type: 'capture-choice', player: 1, townId: t.id, choice: 'strip' });
    expect(b.world.ruins.length).toBe(n); expect(b.world.towns).not.toContain(t); expect(giftCount(b.world.towns[0])).toBe(6);
  });

  it('take up their roads and lay them again', () => {
    const b = plain().rich(), t = b.town, o = addTown(b.world, 0, 256, 256, false, 20), road = addRoad(b.world, b.ctx, o, t)!;
    road.lanes = 3; road.laneFreeAt = [0, 0, 0]; b.run(300);
    move(b, t); until(b, () => t.trek!.at > 5);
    expect(b.world.roads).toEqual([]); expect(b.world.carts.filter(c => c.cargo === 'goods')).toEqual([]);
    until(b, () => !t.trek);
    expect(b.world.roads).toEqual([expect.objectContaining({ a: o.id, b: t.id, lanes: 3 })]);
    const [r] = b.world.roads; expect(dist(r.line.at(-2)!, r.line.at(-1)!, t.x, t.z)).toBeLessThan(1);
  });

  it('slip out of the sight of those who do not follow, and orders to attack them end', () => {
    const b = plain(), t = b.town;
    b.world.players[1].known = [t.id]; b.world.players[1].sight.fill(0);
    const far = foe(b, 'spears', b.world.towns[1].x, b.world.towns[1].z + 60); far.order = { type: 'attack', targetId: t.id };
    move(b, t);
    expect(b.seen.find(e => e.type === 'town-moving')).toMatchObject({ knew: expect.arrayContaining([0, 1]) });
    until(b, () => t.trek!.at > 5); b.run(12);
    expect(knowsTown(b.world, 1, t)).toBe(false); expect(knowsTown(b.world, 0, t)).toBe(true);
    expect(far.order.type).toBe('hold');
  });

  it('play out the same from a save made on the road', () => {
    const b = plain(), t = b.town;
    t.layers.push(layer()); move(b, t); until(b, () => t.trek!.at > 10); foe(b, 'riders', t.x + 6, t.z); b.run(30);
    const copy = loadWorld(saveWorld(b.world)), ctx = makeContext();
    for (let i = 0; i < 1200; i++) { step(copy, [], ctx); b.run(1); }
    expect(hashWorld(copy)).toBe(hashWorld(b.world));
  });
});

describe('what the screen says about them', () => {
  it('offers to move a town of wagons and no other, and only that while it rolls', () => {
    const b = plain(), [t, keth] = b.world.towns, game = { world: b.world, ctx: b.ctx, me: 0, menu: 'none', cutTown: null, placing: null, selected: new Set<number>() } as unknown as Game;
    const ids = (town: Town): string[] => offersFor(game, { type: 'town', town }).map(o => o.id);
    b.run(2); expect(ids(t)).toContain('move-town'); expect(ids(keth)).not.toContain('move-town');
    const to = goal(b, t), body = (offersFor(game, { type: 'town', town: t }).find(o => o.id === 'move-town')!.does as Placement).body(to, game)!;
    expect(body).toMatchObject({ type: 'move-town', townId: t.id });
    move(b, t, to); expect(ids(t)).toEqual(['move-town']);
    expect(trekText(t)!.title).toContain('packing'); expect(trekTag(b.world, 0, t)!.text).toContain('packing');
    b.run(seconds(TREK.pack) + 20); expect(trekText(t)!.title).toContain('on the road');
    expect(trekText(keth)).toBeNull();
  });
  it('says what the ground gives, and nothing to those it does not concern', () => {
    const b = plain(), [t, keth] = b.world.towns, said: string[] = [], news = { say: (_: Game, s: string) => { said.push(s); } } as unknown as NewsPanel;
    b.run(5); expect(groundText(b.world, t)).toContain('Fresh grass'); expect(groundText(b.world, keth)).toMatch(/%.*climb/);
    const e = { type: 'town-moving', townId: keth.id, x: 0, z: 0, knew: [] as number[] } as const;
    trekNews(news, { world: b.world, me: 0 } as unknown as Game, e); expect(said).toEqual([]);
    trekNews(news, { world: b.world, me: 0 } as unknown as Game, { ...e, knew: [0] }); expect(said).toHaveLength(1);
  });
});

describe('what a review found', () => {
  const settle = (b: Bench, t: Town): void => { for (let i = 0; i < 400 && t.trek; i++) b.run(10); expect(t.trek).toBeUndefined(); };
  it('gives no fresh grass and no new ring to a town that packs and stays', () => {
    const b = plain(), [t] = b.world.towns, home = { x: t.x, z: t.z };
    b.run(2); move(b, t); b.run(20);
    expect(checkCommand(b.world, { type: 'move-town', player: 0, townId: t.id, x: home.x + 5, z: home.z }, b.ctx)).toContain('same grass');
  });
  it('lays the road of a town founded meanwhile once the capital has camped, and no road before', () => {
    const b = plain(), [t] = b.world.towns; b.rich(); b.run(2);
    const other = addTown(b.world, 0, t.x + 120, t.z + 60, false, 20);
    move(b, t); b.run(seconds(TREK.pack) + 10);
    expect(checkCommand(b.world, { type: 'build-road', player: 0, fromId: other.id, toId: t.id }, b.ctx)).toContain('made camp');
    joinRoad(b.world, b.ctx, other, t); expect(b.world.roads).toHaveLength(0);
    settle(b, t);
    const roads = b.world.roads.filter(r => r.b === t.id); expect(roads).toHaveLength(1);
    expect(dist(roads[0].line.at(-2)!, roads[0].line.at(-1)!, t.x, t.z)).toBeLessThan(45);
  });
  it('never camps in a river, and shows nobody the land of wagons they have lost', () => {
    const b = plain(), [t] = b.world.towns, water = b.world.map.ground.filter(g => g === Ground.Water).length;
    b.world.players[1].known.push(t.id); b.world.players[1].sight.fill(1); b.run(2); move(b, t); b.run(seconds(TREK.pack) + 40);
    expect(knowsTown(b.world, 1, t)).toBe(false);
    expect(b.world.land.some(o => o === 1)).toBe(true); expect(landFor(b.world, 1).some((o, i) => o === 1 && b.world.players[1].sight[i] !== 2)).toBe(false);
    settle(b, t); expect(b.world.map.ground.filter(g => g === Ground.Water).length).toBe(water);
  });
  it('lets enemies rob the last wagons as well as the middle ones', () => {
    const b = plain(), [t] = b.world.towns; t.people = 90; t.layers = [layer()]; b.run(2); move(b, t, goal(b, t, 90)); b.run(seconds(TREK.pack) + 240);
    const at = { x: 0, z: 0 }; alongLine(t.trek!.line, t.trek!.at - 34, at); b.world.players[1].known.push(t.id);
    foe(b, 'spears', at.x, at.z);
    b.run(seconds(TREK.robs) + 5); expect(giftCount(t)).toBe(2);
  });
});

describe('a step more', () => {
  it('raises a Keth town for good, for a price, and only so far', () => {
    const b = between('keth', 'tamsi'), [t, tamsi] = b.world.towns; b.rich(); b.run(2);
    const eats = grainShare(b.world, t), high = heightAt(b.world.map, t.x, t.z), clay = b.world.players[0].goods.clay;
    b.run(1, { type: 'raise-town', player: 0, townId: t.id });
    expect(stepsOf(t)).toBe(3); expect(heightAt(b.world.map, t.x, t.z)).toBeGreaterThan(high + 2); expect(grainShare(b.world, t)).toBeLessThan(eats); expect(b.world.players[0].goods.clay).toBeLessThan(clay);
    b.rich(); b.run(1, { type: 'raise-town', player: 0, townId: t.id }); b.rich();
    expect(checkCommand(b.world, { type: 'raise-town', player: 0, townId: t.id }, b.ctx)).toContain('as high');
    expect(checkCommand(b.world, { type: 'raise-town', player: 1, townId: tamsi.id }, b.ctx)).toContain('steps');
  });
});
