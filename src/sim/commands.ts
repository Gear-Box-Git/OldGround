/**
 * Everything a player can do. People, computer opponents, replays and the
 * network all go through these commands, and nothing else changes the world.
 */
import type { Age, BuildingKind, EntityId, Good, PlayerId, Priority, Work, World } from './types.ts';
import type { SimContext } from './systems/system.ts';

export type CommandBody =
  /** Building, calling up, lanes, roads and new towns: started at once, or not at all. */
  | Work
  /** The same, started as soon as it can be. It costs nothing until then. With `now` it starts at once if possible, ahead of the list, and only goes on the list if not. */
  | { type: 'plan'; work: Work; now: boolean }
  | { type: 'unplan'; planId: EntityId }
  /** Moves a plan to the top of the list. */
  | { type: 'plan-first'; planId: EntityId }
  // towns
  | { type: 'clear-plot'; townId: EntityId; plot: number }
  | { type: 'set-priority'; townId: EntityId; priority: Priority }
  | { type: 'turn'; townId: EntityId; bury: number[] }
  | { type: 'settle-ruin'; fromId: EntityId; ruinId: EntityId }
  | { type: 'capture-choice'; townId: EntityId; choice: 'keep' | 'strip' | 'free' }
  | { type: 'ring-bell'; townId: EntityId }
  | { type: 'repair-walls'; townId: EntityId }
  // land and roads
  | { type: 'build-lookout'; x: number; z: number }
  | { type: 'build-depot'; x: number; z: number }
  | { type: 'build-landmark'; townId: EntityId; kind: string; x: number; z: number }
  // armies
  /** `queue` puts an order behind the ones they have. */
  | { type: 'send-home'; companyIds: EntityId[]; queue: boolean }
  | { type: 'move'; companyIds: EntityId[]; x: number; z: number; fx: number; fz: number; queue: boolean }
  | { type: 'attack'; companyIds: EntityId[]; targetId: EntityId; queue: boolean }
  | { type: 'guard'; companyIds: EntityId[]; targetId: EntityId; queue: boolean }
  /** Takes back the last order that still waits. */
  | { type: 'drop-order'; companyIds: EntityId[] }
  | { type: 'charge'; companyIds: EntityId[] }
  | { type: 'halt'; companyIds: EntityId[] }
  | { type: 'set-frontage'; companyIds: EntityId[]; frontage: number }
  | { type: 'dig'; companyIds: EntityId[]; townId: EntityId; layer: number; slot: number }
  | { type: 'counter-dig'; companyIds: EntityId[]; tunnelId: EntityId }
  // study
  | { type: 'study'; townId: EntityId; layer: number; slot: number }
  | { type: 'choose-idea'; townId: EntityId; idea: string }
  // rivals
  | { type: 'offer-pact'; to: PlayerId; kind: 'trade' | 'sight' | 'ally' }
  | { type: 'answer-pact'; from: PlayerId; kind: 'trade' | 'sight' | 'ally'; accept: boolean }
  | { type: 'break-pact'; to: PlayerId }
  /** The host gives a player who left to a computer, or back when they return. */
  | { type: 'set-controller'; controller: 'human' | 'computer' }
  | { type: 'resign' };

export type CommandType = CommandBody['type'];
export type Command = CommandBody & { player: PlayerId };
export type CommandOf<T extends CommandType> = Extract<CommandBody, { type: T }> & { player: PlayerId };

/**
 * `check` says why a command cannot run now, in words a player can read, or null
 * when it can. It must not change the world: the interface calls it to grey out
 * buttons. `run` is called only after `check` returned null in the same tick.
 */
export interface Handler<T extends CommandType> {
  check(world: World, cmd: CommandOf<T>, ctx: SimContext): string | null;
  run(world: World, cmd: CommandOf<T>, ctx: SimContext): void;
}
export type Handlers = { [T in CommandType]?: Handler<T> };

/** Things the simulation tells the screen and the speakers. Never read back by the simulation. */
export type SimEvent =
  | { type: 'rejected'; player: PlayerId; command: CommandType; reason: string }
  | { type: 'built'; townId: EntityId; plot: number; kind: BuildingKind }
  | { type: 'town-founded'; townId: EntityId }
  | { type: 'turning-started'; townId: EntityId; to: Age }
  | { type: 'turning-finished'; townId: EntityId; to: Age }
  | { type: 'terrain-changed'; x: number; z: number; radius: number }
  | { type: 'land-changed' }
  | { type: 'goods-arrived'; townId: EntityId; amount: number }
  | { type: 'road-full'; roadId: EntityId }
  | { type: 'lane-finished'; roadId: EntityId }
  | { type: 'cart-lost'; cartId: EntityId; owner: PlayerId; by: PlayerId; x: number; z: number }
  | { type: 'depot-built'; depotId: EntityId; owner: PlayerId }
  | { type: 'depot-lost'; depotId: EntityId; owner: PlayerId; by: PlayerId; x: number; z: number }
  | { type: 'mustered'; companyId: EntityId }
  | { type: 'volley'; companyId: EntityId; targetId: EntityId }
  | { type: 'clash'; aId: EntityId; bId: EntityId; x: number; z: number }
  | { type: 'broke'; companyId: EntityId; owner: PlayerId; x: number; z: number }
  | { type: 'destroyed'; companyId: EntityId; owner: PlayerId; x: number; z: number }
  | { type: 'hungry'; companyId: EntityId; owner: PlayerId }
  | { type: 'wall-hit'; townId: EntityId; section: number; health: number }
  /** A wall section has just fallen. */
  | { type: 'breach'; townId: EntityId; section: number }
  /** Townspeople throw stones from the wall at a company below. */
  | { type: 'stones'; townId: EntityId; targetId: EntityId }
  /** A company has earned a higher rank. */
  | { type: 'ranked'; companyId: EntityId; rank: number }
  /** What the captor decided. After 'strip' the town is gone and `ruinId` is the mound it left. */
  | { type: 'capture-decided'; townId: EntityId; by: PlayerId; choice: 'keep' | 'strip' | 'free'; ruinId: EntityId | null }
  | { type: 'tunnel-spotted'; tunnelId: EntityId; townId: EntityId }
  | { type: 'gift-lost'; townId: EntityId; layer: number; slot: number }
  | { type: 'town-captured'; townId: EntityId; from: PlayerId; by: PlayerId }
  | { type: 'study-finished'; townId: EntityId; player: PlayerId }
  | { type: 'landmark-finished'; landmarkId: EntityId }
  | { type: 'pact'; a: PlayerId; b: PlayerId; kind: 'trade' | 'sight' | 'ally'; made: boolean }
  | { type: 'player-out'; player: PlayerId }
  | { type: 'pact-offered'; from: PlayerId; to: PlayerId; kind: 'trade' | 'sight' | 'ally' }
  /** A ringed town has just been cut off: nothing gets in, and its people begin to starve. */
  | { type: 'cut-off'; townId: EntityId }
  /** Someone has claimed a find. */
  | { type: 'found'; findId: EntityId; by: PlayerId; kind: 'family' | Good; amount: number; x: number; z: number }
  | { type: 'storming'; townId: EntityId; by: PlayerId }
  | { type: 'match-over'; team: number | null };
