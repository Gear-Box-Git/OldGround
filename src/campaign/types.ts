/**
 * The Chronicle: seven matches on one land. This is all that is kept between two
 * of them, as plain data. It holds no world, so it outlives new versions of the
 * game that can no longer open a saved match.
 */
import type { IdeaKind } from '../sim/data/ideas.ts';
import type { Age, Difficulty, LandPlan, Layer, MapKind, MatchConfig, PeopleKind, RoadSetup, Setup, TownSetup, Victory, World } from '../sim/types.ts';

/** Raise it when the shape below changes, and bring older ones along when they are read. A long story must never be lost to an update. */
export const CHRONICLE_VERSION = 1;
export const MATCHES = 7;

/** Counts from 0. The player is nation 0. */
export type NationId = number;
/** The number of a match, from 1 to MATCHES. */
export type MatchNo = number;

export interface Nation {
  name: string;
  people: PeopleKind;
  /** An ally fights beside you, and its towns are friends on the map. */
  stance: 'you' | 'ally' | 'rival' | 'neutral';
  /** It has no town left. */
  gone?: boolean;
  /** What its scholars have found out so far. */
  ideas: IdeaKind[];
}
export interface ChronicleTown extends TownSetup {
  /** The same town keeps its number through all seven matches. */
  id: number;
  nation: NationId;
  capital: boolean;
  since: MatchNo;
  /** Who held it before, and when it changed hands: "Tarn, taken in match 3". */
  taken?: { from: NationId; match: MatchNo };
}
export interface ChronicleRuin {
  id: number;
  name: string;
  x: number; z: number;
  baseHeight: number;
  layers: Layer[];
  /** Whose town it was, and when it fell: "Ruin from match 2". Null for a mound that was old before the story began. */
  was: NationId | null;
  fell: MatchNo | null;
}
/** `home` is the id of a town. */
export type Veteran = NonNullable<Setup['companies']>[number] & { gear: Age; since: MatchNo };
/** `a` and `b` are ids of towns. */
export type ChronicleRoad = RoadSetup;

/** A match that has been played. */
export interface Chapter {
  match: MatchNo;
  /** What it was about, in the words of the choice that led to it. */
  title: string;
  against: NationId[];
  won: boolean;
  how: Victory;
  ticks: number;
  age: Age;
  /** What the story tells of it, one line for each thing that mattered. */
  lines: string[];
}
/** Somewhere to march next. `text` says what there is to gain: "Two of your old gifts are still buried there". */
export interface March {
  id: string;
  title: string;
  text: string;
  /** Where it points on the map. */
  x: number; z: number;
  against: NationId[];
}

export interface Chronicle {
  version: number;
  id: string;
  /** Milliseconds since 1970. */
  begun: number;
  played: number;
  land: LandPlan & { map: MapKind };
  difficulty: Difficulty;
  /** Nation 0 is the player. */
  nations: Nation[];
  towns: ChronicleTown[];
  roads: ChronicleRoad[];
  ruins: ChronicleRuin[];
  /** The player's own. */
  veterans: Veteran[];
  chapters: Chapter[];
  /** What can be chosen now. Kept, so that closing the game does not deal new cards. Empty when the story is over. */
  marches: March[];
  /** The next number for a town or a ruin. */
  nextId: number;
}

/**
 * The rules of the Chronicle, as the screens see them. All three are pure: they
 * change nothing they are given, and the same input gives the same story.
 */
export interface ChronicleRules {
  /** A new story, with the first marches to choose from. `id` and `now` come from outside, because rules know no clock. */
  begin(choice: { people: PeopleKind; difficulty: Difficulty; seed: number }, id: string, now: number): Chronicle;
  /** The match that a march leads to. `config.chronicle` says which it is. The player is always player 0. */
  matchFor(chronicle: Chronicle, marchId: string): MatchConfig;
  /** The player's towns by name in that match: those that take orders, and those that look after themselves because a nation leads only so many. */
  leads(chronicle: Chronicle, marchId: string): { led: string[]; alone: string[] };
  /** The story after a match, won or lost, with the next marches. Asked again with a match that is told already, it changes nothing. */
  after(chronicle: Chronicle, world: World, now: number): Chronicle;
}
