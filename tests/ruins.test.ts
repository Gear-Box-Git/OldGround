import { describe, expect, it } from 'vitest';
import { createBot } from '../src/ai/index.ts';
import { Match } from '../src/app/match.ts';
import { BALANCE } from '../src/sim/data/balance.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { cellOf, heightAt, isWater, mapWidth, moundHeight, TOWN_SPACING } from '../src/sim/geometry.ts';
import { checkCommand, createWorld, type Command, type World } from '../src/sim/index.ts';
import { generateLand } from '../src/sim/mapgen/index.ts';
import { findPath } from '../src/sim/path.ts';
import { addCompany } from '../src/sim/spawn.ts';
import type { MapKind, Ruin } from '../src/sim/types.ts';
import { readsRuin, sightAt } from '../src/sim/view.ts';
import { seats } from '../tools/maps.ts';
import { Bench } from './helpers.ts';

const KINDS: MapKind[] = ['two-rivers', 'broken-ridge', 'seven-ruins'];
const ruined = (seed = 3): { b: Bench; r: Ruin } => { const b = new Bench(seed, { map: 'seven-ruins' }).rich(), r = [...b.world.ruins].sort((p, q) => dist(p.x, p.z, b.town.x, b.town.z) - dist(q.x, q.z, b.town.x, b.town.z))[0]; b.town.people = 40; return { b, r }; };
/** Puts a company of someone's on a spot, ready to go. */
const send = (b: Bench, owner: number, at: { x: number; z: number }) => Object.assign(addCompany(b.world, b.ctx, b.world.towns.find(t => t.owner === owner)!, 'spears', false, 0), { x: at.x, z: at.z, state: 'ready', timer: 0, bread: 1e6 });
const settle = (b: Bench, r: Ruin): Command => ({ type: 'settle-ruin', player: 0, fromId: b.town.id, ruinId: r.id });

describe('old mounds on a map', () => {
  it('are seven for up to four, more for more, and the same for both halves', () => {
    for (const players of [2, 3, 4, 5, 6, 7, 8]) for (const seed of [1, 2, 3, 4]) {
      let id = 1;
      const { map, ruins } = generateLand('seven-ruins', players, seed, () => id++), w = mapWidth(map), name = `${players} ${seed}`;
      expect(ruins.length, name).toBe(players <= 4 ? 7 : players <= 6 ? 11 : 13);
      expect(new Set(ruins.map(r => r.name)).size).toBe(ruins.length);
      for (const r of ruins) {
        expect(ruins.find(o => o.x === w - r.x && o.z === w - r.z)?.layers, name).toEqual(r.layers);
        for (const o of [...ruins.filter(o => o !== r), ...map.starts]) expect(dist(o.x, o.z, r.x, r.z), name).toBeGreaterThan(TOWN_SPACING);
        expect(heightAt(map, r.x, r.z), name).toBeCloseTo(r.baseHeight + moundHeight(r.layers.length), 1);
      }
    }
  });
  it('can all be reached and settled, with fields and a pit beside each', () => {
    for (const [players, seeds] of [[2, 8], [4, 3], [8, 2]]) for (let seed = 1; seed <= seeds; seed++) for (const { id } of createWorld(seats('seven-ruins', players, seed)).ruins) {
      const b = new Bench(seed, seats('seven-ruins', players, seed)).rich(), w = b.world, r = w.ruins.find(r => r.id === id)!, name = `${players} ${seed} ${r.name}`;
      b.town.people = 40; w.land[cellOf(w.map, r.x, r.z)] = 1;
      expect(checkCommand(w, settle(b, r), b.ctx), name).toBeNull();
      b.run(1, settle(b, r));
      const t = w.towns.at(-1)!;
      // The one in the middle of a small map lies between two rivers: the most gifts, and the least bread.
      expect(t.worksites.filter(s => s.good === 'grain').length, name).toBeGreaterThanOrEqual(r.x === mapWidth(w.map) / 2 ? 2 : 4);
      expect(t.worksites.some(s => s.good === 'clay' || s.good === 'metal'), name).toBe(true);
      expect(w.roads.some(o => o.a === t.id), name).toBe(true);
    }
  }, 60_000);
  it('can be asked for on any map, and otherwise leave it as it was', () => {
    for (const kind of KINDS) for (const [players, seed] of [[2, 5], [4, 2], [8, 3]]) {
      let id = 1;
      const { map, ruins } = generateLand(kind, players, seed, () => id++, { ruins: 2 });
      expect(ruins.length).toBe(kind === 'seven-ruins' ? (players > 4 ? 13 : 7) : 2);
      for (const r of ruins) expect(isWater(map, r.x, r.z)).toBe(false);
      expect(generateLand('seven-ruins', players, seed, () => id++, { ruins: 0 }).ruins).toHaveLength(0);
    }
  });
});

