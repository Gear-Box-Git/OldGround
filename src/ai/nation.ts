/** Building, growing, burying, founding, roads and calling people up. */
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BATTLE } from '../sim/data/battle.ts';
import { BUILDINGS } from '../sim/data/buildings.ts';
import { unitAt, unitOf } from '../sim/data/units.ts';
import { WAYS } from '../sim/data/ways.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { cellOf, inside, TOWN_SPACING, WORKSITE_RADIUS } from '../sim/geometry.ts';
import type { CommandBody } from '../sim/commands.ts';
import { laneCost, railCost, roadLoad } from '../sim/systems/roads.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { buildCost, foundCost, turningNeeds } from '../sim/systems/towns.ts';
import { countBuildings, gatesOpen, hasMounts, homesIn, peopleOf } from '../sim/town.ts';
import { GIFT_KINDS, Ground, GOODS, type BuildingKind, type Company, type GiftKind, type Goods, type Town, type UnitKind } from '../sim/types.ts';
import { sightAt } from '../sim/view.ts';
import { canCrack } from '../sim/systems/siege.ts';
import { ruinProblem, settleCost } from '../sim/systems/ruins.ts';
import { seatOf } from '../sim/systems/victory.ts';
import { isLong, raceAgainst, severalLeft } from './rivals.ts';
import { armyMix, burialPlan, type FieldKind } from './characters.ts';
import { lostSeat, occupied, wantedRuin } from './land.ts';
import { near, nearest, power, powerOf, type Mind, type Spot } from './mind.ts';

const isGift = (k: BuildingKind): k is GiftKind => (GIFT_KINDS as readonly string[]).includes(k);
/** Standing or going up. */
const have = (t: Town, kind: BuildingKind): number => t.plots.filter(p => p?.kind === kind).length;

/** Stands in for goods and people that are short, which is all that a purchase may wait for. */
const OPEN = 'open';
/** Something to spend goods on. */
interface Want { cost: Partial<Goods>; body: CommandBody }

