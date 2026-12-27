/**
 * Computers at sea: docks, sea roads, bought gifts, and war boats that shut a rival's port or open their own.
 * What must not wait is bought before the nation spends anything, so this runs first and takes its price out of the purse.
 */
import { AGES } from '../sim/data/ages.ts';
import { BUILDINGS } from '../sim/data/buildings.ts';
import { SEA } from '../sim/data/sea.ts';
import { unitAt } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { atPeace, inside, PLOTS } from '../sim/geometry.ts';
import type { CommandBody } from '../sim/commands.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { roadLoad } from '../sim/systems/roads.ts';
import { bought, canBuyGifts, giftCost, isShut, portOpen, saleProblem } from '../sim/systems/sea.ts';
import { buildCost } from '../sim/systems/towns.ts';
import { GOODS, type Company, type Goods, type Town } from '../sim/types.ts';
import { knowsRuin, readsRuin, visibleCompanies } from '../sim/view.ts';
import { dockProblem, isShip, nearestWater, piersOf, quaysOf, waysOf, type Quay } from '../sim/water.ts';
import { nearest, near, powerOf, type Mind, type Spot } from './mind.ts';

/** Metres from a port within which enemy warships are a threat to it. */
const ALARM = 130;

export function runSea(m: Mind): void {
  const { world, player, mine } = m, home = m.capital;
  if (!home || !mine.some(t => quaysOf(world.map, t).length)) return;
  const fleet = world.companies.filter(c => c.owner === player && isShip(c) && c.state !== 'broken' && c.order.type !== 'home'), ready = fleet.filter(c => c.state !== 'mustering');
  const foes = visibleCompanies(world, player).filter(c => isShip(c) && !atPeace(world, c.owner, player) && c.state !== 'broken' && c.state !== 'mustering');
  const ports = mine.filter(t => piersOf(world.map, t).length).flatMap(t => quaysOf(world.map, t)[0] ?? []), threat = foes.filter(f => ports.some(q => dist(q.x, q.z, f.x, f.z) < ALARM));

  trade(m, home);
  // A nation that lives by its port is worth a boat before most other things. The easiest rivals leave a new player time to learn.
  const prey = world.tick < m.level.warFrom * 400 ? null : target(m, home), rich = prey !== null && waysOf(world, prey.town)?.merchants === true;
  const wanted = threat.length ? Math.ceil(powerOf(threat) * 1.3) : prey ? m.level.boats + (rich && m.level.boats > 1 ? 1 : 0) : 0;
  // A shut port costs more than anything else that boats could be spared for.
  if (fleet.length < Math.min(wanted, m.level.boats ? 6 : 1)) callUp(m, threat.length > 0, rich);
  if (ready.length) sail(m, ready, threat, foes, ports, prey?.quay, rich ? 1 : m.level.boats);
}

/** Buys it out of what is left in this thought. `spare` is how many times its price must be there. */
function buy(m: Mind, cost: Partial<Goods>, body: CommandBody, spare = 1): boolean {
  if (GOODS.some(g => m.world.players[m.player].goods[g] - m.spent[g] < (cost[g] ?? 0) * spare) || !m.say(body)) return false;
  for (const g of GOODS) m.spent[g] += cost[g] ?? 0;
  return true;
}
/** One dock at a time, on the mound and as far as can be from where the nation builds next. */
function dock(m: Mind, t: Town, spare = 1): boolean {
  if (t.age < BUILDINGS.dock.age || t.plots.some(p => p?.kind === 'dock' && p.progress < 1) || dockProblem(m.world.map, t) || t.plots.filter(p => !p).length < 2) return false;
  const plot = t.plots.lastIndexOf(null, PLOTS - 1);
  return plot >= 0 && buy(m, buildCost(m.world, m.player, 'dock'), { type: 'build', townId: t.id, plot, kind: 'dock' }, spare);
}

// ---------------------------------------------------------------- trade

function trade(m: Mind, home: Town): void {
  const { world } = m, free = m.mine.filter(t => !t.turning && t.captor === null && world.tick >= t.resistsUntil);
  // Each dock of theirs brings merchants, which pays for it in a few minutes. Towns come first, for they bring people as well.
  for (const t of free) if (waysOf(world, t)?.merchants) { const n = piersOf(world.map, t).length; if (n === 0 || (m.level.saves && n < SEA.quays && m.mine.length > n)) dock(m, t, n ? 1.5 : 1); }
  for (const t of free) {
    if (t.capital || !m.level.saves || world.roads.some(r => r.way === 'sea' && r.a === t.id)) continue;
    const [a] = quaysOf(world.map, t), [b] = quaysOf(world.map, home);
    if (!a || !b || a.body !== b.body) continue;
    // Ships take what the road cannot.
    const roads = world.roads.filter(r => r.a === t.id && r.b === home.id);
    if (roads.length && !roads.every(r => r.cutUntil > world.tick || roadLoad(world, r) >= 0.95)) continue;
    if (portOpen(world, t) && portOpen(world, home)) buy(m, SEA.roadCost, { type: 'open-sea-road', fromId: t.id, toId: home.id });
    else for (const o of [home, t]) if (!piersOf(world.map, o).length) dock(m, o, 1.5);
  }
  if (canBuyGifts(world, m.player)) gifts(m, home);
}

