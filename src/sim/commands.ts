/**
 * Everything a player can do. People, computer opponents, replays and the
 * network all go through these commands, and nothing else changes the world.
 */
import type { IdeaKind } from './data/ideas.ts';
import type { LandmarkKind } from './data/landmarks.ts';
import type { Age, BuildingKind, GiftKind, Clock, EntityId, Good, PlayerId, Priority, Rare, Why, Work, World } from './types.ts';
import type { SimContext } from './systems/system.ts';

export type CommandBody =
  /** Building, calling up, lanes, rails, roads, new towns, settled ruins, lookouts and landmarks: started at once, or not at all. */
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
  | { type: 'capture-choice'; townId: EntityId; choice: 'keep' | 'strip' | 'free' }
  /** Calls everyone behind the walls, or sends them back to work. */
  | { type: 'ring-bell'; townId: EntityId }
  /** Tamsi: the whole town packs up and moves. */
  | { type: 'move-town'; townId: EntityId; x: number; z: number }
  /** Keth: cuts one more step under the town, so that it stands higher. */
  | { type: 'raise-town'; townId: EntityId }
  | { type: 'repair-walls'; townId: EntityId }
  // land and roads
  | { type: 'build-depot'; x: number; z: number }
  /** Joins the docks of two towns. Goods flow to the second, which is the capital. */
  | { type: 'open-sea-road'; fromId: EntityId; toId: EntityId }
  /** Veyle: buys a buried building out of a ruin and ships it to the capital. */
  | { type: 'buy-gift'; ruinId: EntityId; layer: number; slot: number }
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
  | { type: 'dig'; companyIds: EntityId[]; townId: EntityId; layer: number; slot: number; queue: boolean }
  /** Gives companies at home the gear of their town's age, and fills their ranks from its people. */
  | { type: 'refit'; companyIds: EntityId[] }
  /** Heavy guns shell the mound of an enemy town, and the newest gifts in it are lost one by one. */
  | { type: 'crack'; companyIds: EntityId[]; townId: EntityId; queue: boolean }
  | { type: 'counter-dig'; companyIds: EntityId[]; tunnelId: EntityId }
  // study
  | { type: 'study'; townId: EntityId; layer: number; slot: number }
  | { type: 'choose-idea'; townId: EntityId; idea: IdeaKind }
  // rivals
  /** `why` is for computers, so that a player can follow them. People send null. */
  | { type: 'offer-pact'; to: PlayerId; kind: 'trade' | 'sight' | 'ally'; why: Why | null }
  | { type: 'answer-pact'; from: PlayerId; kind: 'trade' | 'sight' | 'ally'; accept: boolean; why: Why | null }
  /** Gives notice. The pact ends a little later. */
  | { type: 'break-pact'; to: PlayerId; why: Why | null }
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
  | { type: 'cart-lost'; cartId: EntityId; owner: PlayerId; by: PlayerId; x: number; z: number; /** It was a trade ship. */ ship?: boolean }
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
  | { type: 'tunnel-started'; tunnelId: EntityId; townId: EntityId }
  /** The one alarm for a tunnel. It leads to the cutaway. */
  | { type: 'tunnel-spotted'; tunnelId: EntityId; townId: EntityId }
  /** It was met from below, or its miners are gone. */
  | { type: 'tunnel-lost'; tunnelId: EntityId; owner: PlayerId; by: PlayerId | null; townId: EntityId; /** Whether the town knew of it. */ spotted: boolean }
  /** Miners in a counter-tunnel were beaten back, and the attackers dig on. */
  | { type: 'counter-lost'; tunnelId: EntityId; owner: PlayerId; townId: EntityId }
  /** Two tunnels have broken into each other, and the miners fight below. Told once for each `byId`, the counter-tunnel. */
  | { type: 'tunnel-met'; tunnelId: EntityId; byId: EntityId; townId: EntityId }
  /** Miners broke in, or guns cracked the mound. `by` is whose they were. */
  | { type: 'gift-lost'; townId: EntityId; layer: number; slot: number; by: PlayerId }
  | { type: 'town-captured'; townId: EntityId; from: PlayerId; by: PlayerId }
  | { type: 'study-started'; townId: EntityId; layer: number; slot: number }
  | { type: 'study-finished'; townId: EntityId; player: PlayerId }
  | { type: 'idea-chosen'; player: PlayerId; idea: IdeaKind }
  | { type: 'landmark-started'; landmarkId: EntityId; owner: PlayerId; kind: LandmarkKind; x: number; z: number }
  | { type: 'landmark-finished'; landmarkId: EntityId }
  /** Burnt, or given up because someone else finished theirs first (`by` is that player). */
  | { type: 'landmark-lost'; landmarkId: EntityId; owner: PlayerId; by: PlayerId | null; kind: LandmarkKind; x: number; z: number }
  | { type: 'lookout-built'; lookoutId: EntityId; owner: PlayerId }
  | { type: 'lookout-lost'; lookoutId: EntityId; owner: PlayerId; by: PlayerId; x: number; z: number }
  | { type: 'ruin-settled'; ruinId: EntityId; townId: EntityId }
  | { type: 'rare-gained'; player: PlayerId; rare: Rare }
  | { type: 'rare-lost'; player: PlayerId; rare: Rare }
  | { type: 'gift-bought'; ruinId: EntityId; by: PlayerId; cartId: EntityId }
  /** A bought gift has reached the capital and lies in this layer. */
  | { type: 'gift-landed'; townId: EntityId; layer: number; slot: number }
  /** Trade ships will sail between two of its towns from now on. */
  | { type: 'sea-road-opened'; roadId: EntityId; owner: PlayerId }
  /** Enemy warships have shut a port, or it is open again. */
  | { type: 'blockade'; townId: EntityId; by: PlayerId; shut: boolean }
  /** Warships have sunk a building on a raft. */
  | { type: 'raft-lost'; townId: EntityId; plot: number; kind: BuildingKind; by: PlayerId; x: number; z: number }
  /** Wagons begin to pack at (x, z). `knew` are the players who knew that the town stood there. */
  | { type: 'town-moving'; townId: EntityId; x: number; z: number; knew: PlayerId[] }
  | { type: 'town-raised'; townId: EntityId }
  | { type: 'town-settled'; /** Roads that could not be laid again. */ lost: number; townId: EntityId }
  /** A gift was taken off the wagons of a town. It goes to the robber's capital by cart. */
  | { type: 'wagon-robbed'; townId: EntityId; by: PlayerId; kind: GiftKind; x: number; z: number }
  /** A robbed gift has a new home: `by` had it robbed, or took it off the robbers' cart. */
  | { type: 'gift-homed'; townId: EntityId; by: PlayerId; kind: GiftKind }
  | { type: 'bell'; townId: EntityId; ringing: boolean }
  /** A company has taken up the weapons of a later age. */
  | { type: 'refitted'; companyId: EntityId; gear: Age }
  | { type: 'rails-laid'; roadId: EntityId }
  /** Heavy guns have hit the mound. `share` of the damage that breaks its newest gift is done. */
  | { type: 'mound-hit'; townId: EntityId; companyId: EntityId; share: number }
  /** There is nothing left to pay a standing company with. It will go home before long. */
  | { type: 'unpaid'; companyId: EntityId; owner: PlayerId }
  | { type: 'victory-clock'; how: Clock['how']; team: number; running: boolean }
  /** Signed, or over. `by` signed it last or ended it, and is null when one side is out of the match. */
  | { type: 'pact'; a: PlayerId; b: PlayerId; kind: 'trade' | 'sight' | 'ally'; made: boolean; by: PlayerId | null; early: boolean; why: Why | null }
  /** Someone has given notice, and it ends at the tick `at`. */
  | { type: 'pact-ending'; by: PlayerId; to: PlayerId; kind: 'trade' | 'sight' | 'ally'; at: number; early: boolean; why: Why | null }
  | { type: 'player-out'; player: PlayerId }
  | { type: 'pact-offered'; from: PlayerId; to: PlayerId; kind: 'trade' | 'sight' | 'ally'; why: Why | null }
  /** `to` turned down what `from` offered. */
  | { type: 'pact-refused'; from: PlayerId; to: PlayerId; kind: 'trade' | 'sight' | 'ally'; why: Why | null }
  /** A ringed town has just been cut off: nothing gets in, and its people begin to starve. */
  | { type: 'cut-off'; townId: EntityId }
  /** Someone has claimed a find. */
  | { type: 'found'; findId: EntityId; by: PlayerId; kind: 'family' | Good; amount: number; x: number; z: number }
  | { type: 'storming'; townId: EntityId; by: PlayerId }
  | { type: 'match-over'; team: number | null };
