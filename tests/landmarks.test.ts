import { describe, expect, it } from 'vitest';
import { dist } from '../src/sim/core/dmath.ts';
import { LANDMARKS, openLandmarks, SITE, type LandmarkKind } from '../src/sim/data/landmarks.ts';
import { boost } from '../src/sim/effects.ts';
import { cellOf, heightAt, seconds } from '../src/sim/geometry.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step } from '../src/sim/index.ts';
import { canStand } from '../src/sim/path.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { landmarkSite } from '../src/sim/systems/landmarks.ts';
import type { Age, Company, Landmark, World } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

/** The nearest place to a player's capital where a landmark can stand. */
function spot(b: Bench, player = 0): { x: number; z: number } {
  const t = b.world.towns.find(t => t.owner === player)!;
  for (let r = 50; r < SITE.reach; r += 6) for (let a = 0; a < 40; a++) { const x = t.x + Math.sin(a * 0.157) * r, z = t.z + Math.cos(a * 0.157) * r; if (!landmarkSite(b.world, b.ctx, t, x, z)) return { x, z }; }
  throw new Error('nowhere');
}
function bench(age: Age = 0): Bench { const b = new Bench().rich(0).rich(1); b.run(2); for (const t of b.world.towns) t.age = age; return b; }
const raise = (b: Bench, kind: LandmarkKind, player = 0) => ({ type: 'build-landmark', townId: b.world.towns.find(t => t.owner === player)!.id, kind, ...spot(b, player), player }) as const;
const said = (b: Bench): string[] => b.seen.flatMap(e => (e.type === 'rejected' ? [e.reason] : []));
const of = (w: World, player: number): Landmark | undefined => w.landmarks.find(l => l.owner === player);
const put = (b: Bench, player: number, x: number, z: number): Company => Object.assign(addCompany(b.world, b.ctx, b.world.towns.find(t => t.owner === player)!, 'spears', false, 0), { x, z, fx: x, fz: z });
const TIME = seconds(LANDMARKS['first-fire'].time);