export function runNation(m: Mind): void {
  const { world, player, mine, capital, level } = m;
  const purse = { ...world.players[player].goods }, used = new Set<string>();
  for (const g of GOODS) purse[g] = Math.max(0, purse[g] - m.spent[g]);
  /** Buys it, or puts its price aside so that nothing less important eats it. */
  const buy = (w: Want | null, keep = true): boolean => {
    if (!w) return false;
    // One plot and one call-up for each town in a thought.
    const once = w.body.type === 'build' || w.body.type === 'muster' ? `${w.body.type} ${w.body.townId}` : '';
    if (used.has(once)) return false;
    const enough = GOODS.every(g => purse[g] >= (w.cost[g] ?? 0));
    if (enough && once) used.add(once);
    if (enough ? !m.say(w.body) : !(keep && level.saves)) return false;
    for (const g of GOODS) purse[g] = Math.max(0, purse[g] - (w.cost[g] ?? 0));
    return enough;
  };

  // Nothing else is worth a thing if a conquest runs out on the mound of our own capital.
  const seat = lostSeat(m);
  if (seat && capital && occupied(m, seat)) {
    const from = [...mine].sort((a, b) => b.people - a.people)[0];
    if (ruinProblem(world, m.ctx, player, seat, OPEN) === OPEN) buy({ cost: settleCost(world, player), body: { type: 'settle-ruin', fromId: from.id, ruinId: seat.id } });
  }
  for (const t of mine) {
    const choice = captureChoice(m, t);
    if (t.captor === player && m.say({ type: 'capture-choice', townId: t.id, choice }) && choice !== 'keep') { m.mine = m.mine.filter(o => o !== t); continue; }
    const danger = powerOf(near(m.foes, t, 110)), guard = powerOf(near(m.army, t, 110));
    // Soldiers now are worth more than anything later.
    if (danger > guard) buy(muster(m, t, true));
  }
  if (alarmed(m)) {
    // What lies under a capital can be broken from outside, but only by heavy guns.
    const roots = raceAgainst(m)!.clock.how === 'deep-roots' && m.army.filter(canCrack).length < 2;
    for (const t of mine) if (!t.turning && t.captor === null) buy(roots && t.age >= 4 ? muster(m, t, true, ['siege']) ?? muster(m, t, true) : muster(m, t, true));
  }
  const active = mine.filter(t => !t.turning && t.captor === null && world.tick >= t.resistsUntil).sort((a, b) => Number(b.capital) - Number(a.capital) || b.people - a.people);
  for (const t of active) {
    setPriority(m, t);
    if (peopleOf(world, t) >= homesIn(t) - 4 && have(t, 'house') < Math.min(housesIn(m), roomForHouses(t)) && !t.plots.some(p => p?.kind === 'house' && p.progress < 1) && sparesPlot(m, t)) buy(build(m, t, 'house'));
  }
  // People arrive town by town, so a well and another town are what makes a nation grow.
  if (level.grows > 2) for (const t of active) if (have(t, 'well') === 0) buy(build(m, t, 'well'));
  const settle = (): void => {
    if (!capital || capital.people < BALANCE.town.settlers + 8) return;
    // An old mound with someone waiting on it comes before any other place: it costs less, and there are gifts in it.
    const ruin = wantedRuin(m);
    if (ruin && occupied(m, ruin) && ruinProblem(world, m.ctx, player, ruin, OPEN) === OPEN) { buy({ cost: settleCost(world, player), body: { type: 'settle-ruin', fromId: capital.id, ruinId: ruin.id } }); return; }
    if (mine.length >= townsWanted(m)) return;
    const site = findSite(m, capital);
    // No good place in this handful of tries: keep the price ready for the next.
    if (site) buy({ cost: foundCost(world, player), body: { type: 'found-town', fromId: capital.id, ...site } });
    else if (level.saves) for (const g of GOODS) purse[g] = Math.max(0, purse[g] - (foundCost(world, player)[g] ?? 0));
  };
  if (mine.length < level.grows + level.mounds && (world.tick > 1200 || world.ruins.length)) settle();
  // A full road is work thrown away.
  const rails = capital !== undefined && capital.age >= 4;
  const widen = (): void => { for (const r of world.roads) if (r.owner === player && r.laneProgress < 0 && r.rails === undefined && roadLoad(world, r) >= 1) if (rails && r.way === 'road') buy({ cost: railCost(world, r), body: { type: 'lay-rails', roadId: r.id } }, false); else if (r.lanes < (r.way === 'road' ? 3 : WAYS[r.way].maxLanes)) buy({ cost: laneCost(world, r), body: { type: 'add-lane', roadId: r.id } }, level.grows > 2); };
  if (capital && capital.age > 0) widen();
  if (capital && active.includes(capital)) {
    const early = m.who.warFirst && capital.age >= 1;
    if (early) recruit(m, active, buy, 0.45);
    turn(m, capital, buy);
    // A nation that means to grow spares nobody until its second town stands.
    if (level.grows < 3 || capital.age > 0 || mine.length > 1) recruit(m, active, buy, capital.age === 0 ? 0.35 : 1);
  }
  if (capital) {
    if (!capital.trek) for (const t of active) if (!t.capital && !t.trek && !world.roads.some(r => r.a === t.id && r.b === capital.id && r.way !== 'sea')) buy({ cost: BALANCE.roads.newRoadCost, body: { type: 'build-road', fromId: t.id, toId: capital.id } });
    if (capital.age >= 1) settle(); else widen();
  }
  for (const t of active) if (!t.capital) turn(m, t, buy);
  for (const t of active) {
    if (level.tidy && !near(m.foes, t, 90).length && t.walls.some(h => h < AGES[t.age].wall * 0.6)) m.say({ type: 'repair-walls', townId: t.id });
    for (const kind of ['granary', 'well', 'kiln', 'market', 'shrine'] as const) if (t.plots.filter(p => !p).length > 3 && have(t, kind) === 0) { buy(build(m, t, kind), false); break; }
  }
}

/** Houses never take the plots that a capital needs for its three gifts, its soldiers and its docks. */
const roomForHouses = (t: Town): number => (t.capital ? t.plots.length - 6 - have(t, 'dock') : 8);
/** Whether the free plots are more than the town still needs for its next burial. Otherwise a house goes up on the very plot that was cleared of one. */
const sparesPlot = (m: Mind, t: Town): boolean => m.world.config.maxAge <= 2 || t.age >= m.world.config.maxAge || t.plots.filter(p => !p).length > 3 - t.plots.filter(p => p && isGift(p.kind)).length;

