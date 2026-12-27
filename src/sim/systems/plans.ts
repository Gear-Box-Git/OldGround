/**
 * Planned work: what a player wants done as soon as it can be. One list for the
 * whole nation, because one store pays for it all.
 *
 * A plan costs nothing until its work starts. The list is gone through from the
 * top. What a plan still needs is set aside, so work further down starts only
 * with what is left over, and never eats what an earlier plan is saving for.
 */
import { hasMounts } from '../town.ts';
import { BALANCE } from '../data/balance.ts';
import { BUILDINGS } from '../data/buildings.ts';
import { LANDMARKS } from '../data/landmarks.ts';
import { UNITS } from '../data/units.ts';
import { WAYS } from '../data/ways.ts';
import { dist } from '../core/dmath.ts';
import type { Handler, CommandType } from '../commands.ts';
import { capitalOf, findRoad, findTown, TOWN_SPACING } from '../geometry.ts';
import { AGES } from '../data/ages.ts';
import { GOODS, type BuildingKind, type Goods, type Plan, type PlayerId, type Town, type Work, type World } from '../types.ts';
import { dockProblem } from '../water.ts';
import { laneCost, railCost } from './roads.ts';
import { lookoutProblem, lookoutsAllowed } from './lookouts.ts';
import { findRuin, ruinProblem, settleCost } from './ruins.ts';
import { ALL, every, lacks, newId, noGoods, NOT_YET, type SimContext, type System } from './system.ts';
import { fullStrength, musterCost } from './combat.ts';
import { buildCost, foundCost, owned, siteProblem } from './towns.ts';

/** More than this is no longer a plan that anyone can read. */
export const MOST_PLANS = 20;
/** Ticks between two looks at the list. */
const EVERY = 5;

/** What a piece of work costs when it starts. */
export function workCost(world: World, w: Work, player: PlayerId): Partial<Goods> {
  switch (w.type) {
    case 'build': return buildCost(world, player, w.kind);
    case 'muster': return musterCost(world, player, w.kind, findTown(world, w.townId)?.age ?? 0, w.standing);
    case 'add-lane': { const road = findRoad(world, w.roadId); return road ? laneCost(world, road) : {}; }
    case 'lay-rails': { const road = findRoad(world, w.roadId); return road ? railCost(world, road) : {}; }
    case 'build-road': return BALANCE.roads.newRoadCost;
    case 'found-town': return foundCost(world, player);
    case 'settle-ruin': return settleCost(world, player);
    case 'build-lookout': return BALANCE.lookout.cost;
    case 'build-landmark': return LANDMARKS[w.kind].cost;
  }
}

const handler = (type: CommandType): Handler<CommandType> | undefined => { for (const s of ALL) { const h = s.handlers?.[type]; if (h) return h as unknown as Handler<CommandType>; } return undefined; };
const checkNow = (world: World, w: Work, player: PlayerId, ctx: SimContext): string | null => { const h = handler(w.type); return h ? h.check(world, { ...w, player }, ctx) : NOT_YET; };

/** Plots that a plan already counts on. */
export const plannedPlots = (world: World, town: Town): number[] => world.players[town.owner].plans.flatMap(p => (p.work.type === 'build' && p.work.townId === town.id ? [p.work.plot] : []));
/** The first plot that is neither built on nor spoken for, or -1. */
export const sparePlot = (world: World, town: Town): number => { const taken = plannedPlots(world, town); return town.plots.findIndex((b, i) => !b && !taken.includes(i)); };

/** The building stands, is going up or is planned. */
const comes = (world: World, t: Town, kind: BuildingKind): boolean => t.plots.some(p => p?.kind === kind) || world.players[t.owner].plans.some(p => p.work.type === 'build' && p.work.townId === t.id && p.work.kind === kind);
const sameRoad = (a: Work, b: Work): boolean => a.type === 'build-road' && b.type === 'build-road' && a.fromId === b.fromId && a.toId === b.toId;

