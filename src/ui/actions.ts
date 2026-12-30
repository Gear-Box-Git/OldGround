/** Everything a button or a key can do, in one place, so that both always agree. */
import { BALANCE } from '../sim/data/balance.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { flies, unitOf, walks } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { laneCost, roadCapacity } from '../sim/systems/roads.ts';
import { handsShort, nearestTown } from '../sim/town.ts';
import { sparePlot } from '../sim/systems/plans.ts';
import { foundCost, townsFull, turningNeeds } from '../sim/systems/towns.ts';
import { GOODS, type Company, type Goods, type Road, type Town, type Work } from '../sim/types.ts';
import { NOT_YET, type CommandBody } from '../sim/index.ts';
import { WORK } from '../sim/validate.ts';
import { count, listed } from './dom.ts';
import type { Action } from './keys.ts';
import type { Game } from './panel.ts';

/** `why` says what stands in the way, or null. */
export interface Deed { label: string; about: string; why: string | null; run(): void }

export const price = (c: Partial<Goods>): string => listed(GOODS.filter(g => c[g]).map(g => `${c[g]} ${g}`));
export { NOT_YET };

/** `never` says why this work can neither start nor be planned. `wait` says what it has to wait for if it is ordered now. Both are null when it can start. */
export function prospect(game: Game, work: Work): { never: string | null; wait: string | null } {
  const now = game.why(work), never = now === null ? null : game.why({ type: 'plan', work, now: false });
  return { never, wait: never ? null : now };
}
/** Whether an order is work that can wait on the list of plans. */
export const isWork = (body: CommandBody): body is Work => (WORK as readonly string[]).includes(body.type);
/** Starts the work now if that is possible, and plans it if not. `later` puts it at the end of the list in any case. False when it cannot be done at all. */
export function arrange(game: Game, work: Work, later = false): boolean {
  // The simulation decides, because by the time it hears this the goods may be spent.
  const now = later ? null : game.why(work), plan: CommandBody = { type: 'plan', work, now: !later }, why = game.why(plan);
  if (why) { game.tell(why, { bad: true }); return false; }
  game.send(plan);
  // What it waits for stands beside it on the list, which counts what the plans before it need as well.
  if (now) game.tell('Planned. It starts by itself');
  return true;
}
/** Why there is no plot for another building, or null. */
export const noPlot = (game: Game, t: Town): string | null => (sparePlot(game.world, t) >= 0 ? null : t.plots.includes(null) ? 'Every free plot has something planned on it' : 'No plot is free. Pull something down first');

/** The selected town, or the capital. */
export const shownTown = (game: Game): Town | undefined => game.world.towns.find(t => game.selected.has(t.id)) ?? game.world.towns.find(t => t.owner === game.me && t.capital);
export const myCapital = (game: Game): Town | undefined => game.world.towns.find(t => t.owner === game.me && t.capital);
export const picked = (game: Game): Company[] => game.world.companies.filter(c => c.owner === game.me && game.selected.has(c.id));
export const pickedRoad = (game: Game): Road | undefined => game.world.roads.find(r => r.owner === game.me && game.selected.has(r.id));

/** Every company that marches on land. Ships and aircraft have places of their own, and scouts are nobody's army. */
export const landArmy = ({ world, me }: Pick<Game, 'world' | 'me'>): Company[] => world.companies.filter(c => c.owner === me && !c.scouts && walks(c) && c.state !== 'broken' && c.state !== 'mustering');
/** Why there is no army to pick. */
export function noArmy({ world, me }: Pick<Game, 'world' | 'me'>): string {
  const mine = world.companies.filter(c => c.owner === me);
  if (mine.some(c => walks(c) && !c.scouts && c.state === 'mustering')) return 'Your soldiers are still getting ready';
  if (mine.some(c => walks(c) && !c.scouts)) return 'All your soldiers are on the run';
  if (mine.some(c => !walks(c))) return 'You have ships or aircraft, but no soldiers on land. Click those one by one';
  return mine.length ? 'You have only scouts. Call up soldiers in a town with a barracks' : 'You have no soldiers yet';
}

