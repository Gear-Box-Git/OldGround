/** The front door of the simulation. Code outside src/sim imports from here, or from data, types and geometry. */
import type { Command, SimEvent } from './commands.ts';
import { makeRng } from './core/rng.ts';
import { BALANCE } from './data/balance.ts';
import { BUILDINGS } from './data/buildings.ts';
import { PEOPLES } from './data/peoples.ts';
import { unitAt } from './data/units.ts';
import { shapeHomes } from './mapgen/homes.ts';
import { generateLand } from './mapgen/index.ts';
import { berthFor, addCompany, addRoad, addScouts, addTown, addWorksites, fullWalls } from './spawn.ts';
import { assignWorkers } from './systems/economy.ts';
import { quaysOf, plotNear, waysOf } from './water.ts';
import { handlerFor, SYSTEMS } from './systems/index.ts';
import { makeContext, NOT_YET, type SimContext } from './systems/system.ts';
import { heightAt, shapeMound, stepsOf } from './geometry.ts';
import { validateCommand } from './validate.ts';
import { RARES, type LandPlan, type MapState, type MatchConfig, type RoadSetup, type Ruin, type Town, type TownSetup, type World } from './types.ts';

export const WORLD_VERSION = 5;

/** The land of a match before anyone lives there: what `createWorld` starts from, and what the setup shows. */
export function landFor(config: MatchConfig, takeId: () => number): { map: MapState; ruins: Ruin[] } {
  // A campaign brings its own ruins. Oil is of no use before engines, nor amber with only one rival. Those who buy gifts out of ruins need some.
  if (config.land) return lastingLand(config, config.land, takeId);
  const { map, ruins } = generateLand(config.map, config.players.length, config.seed, takeId, {
    finds: config.scouts, ruins: config.ruins ? 0 : config.peoples && config.players.some(p => PEOPLES[p.people].buysGifts) ? 2 : undefined,
    rares: RARES.filter(r => (r === 'oil' ? config.maxAge >= 4 : r !== 'amber' || new Set(config.players.map(p => p.team)).size > 2)),
  });
  if (config.peoples) shapeHomes(map, config.players.map(p => p.people), config.seed, ruins, takeId);
  return { map, ruins };
}

/** The land of a campaign. Whatever differs from match to match is left out of making it, or its hills and rivers would move. */
function lastingLand(config: MatchConfig, { seed, places }: LandPlan, takeId: () => number): { map: MapState; ruins: Ruin[] } {
  if (places.length < Math.max(2, config.players.length) || places.length > 8) throw new Error('A land has 2 to 8 places, and one for every player');
  const { map, ruins } = generateLand(config.map, places.length, seed, takeId, { finds: true, ruins: 2, rares: RARES });
  shapeHomes(map, places, seed, ruins, takeId);
  if (!config.scouts) delete map.finds;
  map.starts = config.players.map(({ setup }, i) => ({ x: setup?.capital?.x ?? map.starts[i].x, z: setup?.capital?.z ?? map.starts[i].z }));
  return { map, ruins: config.ruins ? [] : ruins };
}