/** Why this can never be planned, however long the player waits, or null. Goods, people and unfinished work do not count: a plan waits for those. */
function hopeless(world: World, w: Work, player: PlayerId, ctx: SimContext): string | null {
  const { plans } = world.players[player];
  switch (w.type) {
    case 'build': {
      const bad = owned(world, w.townId, player);
      if (bad) return bad;
      const t = findTown(world, w.townId)!, b = BUILDINGS[w.kind];
      if (b.soon) return NOT_YET;
      if (w.plot >= t.plots.length) return 'There is no such plot';
      if (t.plots[w.plot]) return 'That plot is taken';
      if (plannedPlots(world, t).includes(w.plot)) return 'Something is planned there already';
      if (w.kind === 'dock') { const dry = dockProblem(world.map, t); if (dry) return dry; }
      return (t.turning?.to ?? t.age) < b.age ? `${t.name} must reach the ${AGES[b.age].name} first` : null;
    }
    case 'muster': {
      const bad = owned(world, w.townId, player);
      if (bad) return bad;
      const t = findTown(world, w.townId)!, u = UNITS[w.kind];
      if (u.soon) return NOT_YET;
      if (w.standing && (t.turning?.to ?? t.age) < 3) return `Standing troops need the ${AGES[3].name}`;
      if ((t.turning?.to ?? t.age) < u.age) return `${t.name} must reach the ${AGES[u.age].name} first`;
      return comes(world, t, u.from) || hasMounts(world, player, w.kind, t.turning?.to ?? t.age) ? null : `Needs ${u.from === 'airfield' ? 'an' : 'a'} ${u.from}`;
    }
    case 'add-lane': {
      const road = findRoad(world, w.roadId);
      if (!road || road.owner !== player) return 'That is not your road';
      const lanes = road.lanes + (road.laneProgress >= 0 ? 1 : 0) + plans.filter(p => p.work.type === 'add-lane' && p.work.roadId === road.id).length;
      return lanes >= WAYS[road.way].maxLanes ? 'This road is as wide as it can be' : null;
    }
    case 'lay-rails': {
      if (plans.some(p => p.work.type === 'lay-rails' && p.work.roadId === w.roadId)) return 'Rails are planned here already';
      const road = findRoad(world, w.roadId), why = checkNow(world, w, player, ctx);
      return why === lacks(world.players[player].goods, workCost(world, w, player)) || (road?.way === 'road' && road.owner === player && road.laneProgress >= 0 && (capitalOf(world, player)?.age ?? 0) >= 4) ? null : why;
    }
    case 'build-road': {
      if (plans.some(p => sameRoad(p.work, w))) return 'That road is planned already';
      const why = checkNow(world, w, player, ctx);
      return why === lacks(world.players[player].goods, workCost(world, w, player)) ? null : why;
    }
    case 'found-town': {
      const sites = plans.flatMap(p => (p.work.type === 'found-town' ? [p.work] : []));
      if (townsToCome(world, player) >= BALANCE.town.max) return 'A nation holds six towns at most';
      if (sites.some(s => dist(s.x, s.z, w.x, w.z) < TOWN_SPACING)) return 'Too close to a town you have planned';
      return owned(world, w.fromId, player) ?? siteProblem(world, ctx, player, w.x, w.z);
    }
    case 'settle-ruin': {
      // Nobody needs to be there yet: the settlers wait for the scouts.
      if (plans.some(p => p.work.type === 'settle-ruin' && p.work.ruinId === w.ruinId)) return 'You have planned to settle there';
      if (townsToCome(world, player) >= BALANCE.town.max) return 'A nation holds six towns at most';
      return owned(world, w.fromId, player) ?? (findRuin(world, w.ruinId) ? null : 'Someone has settled there already');
    }
    case 'build-lookout': {
      const sites = plans.flatMap(p => (p.work.type === 'build-lookout' ? [p.work] : [])), most = lookoutsAllowed(world, player);
      if (sites.some(s => dist(s.x, s.z, w.x, w.z) < BALANCE.lookout.apart)) return 'Too close to a lookout you have planned';
      return lookoutProblem(world, ctx, player, w.x, w.z) ?? (world.lookouts.filter(l => l.owner === player).length + sites.length >= most ? `You can keep ${most} lookouts: ${BALANCE.lookout.perTown} for each town` : null);
    }
    case 'build-landmark': {
      if (plans.some(p => p.work.type === 'build-landmark' && p.work.kind === w.kind)) return 'That landmark is planned already';
      const why = checkNow(world, w, player, ctx);
      return why === lacks(world.players[player].goods, workCost(world, w, player)) ? null : why;
    }
  }
}

/** Towns a nation has, and those it has planned. */
const townsToCome = (world: World, player: PlayerId): number => world.towns.filter(t => t.owner === player && !t.free).length + world.players[player].plans.filter(p => p.work.type === 'found-town' || p.work.type === 'settle-ruin').length;

/** The town or road is gone, or somebody else's now, or the road is as good as it gets, or someone has finished the landmark, so nothing can come of the plan. */
function lost(world: World, w: Work, player: PlayerId): boolean {
  const mine = (id: number): Town | undefined => { const t = findTown(world, id); return t && t.owner === player && !t.free ? t : undefined; };
  switch (w.type) {
    case 'build': case 'muster': return !mine(w.townId);
    case 'add-lane': { const road = findRoad(world, w.roadId); return road?.owner !== player || road.lanes + (road.laneProgress >= 0 ? 1 : 0) >= WAYS[road.way].maxLanes; }
    case 'lay-rails': { const road = findRoad(world, w.roadId); return road?.owner !== player || road.way !== 'road' || road.rails !== undefined; }
    case 'build-road': return !mine(w.fromId) || !mine(w.toId)?.capital || world.roads.filter(r => r.a === w.fromId && r.b === w.toId && r.way !== 'sea').length >= BALANCE.roads.maxRoutes;
    case 'found-town': return !mine(w.fromId);
    case 'settle-ruin': return !mine(w.fromId) || !findRuin(world, w.ruinId);
    case 'build-lookout': return false;
    case 'build-landmark': return !mine(w.townId) || world.landmarks.some(l => l.kind === w.kind && l.progress >= 1);
  }
}