/** What a company is called, by the gear it carries. */
export const kindName = (c: Company): string => (c.scouts ? 'Scouts' : unitOf(c).name);
export const kindDoes = (c: Company): string => (c.scouts ? 'They look round, claim what lies under a smoke, and harm no one but other soldiers.' : unitOf(c).does);

/** How wide a company stands. */
export const SHAPES = [
  { name: 'Wide line', about: 'Covers the most ground', of: (men: number) => Math.ceil(men / 2) },
  { name: 'Close ranks', about: 'The usual way to stand', of: (men: number) => Math.ceil(men / 3) },
  { name: 'Deep column', about: 'Narrow, for gates and fords', of: (men: number) => Math.max(2, Math.ceil(men / 6)) },
] as const;
export const shapeOf = (c: Company): number => { let best = 0; SHAPES.forEach((s, i) => { if (Math.abs(s.of(c.maxMen) - c.frontage) < Math.abs(SHAPES[best].of(c.maxMen) - c.frontage)) best = i; }); return best; };
/** Companies of different sizes need different widths, so this may be more than one order. */
export function setShape(game: Game, companies: readonly Company[], shape: number): void {
  const wide = new Map<number, number[]>();
  for (const c of companies) { const f = Math.min(20, Math.max(2, SHAPES[shape].of(c.maxMen))); wide.set(f, [...wide.get(f) ?? [], c.id]); }
  for (const [frontage, companyIds] of wide) game.send({ type: 'set-frontage', companyIds, frontage });
}

export function startTurning(game: Game, t: Town): void { game.menu = 'none'; game.placing = null; game.burying = { townId: t.id, plots: (put.get(t) ?? []).filter(i => { const b = t.plots[i]; return b !== null && b.progress >= 1 && b.kind in GIFTS; }) }; game.cutTown = t.id; }
/** What was chosen to be buried before the player went away again. */
const put = new WeakMap<Town, number[]>();
export function stopTurning(game: Game, keep = true): void { const b = game.burying, t = b && game.world.towns.find(t => t.id === b.townId); if (t) put.set(t, keep ? [...b!.plots] : []); game.burying = null; game.cutTown = null; }

