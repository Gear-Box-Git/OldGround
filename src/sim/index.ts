/** The front door of the simulation. Code outside src/sim imports from here, or from data, types and geometry. */
import type { Command, SimEvent } from './commands.ts';
import { makeRng } from './core/rng.ts';
import { BALANCE } from './data/balance.ts';
import { BUILDINGS } from './data/buildings.ts';
import { HOMES } from './mapgen/homes.ts';
import { generateMap } from './mapgen/index.ts';
import { addCompany, addScouts, addTown, fullWalls } from './spawn.ts';
import { assignWorkers } from './systems/economy.ts';
import { quaysOf, plotNear, waysOf } from './water.ts';
import { handlerFor, SYSTEMS } from './systems/index.ts';
import { makeContext, NOT_YET, type SimContext } from './systems/system.ts';
import { shapeMound, stepsOf } from './geometry.ts';
import { validateCommand } from './validate.ts';
import type { MatchConfig, World } from './types.ts';

export const WORLD_VERSION = 4;

export function createWorld(config: MatchConfig): World {
  const n = config.players.length;
  if (n < 1 || n > 8) throw new Error('A match has 1 to 8 players');
  const world: World = {
    version: WORLD_VERSION, config: structuredClone(config), tick: 0, nextId: 1, rng: makeRng(config.seed),
    map: undefined as never, land: new Uint8Array(0), players: [], towns: [], ruins: [], lookouts: [], depots: [],
    landmarks: [], roads: [], carts: [], companies: [], tunnels: [], pathQueue: [], pacts: [], offers: [], clocks: [], outcome: null,
  };
  world.map = generateMap(config.map, n, config.seed, () => world.nextId++, config.scouts);
  if (config.peoples) config.players.forEach((p, i) => HOMES[p.people]?.(world.map, world.map.starts[i], config.seed, () => world.nextId++));
  const cells = world.map.size * world.map.size;
  world.land = new Uint8Array(cells);
  world.players = config.players.map(({ setup, ...p }, id) => ({
    ...p, id, alive: true, goods: { ...BALANCE.start.goods, ...setup?.goods }, rares: [...setup?.rares ?? []], ideas: [...setup?.ideas ?? []], pendingIdeas: [], plans: [],
    sight: new Uint8Array(cells), known: [],
  }));
  for (const r of config.ruins ?? []) {
    const baseHeight = 9;
    shapeMound(world.map, r.x, r.z, baseHeight, r.layers.length);
    world.ruins.push({ id: world.nextId++, name: r.name, was: null, x: r.x, z: r.z, baseHeight, layers: structuredClone(r.layers) });
  }
  const ctx = makeContext();
  world.players.forEach((p, i) => {
    const s = world.map.starts[i], setup = config.players[i].setup, c = setup?.capital;
    const town = addTown(world, p.id, s.x, s.z, true, c?.people ?? BALANCE.start.people);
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
  ctx.events = [];
  world.tick++;
  for (const raw of commands) {
    const cmd = validateCommand(raw);
    if (!cmd) continue;
    const reason = checkCommand(world, cmd, ctx);
    if (reason) ctx.events.push({ type: 'rejected', player: cmd.player, command: cmd.type, reason });
    else handlerFor(cmd.type)!.run(world, cmd as never, ctx);
  }
  if (!world.outcome) for (const s of SYSTEMS) s.run?.(world, ctx);
  return ctx.events;
}

export { makeContext, NOT_YET, type SimContext };
export { validateCommand } from './validate.ts';
export { hashWorld, loadWorld, saveWorld } from './core/state.ts';
export type { Command, CommandBody, CommandType, SimEvent } from './commands.ts';
export type * from './types.ts';
