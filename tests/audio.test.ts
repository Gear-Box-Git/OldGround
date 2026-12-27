import { describe, expect, it } from 'vitest';
import { carry, Ears, gunfire, MANNERS, PER_TICK, type Cue, type Listener } from '../src/audio/ears.ts';
import { alike, measure } from '../src/audio/measure.ts';
import { faults, LIMITS, pairs } from '../src/audio/check.ts';
import { dice, Filter, loop, loudness, Tape } from '../src/audio/dsp.ts';
import { readVolumes } from '../src/audio/settings.ts';
import { BEDS, SHOTS, type Bed, type Shot } from '../src/audio/sounds.ts';
import type { SimEvent, World } from '../src/sim/index.ts';
import { cellOf } from '../src/sim/geometry.ts';
import { UNIT_KINDS, type Company } from '../src/sim/types.ts';
import { clocksOf } from '../src/sim/systems/victory.ts';
import { unitOf } from '../src/sim/data/units.ts';
import { Bench } from './helpers.ts';

const over = (b: Bench, zoom = 130): Listener => ({ x: b.town.x, z: b.town.z, zoom, spin: 0, cut: false });
function company(b: Bench, owner: number, x: number, z: number, more: Partial<Company> = {}): Company {
  const w = b.world, c: Company = { id: w.nextId++, owner, kind: 'spears', gear: 0, name: 'x', homeId: w.towns[owner].id, standing: false, men: 20, maxMen: 20, wound: 0, nerve: 100, bread: 180, x, z, fx: 1, fz: 0, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 }, ...more };
  w.companies.push(c);
  return c;
}
/** Listens to a match for a while and keeps what was heard. */
function listen(b: Bench, ears: Ears, l: Listener, seconds: number, from = 0, each?: () => void): Cue[] {
  const out: Cue[] = [];
  for (let i = 0; i < seconds * 10; i++) { each?.(); out.push(...ears.hear(b.run(1), l, from + i / 10)); }
  return out;
}
const shots = (cues: Cue[]): Shot[] => cues.map(c => c.shot);

describe('recipes', () => {
  it.each(Object.keys(SHOTS) as Shot[])('%s is a clean sound', name => {
    const { make, variants } = SHOTS[name];
    for (let i = 0; i < variants; i++) {
      const d = make(i * 101 + 7).data;
      expect(d.every(x => Math.abs(x) <= 1)).toBe(true);
      expect(Math.abs(d[0]) + Math.abs(d[d.length - 1])).toBeLessThan(0.01);
      expect(loudness(d)).toBeGreaterThan(0.02);
    }
  });
  it.each(Object.keys(BEDS) as Bed[])('%s goes round without a seam', name => {
    const d = BEDS[name](11);
    let step = 0;
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    expect(Number.isFinite(step)).toBe(true);
    expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step);
    // As loud at the seam as anywhere else.
    const rms = (from: number, n: number): number => { let s = 0; for (let i = 0; i < n; i++) s += d[(from + i) % d.length] ** 2; return Math.sqrt(s / n); };
    const n = 16000, seam = rms(d.length - n / 2, n), usual = rms(0, d.length);
    expect(seam).toBeGreaterThan(usual * 0.3); expect(seam).toBeLessThan(usual * 3);
  });
  it('folds the end of a loop over its start', () => {
    // Slow, smooth noise has no steps of its own, so a bad seam stands out.
    const make = (n: number): Tape => { const r = dice(3), f = new Filter(40); return new Tape(n).lay(0, n, () => f.run(r() * 2 - 1).low); };
    const worst = (d: Float32Array): number => { let s = 0; for (let i = 1; i < d.length; i++) s = Math.max(s, Math.abs(d[i] - d[i - 1])); return s; };
    const seam = (d: Float32Array): number => Math.abs(d[0] - d[d.length - 1]);
    const good = loop(2, 0.5, make, 0.1), cut = good.subarray(5000, 40000);
    expect(seam(good)).toBeLessThanOrEqual(worst(good));
    expect(seam(cut)).toBeGreaterThan(worst(good) * 2);
  });
  it.each(Object.keys(SHOTS) as Shot[])('%s does not clip, grate, or repeat like a machine', name => expect(faults(name, Array.from({ length: SHOTS[name].variants }, (_, i) => measure(SHOTS[name].make(i * 101 + 7).data)))).toEqual([]));
  it('has no two signals that can be taken for each other', () => expect(pairs().filter(p => p.like > LIMITS.signals)).toEqual([]));
  it('knows a likeness when it hears one', () => {
    const say = (hz: number, amp = 1) => measure(new Tape(1).strike(0, [[hz, 0.8, 1]], amp).finish(amp).data);
    expect(alike(say(440), say(440, 0.2))).toBeGreaterThan(0.99); expect(alike(say(440), say(2000))).toBeLessThan(0.5);
    expect(measure(new Tape(1).lay(0, 1, t => Math.max(-0.5, Math.min(0.5, Math.sin(t * 900)))).data).flat).toBeGreaterThan(2);
  });
  it('makes the same sound every time', () => expect(SHOTS.clash.make(3).data).toEqual(SHOTS.clash.make(3).data));
});

