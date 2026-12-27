import { describe, expect, it } from 'vitest';
import { FORKS, IDEAS, openForks, STUDY, type IdeaKind } from '../src/sim/data/ideas.ts';
import { MAX_LAYERS, seconds } from '../src/sim/geometry.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step } from '../src/sim/index.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { nextFork, otherOf, studyTicks } from '../src/sim/systems/study.ts';
import type { GiftKind, Layer, Town } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const bury = (t: Town, ...rooms: GiftKind[][]): void => { t.layers = rooms.map(r => ({ age: 0, since: 0, buried: r.map(kind => ({ kind, broken: false, studied: false })) }) as unknown as Layer); };
function dig(...rooms: GiftKind[][]): { b: Bench; t: Town } { const b = new Bench(), t = b.town; t.people = 40; b.rich(); bury(t, ...rooms); return { b, t }; }
const read = (layer: number, slot: number, townId: number, player = 0) => ({ type: 'study', townId, layer, slot, player }) as const;
const said = (b: Bench): string[] => b.seen.flatMap(e => (e.type === 'rejected' ? [e.reason] : []));
const TIME = seconds(STUDY.seconds);

describe('study', () => {
  it('takes a pair of scholars off work, and ends in two ideas', () => {
    const { b, t } = dig(['barracks', 'kiln']);
    b.run(1, read(0, 0, t.id));
    expect(b.seen.at(-1)).toMatchObject({ type: 'study-started', layer: 0, slot: 0 });
    b.run(TIME - 2);
    expect(t.studies).toHaveLength(1);
    b.run(2);
    expect(t.studies).toHaveLength(0);
    expect(t.layers[0].buried.map(r => r.studied)).toEqual([true, false]);
    expect(b.world.players[0].pendingIdeas).toEqual([{ townId: t.id, options: [...FORKS.barracks[0]] }]);
    expect(b.seen.filter(e => e.type === 'study-finished')).toEqual([{ type: 'study-finished', townId: t.id, player: 0 }]);
  });
  it('keeps one idea and loses the other for the match', () => {
    const { b, t } = dig(['barracks', 'barracks']), [one, two] = FORKS.barracks[0], me = b.world.players[0];
    b.run(TIME + 1, read(0, 0, t.id));
    b.run(1, { type: 'choose-idea', townId: t.id, idea: FORKS.barracks[1][0], player: 0 });
    b.run(1, { type: 'choose-idea', townId: t.id, idea: one, player: 1 });
    expect(said(b)).toEqual(['That idea is not on offer', 'That idea is not on offer']);
    b.run(1, { type: 'choose-idea', townId: t.id, idea: two, player: 0 });
    expect(me.ideas).toEqual([two]); expect(me.pendingIdeas).toEqual([]); expect(otherOf(two)).toBe(one);
    b.run(1, { type: 'choose-idea', townId: t.id, idea: one, player: 0 });
    expect(me.ideas).toEqual([two]);
    // The next old barracks leads on to the next fork.
    expect(nextFork(b.world, 0, 'barracks')).toEqual(FORKS.barracks[1]);
  });
  it('sends several pairs at once, each into its own room and to its own fork', () => {
    const { b, t } = dig(['barracks', 'kiln', 'barracks'], ['barracks', 'barracks']);
    b.run(1, read(0, 0, t.id), read(0, 1, t.id), read(0, 2, t.id), read(1, 0, t.id), read(1, 1, t.id), read(0, 0, t.id));
    expect(t.studies).toHaveLength(openForks('barracks').length + 1);
    expect(said(b)).toEqual(['It has nothing new to teach you', 'Scholars are down there already']);
    b.run(TIME + 1);
    const options = b.world.players[0].pendingIdeas.flatMap(p => p.options);
    expect(new Set(options).size).toBe(options.length);
    expect(options).toHaveLength(2 * (openForks('barracks').length + 1));
  });
  it('says why not', () => {
    const { b, t } = dig(['barracks', 'kiln', 'well']), rooms = t.layers[0].buried;
    rooms[1].broken = true; rooms[2].studied = true;
    b.run(1, read(0, 5, t.id), read(MAX_LAYERS + 3, 0, t.id), read(0, 1, t.id), read(0, 2, t.id), read(0, 0, t.id, 1));
    t.people = STUDY.least + STUDY.scholars - 1;
    b.run(1, read(0, 0, t.id));
    expect(said(b)).toEqual(['Nothing is buried there', 'Nothing is buried there', 'Miners broke in. There is nothing left to read', 'Scholars have read this one', expect.any(String), 'Needs 10 people at home']);
    expect(t.studies).toEqual([]);
  });
  it('has fewer people at work while scholars are below', () => {
    const { b, t } = dig(['barracks', 'kiln']), at = (): number => t.worksites.reduce((n, w) => n + w.workers, 0);
    t.people = 12; b.run(11);
    const was = at();
    b.run(11, read(0, 0, t.id));
    expect(at()).toBeLessThanOrEqual(was - STUDY.scholars + 1);
    expect(at()).toBeLessThanOrEqual(12 - STUDY.scholars);
  });
  it('ends when miners break in, and when the town falls, and the captor can read the rooms afresh', () => {
    const { b, t } = dig(['barracks', 'kiln', 'well']), rooms = t.layers[0].buried;
    rooms[2].studied = true;
    b.run(1, read(0, 0, t.id), read(0, 1, t.id));
    rooms[0].broken = true; b.run(1);
    expect(t.studies.map(s => s.slot)).toEqual([1]);
    const away = b.world.towns[1], c = addCompany(b.world, b.ctx, away, 'spears', false, 0);
    Object.assign(c, { x: t.x, z: t.z, order: { type: 'attack', targetId: t.id } }); t.people = 0;
    for (let i = 0; i < 400 && t.owner === 0; i++) b.run(1);
    expect(t.owner).toBe(1);
    expect(t.studies).toEqual([]); expect(rooms[2].studied).toBe(false);
  });
  it('goes faster with the ideas that say so', () => {
    const { b } = dig([]);
    b.world.players[0].ideas.push('long-memory');
    expect(studyTicks(b.world, 0)).toBe(seconds(STUDY.seconds * 0.67));
    expect(studyTicks(b.world, 1)).toBe(TIME);
  });
  it('offers no fork that does nothing yet, and leaves every building something to teach', () => {
    for (const [kind, forks] of Object.entries(FORKS)) { expect(openForks(kind as GiftKind).length, kind).toBeGreaterThan(0); expect(forks).toHaveLength(3); }
    for (const i of Object.keys(IDEAS) as IdeaKind[]) expect(otherOf(otherOf(i))).toBe(i);
  });
  it('ends when nobody is left to read', () => {
    const { b, t } = dig(['barracks', 'kiln']);
    b.run(5, read(0, 0, t.id), read(0, 1, t.id)); expect(t.studies).toHaveLength(2);
    t.people = 3; b.run(1); expect(t.studies.map(s => s.slot)).toEqual([0]);
    t.people = 1; b.run(1); expect(t.studies).toHaveLength(0);
  });
  it('plays on the same from a save made halfway', () => {
    const { b, t } = dig(['barracks', 'kiln']);
    b.run(TIME / 2, read(0, 0, t.id));
    const other = loadWorld(saveWorld(b.world)), ctx = makeContext();
    for (let i = 0; i < TIME; i++) { step(other, [], ctx); b.run(1); }
    expect(hashWorld(other)).toBe(hashWorld(b.world));
    expect(other.players[0].pendingIdeas).toHaveLength(1);
  });
});