/** With stores that nobody uses up, hands are what is missing, and another town brings them. */
export function townsWanted(m: Mind): number {
  const goods = m.world.players[m.player].goods, least = m.level.grows > 1 ? Math.min(...GOODS.map(g => goods[g])) : 0;
  return isLong(m) && least > 1200 ? BALANCE.town.max : Math.min(m.level.towns, Math.max(1, m.who.towns + m.level.grows - 2)) + (least > 500 ? 2 : 0);
}

function build(m: Mind, t: Town, kind: BuildingKind): Want | null {
  const plot = t.plots.indexOf(null);
  return plot < 0 || t.age < BUILDINGS[kind].age ? null : { cost: buildCost(m.world, m.player, kind), body: { type: 'build', townId: t.id, plot, kind } };
}

function setPriority(m: Mind, t: Town): void {
  const goods = m.world.players[m.player].goods;
  // In a long match metal is dug for the next Turning too, when it is what holds that up.
  const age = m.capital?.age ?? 0, next = isLong(m) && age > 0 && age < m.world.config.maxAge ? AGES[age + 1].cost : null, part = (g: 'metal' | 'clay' | 'timber'): number => goods[g] / (next?.[g] ?? 1);
  const metal = goods.metal < 150 || (next !== null && part('metal') < 1 && part('metal') < Math.min(part('clay'), part('timber')) * (t.priority === 'war' ? 1.1 : 0.5));
  const priority = goods.grain < 50 ? 'food' : t.age >= 1 && metal && goods.clay > 200 ? 'war' : 'building';
  if (priority !== t.priority) m.say({ type: 'set-priority', townId: t.id, priority });
}

/** Minutes before a level leaves its second age. With seven ages ahead, whoever means to grow waits less, or a level that never waits is ahead by an age for the whole match. */
const lingers = (m: Mind): number => m.level.lingers * (m.world.config.maxAge > 2 && m.level.grows > 1 ? 0.6 : 1);

/** Raises what the plan wants buried, then saves for the Turning and begins it when nobody is near enough to walk in. */
function turn(m: Mind, t: Town, buy: (w: Want | null, keep?: boolean) => boolean): void {
  const { world } = m;
  if (t.age >= world.config.maxAge || (t.age > 0 && world.tick < lingers(m) * 600) || (!t.capital && t.age >= (m.capital?.age ?? 0))) return;
  const plan = burialPlan(world, t, m.who), gifts = t.plots.filter(p => p && isGift(p.kind)).length;
  if (gifts < 3 || plan.some(k => have(t, k) < plan.filter(o => o === k).length)) {
    // Factories and airfields take plots, so in a long match a house may have to go to make room for the past.
    if (gifts < 3 && world.config.maxAge > 2 && !t.plots.includes(null)) { const old = t.plots.findLastIndex(p => p?.kind === 'house'); if (old >= 0) m.say({ type: 'clear-plot', townId: t.id, plot: old }); return; }
    for (const k of plan) if (have(t, k) < plan.filter(o => o === k).length) { buy(build(m, t, k)); if (!m.level.saves) break; }
    if (gifts < 3) return;
  }
  const a = AGES[t.age + 1], short = a.people - t.people;
  // Soldiers who stand idle go home first when hands are missing. In a long match they may wait far out, before a town that will not fall
  // for years, and with everyone under arms the nation would never leave its age.
  const calm = isLong(m) ? !near(m.foes, t, 170).length : !m.foes.length;
  if (short > 0 && (m.level.tidy || world.config.maxAge > 2) && t.capital && calm && GOODS.every(g => world.players[m.player].goods[g] >= (a.cost[g] ?? 0) * 0.9)) {
    const idle = m.army.filter(c => c.homeId === t.id && c.order.type === 'hold' && (isLong(m) || dist(c.x, c.z, t.x, t.z) < 120)).sort((x, y) => power(x) - power(y))[0];
    if (idle) m.say({ type: 'send-home', companyIds: [idle.id], queue: false });
  }
  // What the plan needs is still going up.
  if (t.plots.some(p => p && isGift(p.kind) && p.progress < 1 && plan.includes(p.kind))) return;
  if (isLong(m) ? !canOpen(m, t) : powerOf(near(m.foes, t, 170)) > 0.3) return;
  const bury = t.plots.map((b, i) => ({ b, i })).filter(p => p.b && p.b.progress >= 1 && isGift(p.b.kind)).sort((x, y) => rank(plan, x.b!.kind) - rank(plan, y.b!.kind)).map(p => p.i);
  const chosen: number[] = [], left = [...plan];
  for (const i of bury) { const k = left.indexOf(t.plots[i]!.kind as GiftKind); if (k >= 0) { left.splice(k, 1); chosen.push(i); } }
  for (const i of bury) if (chosen.length < 3 && !chosen.includes(i)) chosen.push(i);
  const { reason } = turningNeeds(world, t), body: CommandBody = { type: 'turn', townId: t.id, bury: chosen.slice(0, 3) };
  // In a long match the goods are put aside even while people are missing. Otherwise each waits for the other: with the metal always
  // spent on soldiers nobody was called home, and a nation of five hundred stood in the Bell Age for half an hour.
  if (!reason || short < 8 || (t.capital && isLong(m))) buy({ cost: a.cost, body });
}
/**
 * Whether a town can open its gates with these enemies about. A raider or two always hang about in a war, and whoever
 * waits for all of them to leave never gets out of the Bronze Age. So it counts as the square does (systems/siege.ts):
 * attackers need twice the men of those at home. Some room is left for whoever is still out of sight.
 */