describe('ears', () => {
  it('tells peace from an attack with eyes shut', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b);
    b.town.people = 40;
    const peace = listen(b, ears, l, 20);
    expect(peace.filter(c => c.news)).toEqual([]);
    expect(ears.tension).toBe(0);
    const calm = ears.beds(l);
    expect(calm.battle.level).toBe(0); expect(calm.town.level).toBeGreaterThan(0.2);

    for (let i = 0; i < 3; i++) { company(b, 1, b.town.x + 42, b.town.z - 14 + i * 14); company(b, 0, b.town.x + 36, b.town.z - 14 + i * 14); }
    const attack = listen(b, ears, l, 2, 20);
    expect(shots(attack).filter(s => s === 'alarm')).toHaveLength(1);
    expect(shots(attack)).toContain('clash');
    expect(ears.tension).toBe(2);
    const war = ears.beds(l);
    expect(war.battle.level).toBeGreaterThan(0.5); expect(war.town.level).toBeLessThan(calm.town.level * 0.6);
  });

  it('rings the alarm again only after the enemy has been gone', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b), foe = company(b, 1, b.town.x + 60, b.town.z);
    const still = (): void => { foe.bread = 180; };
    expect(shots(listen(b, ears, l, 120, 0, still)).filter(s => s === 'alarm')).toHaveLength(1);
    b.world.companies = [];
    listen(b, ears, l, 30, 120);
    company(b, 1, b.town.x + 60, b.town.z);
    expect(shots(listen(b, ears, l, 5, 150))).toContain('alarm');
  });

  it('warns of a second town attacked just after the first', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b), second = b.world.towns[1];
    second.owner = 0;
    const foe = (x: number, z: number): Company => company(b, 1, x, z);
    foe(b.town.x + 60, b.town.z);
    const first = listen(b, ears, l, 3);
    foe(second.x + 60, second.z);
    expect([...first, ...listen(b, ears, l, 8, 3)].filter(c => c.shot === 'alarm').map(c => c.town)).toEqual([b.town.id, second.id]);
  });

  it('warns again after a minute at the walls, but not after a pause', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b), hit: SimEvent = { type: 'wall-hit', townId: b.town.id, section: 0, health: 9 };
    let now = 0, rang = 0;
    const run = (seconds: number, e: SimEvent[]): void => { for (let i = 0; i < seconds * 10; i++) { b.world.tick++; now += 0.1; rang += ears.hear(e, l, now).filter(c => c.shot === 'alarm').length; } };
    run(50, [hit]); expect(rang).toBe(1);
    now += 300; run(5, [hit]); expect(rang).toBe(1);
    run(20, [hit]); expect(rang).toBe(2);
    run(30, []); run(1, [hit]); expect(rang).toBe(3);
  });

  it('rings the bell for your own town only', () => {
    const b = new Bench(), far = b.world.towns[1], storm = (townId: number): SimEvent => ({ type: 'storming', townId, by: 1 });
    expect(shots(new Ears(b.world, 0).hear([storm(b.town.id)], over(b), 1))).toEqual(['storming']);
    expect(new Ears(b.world, 0).hear([storm(far.id)], over(b), 1)).toEqual([]);
  });

  it('tells everyone once when a victory clock starts', () => {
    const b = new Bench(), us = new Ears(b.world, 0), them = new Ears(b.world, 1);
    b.world.clocks = [{ how: 'conquest', team: 0, since: 1 }];
    expect(shots(us.hear([], over(b), 1))).toEqual(['promise']); expect(shots(them.hear([], over(b), 1))).toEqual(['threat']);
    expect(us.hear([], over(b), 9)).toEqual([]);
  });

  it('counts a victory clock down once, and says when it is stopped', () => {
    const b = new Bench(), ears = new Ears(b.world, 1), heard: Shot[] = [];
    b.world.clocks = [{ how: 'conquest', team: 0, since: b.world.tick }];
    const run = (seconds: number): Shot[] => { const out: Shot[] = []; for (let i = 0; i < seconds * 10 && b.world.clocks.length; i++) { b.world.tick++; out.push(...shots(ears.hear([], over(b), b.world.tick / 10))); } return out; };
    const all = clocksOf(b.world)[0].ticksLeft / 10;
    heard.push(...run(all - 1));
    expect(heard).toEqual(['threat', 'hurry', 'hurry']);
    b.world.clocks = []; expect(shots(ears.hear([], over(b), 9999))).toEqual(['clear']);
  });

  it('tells a siege from a fight in the field, on either side of the wall', () => {
    const b = new Bench(), l = over(b), hit: SimEvent = { type: 'wall-hit', townId: b.town.id, section: 0, health: 9 }, us = new Ears(b.world, 0), them = new Ears(b.world, 1);
    b.world.tick = 5; us.hear([hit], l, 1); them.hear([hit], l, 1);
    expect(us.tension).toBe(3); expect(them.tension).toBe(0);
    company(b, 1, b.town.x + 40, b.town.z, { order: { type: 'attack', targetId: b.town.id } });
    them.hear([hit], l, 2); expect(them.tension).toBe(3);
    b.world.tick += 200; b.world.companies = []; us.hear([], l, 30); expect(us.tension).toBe(0);
  });

  it('does not call a scuffle far away a war', () => {
    const b = new Bench(), l = over(b), far = b.world.towns[1], ears = new Ears(b.world, 0), ours = Array.from({ length: 4 }, (_, i) => company(b, 0, far.x - 150 + i, far.z)), foe = company(b, 1, far.x - 140, far.z);
    const fight = (n: number, at = l): number => { b.world.tick += 200; b.world.tick -= b.world.tick % 5; ears.hear(ours.slice(0, n).map((c): SimEvent => ({ type: 'clash', aId: c.id, bId: foe.id, x: c.x, z: c.z })), at, b.world.tick / 10); return ears.tension; };
    expect(fight(1)).toBe(1); expect(fight(4)).toBe(2); expect(fight(1, { ...l, x: far.x - 150, z: far.z })).toBe(2);
  });

  it('tells both sides of a tunnel what became of it, and nobody else', () => {
    const b = new Bench(), l = over(b), t = b.town.id, us = new Ears(b.world, 0), them = new Ears(b.world, 1), lost: SimEvent = { type: 'tunnel-lost', tunnelId: 9, owner: 1, by: 0, townId: t, spotted: true };
    expect(shots(us.hear([lost], l, 1))).toEqual(['sealed']); expect(shots(them.hear([lost], l, 1))).toEqual(['cavein']);
    // Miners who gave up unheard are nobody's news. That they were there must not be given away.
    expect(us.hear([{ ...lost, spotted: false, by: null }], l, 9)).toEqual([]);
    expect(shots(us.hear([{ type: 'cut-off', townId: t }], l, 20))).toEqual(['shut']); expect(them.hear([{ type: 'cut-off', townId: t }], l, 20)).toEqual([]);
  });

  it('falls quiet when the match is over', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b);
    company(b, 0, b.town.x, b.town.z, { state: 'fighting' });
    b.world.outcome = { how: 'conquest', team: 0, tick: 1 };
    expect(ears.beds(l).battle.level).toBe(0); expect(ears.beds(l).wind.level).toBeGreaterThan(0);
    expect(ears.chores(l, 100, 1)).toEqual([]);
  });

  it('does not hear unseen workers of a town in sight', () => {
    const b = new Bench(), ears = new Ears(b.world, 0, () => 0), far = b.world.towns[1], w = b.world;
    w.players[0].sight.fill(0);
    w.players[0].sight[cellOf(w.map, far.x, far.z)] = 2;
    expect(shots(ears.chores({ ...over(b), x: far.x, z: far.z }, 1, 1)).filter(s => ['chop', 'pick', 'reap'].includes(s))).toEqual([]);
  });

  it('sees no alarm in an enemy that nobody has seen', () => {
    const b = new Bench(), ears = new Ears(b.world, 0);
    company(b, 1, b.town.x + 60, b.town.z);
    b.world.players[0].sight.fill(1); b.world.tick = 5;
    expect(ears.hear([], over(b), 1)).toEqual([]);
    expect(ears.tension).toBe(0);
  });

  it('gives away nothing that the player cannot see', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), far = b.world.towns[1], l = { ...over(b), x: far.x, z: far.z };
    const c = company(b, 1, far.x + 10, far.z, { state: 'fighting' });
    const secret: SimEvent[] = [
      { type: 'clash', aId: c.id, bId: c.id, x: c.x, z: c.z }, { type: 'volley', companyId: c.id, targetId: c.id }, { type: 'mustered', companyId: c.id }, { type: 'hungry', companyId: c.id, owner: 1 },
      { type: 'broke', companyId: c.id, owner: 1, x: c.x, z: c.z }, { type: 'built', townId: far.id, plot: 0, kind: 'kiln' }, { type: 'turning-started', townId: far.id, to: 1 }, { type: 'goods-arrived', townId: far.id, amount: 9 },
      { type: 'destroyed', companyId: c.id, owner: 1, x: c.x, z: c.z }, { type: 'breach', townId: far.id, section: 0 }, { type: 'stones', townId: far.id, targetId: c.id }, { type: 'storming', townId: far.id, by: 1 }, { type: 'turning-finished', townId: far.id, to: 1 }, { type: 'town-founded', townId: far.id }, { type: 'town-captured', townId: far.id, from: 1, by: 1 },
      { type: 'wall-hit', townId: far.id, section: 0, health: 1 }, { type: 'rejected', player: 1, command: 'move', reason: 'x' }, { type: 'cart-lost', cartId: 1, owner: 1, by: 1, x: c.x, z: c.z },
    ];
    expect(ears.hear(secret, l, 1)).toEqual([]);
    const beds = ears.beds(l);
    expect(beds.battle.level + beds.town.level + beds.march.level).toBe(0);
    expect(ears.chores(l, 100, 2)).toEqual([]);
  });

  it('stays quiet when a thousand things happen at once', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b), { x, z } = b.town;
    const one = company(b, 0, x, z), events: SimEvent[] = [];
    for (let i = 0; i < 250; i++) events.push({ type: 'clash', aId: one.id, bId: one.id, x: x + i % 9, z }, { type: 'volley', companyId: one.id, targetId: one.id }, { type: 'broke', companyId: one.id, owner: 0, x, z }, { type: 'wall-hit', townId: b.town.id, section: 0, health: 1 });
    const cues = ears.hear(events, l, 1);
    expect(cues.filter(c => !c.news).length).toBeLessThanOrEqual(PER_TICK);
    expect(cues.filter(c => c.news).length).toBeLessThanOrEqual(2);
    // A minute skipped in one moment is still one moment to the ear.
    let more = 0;
    for (let i = 0; i < 600; i++) more += ears.hear(events, l, 1).length;
    expect(more).toBeLessThan(20);
    for (let i = 0; i < 300; i++) company(b, i % 2, x + (i % 20) * 4, z + (i / 20) * 4, { state: 'fighting' });
    for (const p of Object.values(ears.beds(l))) { expect(p.level).toBeLessThanOrEqual(1); expect(Math.abs(p.pan)).toBeLessThanOrEqual(1); }
  });

  it('gives every weapon its own voice, by what a company carries and not by the age of its capital', () => {
    const b = new Bench(), l = over(b), { x, z } = b.town, heard = (more: Partial<Company>): Shot[] => { const c = company(b, 0, x, z, more), foe = company(b, 1, x + 30, z); return shots(new Ears(b.world, 0).hear([{ type: 'volley', companyId: c.id, targetId: foe.id }], l, 1)).filter(s => s !== 'alarm'); };
    expect(heard({ kind: 'archers', gear: 1 })).toEqual(['arrows']);
    expect(heard({ kind: 'archers', gear: 3 })).toEqual(['muskets']);
    expect(heard({ kind: 'spears', gear: 4 })).toEqual(['rifles']);
    expect(heard({ kind: 'siege', gear: 4 }).sort()).toEqual(['blast', 'cannon']);
    expect(heard({ kind: 'riders', gear: 6 }).sort()).toEqual(['blast', 'tankgun']);
    for (const kind of UNIT_KINDS) for (const gear of [0, 1, 2, 3, 4, 5, 6] as const) if (unitOf({ kind, gear }).reach > 0) expect(SHOTS).toHaveProperty(gunfire({ kind, gear }).shot);
  });

  it('tolls for its own town and keeps the bells of unseen towns to itself', () => {
    const b = new Bench(), far = b.world.towns[1], ears = new Ears(b.world, 0);
    expect(shots(ears.hear([{ type: 'bell', townId: b.town.id, ringing: true }], over(b), 1))).toEqual(['toll']);
    expect(shots(ears.hear([{ type: 'bell', townId: b.town.id, ringing: false }], over(b), 9))).toEqual(['clear']);
    const c = company(b, 1, far.x + 10, far.z, { kind: 'planes', gear: 5, state: 'fighting' });
    expect(ears.hear([{ type: 'bell', townId: far.id, ringing: true }, { type: 'mound-hit', townId: far.id, companyId: c.id, share: 0.1 }], { ...over(b), x: far.x, z: far.z }, 20)).toEqual([]);
    expect(ears.beds({ ...over(b), x: far.x, z: far.z }).planes.level).toBe(0);
  });

  it('puts the worst news first', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), t = b.town;
    const cues = ears.hear([{ type: 'built', townId: t.id, plot: 0, kind: 'kiln' }, { type: 'town-captured', townId: t.id, from: 0, by: 1 }], over(b), 1);
    expect(shots(cues)).toEqual(['lost']);
  });

  it('ends a match once, the right way round', () => {
    const b = new Bench(), win = new Ears(b.world, 0), lose = new Ears(b.world, 1), end: SimEvent[] = [{ type: 'match-over', team: 0 }];
    expect(shots(win.hear(end, over(b), 1))).toEqual(['victory']);
    expect(win.hear(end, over(b), 9)).toEqual([]);
    expect(shots(lose.hear([{ type: 'player-out', player: 1 }, ...end], over(b), 1))).toEqual(['defeat']);
  });

  it('never changes the world', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), l = over(b);
    company(b, 1, b.town.x + 40, b.town.z); b.run(5);
    const before = structuredClone(b.world) as World;
    ears.hear(b.seen, l, 1); ears.beds(l); ears.chores(l, 5, 1);
    expect(b.world).toEqual(before);
  });
});