describe('rare goods', () => {
  const rares = (w: World): string[] => w.map.deposits.filter(d => !['clay', 'metal'].includes(d.good)).map(d => d.good);
  it('lie at the same distance for everyone, and only where they are of use', () => {
    const { ctx } = new Bench();
    for (const kind of KINDS) for (const players of [2, 3, 4, 6, 8]) for (const seed of [1, 2, 3]) {
      const w = createWorld(seats(kind, players, seed)), name = `${kind} ${players} ${seed}`, near = BALANCE.rares.near;
      expect(new Set(rares(w)), name).toEqual(new Set(['salt', 'horses', 'dye', 'oil', ...(players > 2 ? ['amber'] : [])]));
      const firsts = w.map.starts.map(s => w.map.deposits.filter(d => { const far = dist(d.x, d.z, s.x, s.z); return far >= near[0] - 2 && far <= near[1] + 20; }).map(d => d.good));
      expect(['salt', 'horses', 'dye'].some(r => firsts.every(f => f.includes(r as 'salt'))), name).toBe(true);
      for (const s of w.map.starts) for (const d of w.map.deposits) if (rares(w).includes(d.good)) expect(dist(d.x, d.z, s.x, s.z), name).toBeGreaterThan(84);
      for (const d of w.map.deposits) expect(findPath(w, ctx, w.map.starts[0].x, w.map.starts[0].z, d.x, d.z, 0), `${name} ${d.good}`).not.toBeNull();
    }
    expect(rares(new Bench(1).world)).not.toContain('oil');
  }, 60_000);
});

describe('working a rare good', () => {
  const at = (rare: string, people = 30) => { const b = new Bench(4).rich(), t = b.town; t.people = people; t.worksites.push({ id: 9001, good: rare as 'salt', x: t.x + 60, z: t.z, workers: 0, maxWorkers: 4 }); return { b, t, p: b.world.players[0] }; };
  it('takes a few hands, gives it to the nation, and stops when nobody dares to go there', () => {
    const { b, t, p } = at('salt'), site = t.worksites.at(-1)!;
    expect(b.run(25)).toContainEqual({ type: 'rare-gained', player: 0, rare: 'salt' });
    expect(p.rares).toEqual(['salt']); expect(site.workers).toBe(4);
    expect(t.worksites.reduce((n, s) => n + s.workers, 0)).toBeLessThanOrEqual(Math.floor(t.people));
    const foe = send(b, 1, site);
    b.run(BALANCE.rares.lasts * 5); expect(p.rares).toEqual(['salt']);
    expect(b.run(BALANCE.rares.lasts * 5 + 25)).toContainEqual({ type: 'rare-lost', player: 0, rare: 'salt' });
    b.world.companies = b.world.companies.filter(c => c !== foe); b.run(25);
    expect(p.rares).toEqual(['salt']);
  });
  it('waits until a town has people to spare, and until a road leads home', () => {
    const small = at('dye', BALANCE.rares.least - 3); small.b.run(25); expect(small.p.rares).toEqual([]);
    const { b, t, p } = at('dye'); b.run(25); expect(p.rares).toEqual(['dye']);
    t.capital = false; b.run(25); expect(p.rares).toEqual([]);
  });
  it('opens riders without a stable, until riders run on engines', () => {
    const { b, t } = at('horses'), call: Command = { type: 'muster', player: 0, townId: t.id, kind: 'riders', standing: false };
    t.people = 60; ['house', 'house', 'house'].forEach((kind, i) => { t.plots[i] = { kind: kind as 'house', progress: 1, health: 300 }; }); t.age = 1;
    expect(checkCommand(b.world, call, b.ctx)).toBe('Needs a stable');
    b.run(25); expect(checkCommand(b.world, call, b.ctx)).toBeNull();
    t.age = 5; expect(checkCommand(b.world, call, b.ctx)).toBe('Needs a stable');
  });
});

