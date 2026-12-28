import { describe, expect, it } from 'vitest';
import { Match } from '../src/app/match.ts';
import { deedOf, LESSONS, lessonText, PACE, Teacher } from '../src/ui/lessons.ts';
import { configFor, type Choice } from '../src/ui/setup.ts';
import { sally } from '../src/ui/tunnels.ts';
import { Bench } from './helpers.ts';
import type { World } from '../src/sim/index.ts';

const look = (world: World, picked: number[] = []) => ({ world, me: 0, selected: new Set(picked) });
const gifts = (...kinds: ('granary' | 'barracks' | 'kiln')[]) => ({ age: 0 as const, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) });
/** A town that has something to read below. */
function read(): { b: Bench; t: Teacher } { const b = new Bench(7), t = new Teacher(); b.town.people = 30; b.town.layers = [gifts('granary', 'kiln')]; b.world.tick = PACE.first; return { b, t }; }

describe('lessons', () => {
  it('say in a Chronicle that the land is kept, and who stays out of the war', () => {
    const b = new Bench(7), at = (id: string): boolean => LESSONS.find(l => l.id === id)!.when({ ...look(b.world), did: new Set<string>() });
    expect(at('chapter')).toBe(false); expect(at('aside')).toBe(false);
    b.world.config.chronicle = { id: 'a', match: 1 }; b.world.players[1].role = 'aside'; b.world.players[0].known.push(b.world.towns[1].id);
    expect(at('chapter')).toBe(true); expect(at('aside')).toBe(true);
  });
  it('come when they first matter, and go when the player has done it', () => {
    const { b, t } = read();
    b.town.layers = []; t.update(look(b.world), true); expect(t.now).toBeNull();
    b.town.layers = [gifts('granary')]; b.world.tick += PACE.asks;
    t.update(look(b.world), true); expect(t.now?.id).toBe('study');
    for (const e of b.run(PACE.asks, { type: 'study', player: 0, townId: b.town.id, layer: 0, slot: 0 })) { const d = deedOf(e, b.world, 0); if (d) t.did.add(d); }
    expect(t.update(look(b.world), true)).toBe(true);
    expect(t.now).toBeNull(); expect(t.learned.has('study')).toBe(true);
    // Known now, so another match does not teach it.
    const again = read(), u = new Teacher(t.learned); u.update(look(again.b.world), true); expect(u.now?.id).not.toBe('study');
  });
  it('wait while something else wants the eyes of the player, and for the first match', () => {
    const { b, t } = read();
    t.update(look(b.world), false); expect(t.now).toBeNull();
    b.world.tick += PACE.asks; t.update(look(b.world), true, 'busy'); expect(t.now).toBeNull();
    b.world.tick += PACE.asks; t.update(look(b.world), true, 'waits'); expect(t.now?.id).toBe('study');
  });
  it('step aside when nobody follows them, and come again in another match', () => {
    const { b, t } = read();
    t.update(look(b.world), true); b.world.tick += PACE.stays + PACE.asks;
    t.update(look(b.world), true); expect(t.now).toBeNull(); expect(t.learned.has('study')).toBe(false);
    b.world.tick += PACE.gap * 3; t.update(look(b.world), true); expect(t.now?.id).not.toBe('study');
  });
  it('about a danger come at once, in front of any other, and stay while it lasts', () => {
    const { b, t } = read(), { world } = b;
    t.update(look(world), true); expect(t.now?.id).toBe('study');
    b.town.crack = 100; world.tick += PACE.asks;
    t.update(look(world), false, 'busy'); expect(t.now?.id).toBe('shelled');
    world.tick += PACE.asks * 3; t.update(look(world), false, 'busy'); expect(t.now?.id).toBe('shelled');
    b.town.crack = 0; world.tick += PACE.asks; t.update(look(world), false); expect(t.now).toBeNull();
    // The one that had to make way is not lost.
    world.tick += PACE.gap; t.update(look(world), true); expect(t.now?.id).toBe('study');
  });
  it('about miners speak only of a tunnel the town has heard', () => {
    const { b, t } = read(), { world } = b, tunnel = { id: 900, owner: 1, companyId: 901, townId: b.town.id, mouthX: b.town.x + 50, mouthZ: b.town.z, layer: 0, slot: 0, progress: 0.2, counter: false, spotted: false };
    world.tunnels.push(tunnel); t.update(look(world), true); expect(t.now?.id).not.toBe('tunnel');
    tunnel.spotted = true; world.tick += PACE.asks; t.update(look(world), true); expect(t.now?.id).toBe('tunnel');
  });
  it('about miners always say what to do, even to a town with nobody to send', () => {
    const { b } = read(), { world } = b, lesson = LESSONS.find(l => l.id === 'tunnel')!, at = (menu: string) => lesson.point!({ ...look(world), did: new Set<string>(), menu, placing: null, cutTown: null } as never);
    b.town.plots.fill(null); world.companies = []; b.town.age = 2;
    world.tunnels.push({ id: 900, owner: 1, companyId: 901, townId: b.town.id, mouthX: b.town.x + 50, mouthZ: b.town.z, layer: 0, slot: 0, progress: 0.2, counter: false, spotted: true });
    expect(at('none')).toBe('[data-act=build]'); expect(at('build')).toBe('[data-build=workshop]'); expect(sally(world, 0)).toMatch(/^Build a workshop/);
    b.town.plots[0] = { kind: 'barracks', progress: 1, health: 400 };
    expect(at('muster')).toBe('[data-muster=spears]'); expect(sally(world, 0)).toMatch(/^Call up soldiers/);
    b.town.plots[0].progress = 0.5; expect(at('none'), 'one on its way is enough').toBeNull();
    world.companies.push({ id: 902, owner: 0, kind: 'spears', state: 'ready', order: { type: 'hold' }, men: 20, x: b.town.x, z: b.town.z } as never); expect(at('none')).toBeNull(); expect(sally(world, 0)).toMatch(/^Send soldiers/);
  });
  it('teach the Tamsi to move to fresh grass and the Keth to cut a step, and speak of guns only where they do harm', () => {
    const start = (people: Choice['people'], foe: Choice['rivals'][number]['people']) => { const m = new Match(configFor({ map: 'two-rivers', length: 'whole', people, team: 0, rivals: [{ people: foe, difficulty: 'easy', team: 1 }] }, 5)); m.tick(); return { world: m.world, town: m.world.towns.find(t => t.owner === 0)!, foe: m.world.towns.find(t => t.owner === 1)! }; };
    const lesson = (id: string) => LESSONS.find(l => l.id === id)!, seen = (world: World) => ({ ...look(world), did: new Set<string>() });
    const t = start('tamsi', 'keth'); expect(lesson('wagons').when(seen(t.world))).toBe(false);
    t.town.camped = t.world.tick - 6000; expect(lesson('wagons').when(seen(t.world))).toBe(true);
    // On the road there is nothing to press, and the other lessons keep quiet.
    t.town.trek = { line: [t.town.x, t.town.z, t.town.x + 90, t.town.z], at: 5, robbed: 0, roads: [], from: { x: t.town.x, z: t.town.z, walls: [] } } as never;
    expect(lesson('wagons').done!(seen(t.world))).toBe(true); for (const l of LESSONS) l.when(seen(t.world));
    const k = start('keth', 'tamsi'); Object.assign(k.world.players[0].goods, { clay: 900, timber: 900 }); k.town.age = 1; expect(lesson('steps').when(seen(k.world))).toBe(true);
    k.town.steps = 3; expect(lesson('steps').done!(seen(k.world))).toBe(true);
    k.world.players[0].known.push(k.foe.id); k.foe.layers = [gifts('granary')]; k.world.companies.push({ ...k.world.companies[0], id: 990, owner: 0, kind: 'siege', gear: 5, scouts: undefined, state: 'ready' } as never);
    expect(lesson('crack').when(seen(k.world))).toBe(false); k.foe.wagons = undefined; expect(lesson('crack').when(seen(k.world))).toBe(true);
  });
  it('know scouts from soldiers for good, and a look at the rivals before the lesson from one after', () => {
    const b = new Bench(7, { maxAge: 6, scouts: true }), { world } = b, t = new Teacher(LESSONS.map(l => l.id).filter(i => i !== 'standing' && i !== 'ways'));
    b.rich(); b.build('barracks'); b.town.age = 3; world.tick = PACE.first; t.did.add('rivals');
    expect(world.companies.some(c => c.owner === 0 && c.scouts)).toBe(true);
    t.update(look(world), true); expect(t.now?.id).toBe('ways');
    t.did.add('rivals'); world.tick += PACE.asks; t.update(look(world), true); expect(t.learned.has('ways')).toBe(true);
    world.tick += PACE.gap; t.update(look(world), true); expect(t.now?.id).toBe('standing');
  });
  it('each have a name of their own and something short to say', () => {
    expect(new Set(LESSONS.map(l => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) { const s = lessonText(l); expect(s.length, l.id).toBeGreaterThan(80); expect(s.length, l.id).toBeLessThan(560); expect(s, l.id).not.toMatch(/undefined|NaN|\.\.|—/); }
  });
});

it('a whole match of seven ages brings every age and what matters in it, one lesson at a time', () => {
  const choice: Choice = { map: 'two-rivers', length: 'whole', people: 'oru', team: 0, rivals: [{ people: 'veyle', difficulty: 'fair', team: 1 }] }, c = configFor(choice, 1);
  for (const p of c.players) { p.controller = 'computer'; p.difficulty = 'hard'; }
  const m = new Match(c), t = new Teacher(), w = m.world, seen: { id: string; at: number }[] = [];
  while (w.tick < 40 * 600 && !w.outcome) {
    for (const e of m.tick()!) { const d = deedOf(e, w, 0); if (d) t.did.add(d); }
    const was = t.now; t.update(look(w), true);
    if (t.now && t.now !== was) seen.push({ id: t.now.id, at: w.tick });
  }
  const ids = seen.map(s => s.id), last = w.towns.find(x => x.owner === 0 && x.capital)?.age ?? 0;
  expect(ids).toContain('rafts'); expect(ids).toContain('study');
  for (let a = 3; a <= last; a++) expect(ids).toContain(`age-${a}`);
  // Nobody is talked at: even with a reader who never clicks, most of the match is quiet or on one lesson at a time.
  expect(seen.length).toBeLessThan(35);
}, 120_000);
