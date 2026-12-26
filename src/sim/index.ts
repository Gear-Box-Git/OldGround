/** The front door of the simulation. Code outside src/sim imports from here, or from data, types and geometry. */
import type { Command, SimEvent } from './commands.ts';
import { makeRng } from './core/rng.ts';
import { BALANCE } from './data/balance.ts';
import { generateMap } from './mapgen/index.ts';
import { addTown } from './spawn.ts';
import { assignWorkers } from './systems/economy.ts';
import { handlerFor, SYSTEMS } from './systems/index.ts';
import { makeContext, type SimContext } from './systems/system.ts';
import type { MatchConfig, World } from './types.ts';

export const WORLD_VERSION = 1;

export function createWorld(config: MatchConfig): World {
  const n = config.players.length;
  if (n < 1 || n > 8) throw new Error('A match has 1 to 8 players');
  const world: World = {
    version: WORLD_VERSION, config: structuredClone(config), tick: 0, nextId: 1, rng: makeRng(config.seed),
    map: undefined as never, land: new Uint8Array(0), players: [], towns: [], ruins: [], lookouts: [], depots: [],
    landmarks: [], roads: [], carts: [], companies: [], tunnels: [], pacts: [], outcome: null,
  };
  world.map = generateMap(config.map, n, config.seed, () => world.nextId++);
  const cells = world.map.size * world.map.size;
  world.land = new Uint8Array(cells);
  world.players = config.players.map((p, id) => ({
    ...p, id, alive: true, goods: { ...BALANCE.start.goods }, rares: [], ideas: [], pendingIdeas: [],
    sight: new Uint8Array(cells), deepRootsSince: -1,
  }));
  world.players.forEach((p, i) => { const s = world.map.starts[i]; assignWorkers(addTown(world, p.id, s.x, s.z, true, BALANCE.start.people)); });
  return world;
}

/** Why a command cannot run now, or null when it can. Safe to call at any time. */
export function checkCommand(world: World, cmd: Command, ctx: SimContext): string | null {
  if (world.outcome) return 'The match is over';
  const player = world.players[cmd.player];
  if (!player || !player.alive) return 'You are out of this match';
  const h = handlerFor(cmd.type);
  return h ? h.check(world, cmd as never, ctx) : 'Not in this version yet';
}

/** Moves the world on by one tick. Returns what happened, for the screen and the speakers. */
export function step(world: World, commands: readonly Command[], ctx: SimContext): SimEvent[] {
  ctx.events = [];
  world.tick++;
  for (const cmd of commands) {
    const reason = checkCommand(world, cmd, ctx);
    if (reason) ctx.events.push({ type: 'rejected', player: cmd.player, command: cmd.type, reason });
    else handlerFor(cmd.type)!.run(world, cmd as never, ctx);
  }
  if (!world.outcome) for (const s of SYSTEMS) s.run?.(world, ctx);
  return ctx.events;
}

export { makeContext, type SimContext };
export { hashWorld, loadWorld, saveWorld } from './core/state.ts';
export type { Command, CommandBody, CommandType, SimEvent } from './commands.ts';
export type * from './types.ts';