describe('settling an old mound', () => {
  it('gives the new town its height and its whole gifts, and joins it to the capital', () => {
    const { b, r } = ruined(), layers = structuredClone(r.layers), people = b.town.people;
    send(b, 0, r);
    const events = b.run(1, settle(b, r)), t = b.world.towns.at(-1)!;
    expect(events).toContainEqual({ type: 'ruin-settled', ruinId: r.id, townId: t.id });
    expect(t).toMatchObject({ owner: 0, name: r.name, x: r.x, z: r.z, layers, people: BALANCE.town.settlers, age: 0 });
    expect(heightAt(b.world.map, t.x, t.z)).toBeCloseTo(t.baseHeight + moundHeight(layers.length), 1);
    expect(b.world.ruins).not.toContain(r); expect(b.town.people).toBe(people - BALANCE.town.settlers);
    expect(b.world.roads.some(o => o.a === t.id && o.b === b.town.id)).toBe(true);
  });
  it('needs someone there, and no rival', () => {
    const { b, r } = ruined();
    expect(checkCommand(b.world, settle(b, r), b.ctx)).toBe('Send a company there first');
    send(b, 0, r); expect(checkCommand(b.world, settle(b, r), b.ctx)).toBeNull();
    const foe = send(b, 1, { x: r.x + 20, z: r.z });
    expect(checkCommand(b.world, settle(b, r), b.ctx)).toBe('Rivals stand on the old mound. Drive them off first');
    foe.x += 60; expect(checkCommand(b.world, settle(b, r), b.ctx)).toBeNull();
  });
  it('can be planned before anyone is there, and starts when they arrive', () => {
    const { b, r } = ruined();
    b.run(1, { type: 'plan', player: 0, now: false, work: { type: 'settle-ruin', fromId: b.town.id, ruinId: r.id } }); b.run(20);
    expect(b.world.ruins).toContain(r); expect(b.world.players[0].plans).toHaveLength(1);
    send(b, 0, r); b.run(6);
    expect(b.world.ruins).not.toContain(r); expect(b.world.players[0].plans).toHaveLength(0);
  });
  it('drops the plan when someone else was first, and nobody founds a town beside a mound', () => {
    const { b, r } = ruined();
    b.run(1, { type: 'plan', player: 0, now: false, work: { type: 'settle-ruin', fromId: b.town.id, ruinId: r.id } });
    b.world.land[cellOf(b.world.map, r.x + 30, r.z)] = 1;
    expect(checkCommand(b.world, { type: 'found-town', player: 0, fromId: b.town.id, x: r.x + 30, z: r.z }, b.ctx)).toBe('Too close to an old mound. Settle that instead');
    b.world.ruins = b.world.ruins.filter(o => o !== r); b.run(6);
    expect(b.world.players[0].plans).toHaveLength(0);
  });
  it('copes with a mound that has been emptied', () => {
    const { b, r } = ruined();
    r.layers[0].buried = []; send(b, 0, r); b.run(1, settle(b, r));
    expect(b.world.towns.at(-1)!.layers).toEqual([{ age: 0, buried: [] }]);
  });
  it('puts what the town buries later into the layer of that age, so none is there twice', () => {
    const { b, r } = ruined();
    send(b, 0, r); b.town.age = 1; b.run(1, settle(b, r));
    const t = b.world.towns.at(-1)!, had = t.layers[0].buried.length;
    ['granary', 'well', 'kiln'].forEach((kind, i) => { t.plots[i] = { kind: kind as 'well', progress: 1, health: 300 }; }); t.people = 60; b.rich();
    b.run(1, { type: 'turn', player: 0, townId: t.id, bury: [0, 1, 2] }); b.run(BALANCE.turning.seconds * 10 + 5);
    expect(t.age).toBe(1); expect(t.layers.map(l => l.age)).toEqual(r.layers.map(l => l.age)); expect(t.layers[0].buried).toHaveLength(had + 3);
  });
});

