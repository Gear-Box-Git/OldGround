/** What every panel can read and do. */
import type { BuildingKind, CommandBody, SimEvent, World } from '../sim/index.ts';
import type { Renderer } from '../render/index.ts';

export interface Game {
  readonly world: World;
  readonly me: number;
  readonly renderer: Renderer;
  readonly selected: Set<number>;
  /** Town being cut open, or null. */
  cutTown: number | null;
  /** Set while the next click on the land places something. */
  placing: 'town' | { build: BuildingKind; townId: number } | null;
  /** The Turning being prepared: which town, and the plots chosen for burial so far. */
  burying: { townId: number; plots: readonly number[] } | null;
  /** Why the spot under the mouse will not do for a town, or null. */
  siteProblem: string | null;
  /** Gives an order for the local player. */
  send(body: CommandBody): void;
  /** Why an order cannot be given now, or null. */
  why(body: CommandBody): string | null;
  select(ids: Iterable<number>): void;
}

/** One panel, in one file. `update` runs about ten times a second; `frame` every frame, for things pinned to the land. */
export interface Panel {
  readonly root: HTMLElement;
  update?(game: Game): void;
  frame?(game: Game): void;
  events?(events: readonly SimEvent[], game: Game): void;
}