/** Waiting alone will not help: the player has to do something first, or drop it. It stays on the list and says so, but holds nothing up. */
function stuck(world: World, ctx: SimContext, w: Work, player: PlayerId): boolean {
  if (w.type === 'found-town') return siteProblem(world, ctx, player, w.x, w.z, OPEN) !== OPEN;
  if (w.type === 'settle-ruin') { const r = findRuin(world, w.ruinId); return !r || ruinProblem(world, ctx, player, r, OPEN) !== OPEN; }
  if (w.type === 'build-lookout') return lookoutProblem(world, ctx, player, w.x, w.z) !== null;
  if (w.type === 'build-landmark') { const why = checkNow(world, w, player, ctx); return why !== null && why !== lacks(world.players[player].goods, workCost(world, w, player)); }
  const t = w.type === 'build' || w.type === 'muster' ? findTown(world, w.townId) : undefined;
  return !!t && (w.type === 'build' ? t.plots[w.plot] !== null : w.type === 'muster' && (fullStrength(world, player) || !(comes(world, t, UNITS[w.kind].from) || hasMounts(world, player, w.kind, t.age))));
}
/** Stands in for what is short, so that siteProblem stops before it looks for a way. */
const OPEN = 'open';

/**
 * Goes through a player's list from the top and says for each plan why it has to
 * wait, or null when it could start now. `start` may start the work there and then.
 */
function goThrough(world: World, ctx: SimContext, player: PlayerId, start?: (p: Plan) => void): { plan: Plan; why: string | null }[] {
  const { goods, plans } = world.players[player], held = noGoods(), calling = new Set<number>(), total = noGoods();
  return [...plans].map(plan => {
    const w = plan.work, cost = workCost(world, w, player);
    let why: string | null;
    // Companies are called up in turn, or a small one would forever take the people a big one waits for.
    if (w.type === 'muster' && calling.has(w.townId)) why = 'Waits for the company above it';
    else {
      // With what the plans before it need on top: that is how much has to come in before it starts.
      for (const g of GOODS) total[g] = cost[g] ? cost[g] + held[g] : 0;
      const own = lacks(goods, cost), sum = lacks(goods, total), all = sum && sum !== own ? `${sum}, with what stands above it` : own;
      // Asking takes longest once the goods are there, so ask only when the answer counts.
      why = all && !own ? all : checkNow(world, w, player, ctx);
      if (why === own) why = all;
    }
    if (why === null && start) { start(plan); return { plan, why }; }
    if (stuck(world, ctx, w, player)) return { plan, why };
    if (w.type === 'muster') calling.add(w.townId);
    for (const g of GOODS) held[g] += cost[g] ?? 0;
    return { plan, why };
  });
}
/** Every plan of a player, in order, with what it waits for. For the screen. */
export const outlook = (world: World, player: PlayerId, ctx: SimContext): { plan: Plan; why: string | null }[] => goThrough(world, ctx, player);

const known = (world: World, c: { player: PlayerId; planId: number }): string | null => (world.players[c.player].plans.some(p => p.id === c.planId) ? null : 'That is no longer planned');

export const plans: System = {
  name: 'plans',
  handlers: {
    plan: {
      check: (world, c, ctx) => (c.now && checkNow(world, c.work, c.player, ctx) === null ? null : world.players[c.player].plans.length >= MOST_PLANS ? `You can plan ${MOST_PLANS} things at most` : hopeless(world, c.work, c.player, ctx)),
      run(world, c, ctx) {
        const p = world.players[c.player];
        if (!c.now || checkNow(world, c.work, c.player, ctx) !== null) { p.plans.push({ id: newId(world), work: { ...c.work } }); return; }
        // Or the same road would be laid once more when its turn comes.
        p.plans = p.plans.filter(o => !sameRoad(o.work, c.work));
        handler(c.work.type)!.run(world, { ...c.work, player: c.player }, ctx);
      },
    },
    unplan: { check: known, run(world, c) { const p = world.players[c.player]; p.plans = p.plans.filter(x => x.id !== c.planId); } },
    'plan-first': { check: known, run(world, c) { const p = world.players[c.player], i = p.plans.findIndex(x => x.id === c.planId); p.plans.unshift(...p.plans.splice(i, 1)); } },
  },

  run(world, ctx) {
    for (const player of world.players) {
      // A computer that fills in for someone has plans of its own. Theirs wait until they are back.
      if (!player.plans.length || player.controller !== 'human' || !every(world, EVERY, player.id)) continue;
      player.plans = player.plans.filter(p => !lost(world, p.work, player.id));
      for (const { work: w } of player.plans) if (w.type === 'build') {
        // Something else was built there in the meantime: move over.
        const t = findTown(world, w.townId)!, spare = t.plots[w.plot] ? sparePlot(world, t) : -1;
        if (spare >= 0) w.plot = spare;
      }
      const done = new Set<number>();
      goThrough(world, ctx, player.id, p => { done.add(p.id); handler(p.work.type)!.run(world, { ...p.work, player: player.id }, ctx); });
      if (done.size) player.plans = player.plans.filter(p => !done.has(p.id));
    }
  },

  onPlayerOut(world, _ctx, player) { world.players[player].plans = []; },
};