describe('lookouts', () => {
  // Starts looking east, where this town has open country rather than the edge of the map.
  const spot = (b: Bench): { x: number; z: number } => { for (let a = 1.5; a < 60; a++) { const x = Math.round(b.town.x + Math.sin(a) * 85), z = Math.round(b.town.z + Math.cos(a) * 85); if (!checkCommand(b.world, { type: 'build-lookout', player: 0, x, z }, b.ctx)) return { x, z }; } throw new Error('no place'); };
  it('see further than the town, and what they see is land until they burn', () => {
    const b = new Bench(4).rich(); b.run(25);
    const own = (): number => b.world.land.reduce((n, o) => n + Number(o === 1), 0), before = own(), at = spot(b);
    b.run(1, { type: 'build-lookout', player: 0, ...at });
    expect(b.run(BALANCE.lookout.seconds * 10).map(e => e.type)).toContain('lookout-built');
    b.run(25);
    expect(own()).toBeGreaterThan(before + 100);
    send(b, 1, at);
    expect(b.run(200)).toContainEqual(expect.objectContaining({ type: 'lookout-lost', owner: 0, by: 1 }));
    b.run(25);
    expect(b.world.lookouts).toHaveLength(0); expect(own()).toBe(before);
  });
  it('stay out of the way of fields, pits and old mounds', () => {
    const b = new Bench(3, { map: 'seven-ruins' }).rich(), r = b.world.ruins[0]; b.run(25);
    const why = (x: number, z: number): string | null => checkCommand(b.world, { type: 'build-lookout', player: 0, x: Math.round(x), z: Math.round(z) }, b.ctx), s = b.town.worksites.find(s => s.good === 'grain')!;
    expect(why(s.x, s.z)).toContain('a place for people to work');
    send(b, 0, r); b.run(10); expect(why(r.x + 20, r.z)).toContain('for settling');
  });
  it('keep their distance, and are two for each town', () => {
    const b = new Bench(4).rich(); b.run(25);
    const at = spot(b), no = (x: number, z: number): string | null => checkCommand(b.world, { type: 'build-lookout', player: 0, x, z }, b.ctx);
    b.run(1, { type: 'build-lookout', player: 0, ...at });
    expect(no(at.x + 10, at.z)).toBe('Too close to another lookout');
    expect(no(b.town.x, b.town.z)).toContain('Too close to a town');
    b.run(1, { type: 'build-lookout', player: 0, ...spot(b) });
    expect(() => spot(b)).toThrow();
    expect(no(256, 256)).toBe('Outside your land a company must be there to build it');
  });
});