/** What an action would do now, or with `later` after everything else, or null when it means nothing for what is selected. */
export function deed(game: Game, action: Action, later = false): Deed | null {
  const { world, me } = game, companies = picked(game), companyIds = companies.map(c => c.id);
  const shown = shownTown(game), town = shown?.owner === me && shown.captor === null && !shown.free ? shown : undefined;
  const order = (label: string, about: string, body: CommandBody): Deed => ({ label, about, why: game.why(body), run: () => game.send(body) });
  const work = (label: string, about: string, body: Work): Deed => { const { never, wait } = prospect(game, body); return { label, about: wait ? `${about}. ${wait}. Click to plan it` : about, why: never, run: () => { arrange(game, body, later); } }; };
  const pickTown = (t: Town): void => { if (!game.selected.has(t.id)) game.select([t.id]); };
  switch (action) {
    case 'build': return town && !town.turning ? { label: 'Build', about: `Raise a building. ${town.plots.filter(p => p === null).length} of ${town.plots.length} plots are free`, why: null, run() { const open = game.menu === 'build' && game.selected.has(town.id); pickTown(town); game.menu = open ? 'none' : 'build'; } } : null;
    case 'muster': return town && !town.turning ? { label: 'Call up', about: 'Take people from the fields and make them soldiers', why: null, run() { const open = game.menu === 'muster' && game.selected.has(town.id); pickTown(town); game.menu = open ? 'none' : 'muster'; } } : null;
    case 'turn': return town && !town.turning && town.age < world.config.maxAge ? { label: 'Turn', about: turningNeeds(world, town).reason ?? `Choose three buildings to ${town.wagons ? 'load onto wagons' : 'bury'}, and rise to the next age`, why: null, run() { if (game.burying) stopTurning(game); else { pickTown(town); startTurning(game, town); } } } : null;
    case 'towns': return { label: 'Your towns', about: 'How each of your towns is doing', why: null, run() { const open = game.menu === 'towns'; game.select([]); game.placing = null; game.menu = open ? 'none' : 'towns'; } };
    case 'found': {
      const home = myCapital(game); if (!home) return null;
      const f = foundCost(world, me), short = GOODS.filter(g => world.players[me].goods[g] < (f[g] ?? 0)), many = BALANCE.town.settlers + 6;
      return { label: 'Found a town', about: `Costs ${price(f)}, and ${BALANCE.town.settlers} people move there${short.length ? `. Needs ${price(Object.fromEntries(short.map(g => [g, f[g]])))}. You can plan it now` : home.people < many ? `. ${handsShort(world, home, BALANCE.town.settlers, 6)}. You can plan it now` : ''}`, why: townsFull(world, me), run() { game.menu = 'none'; if (game.burying) stopTurning(game); game.cutTown = null; game.placing = 'town'; game.renderer.zoomTo(300); } };
    }
    case 'lane': {
      const road = pickedRoad(game) ?? world.roads.find(r => r.a === town?.id && r.owner === me && r.way !== 'sea'); if (!road || road.way === 'sea') return null;
      return work('Add a lane', `This road carries ${Math.round(roadCapacity(world, road))} goods a minute. For ${price(laneCost(world, road))}, another lane carries ${Math.round(roadCapacity(world, road) / road.lanes)} more`, { type: 'add-lane', roadId: road.id });
    }
    case 'charge': return companies.some(walks) ? order('Charge', 'Run at the enemy and hit hard. It tires them', { type: 'charge', companyIds }) : null;
    case 'halt': return companies.length ? order('Halt', 'Stop and hold this ground', { type: 'halt', companyIds }) : null;
    case 'dismiss': {
      if (!companies.length) return null;
      // Aircraft are never sent to the fields: to land them is what is meant.
      const wings = companies.filter(flies).map(c => c.id), rest = companies.filter(c => !flies(c)), land: CommandBody = { type: 'halt', companyIds: wings };
      if (!rest.length) return order('Back to the airfield', 'They land, fill up and wait for orders', land);
      const home: CommandBody = { type: 'send-home', companyIds: rest.map(c => c.id), queue: later }, towns = [...new Set(rest.map(c => (world.towns.find(t => t.id === c.homeId && t.owner === me) ?? nearestTown(world, me, c.x, c.z))?.name).filter((n): n is string => !!n))];
      const one = rest.length === 1, famed = rest.filter(c => c.rank > 0).length;
      return { label: 'Send home', about: `${one ? 'This company' : `These ${count(rest.length)} companies`} ${one ? 'is' : 'are'} dissolved, and the people go back to work in ${towns.length > 3 ? 'the towns they came from' : listed(towns)}, or in the first of your towns they come to${famed ? `. ${one ? 'Its rank is' : `The rank of ${famed === rest.length ? 'all of them' : count(famed)} is`} lost` : ''}${wings.length ? '. The aircraft only go back to their airfield' : ''}`,
        why: game.why(home), run: () => { game.send(home); if (wings.length && !game.why(land)) game.send(land); } };
    }
    case 'drop': return companies.some(c => c.queue.length) ? order('Drop last order', 'Takes back the last order that still waits. Hold Shift to give more', { type: 'drop-order', companyIds }) : null;
    case 'shape': return companies.length ? { label: 'Formation', about: 'How wide each company stands', why: null, run: () => setShape(game, companies, (shapeOf(companies[0]) + 1) % SHAPES.length) } : null;
    case 'guard': {
      if (!companies.length) return null;
      const x = companies.reduce((n, c) => n + c.x, 0) / companies.length, z = companies.reduce((n, c) => n + c.z, 0) / companies.length;
      const cart = world.carts.filter(k => k.owner === me).sort((a, b) => Number(b.cargo === 'bread') - Number(a.cargo === 'bread') || dist(a.x, a.z, x, z) - dist(b.x, b.z, x, z))[0];
      return cart ? order('Guard the carts', 'Walk with the nearest cart and keep raiders off it', { type: 'guard', companyIds, targetId: cart.id, queue: later }) : null;
    }
    default: return null;
  }
}

/** Does it, or says why not. */
export function act(game: Game, action: Action, later = false): void {
  const d = deed(game, action, later);
  if (d?.why) game.tell(d.why, { bad: true }); else d?.run();
}
