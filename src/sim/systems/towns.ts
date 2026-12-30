/** Building, growth, burying and founding. */
import { seatOf } from './victory.ts';
import { RARES_DATA } from '../data/rares.ts';
import { knowsDeposit, knowsRuin, knowsTown } from '../view.ts';
import { AGES } from '../data/ages.ts';
import { BALANCE } from '../data/balance.ts';
import { BUILDINGS } from '../data/buildings.ts';
import { dist } from '../core/dmath.ts';
import { boost } from '../effects.ts';
import { allied, atPeace, cellOf, findTown, inside, moundFoot, seconds, shapeMound, stepsOf, TICKS_PER_SECOND, TOWN_RADIUS, TOWN_SPACING } from '../geometry.ts';
import { hasPath } from '../path.ts';
import { addTown, joinRoad, fullWalls } from '../spawn.ts';
import { dockProblem } from '../water.ts';
import { byLandmark, countBuildings, giftLevel, handsShort, homesIn, peopleOf } from '../town.ts';
import { GIFT_KINDS, Ground, type Age, type BuildingKind, type GiftKind, type Goods, type PlayerId, type Rare, type Town, type World } from '../types.ts';
import { landmarkGap } from './landmarks.ts';
import { ALL, lacks, NOT_YET, pay, priced, type SimContext, type System } from './system.ts';

/** Why a player cannot give a town orders, or null. */
export const owned = (world: World, id: number, player: number): string | null => {
  const t = findTown(world, id);
  if (!t) return 'That town is gone';
  if (t.owner !== player) return 'That is not your town';
  if (t.free) return 'A free town takes no orders';
  if (t.captor !== null) return 'Decide what to do with this town first';
  if (t.trek) return 'The town is on the move';
  return world.tick < t.resistsUntil ? `Its people resist for ${Math.ceil((t.resistsUntil - world.tick) / TICKS_PER_SECOND)} more seconds` : null;
};
const isGift = (kind: string): kind is GiftKind => (GIFT_KINDS as readonly string[]).includes(kind);

/** What a building and a new town cost this nation. */
export const buildCost = (world: World, player: number, kind: BuildingKind): Partial<Goods> => priced(BUILDINGS[kind].cost, boost(world, player, 'build-cost'));
export const foundCost = (world: World, player: number): Partial<Goods> => priced(BALANCE.town.found, boost(world, player, 'found-cost'));

/** The age a town would turn into next, and what stands in the way. Shared with the interface. */
export function turningNeeds(world: World, town: Town): { to: Age; reason: string | null } {
  const to = Math.min(town.age + 1, world.config.maxAge) as Age;
  const a = AGES[to];
  let reason: string | null = null;
  if (town.age >= world.config.maxAge) reason = 'This is the last age of the match';
  else if (town.turning) reason = 'The Turning has begun';
  else if (!town.capital && town.age >= (world.towns.find(t => t.owner === town.owner && t.capital)?.age ?? 0)) reason = 'The capital must turn first';
  else if (town.people < a.people) reason = handsShort(world, town, 0, a.people);
  else reason = lacks(world.players[town.owner].goods, a.cost);
  if (!reason && town.plots.filter(p => p && p.progress >= 1 && isGift(p.kind)).length < BALANCE.turning.burials) reason = `Needs three finished buildings to ${town.wagons ? 'load' : 'bury'}`;
  return { to, reason };
}