function canOpen(m: Mind, t: Town): boolean {
  const men = (list: readonly Company[]): number => list.reduce((n, c) => n + c.men, 0), S = BATTLE.siege;
  return men(near(m.foes, t, 170)) <= (men(near(m.army, t, 110)) + t.people / S.townsfolk) * S.odds * 0.7;
}
const rank = (plan: GiftKind[], k: BuildingKind): number => { const i = plan.indexOf(k as GiftKind); return i < 0 ? 9 : i; };

/** Calls people up until the nation has its army, or `share` of it while something else matters more. */
function recruit(m: Mind, towns: Town[], buy: (w: Want | null, keep?: boolean) => boolean, share: number): void {
  const size = armySize(m), full = size >= wantedArmy(m) * share, long = m.world.config.maxAge > 2;
  // An army that can open no wall is no use, however large it is.
  if (size >= 5 && (long ? full : m.marks.some(t => t.walls.length)) && !m.world.companies.some(c => c.owner === m.player && !c.scouts && unitOf(c).siege >= 0.5)) {
    for (const t of towns) if (buy(muster(m, t, false, ['siege']))) return;
    // With everyone under arms nobody is left to build the rams, and two armies would look at each other's walls for ever.
    const seat = m.capital, away = seat && !long && have(seat, 'workshop') > 0 && seat.people < 24 && !near(m.foes, seat, 75).length
      ? m.army.filter(c => c.homeId === seat.id && c.order.type === 'hold' && c.state === 'ready').sort((x, y) => power(x) - power(y))[0] : undefined;
    if (away) { m.say({ type: 'send-home', companyIds: [away.id], queue: false }); return; }
  }
  if (full) return;
  for (const t of [...towns].sort((a, b) => b.people - a.people)) {
    if (have(t, 'barracks') === 0) { if (t.capital || t.people > 30) buy(build(m, t, 'barracks')); continue; }
    if (t.age >= 1 && t.capital) {
      if (have(t, 'workshop') === 0) buy(build(m, t, 'workshop'));
      if (have(t, 'stable') === 0 && !hasMounts(m.world, m.player, 'riders', t.age)) buy(build(m, t, 'stable'), false);
    }
    if (buy(muster(m, t, false))) return;
  }
}
/** Miners are not soldiers: see tunnels.ts. */
const armySize = (m: Mind): number => m.world.companies.filter(c => c.owner === m.player && !c.scouts && c.kind !== 'miners' && c.state !== 'broken').length;
/** Easy waits a long while before it goes to war. When the time is near, it calls up all it may keep, although its few people are missed.
 * In a match of many ages that ends after a while, or it would keep everyone under arms and never leave the Bronze Age. */
