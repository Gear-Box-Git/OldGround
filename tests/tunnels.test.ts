/** The war below ground. */
import { expect, test } from 'vitest';
import { breakGift, nothingToDig, plotsAbove } from '../src/sim/systems/tunnels.ts';
import { createBot } from '../src/ai/index.ts';
import type { Difficulty } from '../src/ai/levels.ts';
import { AGES } from '../src/sim/data/ages.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step } from '../src/sim/index.ts';
import { shapeMound, WALL_SECTIONS } from '../src/sim/geometry.ts';
import { addCompany } from '../src/sim/spawn.ts';
import { giftLevel, homesIn } from '../src/sim/town.ts';
import { canBreakGround, knowsTunnel, mouthRing, secondsToRoom } from '../src/sim/tunnel.ts';
import type { Command } from '../src/sim/index.ts';
import type { Company, GiftKind, UnitKind } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const layer = (...kinds: GiftKind[]) => ({ age: 0 as const, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) });

test('a broken room loses its gift and its scholars, and the houses above stand empty until they are mended', () => {
  const b = new Bench(), t = b.town;
  t.layers = [layer('well', 'barracks', 'kiln')];
  for (let i = 0; i < 12; i++) t.plots[i] = { kind: 'house', progress: 1, health: 200 };
  t.studies = [{ layer: 0, slot: 1, ticksLeft: 50 }, { layer: 0, slot: 2, ticksLeft: 50 }];
  const homes = homesIn(t);
  expect(plotsAbove(t, 0, 1).sort((a, c) => a - c)).toEqual([0, 11]);
  breakGift(b.world, b.ctx, t, 0, 1, 1);
  expect(b.ctx.events).toContainEqual({ type: 'gift-lost', townId: t.id, layer: 0, slot: 1, by: 1 });
  expect(giftLevel(t, 'barracks')).toBe(0);
  expect(t.studies.map(s => s.slot)).toEqual([2]);
  expect(homesIn(t)).toBe(homes - 20);
  const told = b.ctx.events.length;
  breakGift(b.world, b.ctx, t, 0, 1, 1);
  expect(b.ctx.events).toHaveLength(told);
  b.run(200);
  expect(homesIn(t)).toBe(homes);
});

test('there is nothing to dig for under wagons, under a young town or under a ruined one', () => {
  const b = new Bench(), t = b.town;
  expect(nothingToDig(t)).toBe('Nothing is buried there yet');
  t.layers = [layer('well', 'barracks', 'kiln')];
  expect(nothingToDig(t)).toBeNull();
  t.wagons = true;
  expect(nothingToDig(t)).toMatch(/wagons/);
  breakGift(b.world, b.ctx, t, 0, 0, 1);
  expect(giftLevel(t, 'well')).toBe(1);
  t.wagons = false;
  for (const s of [0, 1, 2]) breakGift(b.world, b.ctx, t, 0, s, 1);
  expect(nothingToDig(t)).toBe('Every gift there is lost already');
});

/** Two walled towns of the Road Age on open ground. Player 1 has buried a well, a barracks and a kiln, and player 0 comes to dig for them. */
class Siege extends Bench {
  constructor() {
    super(7);
    const w = this.world;
    w.map.height.fill(9); w.map.ground.fill(0); w.map.version++;
    for (const t of w.towns) {
      Object.assign(t, { age: 2, people: 40, baseHeight: 9, walls: Array(WALL_SECTIONS).fill(AGES[2].wall), layers: [layer('well', 'barracks', 'kiln'), layer('granary', 'market', 'shrine')] });
      shapeMound(w.map, t.x, t.z, 9, 2);
      t.plots[0] = { kind: 'workshop', progress: 1, health: 300 };
    }
    for (const p of w.players) { p.known = w.towns.map(t => t.id); p.controller = 'human'; }
    this.rich(0).rich(1).run(1);
  }
  get theirs() { return this.world.towns[1]; }
  put(owner: number, kind: UnitKind, x: number, z: number): Company { return Object.assign(addCompany(this.world, this.ctx, this.world.towns[owner], kind, false, 0), { x, z, bread: 1e6 }); }
  /** Miners outside the south-west of the enemy town, sent to dig. */
  dig(slot = 1): Company {
    const t = this.theirs, c = this.put(0, 'miners', t.x - 70, t.z + 70);
    this.run(1, { type: 'dig', player: 0, companyIds: [c.id], townId: t.id, layer: 0, slot, queue: false });
    return c;
  }
  until(most: number, done: () => boolean): number { let n = 0; while (n < most && !done()) { this.run(1); n++; } return n / 10; }
  told(type: string) { return this.seen.filter(e => e.type === type); }
}

