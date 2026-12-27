/** The front door of the simulation. Code outside src/sim imports from here, or from data, types and geometry. */
import type { Command, SimEvent } from './commands.ts';
import { makeRng } from './core/rng.ts';
import { BALANCE } from './data/balance.ts';
import { BUILDINGS } from './data/buildings.ts';
import { PEOPLES } from './data/peoples.ts';
import { shapeHomes } from './mapgen/homes.ts';
import { generateLand } from './mapgen/index.ts';
import { addCompany, addScouts, addTown, fullWalls } from './spawn.ts';
import { assignWorkers } from './systems/economy.ts';
import { quaysOf, plotNear, waysOf } from './water.ts';
import { handlerFor, SYSTEMS } from './systems/index.ts';
import { makeContext, NOT_YET, type SimContext } from './systems/system.ts';
import { heightAt, shapeMound, stepsOf } from './geometry.ts';
import { validateCommand } from './validate.ts';
import { RARES, type MapState, type MatchConfig, type Ruin, type World } from './types.ts';

export const WORLD_VERSION = 5;

/** The land of a match before anyone lives there: what `createWorld` starts from, and what the setup shows. */
export function landFor(config: MatchConfig, takeId: () => number): { map: MapState; ruins: Ruin[] } {
  // A campaign brings its own ruins. Oil is of no use before engines, nor amber with only one rival. Those who buy gifts out of ruins need some.
  const { map, ruins } = generateLand(config.map, config.players.length, config.seed, takeId, {
    finds: config.scouts, ruins: config.ruins ? 0 : config.peoples && config.players.some(p => PEOPLES[p.people].buysGifts) ? 2 : undefined,
    rares: RARES.filter(r => (r === 'oil' ? config.maxAge >= 4 : r !== 'amber' || new Set(config.players.map(p => p.team)).size > 2)),
  });
  if (config.peoples) shapeHomes(map, config.players.map(p => p.people), config.seed, ruins, takeId);
  return { map, ruins };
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
    ...p, id, alive: true, goods: { ...BALANCE.start.goods, ...setup?.goods }, rares: [...setup?.rares ?? []], ideas: [...setup?.ideas ?? []], pendingIdeas: [], plans: [],
    sight: new Uint8Array(cells), known: [],
  }));
  for (const r of config.ruins ?? []) {
    const baseHeight = Math.max(world.map.waterLevel + 2, heightAt(world.map, r.x, r.z));
    shapeMound(world.map, r.x, r.z, baseHeight, r.layers.length);
    world.ruins.push({ id: world.nextId++, name: r.name, was: null, x: r.x, z: r.z, baseHeight, layers: structuredClone(r.layers) });
  }
  const ctx = makeContext();
  world.players.forEach((p, i) => {
    const s = world.map.starts[i], setup = config.players[i].setup, c = setup?.capital;
    const town = addTown(world, p.id, s.x, s.z, true, c?.people ?? BALANCE.start.people);
    if (town.wagons) town.seat = p.id;
    if (c?.name) town.name = c.name;
    if (c?.layers) { town.layers = structuredClone(c.layers); shapeMound(world.map, town.x, town.z, town.baseHeight, stepsOf(town)); }
    if (c?.age) { town.age = c.age; town.walls = fullWalls(c.age); }
    for (const kind of waysOf(world, town)?.starts ?? []) {
      const quay = quaysOf(world.map, town)[0];
      if (kind !== 'dock' || quay) town.plots[plotNear(town, quay ?? town)] = { kind, progress: 1, health: BUILDINGS[kind].health };
    }
    assignWorkers(town);
    for (const v of setup?.companies ?? []) Object.assign(addCompany(world, ctx, town, v.kind, v.standing ?? false, v.rank), { name: v.name, record: { ...v.record } });
    if (config.scouts) addScouts(world, ctx, town);
  });
  return world;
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