export function createWorld(config: MatchConfig): World {
  const n = config.players.length;
  if (n < 1 || n > 8) throw new Error('A match has 1 to 8 players');
  const world: World = {
    version: WORLD_VERSION, config: structuredClone(config), tick: 0, nextId: 1, rng: makeRng(config.seed),
    map: undefined as never, land: new Uint8Array(0), players: [], towns: [], ruins: [], lookouts: [], depots: [],
    landmarks: [], roads: [], carts: [], companies: [], tunnels: [], pathQueue: [], pacts: [], offers: [], clocks: [], outcome: null,
  };
  Object.assign(world, landFor(config, () => world.nextId++));
  const cells = world.map.size * world.map.size;
  world.land = new Uint8Array(cells);
  world.players = config.players.map(({ setup, ...p }, id) => ({
    ...p, id, alive: !p.role, goods: { ...BALANCE.start.goods, ...setup?.goods }, rares: [...setup?.rares ?? []], ideas: [...setup?.ideas ?? []], pendingIdeas: [], plans: [],
    sight: new Uint8Array(cells), known: [],
  }));
  for (const r of config.ruins ?? []) {
    const baseHeight = r.baseHeight ?? Math.max(world.map.waterLevel + 2, heightAt(world.map, r.x, r.z));
    shapeMound(world.map, r.x, r.z, baseHeight, r.layers.length);
    world.ruins.push({ id: world.nextId++, name: r.name, was: r.was ?? null, x: r.x, z: r.z, baseHeight, layers: structuredClone(r.layers) });
  }
  for (const { a, b, kind } of config.pacts ?? []) world.pacts.push({ a, b, kind, since: 0, brokenBy: null });
  const ctx = makeContext();
  /** The capital of a nation, then the other towns that it brings. */
  const raise = (i: number): Town[] => {
    if (config.players[i].role === 'away') return [];
    const s = world.map.starts[i], setup = config.players[i].setup, capital = standing(world, i, { ...setup?.capital, x: s.x, z: s.z }, true);
    if (capital.wagons) capital.seat = i;
    return [capital, ...(setup?.towns ?? []).map(t => standing(world, i, t, false))];
  };
  // On a land with a past, or where whole nations stand already, every town is there before any army or road, so that none ends up in the way of another.
  const settled = config.land || config.players.some(({ setup: s }) => s?.towns?.length || s?.capital?.x !== undefined) ? config.players.map((_, i) => raise(i)) : [];
  // The first ones laid out their fields before the last ones stood.
  if (settled.length) { for (const t of world.towns) t.worksites = []; for (const t of world.towns) addWorksites(world, t); }
  config.players.forEach(({ setup }, i) => {
    const c = setup?.capital, towns = settled[i] ?? raise(i), town = towns[0];
    if (!town) return;
    if (!c?.plots) for (const kind of waysOf(world, town)?.starts ?? []) {
      const quay = quaysOf(world.map, town)[0];
      if (kind !== 'dock' || quay) town.plots[plotNear(town, quay ?? town)] = { kind, progress: 1, health: BUILDINGS[kind].health };
    }
    for (const t of towns) assignWorkers(t);
    for (const r of setup?.roads ?? towns.slice(1).map((_, n): RoadSetup => ({ a: n + 1, b: 0, way: 'road', lanes: 1 }))) {
      const a = towns[r.a], b = towns[r.b], road = a && b && a !== b ? addRoad(world, ctx, a, b, r.way) : null;
      if (road) { road.lanes = r.lanes; road.laneFreeAt = Array<number>(r.lanes).fill(0); }
    }
    for (const v of setup?.companies ?? []) {
      const from = towns[v.home ?? 0] ?? town, home = unitAt(v.kind, v.gear ?? from.age).moves === 'water' ? [from, ...towns].find(t => berthFor(world, t)) : from;
      if (!home) continue;
      const company = Object.assign(addCompany(world, ctx, home, v.kind, v.standing ?? false, v.rank), { name: v.name, record: { ...v.record } });
      if (v.gear !== undefined && v.gear !== home.age) { const { men, frontage } = unitAt(v.kind, v.gear); Object.assign(company, { gear: v.gear, men, maxMen: men, frontage }); }
    }
    if (config.scouts && !world.players[i].role) addScouts(world, ctx, town);
  });
  if (config.mapped) for (const p of world.players) { p.known = world.towns.map(t => t.id); p.sight.fill(1); }
  return world;
}

/** Puts a town where it is said to stand, as it was left. What is not said is as in any new town. */
function standing(world: World, owner: number, t: Partial<TownSetup> & { x: number; z: number }, capital: boolean): Town {
  const town = addTown(world, owner, t.x, t.z, capital, t.people ?? BALANCE.start.people, t.folk, undefined, t);
  if (t.name) town.name = t.name;
  if (t.layers) { town.layers = structuredClone(t.layers); shapeMound(world.map, town.x, town.z, town.baseHeight, stepsOf(town)); }
  if (t.age) { town.age = t.age; town.walls = fullWalls(t.age); }
  if (t.free) town.free = true;
  // On another shore there may be room for fewer rafts.
  t.plots?.forEach((b, i) => {
    if (!b || i >= town.plots.length) return;
    const { kind, progress } = typeof b === 'string' ? { kind: b, progress: 1 } : b;
    town.plots[i] = { kind, progress, health: BUILDINGS[kind].health };
  });
  return town;
}

/** Why a command cannot run now, or null when it can. Safe to call at any time. */
export function checkCommand(world: World, raw: Command, ctx: SimContext): string | null {
  const cmd = validateCommand(raw);
  if (!cmd) return 'That order makes no sense';
  if (world.outcome) return 'The match is over';
  const player = world.players[cmd.player];
  if (!player || !player.alive) return 'You are out of this match';
  const h = handlerFor(cmd.type);
  return h ? h.check(world, cmd as never, ctx) : NOT_YET;
}

/** Moves the world on by one tick. Returns what happened, for the screen and the speakers. */
export function step(world: World, commands: readonly Command[], ctx: SimContext): SimEvent[] {
  const parts = stepParts(world, commands, ctx);
  for (;;) { const p = parts.next(); if (p.done) return p.value; }
}

/**
 * The same tick, one rule at a time, so that the screen can draw in between. Until
 * it is done the world is between two ticks: it may be looked at and asked about,
 * but not saved, hashed or changed.
 */
export function* stepParts(world: World, commands: readonly Command[], ctx: SimContext): Generator<void, SimEvent[], void> {
  ctx.events = [];
  world.tick++;
  for (const raw of commands) {
    const cmd = validateCommand(raw);
    if (!cmd) continue;
    const reason = checkCommand(world, cmd, ctx);
    if (reason) ctx.events.push({ type: 'rejected', player: cmd.player, command: cmd.type, reason });
    else handlerFor(cmd.type)!.run(world, cmd as never, ctx);
  }
  if (!world.outcome) for (const s of SYSTEMS) if (s.run) { const rest = s.run(world, ctx); if (rest) yield* rest; yield; }
  return ctx.events;
}

export { makeContext, NOT_YET, type SimContext };
export { validateCommand } from './validate.ts';
export { hashWorld, loadWorld, saveWorld } from './core/state.ts';
export type { Command, CommandBody, CommandType, SimEvent } from './commands.ts';
export type * from './types.ts';