test('miners walk to the foot of the mound, dig, are heard once, and break in', () => {
  const b = new Siege(), t = b.theirs, c = b.dig();
  b.until(600, () => c.state === 'digging');
  expect(c.state).toBe('digging');
  expect(dist(c.x, c.z, t.x, t.z)).toBeLessThanOrEqual(mouthRing(t));
  expect(dist(c.x, c.z, t.x, t.z)).toBeGreaterThan(mouthRing(t) - 3);
  const quiet = b.until(2000, () => b.world.tunnels[0].spotted), left = secondsToRoom(b.world, b.world.tunnels[0]);
  expect(quiet).toBeGreaterThan(30);
  expect(left).toBeGreaterThan(38); expect(left).toBeLessThan(50);
  expect(giftLevel(t, 'barracks')).toBe(1);
  const took = b.until(2000, () => giftLevel(t, 'barracks') === 0);
  expect(Math.abs(took - left)).toBeLessThan(2);
  expect(b.told('tunnel-spotted')).toHaveLength(1);
  expect(b.told('gift-lost')).toEqual([{ type: 'gift-lost', townId: t.id, layer: 0, slot: 1, by: 0 }]);
  expect(t.walls.filter(h => h < AGES[2].wall)).toHaveLength(1);
  expect(b.world.tunnels).toHaveLength(0);
  expect(c.state).toBe('ready'); expect(c.order.type).toBe('hold');
});

test('miners called up when the alarm rings are in time to save the gift', () => {
  const b = new Siege(), t = b.theirs, c = b.dig();
  b.until(3000, () => b.world.tunnels[0]?.spotted);
  // The player needs a moment to see it.
  b.run(80);
  b.run(1, { type: 'muster', player: 1, townId: t.id, kind: 'miners', standing: false });
  b.until(300, () => b.told('mustered').length > 0);
  const d = b.world.companies.find(k => k.owner === 1)!;
  b.run(1, { type: 'counter-dig', player: 1, companyIds: [d.id], tunnelId: b.world.tunnels[0].id });
  b.until(900, () => b.world.tunnels.length === 0);
  expect(b.told('tunnel-met')).toHaveLength(1);
  expect(b.told('tunnel-lost')).toEqual([expect.objectContaining({ owner: 0, by: 1, townId: t.id })]);
  expect(giftLevel(t, 'barracks')).toBe(1);
  b.run(2);
  expect(c.state).toBe('broken'); expect(d.state).toBe('ready');
});

test('veterans can fight their way through a counter-tunnel', () => {
  const b = new Siege(), t = b.theirs, c = b.dig();
  c.rank = 3;
  b.until(600, () => c.state === 'digging');
  const d = b.put(1, 'miners', t.x + 40, t.z + 20);
  Object.assign(b.world.tunnels[0], { spotted: true });
  b.run(1, { type: 'counter-dig', player: 1, companyIds: [d.id], tunnelId: b.world.tunnels[0].id });
  b.until(3000, () => giftLevel(t, 'barracks') === 0);
  expect(b.told('tunnel-met')).toHaveLength(1);
  expect(giftLevel(t, 'barracks')).toBe(0);
});

test('driving the miners off at the mouth ends the tunnel too', () => {
  const b = new Siege(), t = b.theirs, c = b.dig();
  b.until(600, () => c.state === 'digging');
  const guard = b.put(1, 'spears', c.x + 14, c.z);
  b.run(1, { type: 'attack', player: 1, companyIds: [guard.id], targetId: c.id, queue: false });
  b.until(600, () => b.world.tunnels.length === 0);
  expect(b.told('tunnel-lost')).toEqual([expect.objectContaining({ owner: 0, by: null })]);
  expect(giftLevel(t, 'barracks')).toBe(1);
});

test('digging stops when they are ordered away, when the town changes hands, and when somebody else was quicker', () => {
  const stops = (f: (b: Siege, c: Company) => void): Company => {
    const b = new Siege(), c = b.dig();
    b.until(600, () => c.state === 'digging'); b.run(20);
    f(b, c); b.run(3);
    expect(b.world.tunnels).toHaveLength(0);
    expect(c.state).not.toBe('digging');
    return c;
  };
  expect(stops((b, c) => b.run(1, { type: 'halt', player: 0, companyIds: [c.id] })).order.type).toBe('hold');
  expect(stops(b => { b.theirs.owner = 0; }).order.type).toBe('hold');
  expect(stops(b => breakGift(b.world, b.ctx, b.theirs, 0, 1, 1)).order.type).toBe('hold');
  // A new order for another room starts a new tunnel, and the same order again changes nothing.
  const b = new Siege(), c = b.dig();
  b.until(600, () => c.state === 'digging'); b.run(50);
  const first = b.world.tunnels[0].id;
  b.run(5, { type: 'dig', player: 0, companyIds: [c.id], townId: b.theirs.id, layer: 0, slot: 1, queue: false });
  expect(b.world.tunnels.map(t => t.id)).toEqual([first]);
  b.run(5, { type: 'dig', player: 0, companyIds: [c.id], townId: b.theirs.id, layer: 1, slot: 2, queue: false });
  expect(b.world.tunnels).toEqual([expect.objectContaining({ layer: 1, slot: 2 })]);
  expect(b.world.tunnels[0].id).not.toBe(first);
});

