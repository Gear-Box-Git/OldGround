/**
 * The shared contract: every area reads these types, and only a "contract" pull
 * request changes them (docs/ARCHITECTURE.md). The world is plain data: numbers,
 * strings, booleans, arrays, plain objects, Uint8Array and Float32Array. No
 * classes, Maps, Sets, functions or object references between entities: use ids.
 *
 * Units: metres, seconds, people. +x is east, +z is south, y is up.
 */
import type { RngState } from './core/rng.ts';
import type { IdeaKind } from './data/ideas.ts';
import type { LandmarkKind } from './data/landmarks.ts';
import type { PactReason } from './data/pacts.ts';

export type PlayerId = number;
export type EntityId = number;

// ---------------------------------------------------------------- vocabulary

export const GOODS = ['grain', 'timber', 'clay', 'metal'] as const;
export type Good = (typeof GOODS)[number];
export type Goods = Record<Good, number>;

export const RARES = ['salt', 'amber', 'horses', 'dye', 'oil'] as const;
export type Rare = (typeof RARES)[number];

/** Index into AGES: 0 Reed, 1 Bronze, 2 Road, 3 Bell, 4 Engine, 5 Flight, 6 Signal. */
export type Age = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const GIFT_KINDS = ['granary', 'barracks', 'kiln', 'market', 'well', 'shrine'] as const;
/** Buildings that leave a gift when buried. */
export type GiftKind = (typeof GIFT_KINDS)[number];
export type BuildingKind = GiftKind | 'house' | 'stable' | 'workshop' | 'dock' | 'factory' | 'airfield';

/** The trade a company keeps for the whole match. What it carries depends on its gear (data/units.ts). */
export const UNIT_KINDS = ['spears', 'archers', 'riders', 'siege', 'miners', 'ships', 'planes'] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];

