/** What a layer of the picture is, and what it can read. */
import type * as THREE from 'three';
import type { SimEvent, World } from '../sim/index.ts';

/** Ground where something may stand, in squares of `step` metres, `n` to a side: 1 where it may. */
export interface Area { n: number; step: number; free: Uint8Array }
/** `go` and `attack` flash when an order is given, `order` stays while it is carried out, `plot` is a free plot to build on. */
export interface Mark { kind: 'go' | 'attack' | 'good' | 'bad' | 'order' | 'plot'; x: number; z: number; /** Facing, or 0, 0 for none. */ fx: number; fz: number; age: number; size: number; /** Draws a line from here: the order before this one. */ from?: { x: number; z: number } }

export interface View {
  world: World;
  /** The last tick that is over. `world.tick` may be one ahead while the next is worked out, and then companies and carts may have moved already. Left out, they are the same. */
  tick?: number;
  /** Whose eyes we look through. */
  me: number;
  /** Seconds since the last frame, and since the match opened. */
  dt: number;
  time: number;
  /** How far we are between the last two ticks, 0 to 1. */
  blend: number;
  selected: ReadonlySet<number>;
  hovered: number | null;
  /** Signs on the ground: orders just given, and the site under the mouse. `age` is in seconds. */
  marks: readonly Mark[];
  /** Town being cut open, or null. */
  cutTown: number | null;
  /** Set while the player chooses what to bury: the town, and up to three plot numbers so far. The cutaway shows three glowing places in the next layer. */
  burying: { townId: number; plots: readonly number[] } | null;
  /** Set while the player looks for a place for a town: where one may stand. */
  area?: Area | null;
  camera: THREE.PerspectiveCamera;
  /** Point on the ground in the middle of the screen, and how far the camera is from it. */
  focus: { x: number; z: number };
  zoom: number;
}

/** The tick that the picture shows. Where something stood is read once for each of these. */
export const tickOf = (view: View): number => view.tick ?? view.world.tick;

/** How far along its line each thing is drawn: between where it was at the last two ticks. */
export class Glide {
  private readonly was = new Map<number, { tick: number; from: number; at: number }>();
  at(view: View, id: number, now: number): number {
    const tick = tickOf(view);
    let s = this.was.get(id);
    if (!s) this.was.set(id, s = { tick, from: now, at: now });
    if (s.tick !== tick) { s.from = Math.abs(now - s.at) < 6 ? s.at : now; s.at = now; s.tick = tick; }
    return s.from + (s.at - s.from) * view.blend;
  }
  keep(still: (id: number) => boolean): void { for (const id of this.was.keys()) if (!still(id)) this.was.delete(id); }
}

/**
 * One layer of the picture, in one file. The renderer calls `events` once for
 * each simulated tick and `update` once for each frame. A layer only reads the
 * world.
 */
export interface Layer {
  readonly root: THREE.Object3D;
  events?(events: readonly SimEvent[], view: View): void;
  update(view: View): void;
  dispose?(): void;
}
