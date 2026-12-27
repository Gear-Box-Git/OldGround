/** What the land round a start looks like for a people that needs a certain kind of place: a mountainside for Keth, a shore for Oru. */
import type { MapState, PeopleKind } from '../types.ts';

/**
 * Changes the finished map round one start, before the town stands there: height,
 * ground and deposits. The land is the same for both halves of the players, so keep
 * what the other seats need: level ground for the first fields, a deposit of each
 * good in reach, and a way out on foot.
 */
export type ShapeHome = (map: MapState, start: { x: number; z: number }, seed: number, takeId: () => number) => void;

/** Empty until the areas for the peoples fill it in. */
export const HOMES: Partial<Record<PeopleKind, ShapeHome>> = {};