describe('computer opponents on the land', () => {
  it('race for the old mounds, and build lookouts', () => {
    const config = seats('seven-ruins', 2, 1), match = new Match(config), w = match.world, all = w.ruins.length, seen: string[] = [];
    while (w.tick < 9000 && !w.outcome) for (const e of match.tick()!) seen.push(e.type === 'ruin-settled' ? `settled by ${w.towns.find(t => t.id === e.townId)!.owner}` : e.type);
    expect(seen).toContain('settled by 0'); expect(seen).toContain('settled by 1'); expect(seen).toContain('lookout-built');
    expect(w.ruins.length).toBeLessThan(all - 1);
  }, 60_000);
  it('put out an enemy lookout close to home', () => {
    const b = new Bench(4), w = b.world, bot = createBot(0, 'hard'); b.run(25);
    const c = send(b, 0, { x: b.town.x + 50, z: b.town.z }); c.order = { type: 'hold' };
    w.lookouts.push({ id: 9100, owner: 1, x: b.town.x + 95, z: b.town.z + 10, progress: 1, health: BALANCE.lookout.health }); b.run(5);
    const orders = Array.from({ length: 40 }, () => { b.run(1); return bot.think(w, b.ctx); }).flat();
    expect(orders).toContainEqual(expect.objectContaining({ type: 'move', companyIds: [c.id], x: Math.round(b.town.x + 95), z: Math.round(b.town.z + 10) }));
  });
});

describe('what refusals give away', () => {
  it('nothing about land that nobody has seen', () => {
    const b = new Bench(3, { map: 'seven-ruins' }).rich(), w = b.world; b.run(25); b.town.people = 40;
    const dark = w.map.deposits.filter(d => sightAt(w, 0, d.x, d.z) === 0), far = w.ruins.filter(r => sightAt(w, 0, r.x, r.z) === 0);
    expect(dark.length).toBeGreaterThan(3); expect(far.length).toBeGreaterThan(1);
    for (const d of dark) expect(checkCommand(w, { type: 'build-lookout', player: 0, x: d.x, z: d.z }, b.ctx)).toBe('Outside your land a company must be there to build it');
    for (const r of far) { send(b, 1, r); expect(checkCommand(w, settle(b, r), b.ctx)).toBe('Send a company there first'); }
  });
  it('but a town is kept off a rare good that they know of', () => {
    const b = new Bench(4).rich(), w = b.world; b.run(25); b.town.people = 40;
    let at = { x: 0, z: 0 };
    for (let a = 0; a < 60 && !at.x; a++) { const p = { x: Math.round(b.town.x + Math.sin(a) * 125), z: Math.round(b.town.z + Math.cos(a) * 125) }; if (!checkCommand(w, { type: 'found-town', player: 0, fromId: b.town.id, ...p }, b.ctx)) at = p; }
    w.map.deposits.push({ id: 9200, good: 'horses', x: at.x + 2, z: at.z });
    expect(checkCommand(w, { type: 'found-town', player: 0, fromId: b.town.id, ...at }, b.ctx)).toContain('would cover the horses');
  });
});

describe('after a war', () => {
  it('a ruin waits as long as its people would have resisted', () => {
    const { b, r } = ruined(); send(b, 0, r); r.until = b.world.tick + 100;
    expect(checkCommand(b.world, settle(b, r), b.ctx)).toContain('still hide in the walls');
    b.run(105); expect(checkCommand(b.world, settle(b, r), b.ctx)).toBeNull();
  });
  it('whoever has seen what a ruin holds remembers it', () => {
    const { b, r } = ruined(), far = b.world.ruins.find(o => sightAt(b.world, 0, o.x, o.z) < 2)!; b.run(25);
    expect(readsRuin(b.world, 0, far)).toBe(false);
    const c = send(b, 0, far); b.run(25); expect(readsRuin(b.world, 0, far)).toBe(true);
    b.world.companies = b.world.companies.filter(o => o !== c); b.run(25);
    expect(sightAt(b.world, 0, far.x, far.z)).toBeLessThan(2); expect(readsRuin(b.world, 0, far)).toBe(true); expect(r).toBeDefined();
  });
  it('a lookout is mended once it is left alone', () => {
    const b = new Bench(4); b.world.lookouts.push({ id: 9100, owner: 0, x: b.town.x + 70, z: b.town.z, progress: 1, health: 60 });
    b.run((BALANCE.lookout.health / BALANCE.lookout.mend) * 10); expect(b.world.lookouts[0].health).toBe(BALANCE.lookout.health);
  });
});