/** A nation whose capital went up with its wagons. The next town it founds is its seat, and a countdown may hang on that. */
export const seatless = (world: World, player: PlayerId): boolean => world.players[player].burned !== undefined && !seatOf(world, player);
/** Whether this nation may found a town in this cell, as far as borders go. Those who look for a new seat may cross the land of friends and of nobody. */
export const mayFound = (world: World, player: PlayerId, cell: number): boolean => {
  const o = world.land[cell] - 1;
  return o === player || (seatless(world, player) && world.players[player].sight[cell] > 0 && (o < 0 || allied(world, o, player) || atPeace(world, o, player)));
};
/** Why no town can stand here, or null. Goods and people are another matter. */
export function siteProblem(world: World, ctx: SimContext, player: number, x: number, z: number, short: string | null = null): string | null {
  if (Number.isFinite(x) && Number.isFinite(z) && inside(world.map, x, z, 44) && !mayFound(world, player, cellOf(world.map, x, z))) return seatless(world, player) ? 'Only where you have been, and not in the land of an enemy' : 'You can only settle land your towns can see';
  const bad = groundProblem(world, player, x, z);
  // The place looked free to them, so they are told why it is not.
  if (bad) return groundProblem(world, player, x, z, undefined, true) ?? 'Somebody you have not found yet lives too near';
  // What is short comes before the search for a way, which takes longest.
  if (short) return short;
  // A town whose goods can never arrive would be money thrown away: river islands have no ford.
  const capital = world.towns.find(t => t.owner === player && t.capital);
  return capital && hasPath(world, ctx, x, z, capital.x, capital.z, player) ? null : 'No cart could reach the capital from there';
}
/** What is wrong with a place, whoever's land it is, or null. `self` is a town that means to move there, and `asked` leaves out whatever that nation does not know of. */
export function groundProblem(world: World, player: number, x: number, z: number, self?: Town, asked = false): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !inside(world.map, x, z, 44)) return 'Too close to the edge of the land';
  if (world.map.ground[cellOf(world.map, x, z)] === Ground.Water) return 'Too wet to settle';
  if (world.towns.some(t => t !== self && dist(t.x, t.z, x, z) < TOWN_SPACING && (!asked || knowsTown(world, player, t)))) return 'Too close to another town';
  // Only what they know of. Anything else would give its place away.
  const under = world.map.deposits.find(d => d.good in RARES_DATA && dist(d.x, d.z, x, z) < BALANCE.rares.clear && knowsDeposit(world, player, d));
  if (under) return `The town would cover the ${RARES_DATA[under.good as Rare].name.toLowerCase()} there. Stand a little further off, and your people can work it`;
  if (byLandmark(world, x, z, landmarkGap(world))) return 'Too close to a landmark';
  // Wagons only have to keep off its slope. They dig nothing and stay for a while.
  return world.ruins.some(r => dist(r.x, r.z, x, z) < (self ? moundFoot(r.layers.length) + TOWN_RADIUS + 4 : TOWN_SPACING) && (!asked || knowsRuin(world, player, r))) ? `Too close to an old mound${self ? '' : '. Settle that instead'}` : null;
}

/** Why this nation may found no town anywhere, or null. Whoever lost the wagons of the capital may always make new ones. */
export const townsFull = (world: World, player: PlayerId): string | null =>
  world.towns.filter(t => t.owner === player && !t.free).length >= BALANCE.town.max && !seatless(world, player) ? 'A nation holds six towns at most' : null;