describe('landmarks', () => {
  it('rises in its time, is heard of by all, and changes the rule', () => {
    const b = bench(), was = { ...b.world.players[0].goods };
    b.run(1, raise(b, 'first-fire'));
    expect(b.seen.find(e => e.type === 'landmark-started')).toMatchObject({ kind: 'first-fire', owner: 0 });
    expect(was.timber - b.world.players[0].goods.timber).toBeGreaterThan(150);
    b.run(TIME - 2);
    expect(of(b.world, 0)!.progress).toBeLessThan(1); expect(boost(b.world, 0, 'growth')).toBe(1);
    b.run(2);
    expect(of(b.world, 0)!.progress).toBe(1); expect(boost(b.world, 0, 'growth')).toBe(1.25);
    expect(b.seen.filter(e => e.type === 'landmark-finished')).toHaveLength(1);
  });
  it('goes to the first who finishes, and gives the others something back', () => {
    const b = bench();
    b.run(1, raise(b, 'first-fire', 1)); b.run(40, raise(b, 'first-fire', 0));
    const mine = of(b.world, 0)!;
    b.run(TIME - 42);
    const was = b.world.players[0].goods.timber; b.run(3);
    expect(b.world.landmarks.map(l => l.owner)).toEqual([1]);
    expect(b.seen.find(e => e.type === 'landmark-lost')).toMatchObject({ landmarkId: mine.id, owner: 0, by: 1 });
    expect(b.world.players[0].goods.timber - was).toBeGreaterThanOrEqual(90);
    b.run(1, { type: 'build-landmark', townId: b.town.id, kind: 'first-fire', ...spot(b), player: 0 });
    expect(said(b)).toEqual([`${b.world.players[1].name} finished it first`]);
  });
  it('gives a tie to whoever began first', () => {
    const b = bench();
    b.run(1, raise(b, 'first-fire', 1), raise(b, 'first-fire', 0)); b.run(TIME + 1);
    expect(b.world.landmarks.map(l => l.owner)).toEqual([1]);
  });
  it('asks for its age, for one at a time, and for what the game can do', () => {
    const b = bench();
    b.run(1, raise(b, 'red-gate')); b.run(1, raise(b, 'first-fire')); b.run(1, raise(b, 'smoke-house')); b.run(1, raise(b, 'hall-of-tides'));
    expect(said(b)).toEqual(['Needs the Bronze Age', 'One at a time. You are raising the First Fire', 'Not in this version yet']);
    for (let age = 0; age < 7; age++) expect(openLandmarks().filter(k => LANDMARKS[k].age === age).length).toBeGreaterThan(0);
  });
  it('waits for its price as a plan', () => {
    const b = bench(), c = raise(b, 'first-fire'), g = b.world.players[0].goods;
    g.timber = 0; b.run(1, c);
    expect(said(b)[0]).toMatch(/timber/i);
    b.run(1, { type: 'plan', player: 0, now: false, work: { type: 'build-landmark', townId: c.townId, kind: c.kind, x: c.x, z: c.z } });
    expect(b.world.landmarks).toHaveLength(0);
    g.timber = 5000; b.run(20);
    expect(b.world.landmarks).toHaveLength(1);
  });
  it('stands on open ground, away from towns, and nobody walks through it', () => {
    const b = bench(), t = b.town, { map } = b.world, c = raise(b, 'first-fire');
    expect(landmarkSite(b.world, b.ctx, t, t.x + 30, t.z)).toMatch(/town/);
    expect(landmarkSite(b.world, b.ctx, t, t.x + 400, t.z)).toMatch(/edge|far/);
    expect(landmarkSite(b.world, b.ctx, t, NaN, t.z)).not.toBeNull();
    const h = heightAt(map, c.x, c.z);
    b.run(1, c);
    expect(heightAt(map, c.x, c.z)).toBe(h);
    expect(canStand(b.world, b.ctx, c.x, c.z)).toBe(false); expect(map.ground[cellOf(map, c.x, c.z)]).toBeLessThan(9);
    // Straight across, from one side to the other.
    const man = put(b, 0, c.x - 30, c.z);
    let near = Infinity;
    b.run(1, { type: 'move', companyIds: [man.id], x: c.x + 30, z: c.z, fx: 1, fz: 0, queue: false, player: 0 });
    for (let i = 0; i < 600 && man.order.type !== 'hold'; i++) { b.run(1); near = Math.min(near, dist(man.x, man.z, c.x, c.z)); }
    expect(near).toBeGreaterThan(SITE.radius - 3);
    expect(dist(man.x, man.z, c.x + 30, c.z)).toBeLessThan(12);
    // Sent into the middle, they stop at its edge.
    b.run(1, { type: 'move', companyIds: [man.id], x: c.x, z: c.z, fx: 1, fz: 0, queue: false, player: 0 }); b.run(400);
    expect(man.order.type).toBe('hold'); expect(dist(man.x, man.z, c.x, c.z)).toBeGreaterThan(SITE.radius - 3);
  });
  it('stops rising while enemies are near, burns, and mends once they are gone', () => {
    const b = bench(); b.run(100, raise(b, 'first-fire'));
    const l = of(b.world, 0)!, was = l.progress, foe = put(b, 1, l.x + 16, l.z);
    b.run(30);
    expect(l.progress).toBe(was); expect(l.health).toBeLessThan(400);
    foe.x = foe.z = 20; const hurt = l.health; b.run(30);
    expect(l.health).toBeGreaterThan(hurt); expect(l.progress).toBeGreaterThan(was);
    foe.x = l.x + 16; foe.z = l.z; b.run(900);
    expect(b.world.landmarks).toHaveLength(0);
    expect(b.seen.find(e => e.type === 'landmark-lost')).toMatchObject({ owner: 0, by: null });
    expect(canStand(b.world, b.ctx, l.x, l.z)).toBe(true);
  });
  it('is not held up by a handful of men', () => {
    const b = bench(); b.run(100, raise(b, 'first-fire'));
    const l = of(b.world, 0)!, was = l.progress, foe = put(b, 1, l.x + 16, l.z); foe.men = SITE.fewest - 1;
    b.run(30);
    expect(l.progress).toBeGreaterThan(was); expect(l.health).toBe(400);
  });
  it('is not harmed by those it has peace with', () => {
    const b = bench(); b.run(100, raise(b, 'first-fire'));
    const l = of(b.world, 0)!; put(b, 1, l.x + 16, l.z);
    b.world.pacts.push({ a: 0, b: 1, kind: 'trade', since: 0, brokenBy: null });
    b.run(30);
    expect(l.health).toBe(400);
  });
  it('goes with its town to whoever takes it', () => {
    const b = bench(), t = b.town; b.run(TIME + 1, raise(b, 'first-fire'));
    t.people = 0; Object.assign(put(b, 1, t.x, t.z), { order: { type: 'attack', targetId: t.id } });
    for (let i = 0; i < 400 && t.owner === 0; i++) b.run(1);
    expect(t.owner).toBe(1); expect(boost(b.world, 1, 'growth')).toBe(1.25); expect(boost(b.world, 0, 'growth')).toBe(1);
  });
  it('is gone with a nation that leaves the match', () => {
    const b = bench(); b.run(20, raise(b, 'first-fire'));
    b.run(3, { type: 'resign', player: 0 });
    expect(b.world.landmarks.filter(l => l.owner === 0)).toEqual([]);
  });
  it('plays on the same from a save made halfway', () => {
    const b = bench(); b.run(300, raise(b, 'first-fire'));
    const other = loadWorld(saveWorld(b.world)), ctx = makeContext();
    for (let i = 0; i < 700; i++) { step(other, [], ctx); b.run(1); }
    expect(hashWorld(other)).toBe(hashWorld(b.world));
  });
});
