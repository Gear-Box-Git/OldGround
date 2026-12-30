/**
 * Where a town may stand, worked out for the whole land while the player looks for a place: for a new town, and for
 * wagons on the move. The rules answer, but only from what the player knows, so nothing here gives a hidden town away.
 */
import { dist } from '../sim/core/dmath.ts';
import { RARES_DATA } from '../sim/data/rares.ts';
import { CELL, inside } from '../sim/geometry.ts';
import type { CommandBody, World } from '../sim/index.ts';
import { canStand, Finder } from '../sim/path.ts';
import { canWork, PIT } from '../sim/spawn.ts';
import { groundProblem, mayFound } from '../sim/systems/towns.ts';
import { campGround } from '../sim/systems/trek.ts';
import type { Deposit, Rare, Town } from '../sim/types.ts';
import { knowsDeposit, knowsTown, landFor } from '../sim/view.ts';
import type { Area } from '../render/view.ts';
import { capital, count, listed } from './dom.ts';
import type { Game, Spot } from './panel.ts';

/** `what` it reaches, or nothing. */
export interface Best extends Spot { what: string }
export interface Sites { area: Area; /** The best few places, best first. */ best: Best[] }

/** Cells to a square, and how far apart the best places lie. */
const EVERY = 2, APART = 70, MOST = 4;
/** Ticks for which an answer is good. */
const LASTS = 20;

/** What a town at a place could work, and what it would build over, of what the nation knows. */
export function pits(world: World, me: number, at: Spot, self?: Town): { works: Deposit[]; covers: Deposit[] } {
  const near = world.map.deposits.filter(d => dist(d.x, d.z, at.x, at.z) < PIT.reach && knowsDeposit(world, me, d)), known = world.towns.filter(t => knowsTown(world, me, t));
  return { works: near.filter(d => canWork(world, d, at, self, known)), covers: near.filter(d => dist(d.x, d.z, at.x, at.z) < PIT.clear && !known.some(t => t !== self && dist(t.x, t.z, d.x, d.z) < PIT.clear)) };
}
/** "one clay pit and dye". */
function named(list: readonly Deposit[]): string {
  const n = (good: string): number => list.filter(d => d.good === good).length, pit = (good: string): string | false => n(good) > 0 && `${count(n(good))} ${good} ${n(good) === 1 ? 'pit' : 'pits'}`;
  return listed([pit('clay'), pit('metal'), ...new Set(list.filter(d => d.good in RARES_DATA).map(d => RARES_DATA[d.good as Rare].name.toLowerCase()))].filter((s): s is string => !!s));
}
/** What the place under the mouse gives, in a sentence or two. */
export function pitText(world: World, me: number, at: Spot, self?: Town): string {
  const { works, covers } = pits(world, me, at, self);
  return `In reach: ${named(works) || 'no pits at all'}${covers.length ? `. The town would cover ${named(covers)}, so nobody could dig there` : ''}`;
}

const worth = (list: readonly Deposit[]): number => (list.some(d => d.good === 'clay') ? 2 : 0) + (list.some(d => d.good === 'metal') ? 2 : 0) + new Set(list.filter(d => d.good in RARES_DATA).map(d => d.good)).size * 1.5;

function survey(game: Pick<Game, 'world' | 'ctx' | 'me'>, self?: Town): Sites {
  const { world, ctx, me } = game, { map } = world, n = Math.ceil(map.size / EVERY), step = CELL * EVERY, free = new Uint8Array(n * n), lands = landFor(world, me);
  const home = world.towns.find(t => t.owner === me && t.capital), from = self ?? home, found: (Best & { score: number })[] = [];
  const finder = new Finder(world, ctx), grid = home && finder.grid(me, 'spears', home.x, home.z, true);
  // A capital on wagons takes the roads along, so no way to it is asked for.
  const joins = !self || (!self.capital && !home?.trek);
  if (home && from) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * step, z = (j + 0.5) * step;
    if (!inside(map, x, z, 44)) continue;
    if (self ? campGround(world, self, x, z, lands) !== null || !canStand(world, ctx, x, z) : !mayFound(world, me, Math.floor(z / CELL) * map.size + Math.floor(x / CELL)) || groundProblem(world, me, x, z, undefined, true) !== null) continue;
    if (joins && !finder.joined(grid!, x, z, home.x, home.z)) continue;
    free[j * n + i] = 1;
    const { works, covers } = pits(world, me, { x, z }, self);
    found.push({ x, z, what: named(works), score: worth(works) - covers.length - dist(x, z, from.x, from.z) / 250 });
  }
  const best: Best[] = [];
  // Where there is nothing to dig anywhere, open ground is the best there is.
  // Its middle has to have room round it, or a click beside it would be refused.
  const roomy = found.filter(f => { const c = Math.floor(f.z / step) * n + Math.floor(f.x / step); return [1, -1, n, -n].every(d => free[c + d]); }), rich = roomy.filter(f => f.what);
  for (const { score: _, ...s } of (rich.length ? rich : roomy.length ? roomy : found).sort((a, b) => b.score - a.score)) { if (best.length >= MOST) break; if (best.every(b => dist(b.x, b.z, s.x, s.z) >= APART)) best.push(s); }
  return { area: { n, step, free }, best };
}

let last: { world: World; who: number; until: number; sites: Sites } | null = null;
/** The answer for what is being placed now, or null when that is no town. */
export function sitesFor(game: Pick<Game, 'world' | 'ctx' | 'me' | 'placing'>): Sites | null {
  const p = game.placing;
  return p === 'town' ? sitesOf(game) : p && 'town' in p && p.town !== undefined ? sitesOf(game, p.town) : null;
}
/** For a new town, or for the wagons with this id. Worked out again every two seconds of the match. */
export function sitesOf(game: Pick<Game, 'world' | 'ctx' | 'me'>, id?: number): Sites | null {
  const { world } = game, who = id ?? -1, self = id === undefined ? undefined : world.towns.find(t => t.id === id);
  if (id !== undefined && !self) return null;
  if (!last || last.world !== world || last.who !== who || world.tick >= last.until || world.tick < last.until - LASTS) last = { world, who, until: world.tick + LASTS, sites: survey(game, self) };
  return last.sites;
}

/** What the sign over one of the best places says. */
export const signOf = (b: Best): string => (b.what ? capital(b.what) : 'Open ground');

/** Where the mouse points while a town is being placed: the order that a click there would give. The bar tells of it. */
const aimed = new WeakMap<World, CommandBody | null>();
export const aimAt = (world: World, body: CommandBody | null): void => { aimed.set(world, body); };
export const aimOf = (world: World): CommandBody | null => aimed.get(world) ?? null;
