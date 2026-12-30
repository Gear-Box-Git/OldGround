import { describe, expect, it } from 'vitest';
import { burialPlan, characterOf, CHARACTERS } from '../src/ai/characters.ts';
import { createBot, lieOfTheLand } from '../src/ai/index.ts';
import type { Difficulty } from '../src/ai/levels.ts';
import { Match, quickMatch } from '../src/app/match.ts';
import { Bench } from './helpers.ts';
import { emptySeat, seatOf, viewShare } from '../src/sim/systems/victory.ts';
import { AGES } from '../src/sim/data/ages.ts';
import { addCompany, addTown } from '../src/sim/spawn.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step, type Command, type CommandBody, type SimEvent, type World } from '../src/sim/index.ts';
import { cellOf, moundFoot, TOWN_SPACING, WALL_SECTIONS } from '../src/sim/geometry.ts';
import { seesTown } from '../src/sim/view.ts';
import { GIFT_KINDS, type Ruin, type Town } from '../src/sim/types.ts';

function versus(seed: number, levels: [Difficulty, Difficulty], world?: World): Match {
  const config = quickMatch(seed);
  config.players.forEach((p, i) => { p.controller = 'computer'; p.difficulty = levels[i]; });
  return new Match(config, { world });
}
function run(match: Match, minutes: number, each?: (events: SimEvent[]) => void): Match {
  const end = match.world.tick + minutes * 600;
  while (match.world.tick < end && !match.world.outcome) { const e = match.tick()!; each?.(e); }
  return match;
}

