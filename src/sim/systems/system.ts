import type { Handlers, SimEvent } from '../commands.ts';
import type { Goods, PlayerId, Town, World } from '../types.ts';

/**
 * What a system gets besides the world. The cache is scratch space: anything in
 * it must be rebuildable from the world alone, or a loaded save would play out
 * differently from the original. One context serves one world.
 */
export interface SimContext {
  events: SimEvent[];
  cache: Record<string, unknown>;
}

export interface System {
  name: string;
  handlers?: Handlers;
  /** Runs once a tick, in the order of systems/index.ts. One with much to do is a generator that yields where the screen may draw in between. */
  run?(world: World, ctx: SimContext): void | Generator<void, void, void>;
  /** A town has just changed hands: `town.owner` is the new owner already. */
  onCapture?(world: World, ctx: SimContext, town: Town, from: PlayerId): void;
  /** A town has just finished a Turning. */
  onTurned?(world: World, ctx: SimContext, town: Town): void;
  /** A player has just gone out. Remove what is theirs. */
  onPlayerOut?(world: World, ctx: SimContext, player: PlayerId): void;
}

/** Every system in order. Filled once by systems/index.ts, so systems can call each other's hooks without importing each other. */
export const ALL: System[] = [];

export const makeContext = (): SimContext => ({ events: [], cache: {} });
export const newId = (world: World): number => world.nextId++;
/** True once every `ticks`, offset by `phase` so heavy work is spread out. */
export const every = (world: World, ticks: number, phase = 0): boolean => (world.tick + phase) % ticks === 0;

export const noGoods = (): Goods => ({ grain: 0, timber: 0, clay: 0, metal: 0 });
export const totalGoods = (g: Goods): number => g.grain + g.timber + g.clay + g.metal;
export const addGoods = (to: Goods, g: Partial<Goods>): void => {
  to.grain += g.grain ?? 0; to.timber += g.timber ?? 0; to.clay += g.clay ?? 0; to.metal += g.metal ?? 0;
};
export const pay = (from: Goods, g: Partial<Goods>): void => {
  from.grain -= g.grain ?? 0; from.timber -= g.timber ?? 0; from.clay -= g.clay ?? 0; from.metal -= g.metal ?? 0;
};
/** A price after a discount, in whole goods. */
export function priced(cost: Partial<Goods>, times: number): Partial<Goods> {
  if (times === 1) return cost;
  const out: Partial<Goods> = {};
  for (const k of ['grain', 'timber', 'clay', 'metal'] as const) if (cost[k]) out[k] = Math.ceil(cost[k] * times - 1e-9);
  return out;
}
/** What every command answers that has no rules yet. The interface hides what answers this. */
export const NOT_YET = 'Not in this version yet';
/** Null when affordable, else "Needs 40 more timber". */
export function lacks(have: Goods, cost: Partial<Goods>): string | null {
  const short: string[] = [];
  for (const k of ['grain', 'timber', 'clay', 'metal'] as const) if ((cost[k] ?? 0) > have[k]) short.push(`${Math.ceil(cost[k]! - have[k])} more ${k}`);
  return short.length ? `Needs ${short.length > 1 ? `${short.slice(0, -1).join(', ')} and ` : ''}${short.at(-1)}` : null;
}