test('orders that make no sense are refused in words', () => {
  const b = new Siege(), w = b.world, t = b.theirs, m = b.put(0, 'miners', t.x - 90, t.z), s = b.put(0, 'spears', t.x - 100, t.z), two = b.put(0, 'miners', t.x - 90, t.z + 20);
  const why = (body: object): string | undefined => { const e = b.run(1, { type: 'dig', player: 0, companyIds: [m.id], townId: t.id, layer: 0, slot: 0, queue: false, ...body } as Parameters<Bench['run']>[1]).find(e => e.type === 'rejected'); return e?.type === 'rejected' ? e.reason : undefined; };
  expect(why({ companyIds: [s.id] })).toBe('Only miners can dig');
  expect(why({ townId: b.town.id })).toBe('That is a friend');
  expect(why({ layer: 5 })).toBe('Nothing is buried there');
  expect(why({ slot: 7 })).toBe('Nothing is buried there');
  t.wagons = true; expect(why({})).toMatch(/wagons/); t.wagons = false;
  t.layers[0].buried[0].broken = true; expect(why({})).toBe('That gift is lost already');
  w.players[0].known = []; w.players[0].sight.fill(0);
  expect(why({ slot: 1 })).toBe('Nobody knows of a town there'); w.players[0].known = [t.id];
  expect(why({ slot: 1, companyIds: [m.id, s.id] })).toBeUndefined();
  expect(s.order.type).toBe('hold');
  expect(why({ slot: 2, companyIds: [two.id] })).toBe('Your miners are digging under this town already');
  expect(why({ slot: 2 }), 'the same miners may change their mind').toBeUndefined();
});

test('nobody digs under a river, and fresh soil gives a tunnel away only to those who see it', () => {
  const b = new Siege(), t = b.theirs, w = b.world, c = b.put(0, 'miners', t.x, t.z + mouthRing(t) - 2);
  c.order = { type: 'dig', townId: t.id, layer: 0, slot: 0 };
  expect(canBreakGround(w, c, t)).toBe(true);
  for (let i = 0; i < w.map.ground.length; i++) { const z = (Math.floor(i / w.map.size) + 0.5) * 4; if (z > t.z + 40 && z < t.z + 46) w.map.ground[i] = 4; }
  expect(canBreakGround(w, c, t)).toBe(false);

  const far = new Siege(), m = far.dig();
  far.until(600, () => m.state === 'digging');
  const tn = far.world.tunnels[0], sight = far.world.players[1].sight;
  sight.fill(0);
  expect(knowsTunnel(far.world, 0, tn)).toBe(true);
  expect(knowsTunnel(far.world, 1, tn)).toBe(false);
  tn.spotted = true;
  expect(knowsTunnel(far.world, 1, tn)).toBe(true);
});

test('better shafts and better ears both count', () => {
  const time = (...ideas: ('deep-shafts' | 'listening-wells')[]): { quiet: number; left: number } => {
    const b = new Siege();
    b.world.players[0].ideas = ideas.filter(i => i === 'deep-shafts'); b.world.players[1].ideas = ideas.filter(i => i === 'listening-wells');
    b.dig(); b.until(600, () => b.world.tunnels.length > 0);
    return { quiet: b.until(2000, () => b.world.tunnels[0].spotted), left: secondsToRoom(b.world, b.world.tunnels[0]) };
  };
  const usual = time(), fast = time('deep-shafts'), keen = time('listening-wells');
  expect(fast.left).toBeLessThan(usual.left * 0.8);
  expect(keen.left).toBeGreaterThan(usual.left * 1.4);
});

