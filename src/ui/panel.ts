/** What every panel can read and do. */
import type { BuildingKind, CommandBody, SimContext, SimEvent, World } from '../sim/index.ts';
import type { Renderer } from '../render/index.ts';

export interface Spot { x: number; z: number }
/** Something the next click on the land will place. */
export interface Placement {
  /** Tells one placement from another. */
  name: string;
  /** How wide a ring to draw on the ground, in metres. */
  size: number;
  /** "Choose where to pitch the camp". */
  ask: string;
  /** What to say when the spot will do. */
  ready: string | (() => string);
  /** Hears where the mouse is, so that `ready` can tell of the place. */
  over?(at: Spot): void;
  /** What to say when the mouse is over nothing that would do. */
  none?: string;
  /** The wagons that would go there. Then the land shows where a town may stand. */
  town?: number;
  /** Places that would do, shown on the land while the player looks for one. */
  spots?: readonly Spot[];
  /** The order a click there would give, or null when the spot means nothing. */
  body(at: Spot, game: Game): CommandBody | null;
}
/** Something the player should hear about. With `at`, a click or the alarm key goes there. */
export interface Tell { bad?: boolean; at?: Spot; /** Seconds it stays on the screen, when it must not be missed. */ stays?: number; /** Runs after the view has gone there. */ then?: () => void }

export interface Game {
  readonly world: World;
  /** For asking the simulation questions. */
  readonly ctx: SimContext;
  readonly me: number;
  readonly renderer: Renderer;
  /** Ids of companies, towns or a road. */
  readonly selected: Set<number>;
  /** Named groups of companies, by the digit that picks them. */
  readonly groups: Map<number, number[]>;
  hovered: number | null;
  /** Town being cut open, or null. */
  cutTown: number | null;
  /** The list open above the selected town's buttons. */
  menu: 'none' | 'build' | 'muster' | 'clear' | 'landmark' | 'old-landmarks' | 'read' | 'gifts' | 'towns';
  /** The list to call people up offers standing troops, not farmers. */
  standing: boolean;
  /** Set while the next click on the land places something. */
  placing: 'town' | Placement | { build: BuildingKind; townId: number } | null;
  /** The Turning being prepared: which town, and the plots chosen for burial so far. */
  burying: { townId: number; plots: readonly number[] } | null;
  /** Why the spot under the mouse will not do, or null. */
  siteProblem: string | null;
  /** What it would have to wait for there, or null when it can start at once. */
  siteWaits: string | null;
  /** Gives an order for the local player. */
  send(body: CommandBody): void;
  /** Why an order cannot be given now, or null. */
  why(body: CommandBody): string | null;
  select(ids: Iterable<number>): void;
  tell(text: string, more?: Tell): void;
}

/** One panel, in one file. `update` runs about ten times a second; `frame` every frame, for things pinned to the land. */
export interface Panel {
  readonly root: HTMLElement;
  update?(game: Game): void;
  frame?(game: Game): void;
  events?(events: readonly SimEvent[], game: Game): void;
}