export const towns: System = {
  name: 'towns',
  handlers: {
    build: {
      check(world, c) {
        const bad = owned(world, c.townId, c.player);
        if (bad) return bad;
        const t = findTown(world, c.townId)!, b = BUILDINGS[c.kind];
        if (!b) return 'Nobody knows how to build that';
        if (b.soon) return NOT_YET;
        if (!Number.isInteger(c.plot) || c.plot < 0 || c.plot >= t.plots.length) return 'There is no such plot';
        if (t.plots[c.plot]) return 'That plot is taken';
        if (c.kind === 'dock') { const dry = dockProblem(world.map, t); if (dry) return dry; }
        if (t.turning) return 'Wait for the Turning to end';
        if (t.age < b.age) return `${t.name} must reach the ${AGES[b.age].name} first`;
        return lacks(world.players[c.player].goods, buildCost(world, c.player, c.kind));
      },
      run(world, c) {
        pay(world.players[c.player].goods, buildCost(world, c.player, c.kind));
        findTown(world, c.townId)!.plots[c.plot] = { kind: c.kind, progress: 0, health: BUILDINGS[c.kind].health };
      },
    },
    'clear-plot': {
      check: (world, c) => owned(world, c.townId, c.player) ?? (findTown(world, c.townId)!.turning ? 'Wait for the Turning to end' : findTown(world, c.townId)!.plots[c.plot] ? null : 'That plot is empty'),
      run(world, c) { findTown(world, c.townId)!.plots[c.plot] = null; },
    },
    'set-priority': {
      check: (world, c) => owned(world, c.townId, c.player) ?? (['food', 'building', 'war'].includes(c.priority) ? null : 'Unknown priority'),
      run(world, c) { findTown(world, c.townId)!.priority = c.priority; },
    },
    turn: {
      check(world, c) {
        const bad = owned(world, c.townId, c.player);
        if (bad) return bad;
        const t = findTown(world, c.townId)!, { reason } = turningNeeds(world, t);
        if (reason) return reason;
        if (!Array.isArray(c.bury) || c.bury.length !== BALANCE.turning.burials || new Set(c.bury).size !== c.bury.length) return 'Choose three different buildings to bury';
        for (const p of c.bury) { const b = t.plots[p]; if (!b || b.progress < 1 || !isGift(b.kind)) return 'That building leaves no gift'; }
        return null;
      },
      run(world, c, ctx) {
        const t = findTown(world, c.townId)!, to = (t.age + 1) as Age;
        pay(world.players[c.player].goods, AGES[to].cost);
        const ticks = seconds(BALANCE.turning.seconds * boost(world, c.player, 'turning-time'));
        t.turning = { to, bury: [...c.bury], ticks, ticksLeft: ticks };
        ctx.events.push({ type: 'turning-started', townId: t.id, to });
      },
    },
    'found-town': {
      check(world, c, ctx) {
        const bad = owned(world, c.fromId, c.player);
        if (bad) return bad;
        const full = townsFull(world, c.player);
        if (full) return full;
        const people = handsShort(world, findTown(world, c.fromId)!, BALANCE.town.settlers, 6);
        return siteProblem(world, ctx, c.player, c.x, c.z, people ?? lacks(world.players[c.player].goods, foundCost(world, c.player)));
      },
      run(world, c, ctx) {
        const from = findTown(world, c.fromId)!;
        pay(world.players[c.player].goods, foundCost(world, c.player));
        from.people -= BALANCE.town.settlers;
        const town = addTown(world, c.player, c.x, c.z, false, BALANCE.town.settlers), p = world.players[c.player];
        if (p.burned && town.wagons && !seatOf(world, c.player)) town.seat = c.player;
        const capital = world.towns.find(t => t.owner === c.player && t.capital)!;
        joinRoad(world, ctx, town, capital);
        ctx.events.push({ type: 'town-founded', townId: town.id }, { type: 'terrain-changed', x: town.x, z: town.z, radius: moundFoot(0) + 12 });
      },
    },
  },

  run(world, ctx) {
    for (const t of world.towns) {
      if (!t.trek) for (let i = 0; i < t.plots.length; i++) {
        const b = t.plots[i];
        if (!b || b.progress >= 1) continue;
        b.progress = Math.min(1, b.progress + 1 / seconds(BUILDINGS[b.kind].time * boost(world, t.owner, 'build-time')));
        if (b.progress > 1 - 1e-9) { b.progress = 1; ctx.events.push({ type: 'built', townId: t.id, plot: i, kind: b.kind }); }
      }

      const mend = giftLevel(t, 'kiln');
      if (mend > 0) for (let i = 0; i < t.walls.length; i++) if (t.walls[i] > 0) t.walls[i] = Math.min(AGES[t.age].wall, t.walls[i] + (BALANCE.gifts.wallMend * mend * boost(world, t.owner, 'mend')) / TICKS_PER_SECOND);

      const pace = BALANCE.growth / AGES[t.age].growth / boost(world, t.owner, 'growth') / (1 + 0.25 * (countBuildings(t, 'well') > 0 ? 1 : 0) + 0.25 * Math.max(0, giftLevel(t, 'well') - 1));
      if (world.tick % seconds(pace) === 0 && !t.hungry && world.tick >= t.resistsUntil && peopleOf(world, t) < homesIn(t) && t.captor === null) t.people++;

      if (t.turning && --t.turning.ticksLeft <= 0) {
        const { to, bury } = t.turning;
        const buried = bury.map(p => ({ kind: t.plots[p]!.kind as GiftKind, broken: false, studied: false })), old = t.layers.find(l => l.age === t.age);
        // A town on an old mound may have a layer of this age already. What it buries joins it, so no mound ever has two of one age.
        if (old) old.buried.push(...buried); else t.layers.push({ age: t.age, buried });
        for (const p of bury) t.plots[p] = null;
        t.age = to; t.turning = null; t.walls = fullWalls(to);
        shapeMound(world.map, t.x, t.z, t.baseHeight, stepsOf(t));
        ctx.events.push({ type: 'turning-finished', townId: t.id, to }, { type: 'terrain-changed', x: t.x, z: t.z, radius: moundFoot(stepsOf(t)) + 12 });
        for (const s of ALL) s.onTurned?.(world, ctx, t);
      }
    }
  },
};