describe('place and distance', () => {
  const l: Listener = { x: 0, z: 0, zoom: 100, spin: 0, cut: false };
  it('falls away to silence, and small sounds are lost from high up', () => {
    expect(carry(l, 0, 0, 'big').level).toBeGreaterThan(carry(l, 60, 0, 'big').level);
    expect(carry(l, 400, 0, 'big').level).toBe(0);
    expect(carry({ ...l, zoom: 400 }, 0, 0, 'small').level).toBe(0);
    expect(carry({ ...l, zoom: 400 }, 0, 0, 'big').level).toBeGreaterThan(0.3);
  });
  it('keeps right on the right when the view turns', () => {
    expect(carry(l, 50, 0, 'big').pan).toBeGreaterThan(0.3);
    expect(carry({ ...l, spin: Math.PI }, 50, 0, 'big').pan).toBeLessThan(-0.3);
    // The renderer's right at a quarter turn is (cos, -sin), so north.
    expect(carry({ ...l, spin: Math.PI / 2 }, 0, -50, 'big').pan).toBeGreaterThan(0.3);
  });
  it('makes news louder than work', () => expect(MANNERS.alarm.db).toBeGreaterThan(MANNERS.chop.db + 6));
});

describe('volumes', () => {
  it('survives a damaged save', () => {
    const usual = readVolumes(null);
    expect(readVolumes('{oops')).toEqual(usual);
    expect(readVolumes('null')).toEqual(usual);
    expect(readVolumes('{"all":7,"world":"loud","behind":1}')).toEqual({ ...usual, all: 1 });
  });
});