const atLast = (m: Mind): boolean => { const since = m.world.tick / 600 - m.level.warFrom; return m.level.warFrom > 0 && since > -2 && (m.world.config.maxAge <= 2 || since < 5); };
/** What a level may keep beyond its limits because the match has gone on for so long. Two small nations that never grew would stand and look at each other for ever, with thousands in store. */
const late = (m: Mind): number => (m.level.adds > 0 ? Math.max(0, Math.floor((m.world.tick / 600 - m.level.warFrom) / m.level.adds)) : 0);
/** Somebody else is about to win a long match. Then nothing is saved for later, and everyone who can carry a spear is called. */
const alarmed = (m: Mind): boolean => isLong(m) && raceAgainst(m) !== null;
const mostCompanies = (m: Mind): number => (m.level.companies + late(m)) * (alarmed(m) ? 1.5 : 1);
const housesIn = (m: Mind): number => m.level.houses + late(m);
/** How many companies the nation can feed and still work its fields. */
function wantedArmy(m: Mind): number {
  let people = 0;
  for (const t of m.mine) if (m.world.tick >= t.resistsUntil) people += peopleOf(m.world, t);
  // With full stores or no age left to reach, hands are worth more on a spear than in a field.
  const goods = m.world.players[m.player].goods, rich = (m.capital?.age ?? 0) >= m.world.config.maxAge || GOODS.every(g => goods[g] > 400);
  // Standing troops take nobody from the fields, so they come on top.
  return Math.max(atLast(m) ? mostCompanies(m) : 1, Math.min(mostCompanies(m), Math.floor((people * m.level.armed * m.who.armed * (rich ? 1.4 : 1)) / 17) + standingFor(m)));
}

/** People a town keeps at home because its next Turning needs them, once the goods for it are in sight. In the short match an army leaves enough of them behind anyway. */
function forTurning(m: Mind, t: Town): number {
  if (t.age < (m.world.config.maxAge > 2 ? 1 : 2) || t.age >= m.world.config.maxAge || (!t.capital && t.age >= (m.capital?.age ?? 0))) return 0;
  const a = AGES[t.age + 1], have = m.world.players[m.player].goods;
  return GOODS.every(g => have[g] >= (a.cost[g] ?? 0) * 0.5) ? a.people : 0;
}

/** Standing companies that a nation keeps: as many as it can pay for a few minutes, and none before the Bell Age. */
function standingFor(m: Mind): number {
  if (!m.level.tidy || (m.capital?.age ?? 0) < 3) return 0;
  const { grain, metal } = m.world.players[m.player].goods, have = m.world.companies.filter(c => c.owner === m.player && c.standing && !c.scouts).length;
  return Math.min(8, have + Math.floor(Math.min(grain, metal) / 400));
}