export type PeopleKind = 'oru' | 'keth' | 'tamsi' | 'veyle';
export type Priority = 'food' | 'building' | 'war';
/** How well a computer plays. What each can do is in ai/levels.ts. */
export const DIFFICULTIES = ['easy', 'calm', 'steady', 'fair', 'hard', 'fierce'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type MapKind = 'two-rivers' | 'broken-ridge' | 'seven-ruins';

export const Ground = { Grass: 0, Forest: 1, Rock: 2, Sand: 3, Water: 4 } as const;
export type Ground = (typeof Ground)[keyof typeof Ground];

// ---------------------------------------------------------------- the land

export interface MapState {
  kind: MapKind;
  /** Cells along each side. A cell is CELL metres (geometry.ts). */
  size: number;
  /** Height in metres at cell corners, (size + 1) squared, row by row. */
  height: Float32Array;
  /** Ground value for each cell. */
  ground: Uint8Array;
  /** Height of the water surface. */
  waterLevel: number;
  /** Goes up each time height or ground changes, so caches and meshes know to rebuild. */
  version: number;
  deposits: Deposit[];
  /** One start per player. */
  starts: { x: number; z: number }[];
  /** What nobody has found yet. Only in matches with scouts. */
  finds?: Find[];
}

/** Clay or metal in the ground, or a rare good. Timber comes from forest and grain from open grass. */
export interface Deposit { id: EntityId; good: Good | Rare; x: number; z: number }

/**
 * Something worth walking to: a family that will join, or goods someone left. Its
 * smoke is seen from everywhere, but what it is only by whoever has been in sight
 * of it. The first to stand there alone for a while has it (systems/finds.ts).
 */
export interface Find {
  id: EntityId;
  kind: 'family' | Good;
  /** People who join, or goods. */
  amount: number;
  x: number; z: number;
  /** Who stands there now, and for how many ticks. */
  claim: { by: PlayerId; ticks: number } | null;
}

// ---------------------------------------------------------------- players

/**
 * A nation of the story that has no part in this match. 'aside': its towns stand there
 * and live on at peace with everyone, take no orders, and nobody can harm them. 'away':
 * nothing of it is on the land. Neither counts as a side or for any way to win.
 */
export type Role = 'aside' | 'away';

export interface Player {
  id: PlayerId;
  name: string;
  people: PeopleKind;
  /** Players on one team are allied for the whole match. */
  team: number;
  controller: 'human' | 'computer';
  /** Computer opponents only. */
  difficulty: Difficulty;
  /** Not in this war (`MatchConfig.players`). Such a nation is never `alive`. */
  role?: Role;
  /** In this match, and not yet out of it. */
  alive: boolean;
  /** The capital's store: the only goods a player can spend. */
  goods: Goods;
  /** Rare goods this nation has now, each at most once, in the order of RARES. Worked out every second from who works where (systems/economy.ts). */
  rares: Rare[];
  ideas: IdeaKind[];
  /** What the wagons of its first capital carried when somebody burned them. They leave no mound, so the next town it founds is its seat (systems/victory.ts). */
  burned?: { name: string; x: number; z: number; layers: Layer[] };
  /** Finished studies that wait for a choice between two ideas, the oldest first. */
  pendingIdeas: { townId: EntityId; options: [IdeaKind, IdeaKind] }[];
  /** Work to start as soon as it can be, the most urgent first (systems/plans.ts). */
  plans: Plan[];
  /** One value per cell: 0 never seen, 1 seen before, 2 in sight now. */
  sight: Uint8Array;
  /** Towns this player has seen. One seen stays known, until its wagons leave with nobody of theirs in sight of it. */
  known: EntityId[];
  /** Nations whose wagons they have met and lost sight of again. They can still send word to them. */
  met?: PlayerId[];
}

/** Work that a store pays for. Each of these is a command, and can also be planned. */
export type Work =
  | { type: 'build'; townId: EntityId; plot: number; kind: BuildingKind }
  | { type: 'muster'; townId: EntityId; kind: UnitKind; standing: boolean }
  | { type: 'add-lane'; roadId: EntityId }
  /** Turns a road into a railway. */
  | { type: 'lay-rails'; roadId: EntityId }
  | { type: 'build-road'; fromId: EntityId; toId: EntityId }
  | { type: 'found-town'; fromId: EntityId; x: number; z: number }
  | { type: 'settle-ruin'; fromId: EntityId; ruinId: EntityId }
  | { type: 'build-lookout'; x: number; z: number }
  /** By the town `townId`, at a place on its land. */
  | { type: 'build-landmark'; townId: EntityId; kind: LandmarkKind; x: number; z: number };
/** Nothing is paid until the work starts. */
export interface Plan { id: EntityId; work: Work }

// ---------------------------------------------------------------- towns

export interface Building { kind: BuildingKind; /** 0 to 1; works at 1. */ progress: number; health: number }

export interface BuriedBuilding {
  kind: GiftKind;
  /** Miners broke in: the gift is lost. */
  broken: boolean;
  studied: boolean;
  /** Came here out of someone's ruin. */
  bought?: boolean;
}

/** One buried age. The oldest layer comes first in Town.layers. */
export interface Layer { age: Age; buried: BuriedBuilding[] }

export interface Worksite {
  id: EntityId;
  good: Good | Rare;
  x: number; z: number;
  workers: number;
  maxWorkers: number;
  /** Tick at which a rare good was last worked here. */
  worked?: number;
}

/** Scholars at work in one buried building. */
export interface Study { layer: number; slot: number; ticksLeft: number }

export interface Turning {
  to: Age;
  /** Plot numbers chosen for burial. */
  bury: number[];
  /** How long it takes in all. */
  ticks: number;
  ticksLeft: number;
}

export interface Town {
  id: EntityId;
  owner: PlayerId;
  /** The people who built it. It decides how the town looks and stands, whoever holds it now. */
  folk: PeopleKind;
  name: string;
  x: number; z: number;
  /** Height of the original ground under the mound. */
  baseHeight: number;
  capital: boolean;
  age: Age;
  layers: Layer[];
  /** PLOTS on the mound, then one for each of `rafts`. Ask plotPosition where each one is. */
  plots: (Building | null)[];
  /** Oru: where their plots out on the water float. */
  rafts?: { x: number; z: number }[];
  /** Keth: steps cut into the slope below the oldest layer. They raise the town as layers do, and hold nothing. */
  steps?: number;
  /** Tamsi: no mound. Its layers travel in wagons, so they raise nothing and nobody can dig for them. */
  wagons?: boolean;
  /** A town of wagons on the move: the way it takes, and how far along it is, below 0 while it still packs. No work, building or calling up until it has arrived. */
  trek?: { line: number[]; at: number; /** Ticks an enemy has had his hands on the wagons. */ robbed: number; /** Roads to lay again on arrival. */ roads: { a: EntityId; b: EntityId; way: RoadWay; lanes: number; laneProgress: number }[]; /** Where it set out, and the ring as it stood then. */ from: { x: number; z: number; walls: number[] } };
  /** A town of wagons: the tick at which it last made camp. The grass was fresh then. */
  camped?: number;
  /** A town of wagons that a nation began with. It stays the seat of that nation wherever it stands. */
  seat?: PlayerId;
  worksites: Worksite[];
  /** Farmers and workers at home. People called up are counted in Company.men. */
  people: number;
  priority: Priority;
  /** Goods waiting for a cart. Always empty in a capital. */
  waiting: Goods;
  /** Health of each wall section, WALL_SECTIONS long, or empty before the Bronze Age. */
  walls: number[];
  /** Wall health that is paid for and still to be laid (`repair-walls`). */
  repairs: number;
  /** A free town: a friend of `owner` that shares its sight, works for itself and takes no orders. */
  free: boolean;
  turning: Turning | null;
  /** The town works for nobody until this tick, after capture. */
  resistsUntil: number;
  /** Enemies holding the square, and for how many ticks. It falls at STORM_TICKS (systems/siege.ts). */
  storm: { by: PlayerId; ticks: number } | null;
  /** People went without bread this tick, so nobody new arrives. */
  hungry: boolean;
  /** Ticks for which a stronger enemy has ringed the town. Full at BALANCE.siege.after seconds (systems/economy.ts). */
  ringed?: number;
  /** The ring has held: nothing gets in until it has been broken for a while. Ask isCutOff, which knows about buried wells. */
  cutOff?: boolean;
  /** Enemy warships lie before its docks, or have just left: `by` is whose. The port is shut from BLOCKADE_TICKS on (systems/sea.ts). */
  blockade?: { by: PlayerId; ticks: number };
  /** Scholars at work below, one entry for each buried building they read. */
  studies: Study[];
  /** The bell has rung: everyone is behind the walls and nobody works. */
  sheltering?: boolean;
  /** Ticks since an enemy was last near while the bell rings. It stops by itself after a while. */
  calm?: number;
  /** Ticks that an enemy has stood in the square while the bell rang. Too many, and it falls silent. */
  held?: number;
  /** Damage that guns have done to the mound above the newest unbroken gift (systems/siege.ts). It heals when they stop. */
  crack?: number;
  /** Who held it before it was last captured. */
  was?: PlayerId;
  /** Set while the captor chooses to keep, strip or free it. */
  captor: PlayerId | null;
  /** The tick by which the captor has to choose, set at the capture. */
  chooseBy?: number;
}

/** An empty mound. Settling it recovers the layers. A layer can hold fewer than three buildings, or none. */
export interface Ruin { id: EntityId; name: string; /** Whose town it last was, or null when nobody remembers. */ was: PlayerId | null; x: number; z: number; baseHeight: number; layers: Layer[]; /** Nobody can settle it before this tick, while those who were driven out are still about. */ until?: number; /** Who has seen what is buried there. */ read?: PlayerId[] }

export interface Lookout { id: EntityId; owner: PlayerId; x: number; z: number; progress: number; health: number }
export interface Depot { id: EntityId; owner: PlayerId; x: number; z: number; progress: number; health: number; grain: number }

export interface Landmark {
  id: EntityId; owner: PlayerId; kind: LandmarkKind; townId: EntityId;
  x: number; z: number; progress: number; health: number;
}

// ---------------------------------------------------------------- roads and carts

export type RoadWay = 'road' | 'sea' | 'rail';
export interface Road {
  id: EntityId;
  owner: PlayerId;
  /** What travels on it (data/ways.ts). */
  way: RoadWay;
  /** Town ids. Goods flow from `a` to `b`, and `b` is the capital. */
  a: EntityId; b: EntityId;
  /** x0, z0, x1, z1, ... from a to b. */
  line: number[];
  length: number;
  lanes: number;
  /** 0 to 1 while a lane is being laid, else -1. A new road starts with one lane. */
  laneProgress: number;
  /** 0 to 1 while rails are being laid on a road. Carts go on until they are done. */
  rails?: number;
  /** Tick when each lane can take the next cart. */
  laneFreeAt: number[];
  /** Nothing leaves before this tick: the road was raided. */
  cutUntil: number;
  /** It has filled up and not cleared since, so `road-full` is told once. */
  full?: boolean;
}

export interface Cart {
  id: EntityId;
  owner: PlayerId;
  /** 'trade' is on its way to the capital of someone its owner has a pact with, 'home' a gift robbed from wagons on its way to the robber's. */
  cargo: 'goods' | 'bread' | 'gift' | 'home' | 'trade';
  load: Goods;
  /** The buried building in a 'gift' or 'home' cart. */
  gift?: BuriedBuilding;
  /** Whose wagons it was robbed from. */
  robbedFrom?: PlayerId;
  /** Road travelled, or null for a bread cart on open ground. */
  roadId: EntityId | null;
  /** Town, depot or company it is heading for. */
  toId: EntityId;
  line: number[];
  /** Metres travelled along `line`. */
  at: number;
  health: number;
  x: number; z: number;
}

// ---------------------------------------------------------------- armies

/** Companies ordered together share one of these, so they march as a body. Left out, a company marches alone. */
export interface March {
  /** The same for every company that got the order together. */
  id: number;
  /** Middle of the group's goal. They share one search for the way there. */
  x: number; z: number;
  /** Metres to the right of the middle of the group while it marches. */
  lane: number;
  /** Ticks for which it has stood before a town and waited for the rest. */
  waited?: number;
}

export type Order =
  | { type: 'hold' }
  | { type: 'move'; x: number; z: number; fx: number; fz: number; march?: March }
  /** With `mound`, guns shell the ground under a town instead of its walls. */
  | { type: 'attack'; targetId: EntityId; march?: March; mound?: boolean }
  | { type: 'guard'; targetId: EntityId }
  | { type: 'dig'; townId: EntityId; layer: number; slot: number }
  | { type: 'counter-dig'; tunnelId: EntityId }
  | { type: 'home' };

/**
 * A company of about 20 is one simulated body with a facing and a frontage. The
 * renderer places the individual soldiers (ADR 3).
 */
export interface Company {
  id: EntityId;
  owner: PlayerId;
  kind: UnitKind;
  /** The age its weapons are of. With `kind` it says what the company is: ask unitOf. */
  gear: Age;
  /** The gear it is taking up at home. It is 'mustering' until then. */
  refit?: Age;
  name: string;
  /** Town its people came from, and go back to. */
  homeId: EntityId;
  /** Soldiers for good, from the Bell Age: they need no home in their town, and must be paid. */
  standing: boolean;
  /** Ticks that a standing company has gone without pay. */
  unpaid?: number;
  /** A handful sent to look round. They live off the land and fight only soldiers: towns, work, carts and camps are safe from them. */
  scouts?: boolean;
  men: number;
  maxMen: number;
  /** Damage taken by the next man to fall, 0 to 1. */
  wound: number;
  /** 0 to 100. At 0 the company breaks. */
  nerve: number;
  /** Seconds of bread left. */
  bread: number;
  x: number; z: number;
  /** Facing, a unit vector. */
  fx: number; fz: number;
  /** Men side by side. */
  frontage: number;
  order: Order;
  /** Where a holding company was told to hold, so that nobody can lead it away. */
  post?: { x: number; z: number };
  /** Orders to follow after this one. */
  queue: Order[];
  /** Remaining way points: x0, z0, x1, z1, ... */
  path: number[];
  /** Ticks in a row that something has stood in its way. */
  stall?: number;
  state: 'mustering' | 'ready' | 'marching' | 'fighting' | 'broken' | 'digging';
  /** Ticks until a mustering company is ready, or until the weight of a charge is spent. Below 0 while a charge gathers speed. */
  timer: number;
  charging: boolean;
  /** 0 raw, 1 trained, 2 veteran, 3 famous. */
  rank: number;
  record: { fights: number; felled: number; since: Age };
}

export interface Tunnel {
  id: EntityId; owner: PlayerId; companyId: EntityId; townId: EntityId;
  mouthX: number; mouthZ: number;
  /** The buried building it is heading for. */
  layer: number; slot: number;
  /** 0 to 1 along the way between the mouth and the room. A counter-tunnel runs along the same way from the room, so the two meet when their shares add up to 1. */
  progress: number;
  counter: boolean;
  /** The town has heard it, and its alarm has rung. */
  spotted: boolean;
}

// ---------------------------------------------------------------- diplomacy and ending

/**
 * Two players have at most one pact in force, and each kind includes the ones before
 * it: trade, then sight, then ally. Any of them is peace. Ask pactOf and atPeace
 * (geometry.ts). A pact that was broken early stays on the list for good, with
 * `brokenBy` set, because these two never trade again.
 */
export interface Pact {
  a: PlayerId; b: PlayerId; kind: 'trade' | 'sight' | 'ally'; since: number; brokenBy: PlayerId | null;
  /** Someone has given notice. It holds until the tick `at`. */
  ending?: { by: PlayerId; at: number; early: boolean; why: Why | null };
}
/** Why a computer offers, refuses or ends a pact, in words a player can read (data/pacts.ts). People give no reason. */
export interface Why { reason: PactReason; /** The nation it is about, when it is about somebody else. */ third: PlayerId | null }
/** Waiting for an answer until the tick `until`. Once `refused`, it only stops the same question from being asked again before then. */
export interface Offer { from: PlayerId; to: PlayerId; kind: Pact['kind']; until: number; why: Why | null; refused?: boolean }
export type Victory = 'conquest' | 'deep-roots' | 'long-view' | 'last-standing';
/** A team is about to win this way, and has been since this tick. Everyone is told. */
export interface Clock { how: Exclude<Victory, 'last-standing'>; team: number; since: number; /** Deep roots: the capital whose gifts have to stay whole. */ townId?: EntityId }
/** `team` is null when nobody is left standing. */
export interface Outcome { how: Victory; team: number | null; tick: number }

/** A town that stood before the match began. */
export interface TownSetup {
  name: string;
  x: number; z: number;
  age: Age;
  layers: Layer[];
  people: number;
  /** Who built it. Left out: the nation that brings it. */
  folk?: PeopleKind;
  /** Height of the ground under the mound. Left out: that of the land there. A town on an old mound needs it. */
  baseHeight?: number;
  /** It was settled on an old mound, so it has neither steps nor wagons, whoever built it. */
  mound?: boolean;
  /** Keth: how many steps are cut below it by now. Left out: as many as a new town has. */
  steps?: number;
  /** What stands on it, plot by plot. A building that is not whole says how far it is. */
  plots?: (BuildingKind | Pick<Building, 'kind' | 'progress'> | null)[];
  /** A friend that takes no orders. */
  free?: boolean;
}
/** A road between two towns of one nation: 0 is its capital, 1 the first of `Setup.towns`, and so on. */
export interface RoadSetup { a: number; b: number; way: RoadWay; lanes: number }

/** What a player brings into a match, for the campaign. Everything left out starts as usual. */
export interface Setup {
  goods?: Partial<Goods>;
  ideas?: IdeaKind[];
  rares?: Rare[];
  /** With `x` and `z` the nation begins there and not at its place on the map. */
  capital?: Partial<TownSetup>;
  /** More towns that are theirs from the start. */
  towns?: TownSetup[];
  /** Left out: one road from each of `towns` to the capital. */
  roads?: RoadSetup[];
  /** `gear` left out: that of the town they come from. `home` counts towns as in RoadSetup. Ships lie at another town if there is no water at theirs, and are left out if there is none at all. */
  companies?: (Pick<Company, 'kind' | 'name' | 'rank' | 'record'> & { gear?: Age; standing?: boolean; home?: number })[];
}
/**
 * One land for many matches. It comes out the same whoever plays on it, for how
 * many ages and with what already standing, because nothing but this decides it.
 */
export interface LandPlan { seed: number; /** The people that the ground of each starting place is shaped for: 2 to 8 places. Player 0 begins at the first, unless their setup says where. */ places: PeopleKind[] }

export interface MatchConfig {
  seed: number;
  map: MapKind;
  /** Last age anyone can reach. 2 makes the 20-minute match. */
  maxAge: Age;
  /** Everyone starts with scouts, and there are finds on the land. */
  scouts?: boolean;
  /** Each people plays in its own way (data/peoples.ts): rafts, harbours and so on. Left out, all four play alike, as in the first match and the lessons. */
  peoples?: boolean;
  players: { name: string; people: PeopleKind; team: number; controller: 'human' | 'computer'; difficulty: Difficulty; /** Left out: it plays. For the campaign, so that a nation keeps its number and its colour in every match. */ role?: Role; setup?: Setup }[];
  /** The campaign's ruins, in place of those that the map would have. `was`: whose town it last was, if a player of this match. */
  ruins?: { name: string; x: number; z: number; layers: Layer[]; baseHeight?: number; was?: PlayerId | null }[];
  /** The campaign's land. Left out: a new one from `seed`, made for these players. `map` still says what kind it is. */
  land?: LandPlan;
  /** Everyone knows this land from before: every town that stands at the start, and how the ground lies. */
  mapped?: boolean;
  /** Pacts that hold from the first tick. */
  pacts?: Pick<Pact, 'a' | 'b' | 'kind'>[];
  /** Which match of which Chronicle this is, so that a save finds its way back to it. The rules never look at it. */
  chronicle?: { id: string; match: number };
}

export interface World {
  /** Save format. */
  version: number;
  config: MatchConfig;
  tick: number;
  nextId: EntityId;
  rng: RngState;
  map: MapState;
  /** Owner of each cell: player id + 1, or 0. Drawn by what towns can see. */
  land: Uint8Array;
  players: Player[];
  towns: Town[];
  ruins: Ruin[];
  lookouts: Lookout[];
  depots: Depot[];
  landmarks: Landmark[];
  roads: Road[];
  carts: Cart[];
  companies: Company[];
  tunnels: Tunnel[];
  /** Companies waiting for a way to be found, first come first served. */
  pathQueue: EntityId[];
  pacts: Pact[];
  offers: Offer[];
  /** Every victory that is close, at most one for each way and team, and for each capital in Deep roots. Ask clocksOf how long is left (systems/victory.ts). */
  clocks: Clock[];
  outcome: Outcome | null;
}
