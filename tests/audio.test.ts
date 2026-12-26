import { describe, expect, it } from 'vitest';
import { carry, Ears, MANNERS, PER_TICK, type Cue, type Listener } from '../src/audio/ears.ts';
import { loudness } from '../src/audio/dsp.ts';
import { readVolumes } from '../src/audio/settings.ts';
import { BEDS, SHOTS, type Bed, type Shot } from '../src/audio/sounds.ts';
import type { SimEvent, World } from '../src/sim/index.ts';
import type { Company } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const over = (b: Bench, zoom = 130): Listener => ({ x: b.town.x, z: b.town.z, zoom, spin: 0, cut: false });
function company(b: Bench, owner: number, x: number, z: number, more: Partial<Company> = {}): Company {
  const w = b.world, c: Company = { id: w.nextId++, owner, kind: 'spears', name: 'x', homeId: w.towns[owner].id, standing: false, men: 20, maxMen: 20, wound: 0, nerve: 100, bread: 180, x, z, fx: 1, fz: 0, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 }, ...more };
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

  it('gives away nothing that the player cannot see', () => {
    const b = new Bench(), ears = new Ears(b.world, 0), far = b.world.towns[1], l = { ...over(b), x: far.x, z: far.z };
    const c = company(b, 1, far.x + 10, far.z, { state: 'fighting' });
    const secret: SimEvent[] = [
      { type: 'clash', aId: c.id, bId: c.id, x: c.x, z: c.z }, { type: 'volley', companyId: c.id, targetId: c.id }, { type: 'mustered', companyId: c.id }, { type: 'hungry', companyId: c.id, owner: 1 },
      { type: 'broke', companyId: c.id, owner: 1, x: c.x, z: c.z }, { type: 'built', townId: far.id, plot: 0, kind: 'kiln' }, { type: 'turning-started', townId: far.id, to: 1 }, { type: 'goods-arrived', townId: far.id, amount: 9 },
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