/** The gift it likes best among those it can read, or else one by lot. */
function gifts(m: Mind, home: Town): void {
  const { world, player } = m;
  if (bought(world, player) >= m.level.bargains) return;
  let best: CommandBody | null = null, most = -Infinity;
  for (const r of world.ruins) {
    if (!knowsRuin(world, player, r) || saleProblem(world, player, r)) continue;
    const read = readsRuin(world, player, r);
    r.layers.forEach((l, layer) => l.buried.forEach((b, slot) => {
      if (b.broken) return;
      const score = (read ? m.who.gifts[b.kind] : 0.6 + hash2(r.id, slot, player) * 0.2) - dist(r.x, r.z, home.x, home.z) / 500;
      if (score > most) { most = score; best = { type: 'buy-gift', ruinId: r.id, layer, slot }; }
    }));
  }
  if (best) buy(m, giftCost(world, player), best, 3);
}

// ---------------------------------------------------------------- war

/** The rival port that it hurts most to shut, in water that its own boats can reach. */
function target(m: Mind, home: Town): { town: Town; quay: Quay } | null {
  const { world } = m, from = m.mine.flatMap(t => quaysOf(world.map, t)[0] ?? []);
  if (home.age < 1 || !m.level.boats) return null;
  let best: { town: Town; quay: Quay } | null = null, most = 0;
  for (const t of m.marks) {
    const n = piersOf(world.map, t).length, quay = quaysOf(world.map, t)[0];
    if (!n || t.free || !from.some(q => q.body === quay.body)) continue;
    const score = n * (waysOf(world, t)?.merchants ? 3 : 1) + (isShut(t) ? 1 : 0) + 100 / (100 + dist(quay.x, quay.z, home.x, home.z));
    if (score > most) { most = score; best = { town: t, quay }; }
  }
  return best;
}

function callUp(m: Mind, urgent: boolean, rich: boolean): void {
  const { world, player } = m, towns = m.mine.filter(t => t.age >= 1 && !t.turning && t.captor === null && world.tick >= t.resistsUntil && quaysOf(world.map, t).length).sort((a, b) => b.people - a.people);
  // An army on land comes first, unless the port is in danger.
  if (!urgent && m.army.length < (rich ? 1 : 4)) return;
  for (const t of towns) if (piersOf(world.map, t).length) {
    // Crews are people that the next Turning may be short of. The hardest rivals think a shut port is worth the wait.
    const stay = urgent ? 4 : rich || m.level.boats > 1 ? 14 : t.capital && t.age < world.config.maxAge ? AGES[t.age + 1].people : 20;
    if (t.people >= unitAt('ships', t.age).men + stay) { buy(m, musterCost(world, player, 'ships', t.age), { type: 'muster', townId: t.id, kind: 'ships', standing: false }, urgent || rich ? 1 : 1.5); return; }
  }
  if (!towns.some(t => t.plots.some(p => p?.kind === 'dock')) && towns[0]) dock(m, towns[0], urgent || rich ? 1 : 1.5);
}

const goingTo = (c: Company, at: Spot): boolean => c.order.type === 'move' && dist(c.order.x, c.order.z, at.x, at.z) < 25;
/** Drives off whoever lies before its own ports, and otherwise lies before someone else's. */
function sail(m: Mind, fleet: Company[], threat: readonly Company[], foes: readonly Company[], ports: readonly Quay[], prey: Quay | undefined, party: number): void {
  const { map } = m.world, idle = fleet.filter(c => c.state !== 'fighting'), strength = powerOf(fleet);
  const go = (list: readonly Company[], at: Spot, face: Spot): void => {
    const group = list.filter(c => !goingTo(c, at) && dist(c.x, c.z, at.x, at.z) > 25);
    if (group.length) m.say({ type: 'move', companyIds: group.map(c => c.id), x: at.x, z: at.z, fx: face.x - at.x, fz: face.z - at.z || 1, queue: false });
  };
  /** Out on the water in front of a pier, the bow towards it or away from it. */
  const before = (q: Quay, far: number): Spot => {
    // The land may end sooner than that.
    while (far > 0 && !inside(map, q.x + q.dx * far, q.z + q.dz * far, 6)) far -= 4;
    return nearestWater(map, q.x + q.dx * far, q.z + q.dz * far, q.body, 40) ?? q;
  };
  const base = ports.length ? nearest(ports, fleet[0])! : null;
  const attack = (list: readonly Company[], foe: Company): void => { const group = list.filter(c => c.order.type !== 'attack'); if (group.length) m.say({ type: 'attack', companyIds: group.map(c => c.id), targetId: foe.id, queue: false }); };

  if (threat.length) {
    if (strength >= powerOf(threat) * m.level.odds * 0.9) attack(idle, nearest(threat, fleet[0])!);
    else if (base) go(idle, before(base, 8), before(base, 40));
    return;
  }
  const worn = idle.filter(c => c.men < c.maxMen * 0.5 || c.nerve < 40), fit = idle.filter(c => !worn.includes(c));
  if (worn.length && m.level.tidy) m.say({ type: 'send-home', companyIds: worn.map(c => c.id), queue: false });
  if (!fit.length) return;
  const about = foes.filter(f => near(fit, f, 110).length), danger = powerOf(about);
  if (danger > 0) {
    if (powerOf(fit) >= danger * m.level.odds) attack(fit, nearest(about, fit[0])!); else if (base) go(fit, before(base, 8), before(base, 40));
    return;
  }
  // They leave together, and what has left goes on.
  const under = fit.some(c => prey && dist(c.x, c.z, prey.x, prey.z) < 90 || c.order.type === 'move');
  if (prey && (under || fleet.length >= party)) go(fit, before(prey, 32), prey);
  else if (base) go(fit, before(base, 16), before(base, 60));
}