/** `only` leaves the choice to someone who knows what is missing. */
function muster(m: Mind, t: Town, urgent: boolean, only?: UnitKind[]): Want | null {
  const { world } = m, mine = world.companies.filter(c => c.owner === m.player && !c.scouts && c.kind !== 'miners' && c.state !== 'broken');
  if (mine.length >= mostCompanies(m)) return null;
  const mix = armyMix(m.who, m.foes, m.level.counters), kinds: UnitKind[] = [], count = (k: UnitKind): number => mine.filter(c => c.kind === k).length;
  if (only) kinds.push(...only);
  // One crew for each 300 of wall they may meet, so a siege is over before help comes.
  const wall = Math.max(0, ...m.marks.map(t => AGES[t.age].wall)), rams = Math.min(3, Math.max(1, Math.round(wall / 300), Math.floor(mine.length / 6)));
  if (!only && !urgent && mine.length >= Math.min(3, mostCompanies(m) - 1) && count('siege') < rams) kinds.push('siege');
  if (!only) kinds.push(...(Object.keys(mix) as FieldKind[]).sort((a, b) => count(a) / mix[a] - count(b) / mix[b]));
  // Only an enemy in the streets comes before the next age. Help comes from the other towns.
  const stay = urgent && (gatesOpen(m.world, t) || alarmed(m)) ? 0 : forTurning(m, t);
  // Whoever is away still has a home here, so nobody new comes. Too many away, and the town would never have the people for its next Turning.
  const spare = m.world.config.maxAge > 2 && !alarmed(m) && !atLast(m) && t.capital && t.age > 0 && t.age < m.world.config.maxAge && !gatesOpen(m.world, t) ? homesIn(t) - AGES[t.age + 1].people - 4 : Infinity;
  // With full stores and no age left to reach, nobody is missed in the fields.
  const idle = isLong(m) && (m.capital?.age ?? 0) >= m.world.config.maxAge && GOODS.every(g => m.world.players[m.player].goods[g] > 400);
  const stands = t.age >= 3 && mine.filter(c => c.standing).length < standingFor(m);
  // Riders take the fewest people, so a town that war has emptied could always call up riders and nothing else. An army of riders takes no town, so each kind keeps to its share.
  const field = (Object.keys(mix) as FieldKind[]), all = field.reduce((n, k) => n + count(k), 0), shares = field.reduce((n, k) => n + mix[k], 0);
  const plenty = (k: UnitKind): boolean => isLong(m) && !only && !urgent && k in mix && count(k) > (mix[k as FieldKind] / shares) * (all + 1) * 1.25 + 1;
  for (const kind of kinds) {
    if (plenty(kind)) continue;
    const u = unitAt(kind, t.age);
    if (t.age < u.age || (countBuildings(t, u.from) === 0 && !hasMounts(world, m.player, kind, t.age)) || t.people < u.men + (urgent || atLast(m) ? 4 : kind === 'siege' || t.age === 0 || idle ? 12 : 20) || homesIn(t) < u.men + 4 || (t.people - u.men < stay && !atLast(m)) || (!stands && peopleOf(world, t) - t.people + u.men > spare)) continue;
    return { cost: musterCost(world, m.player, kind, t.age, stands), body: { type: 'muster', townId: t.id, kind, standing: stands } };
  }
  return null;
}

function captureChoice(m: Mind, t: Town): 'keep' | 'strip' | 'free' {
  if (t.capital || m.mine.length < BALANCE.town.max - 1) return 'keep';
  // A ruin is settled again by whoever lost it, and then the war there begins anew. A free town keeps the place. Only a seat is worth more as a ruin, for then nobody can win it back.
  return t.layers.length && (!severalLeft(m) || m.world.players.some(p => seatOf(m.world, p.id) === t)) ? 'strip' : 'free';
}

/** The best of some places by lot: pits in reach, trees near by, room for fields, and the enemy far off. */
function findSite(m: Mind, from: Town): Spot | null {
  const { world, player } = m, { map } = world;
  let best: Spot | null = null, most = -Infinity;
  for (let i = 0; i < 20; i++) {
    const a = hash2(i, world.tick, player) * Math.PI * 2, d = TOWN_SPACING + 4 + hash2(world.tick, i, player + 9) * 50;
    const x = Math.round(from.x + Math.sin(a) * d), z = Math.round(from.z + Math.cos(a) * d);
    if (!inside(map, x, z, 46) || world.land[cellOf(map, x, z)] !== player + 1 || !m.can({ type: 'found-town', fromId: from.id, x, z })) continue;
    let score = -d * 0.01;
    for (const p of map.deposits) if (dist(p.x, p.z, x, z) < 78 && dist(p.x, p.z, x, z) > 42 && sightAt(world, player, p.x, p.z) > 0 && !m.mine.some(t => t.worksites.some(s => dist(s.x, s.z, p.x, p.z) < WORKSITE_RADIUS))) score += p.good === 'clay' || p.good === 'metal' ? 1 : (world.players[player].rares as string[]).includes(p.good) ? 0 : 1.5;
    for (let k = 0; k < 12; k++) {
      const g = map.ground[cellOf(map, x + Math.sin(k * 0.524) * 58, z + Math.cos(k * 0.524) * 58)];
      score += g === Ground.Grass ? 0.12 : g === Ground.Forest ? 0.1 : g === Ground.Water ? -0.1 : 0;
    }
    const foe = nearest(m.marks, { x, z });
    if (foe) score -= Math.max(0, 200 - dist(foe.x, foe.z, x, z)) * 0.01;
    if (score > most) { most = score; best = { x, z }; }
  }
  return best;
}