test('a save made in the middle of a fight below plays on the same', () => {
  const b = new Siege(), t = b.theirs, c = b.dig();
  b.until(600, () => c.state === 'digging');
  b.world.tunnels[0].spotted = true;
  const d = b.put(1, 'miners', t.x + 40, t.z + 20);
  b.run(1, { type: 'counter-dig', player: 1, companyIds: [d.id], tunnelId: b.world.tunnels[0].id });
  b.until(2000, () => b.told('tunnel-met').length > 0);
  b.run(10);
  expect(b.world.tunnels).toHaveLength(2);
  const again = loadWorld(saveWorld(b.world)), x = makeContext(), y = makeContext();
  for (let i = 0; i < 300; i++) { step(b.world, [], x); step(again, [], y); }
  expect(b.world.tunnels).toHaveLength(0);
  expect(hashWorld(again)).toBe(hashWorld(b.world));
});

/** Lets a computer think for one player. */
function thinks(b: Siege, player: number, level: Difficulty, most: number, done: () => boolean): void {
  const bot = createBot(player, level);
  for (let i = 0; i < most && !done(); i++) b.run(1, ...bot.think(b.world, b.ctx).map(body => ({ ...body, player }) as Command));
}

test('a fair computer calls up miners when it hears digging, and an easy one does not', () => {
  for (const [level, meets] of [['fair', 1], ['easy', 0]] as const) {
    const b = new Siege(), c = b.dig();
    // Guards at the mouth, so that nobody can simply chase the miners away.
    for (let i = 0; i < 5; i++) b.put(0, 'spears', c.x - 8 + i * 6, c.z + 10);
    thinks(b, 1, level, 3000, () => b.told('tunnel-met').length > 0 || b.told('gift-lost').length > 0);
    expect(b.told('tunnel-met'), level).toHaveLength(meets);
  }
});

test('a computer sends its miners below once its army stands before a town', () => {
  const b = new Siege(), t = b.theirs, m = b.put(0, 'miners', b.town.x + 40, b.town.z);
  thinks(b, 0, 'fair', 100, () => false);
  expect(m.order.type, 'without an army they stay at home').toBe('guard');
  t.people = 200;
  for (let i = 0; i < 3; i++) b.put(0, 'spears', t.x - 100, t.z + 60 + i * 8);
  thinks(b, 0, 'fair', 100, () => m.order.type === 'dig');
  expect(m.order).toMatchObject({ type: 'dig', townId: t.id });
});

test('a patrol near the mouth gives the alarm early, and only once', () => {
  const b = new Siege(), c = b.dig();
  b.until(600, () => c.state === 'digging');
  b.run(20);
  expect(knowsTunnel(b.world, 1, b.world.tunnels[0]), 'seen from the walls it is only a company').toBe(false);
  b.put(1, 'archers', c.x + 34, c.z);
  b.run(2);
  expect(knowsTunnel(b.world, 1, b.world.tunnels[0])).toBe(true);
  b.run(300);
  expect(b.told('tunnel-spotted')).toHaveLength(1);
});

test('miners who are still being called up take the order and keep it', () => {
  const b = new Siege(), c = b.dig();
  b.until(600, () => c.state === 'digging');
  b.world.tunnels[0].spotted = true;
  b.run(1, { type: 'muster', player: 1, townId: b.theirs.id, kind: 'miners', standing: false });
  const d = b.world.companies.find(k => k.owner === 1)!;
  b.run(1, { type: 'counter-dig', player: 1, companyIds: [d.id], tunnelId: b.world.tunnels[0].id });
  expect(d.state).toBe('mustering');
  b.until(900, () => d.state === 'digging');
  expect(d.state).toBe('digging');
});

test('defenders are told when their miners are beaten back', () => {
  const b = new Siege(), t = b.theirs, c = b.dig();
  b.until(600, () => c.state === 'digging');
  b.world.tunnels[0].spotted = true;
  const d = b.put(1, 'miners', t.x + 40, t.z + 20);
  d.men = 2;
  b.run(1, { type: 'counter-dig', player: 1, companyIds: [d.id], tunnelId: b.world.tunnels[0].id });
  b.until(2000, () => b.told('counter-lost').length > 0);
  expect(b.told('counter-lost')).toEqual([expect.objectContaining({ owner: 1, townId: t.id })]);
  expect(b.told('tunnel-lost')).toHaveLength(0);
});

test('digging can wait behind a march', () => {
  const b = new Siege(), t = b.theirs, m = b.put(0, 'miners', t.x - 100, t.z + 70);
  b.run(1, { type: 'move', player: 0, companyIds: [m.id], x: t.x - 80, z: t.z + 70, fx: 1, fz: 0, queue: false });
  b.run(1, { type: 'dig', player: 0, companyIds: [m.id], townId: t.id, layer: 0, slot: 1, queue: true });
  expect(m.order.type).toBe('move');
  b.until(900, () => m.state === 'digging');
  expect(m.state).toBe('digging');
});
