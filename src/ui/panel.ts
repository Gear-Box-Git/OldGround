/** What every panel can read and do. */
import type { BuildingKind, CommandBody, SimContext, SimEvent, World } from '../sim/index.ts';
import type { Renderer } from '../render/index.ts';

export interface Spot { x: number; z: number }
/** Something the player should hear about. With `at`, a click or the alarm key goes there. */
export interface Tell { bad?: boolean; at?: Spot; /** Runs after the view has gone there. */ then?: () => void }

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
  menu: 'none' | 'build' | 'muster' | 'clear';
  /** Set while the next click on the land places something. */
  placing: 'town' | 'depot' | { build: BuildingKind; townId: number } | null;
  /** The Turning being prepared: which town, and the plots chosen for burial so far. */
  burying: { townId: number; plots: readonly number[] } | null;
  /** Why the spot under the mouse will not do for a town, or null. */
  siteProblem: string | null;
  /** What a town there would have to wait for, or null when it can be founded at once. */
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
