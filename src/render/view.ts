/** What a layer of the picture is, and what it can read. */
import type * as THREE from 'three';
import type { SimEvent, World } from '../sim/index.ts';

export interface Mark { kind: 'go' | 'attack' | 'good' | 'bad'; x: number; z: number; /** Facing, or 0, 0 for none. */ fx: number; fz: number; age: number; size: number }

export interface View {
  world: World;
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
  camera: THREE.PerspectiveCamera;
  /** Point on the ground in the middle of the screen, and how far the camera is from it. */
  focus: { x: number; z: number };
  zoom: number;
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