describe('computer opponents', () => {
  it('remember nothing, so a loaded save plays on the same', () => {
    const a = run(versus(5, ['fierce', 'hard']), 12);
    // Nothing may be on its way when the save is made.
    while ((a.turns as unknown as { pending: unknown[] }).pending.length) a.tick();
    const b = versus(5, ['fierce', 'hard'], loadWorld(saveWorld(a.world)));
    run(a, 3); run(b, 3);
    expect(hashWorld(b.world)).toBe(hashWorld(a.world));
  }, 60_000);

  it('carry nothing over from one thought to the next', () => {
    const match = versus(22, ['hard', 'fierce']), bots = (match as unknown as { bots: Map<number, ReturnType<typeof createBot>> }).bots;
    let count = 0;
    // The first tick makes the bots.
    run(match, 1);
    for (const bot of bots.values()) {
      const thoughts = bot.thoughts.bind(bot), level = match.world.config.players[bot.player].difficulty;
      bot.thoughts = function* (world, ctx) {
        const orders = yield* thoughts(world, ctx);
        if (orders.length) { count++; expect(createBot(bot.player, level).think(world, ctx)).toEqual(orders); }
        return orders;
      };
    }
    run(match, 18);
    expect(count).toBeGreaterThan(200);
  }, 60_000);

  it('never repeat an order that cannot be carried out', () => {
    // On this map the straight line in front of one town ends at a cliff, where an army once stood still for minutes.
    let refused = 0;
    run(versus(103, ['fierce', 'hard']), 18, events => { for (const e of events) if (e.type === 'rejected' && e.reason === 'There is no way there') refused++; });
    expect(refused).toBeLessThan(5);
  }, 60_000);

  it('bury for a plan, and not all the same one', () => {
    const count = Object.fromEntries(GIFT_KINDS.map(k => [k, 0])), names = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const { world } = new Match(quickMatch(seed)), who = characterOf(world, 1), plan = burialPlan(world, world.towns[1], who);
      names.add(who.name);
      expect(plan).toHaveLength(3);
      expect(burialPlan(world, world.towns[1], who)).toEqual(plan);
      for (const k of new Set(plan)) count[k]++;
    }
    expect(names.size).toBe(CHARACTERS.length);
    for (const k of GIFT_KINDS) { expect(count[k]).toBeGreaterThan(50); expect(count[k]).toBeLessThan(130); }
  }, 60_000);

  it('stay small and peaceful on easy', () => {
    const match = versus(7, ['easy', 'easy']), w = match.world, won = [0, 0];
    run(match, 20, events => {
      for (const e of events) if (e.type === 'town-captured') { won[e.by]++; expect(w.tick).toBeGreaterThan(13 * 600); }
      for (const p of w.players) {
        // What it wins from the other in a war comes on top.
        expect(w.towns.filter(t => t.owner === p.id).length - won[p.id]).toBeLessThanOrEqual(2);
        // From minute 13 on it dares to come, with a company more every few minutes.
        expect(w.companies.filter(c => c.owner === p.id && c.state !== 'broken').length).toBeLessThanOrEqual(w.tick < 13 * 600 ? 3 : 5);
      }
      if (w.tick < 12 * 600) expect(w.companies.some(c => c.order.type === 'attack' && w.towns.some(t => t.id === (c.order as { targetId: number }).targetId))).toBe(false);
    });
  }, 60_000);

  it('raid, bring rams and take towns on fierce', () => {
    let lost = 0, breaches = 0, taken = 0;
    for (const seed of [107, 115, 117]) run(versus(seed, ['fierce', 'hard']), 28, events => {
      for (const e of events) { if (e.type === 'cart-lost' && e.by === 0) lost++; if (e.type === 'breach') breaches++; if (e.type === 'town-captured' && e.by === 0) taken++; }
    });
    expect(lost).toBeGreaterThan(0);
    expect(breaches).toBeGreaterThan(0);
    expect(taken).toBeGreaterThan(0);
  }, 90_000);

  it('in a long match begin a Turning although a raider hangs about, but not with an army at the gate', () => {
    const turns = (raiders: number): boolean => {
      const { world, ctx } = versus(3, ['hard', 'hard']), t = world.towns[1], foe = world.towns[0];
      world.config.maxAge = 6;
      Object.assign(world.players[1].goods, { grain: 900, timber: 900, clay: 900, metal: 900 });
      Object.assign(t, { age: 1, people: 38, walls: Array(WALL_SECTIONS).fill(AGES[1].wall) });
      GIFT_KINDS.forEach((kind, i) => { t.plots[i] = { kind, progress: 1, health: 300 }; });
      for (let i = 0; i < raiders; i++) { const c = addCompany(world, ctx, foe, 'riders', false, 0); Object.assign(c, { state: 'idle', x: t.x + 90, z: t.z + i * 9 }); }
      for (let i = 0; i < 20; i++) step(world, [], ctx);
      const bot = createBot(1, 'hard');
      for (let i = 0; i < 40; i++) { world.tick++; if (bot.think(world, ctx).some(c => c.type === 'turn')) return true; }
      return false;
    };
    expect(turns(0)).toBe(true);
    expect(turns(1)).toBe(true);
    expect(turns(6)).toBe(false);
  });

  it('never go into a long war with riders alone', () => {
    const match = versus(5, ['hard', 'hard']), w = match.world;
    w.config.maxAge = 6;
    run(match, 30, () => {
      if (w.tick % 600) return;
      for (const p of w.players) {
        const army = w.companies.filter(c => c.owner === p.id && !c.scouts && c.kind !== 'miners' && c.kind !== 'siege');
        // Losses can leave a few riders over, but nobody builds an army of them.
        if (army.length > 8) expect(army.filter(c => c.kind === 'riders').length / army.length).toBeLessThan(0.75);
      }
    });
  }, 60_000);

  it('are never in a hurry on the lower levels', () => {
    for (let seed = 0; seed < 40; seed++) {
      const w = versus(seed, ['easy', 'calm']).world;
      expect(['the Hammer', 'the Wolf']).not.toContain(characterOf(w, 0).name); expect(characterOf(w, 1).name).not.toBe('the Hammer');
    }
  });

  /** Everything that a fair computer in seat 1 orders within half a minute, with a rival who counts down in seat 0. */
  function answers(change: (w: World, ctx: ReturnType<typeof makeContext>) => void): CommandBody[] {
    const { world, ctx } = versus(3, ['fair', 'fair']), seat = world.towns[0], home = world.towns[1];
    world.config.maxAge = 6; world.tick = 45 * 600;
    // Six Turnings with every gift whole.
    Object.assign(seat, { age: 6, walls: Array(WALL_SECTIONS).fill(AGES[6].wall), layers: [0, 1, 2, 3, 4, 5].map(age => ({ age, buried: ['kiln', 'granary', 'well'].map(kind => ({ kind, broken: false, studied: false })) })) });
    world.players[1].known.push(seat.id);
    for (let i = 0; i < 6; i++) Object.assign(addCompany(world, ctx, home, i % 2 ? 'archers' : 'spears', false, 0), { state: 'ready' });
    change(world, ctx);
    for (let i = 0; i < 20; i++) step(world, [], ctx);
    const bot = createBot(1, 'fair'), said: CommandBody[] = [];
    for (let i = 0; i < 300; i++) { world.tick++; said.push(...bot.think(world, ctx)); }
    return said;
  }

  it('march on the very town that a countdown stands on, however near another is', () => {
    let near = 0, seat = 0;
    const said = answers(w => {
      const home = w.towns[1], t = structuredClone(w.towns[0]);
      seat = w.towns[0].id; near = w.nextId++;
      Object.assign(t, { id: near, name: 'Near', capital: false, age: 0, layers: [], walls: [], x: home.x + 130, z: home.z, seat: undefined });
      w.towns.push(t); w.players[1].known.push(near);
      w.clocks = [{ how: 'deep-roots', team: 0, townId: seat, since: w.tick - 250 * 10 }];
    });
    const aims = said.flatMap(c => (c.type === 'attack' ? [c.targetId] : []));
    expect(aims).toContain(seat); expect(aims).not.toContain(near);
  });

  it('end a pact with whoever counts down to victory, also when only the two of them are left', () => {
    const said = answers(w => { w.pacts.push({ a: 0, b: 1, kind: 'trade', since: w.tick - 10, brokenBy: null }); });
    expect(said).toContainEqual(expect.objectContaining({ type: 'break-pact', to: 0, why: expect.objectContaining({ reason: 'winning' }) }));
  });

  it('come out against guns that batter the town from afar', () => {
    let gun = 0;
    const said = answers((w, ctx) => {
      const home = w.towns[1], g = addCompany(w, ctx, w.towns[0], 'siege', false, 0);
      Object.assign(w.towns[0], { layers: [] }); Object.assign(home, { age: 1, walls: Array(WALL_SECTIONS).fill(AGES[1].wall) });
      Object.assign(g, { state: 'ready', gear: 4, x: home.x + 115, z: home.z, order: { type: 'attack', targetId: home.id } });
      gun = g.id;
    });
    expect(said).toContainEqual(expect.objectContaining({ type: 'attack', targetId: gun }));
  });

  /** Seat 0 has emptied the capital of seat 1, who has another town and a company there, and holds the only countdown. */
  function stripped(): { b: Bench; w: World; other: Town; mound: Ruin } {
    const b = new Bench(3).rich().rich(1), w = b.world, foe = w.towns[1], start = w.map.starts[1];
    const other = addTown(w, 1, start.x, start.z + (start.z > 256 ? -120 : 120), false, 40);
    foe.owner = 0; foe.capital = false; foe.captor = 0; foe.chooseBy = w.tick + 200; other.capital = true;
    b.run(1, { type: 'capture-choice', player: 0, townId: foe.id, choice: 'strip' }); b.run(20);
    return { b, w, other, mound: emptySeat(w, 1)! };
  }
  /** Lets a bot play its seat for so many ticks, or until `done`. */
  function play(b: Bench, seat: number, ticks: number, done: () => boolean = () => false, level: Difficulty = 'hard'): CommandBody[] {
    const bot = createBot(seat, level), said: CommandBody[] = [];
    for (let i = 0; i < ticks && !b.world.outcome && !done(); i++) { const c = bot.think(b.world, b.ctx); said.push(...c); b.run(1, ...c.map(c => ({ ...c, player: seat }) as Command)); }
    return said;
  }

  it('settle the mound of their own emptied capital before the conquest runs out', () => {
    const { b, w, other } = stripped();
    Object.assign(addCompany(w, b.ctx, other, 'spears', false, 0), { state: 'ready', timer: 0 });
    // It has as many towns as it wants. That is no reason to let a countdown run out.
    for (const k of [1, 2, 3]) addTown(w, 1, other.x + (other.x > 256 ? -1 : 1) * k * (TOWN_SPACING + 2), other.z, false, 30);
    Object.assign(w.players[1].goods, { grain: 400, timber: 400, clay: 400, metal: 400 });
    play(b, 1, 1150, () => seatOf(w, 1) !== undefined, 'steady');
    expect(seatOf(w, 1)?.owner).toBe(1); expect(w.outcome).toBeNull();
  });

  it('go for whoever is still about once a capital is stripped', () => {
    const { b, w, mound } = stripped(), prey = addCompany(w, b.ctx, b.town, 'spears', false, 0);
    Object.assign(prey, { owner: 1, state: 'ready', timer: 0, x: mound.x + 30, z: mound.z, nerve: 40 });
    for (let i = 0; i < 4; i++) Object.assign(addCompany(w, b.ctx, b.town, 'spears', false, 0), { state: 'ready', timer: 0, x: mound.x - 10 + i * 5, z: mound.z });
    expect(play(b, 0, 60)).toContainEqual(expect.objectContaining({ type: 'attack', targetId: prey.id }));
  });

  it('come to help when the capital of their partner is besieged, but not for a town that needs no help', () => {
    for (const men of [3, 0]) {
      const c = quickMatch(3); c.players.push({ ...c.players[1], name: 'Partner', team: 0 });
      const b = new Bench(3, c), w = b.world, [ally, foe] = w.towns, mine = w.towns.find(t => t.owner === 2)!;
      // They stand within a march of each other, whatever the map says.
      const at = { x: ally.x + (mine.x - ally.x) * 0.6, z: ally.z + (mine.z - ally.z) * 0.6 };
      const helpers = Array.from({ length: 5 }, (_, i) => Object.assign(addCompany(w, b.ctx, mine, 'spears', false, 0), { state: 'ready', timer: 0, x: at.x + i * 4, z: at.z }));
      for (let i = 0; i < men; i++) Object.assign(addCompany(w, b.ctx, foe, 'spears', false, 0), { state: 'ready', timer: 0, x: ally.x + 40 + i * 5, z: ally.z });
      b.run(10);
      const from = Math.hypot(helpers[2].x - ally.x, helpers[2].z - ally.z);
      const said = play(b, 2, 100), towards = said.some(c => (c.type === 'attack' && w.companies.some(f => f.id === c.targetId && f.owner === 1)) || (c.type === 'move' && c.companyIds.length > 1 && Math.hypot(c.x - ally.x, c.z - ally.z) < Math.min(from, 150)));
      expect(towards).toBe(men > 0);
    }
  });

  it('take the last town of a beaten rival instead of waiting for a countdown', () => {
    const storms = (own: number): boolean => {
      const { world: w, ctx } = versus(3, ['fair', 'fair']), [last, seat] = w.towns, bot = createBot(1, 'fair');
      w.config.maxAge = 6; w.tick = 60 * 600; last.people = 20; last.walls = []; w.players[1].known.push(last.id); w.players[1].sight.fill(2);
      Object.assign(seat, { age: 6, walls: Array(WALL_SECTIONS).fill(AGES[6].wall) });
      w.clocks = [{ how: 'deep-roots', team: 1, townId: seat.id, since: w.tick }];
      for (let i = 0; i < own; i++) Object.assign(addCompany(w, ctx, seat, i % 2 ? 'archers' : 'spears', false, 0), { state: 'ready', timer: 0 });
      const said: CommandBody[] = [];
      for (let i = 0; i < 100; i++) { w.tick++; said.push(...bot.think(w, ctx)); }
      return said.some(c => c.type === 'attack' && c.targetId === last.id);
    };
    expect(storms(8)).toBe(true); expect(storms(1)).toBe(false);
  });

  it('burn lookouts far away once a rival is close to the Long view', () => {
    const goes = (share: number): boolean => {
      const { world: w, ctx } = versus(3, ['fair', 'fair']), [seat, home] = w.towns, bot = createBot(1, 'fair');
      w.config.maxAge = 6; w.tick = 45 * 600; seat.age = 6;
      for (let i = 0; i < 3; i++) Object.assign(addCompany(w, ctx, home, 'spears', false, 0), { state: 'ready', timer: 0 });
      const at = { x: Math.round(seat.x + (home.x > seat.x ? 90 : -90)), z: Math.round(seat.z) };
      w.lookouts.push({ id: w.nextId++, owner: 0, ...at, progress: 1, health: 100 });
      w.players[1].sight.fill(2); w.land.forEach((_, i) => { w.land[i] = i < share * w.land.length ? 1 : 2; });
      const said: CommandBody[] = [];
      for (let i = 0; i < 100; i++) { w.tick++; said.push(...bot.think(w, ctx)); }
      return said.some(c => c.type === 'move' && Math.hypot(c.x - at.x, c.z - at.z) < 3);
    };
    const enough = viewShare(versus(3, ['fair', 'fair']).world);
    expect(goes(enough * 0.6)).toBe(false); expect(goes(enough * 0.95)).toBe(true);
  });

  it('do not think for a player who is out', () => {
    const { world, ctx } = versus(3, ['hard', 'hard']);
    world.players[1].alive = false;
    const bot = createBot(1, 'fierce');
    for (let i = 0; i < 40; i++) { world.tick++; expect(bot.think(world, ctx)).toEqual([]); }
  });
});

it('a town is found when any side of its mound is in sight', () => {
  const m = new Match(quickMatch(1)), w = m.world, t = w.towns.find(t => t.owner === 1)!;
  w.players[0].sight.fill(0);
  expect(seesTown(w, 0, t)).toBe(false);
  w.players[0].sight[cellOf(w.map, t.x + moundFoot(t.layers.length) - 4, t.z)] = 2;
  expect(seesTown(w, 0, t)).toBe(true);
});

it('looks for its ways again when a town, a road or an ally changes', () => {
  // Ways found before are not in a save. One that is kept too long makes a match and its opened save go apart.
  const w = new Match(quickMatch(1)).world, seen = new Set([lieOfTheLand(w, 0)]), t = w.towns[0];
  const changed = (what: string): void => { const now = lieOfTheLand(w, 0); expect(seen.has(now), what).toBe(false); seen.add(now); };
  w.pacts.push({ a: 0, b: 1, kind: 'ally', since: 0, brokenBy: null }); changed('an ally');
  t.x += 0.2; changed('a town on wagons that rolls a little');
  t.walls = [300, 300, 300, 300, 300, 300, 300, 300]; changed('walls');
  t.walls[2] = 0; changed('a breach');
  t.owner = 1; changed('another owner');
});
