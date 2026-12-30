/**
 * War: guarding home, gathering, marching, sieges, raids and going home in time.
 * What a company is doing can be read from its order, so nothing is remembered.
 */
import { BALANCE } from '../sim/data/balance.ts';
import { unitOf } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { alongLine, allied, atPeace, cellOf, cellX, cellZ, findCompany, inside, lineLength, moundFoot, TICKS_PER_SECOND, stepsOf } from '../sim/geometry.ts';
import { canStand, Finder, hasPath } from '../sim/path.ts';
import { gunReach } from '../sim/systems/siege.ts';
import { atHome } from '../sim/systems/supply.ts';
import { conquestClock, seatOf } from '../sim/systems/victory.ts';
import { gatesOpen } from '../sim/town.ts';
import type { Company, Town } from '../sim/types.ts';
import { knownTowns, seesTown, sightAt, visibleCarts } from '../sim/view.ts';
import { isLong, raceAgainst, severalLeft, toHold, type Race } from './rivals.ts';
import { middleOf, near, nearest, power, powerOf, towards, type Mind, type Spot } from './mind.ts';

/** Metres from an enemy town where an army draws up: too far for its soldiers to come out one by one, near enough for one rush. */
const CAMP = 135;
/** Seconds before a rival wins at which an army goes as it is, ready or not. */
const LAST_CHANCE = 240;
/** Metres a second of an army with rams and guns. */
const PACE = 2.4;
/** Metres at which whoever holds a rival's last capital goes for enemies still about. */
const STRAY = 70;
/** A garrison that is no garrison: some thirty people and no company. */
const BARE = 1.4;
const ids = (list: readonly Company[]): number[] => list.map(c => c.id);
export const resting = (c: Company): boolean => (c.order.type === 'hold' || c.order.type === 'guard') && c.state !== 'fighting';
export const fresh = (c: Company): boolean => c.bread > BALANCE.bread.carried * 0.6 && c.nerve > 70;
const attacks = (c: Company, id: number): boolean => c.order.type === 'attack' && c.order.targetId === id;
const hunting = (m: Mind, c: Company): boolean => c.order.type === 'attack' && findCompany(m.world, c.order.targetId) !== undefined;
export const goingTo = (c: Company, at: Spot, slack: number): boolean => c.order.type === 'move' && dist(c.order.march?.x ?? c.order.x, c.order.march?.z ?? c.order.z, at.x, at.z) < slack;
const isHome = (m: Mind, c: Company): boolean => atHome(m.world, c) || m.mine.some(t => dist(t.x, t.z, c.x, c.z) < 90);
const goingHome = (m: Mind, c: Company): boolean => c.order.type === 'move' && m.world.land[cellOf(m.world.map, c.order.x, c.order.z)] === m.player + 1;

export function runArmy(m: Mind): void {
  if (!m.army.length || !m.mine.length || winSeatBack(m)) return;
  refit(m);
  const eyes = explore(m), raiders = raid(m, eyes);
  for (const id of eyes) raiders.add(id);
  const busy = defend(m, m.army.filter(c => !raiders.has(c.id)));
  helpPartner(m, m.army.filter(c => !raiders.has(c.id) && !busy.has(c.id))).forEach(id => busy.add(id));
  underFire(m, m.army.filter(c => !raiders.has(c.id) && !busy.has(c.id))).forEach(id => busy.add(id));
  const main = m.army.filter(c => !raiders.has(c.id) && !busy.has(c.id));
  if (!main.length || holdSeat(m, main) || holdLead(m, main)) return;
  const race = raceAgainst(m), target = chooseTarget(m, middleOf(main), race);
  if (!target) { scout(m, main); return; }
  const at = race?.keys.includes(target) ? race : null;
  watchField(m, main, target, isLong(m) && lastChance(m, at, main, target));
  advance(m, main, target, at);
}

/** Whether a company at rest can get there. One that is cut off waits, instead of being told the same in every thought. */
export function canGo(m: Mind, c: Company, to: Spot): boolean {
  if (!resting(c)) return true;
  const { world, ctx, player } = m, cell = (at: Spot): number => cellOf(world.map, at.x, at.z), key = `go ${c.kind === 'riders'} ${cell(c)} ${cell(to)}`, known = m.spots.get(key);
  if (known) return known.x > 0;
  const finder = new Finder(world, ctx), x = cellX(world.map, cell(to)), z = cellZ(world.map, cell(to));
  const grid = finder.grid(player, c.kind, x, z), cx = cellX(world.map, cell(c)), cz = cellZ(world.map, cell(c));
  const ok = finder.joined(grid, cx, cz, x, z);
  m.spots.set(key, { x: ok ? 1 : -1, z: 0 });
  return ok;
}
/** Metres from a place at which a company that stands counts as being there. */
const THERE = 14;
export function move(m: Mind, list: readonly Company[], to: Spot, face: Spot): void {
  // Whoever has stopped this near is as near as it gets, and need not be told again.
  list = list.filter(c => !(resting(c) && dist(c.x, c.z, to.x, to.z) < THERE) && canGo(m, c, to));
  if (list.length) m.say({ type: 'move', companyIds: ids(list), x: to.x, z: to.z, fx: face.x - to.x, fz: face.z - to.z, queue: false });
}
function assault(m: Mind, list: readonly Company[], target: Town): void {
  const group = list.filter(c => !attacks(c, target.id) && canGo(m, c, target));
  if (group.length) m.say({ type: 'attack', companyIds: ids(group), targetId: target.id, queue: false });
}
function guard(m: Mind, list: readonly Company[], t: Town): void {
  const group = list.filter(c => !(c.order.type === 'guard' && c.order.targetId === t.id) && canGo(m, c, t));
  if (group.length) m.say({ type: 'guard', companyIds: ids(group), targetId: t.id, queue: false });
}
/** Metres round a town of one's own within which an enemy army makes it no place to gather. */
const BESET = 110;
/** Whether whoever is at a town can stand up to the enemies about it. */
const isSafe = (m: Mind, t: Town): boolean => { const danger = powerOf(near(m.foes, t, BESET)); return danger < 0.3 || danger < powerOf(near(m.army, t, BESET)) * 0.9; };
/** Whether this computer knows to wait behind walls, and the match is long enough to pay for it. */
const waits = isLong;
/** Towns to gather at. Where nobody has thought about it, or nowhere is safe, any will do. */
const havens = (m: Mind): Town[] => { const safe = waits(m) ? m.mine.filter(t => isSafe(m, t)) : []; return safe.length ? safe : m.mine; };
/** Where people of a town in danger wait for each other, or undefined when they have to stand where they are. The seat is held whatever happens. */
const refuge = (m: Mind, t: Town): Town | undefined => (!waits(m) ? undefined : !gatesOpen(m.world, t) ? t : t.capital ? undefined : nearest(m.mine.filter(o => !gatesOpen(m.world, o)), t));
/**
 * The weaker side waits behind its walls until enough have come together. One company after another
 * walking up to an army only feeds it. A town without a whole wall is no shelter, so they gather in the nearest that has one.
 */
function shelter(m: Mind, list: readonly Company[], at: Town): void {
  const free = list.filter(c => c.state !== 'fighting' || c.nerve < 50), t = refuge(m, at);
  if (!t) { guard(m, free, at); return; }
  const out = free.filter(c => dist(c.x, c.z, t.x, t.z) > 16 && !goingTo(c, t, 6)), face = nearest(m.foes, t) ?? t;
  if (out.length) move(m, out, { x: t.x, z: t.z }, { x: face.x, z: face.z + 0.01 });
}
function goHome(m: Mind, list: readonly Company[]): void {
  // With an enemy at the gate they are home and still in danger. Told again each time, they would walk round the town for minutes.
  list = list.filter(c => !resting(c) || !havens(m).some(t => dist(t.x, t.z, c.x, c.z) < 65));
  if (!list.length) return;
  const from = middleOf(list), town = nearest(havens(m), from)!;
  move(m, list, standBy(m, town, m.capital === town ? middleOf(m.marks.length ? m.marks : [from]) : m.capital ?? from, 45, false), from);
}

/** Attacks a company: foot from the front, riders from behind when the level knows how. */
export function strike(m: Mind, group: readonly Company[], prey: Company, others: readonly Company[]): void {
  if (!group.length) return;
  const riders = m.level.flanks ? group.filter(c => c.kind === 'riders') : [], foot = group.filter(c => !riders.includes(c));
  if (foot.length) m.say({ type: 'attack', companyIds: ids(foot), targetId: prey.id, queue: false });
  if (!riders.length) return;
  const soft = nearest(others.filter(c => c.kind === 'archers' || c.kind === 'siege'), middleOf(riders)) ?? prey;
  const behind = { x: soft.x - soft.fx * 26, z: soft.z - soft.fz * 26 };
  if (m.army.length > riders.length && dist(riders[0].x, riders[0].z, behind.x, behind.z) > 20 && soft.kind !== 'riders') {
    move(m, riders, behind, soft);
    m.say({ type: 'attack', companyIds: ids(riders), targetId: soft.id, queue: true });
  } else m.say({ type: 'attack', companyIds: ids(riders), targetId: soft.id, queue: false });
}

// ---------------------------------------------------------------- at home

/** What is left of a beaten company goes back to the fields, and its people come out again as a full one. */
function refit(m: Mind): void {
  if (!m.level.tidy) return;
  const worn = m.army.filter(c => resting(c) && c.men < c.maxMen * 0.5 && m.mine.some(t => dist(t.x, t.z, c.x, c.z) < 110 && m.world.tick >= t.resistsUntil && !near(m.foes, t, 95).length));
  if (worn.length && m.say({ type: 'send-home', companyIds: ids(worn), queue: false })) m.army = m.army.filter(c => !worn.includes(c));
}

/** Two minutes to win a lost seat back come before everything else. */
function winSeatBack(m: Mind): boolean {
  const { world } = m, clock = conquestClock(world), seat = seatOf(world, m.player);
  if (!m.level.returns || !clock || clock.team === world.players[m.player].team || !seat || atPeace(world, seat.owner, m.player)) return false;
  const free = m.army.filter(c => c.state !== 'fighting'), close = near(free, seat, 170);
  if (clock.ticksLeft < 70 * TICKS_PER_SECOND || powerOf(close) >= Math.max(2, powerOf(near(m.foes, seat, 60)))) assault(m, free, seat);
  else {
    const meet = towards(seat, m.capital ?? m.mine[0], 110);
    move(m, free.filter(c => dist(c.x, c.z, meet.x, meet.z) > 45 && !goingTo(c, meet, 20)), meet, seat);
  }
  return true;
}

/** While the clock runs for us, the army sits on what it took. */
function holdSeat(m: Mind, main: Company[]): boolean {
  const { world } = m, clock = conquestClock(world);
  if (clock?.team !== world.players[m.player].team) return false;
  const seats = world.players.filter(p => p.alive && !allied(world, p.id, m.player)).map(p => seatOf(world, p.id)).filter(t => t?.owner === m.player) as Town[];
  for (const c of main) {
    if (c.state === 'fighting' || hunting(m, c)) continue;
    const seat = nearest(seats, c), about = near(m.foes, c, STRAY), prey = nearest(about.filter(f => !m.marks.some(t => !gatesOpen(world, t) && dist(t.x, t.z, f.x, f.z) < 32)), c);
    // A capital that was stripped leaves nothing to guard. Whoever of its people is still about could win it back, so nobody stands and looks at them.
    if (prey && powerOf(near(main, c, 60)) >= powerOf(about) * m.level.odds) strike(m, [c], prey, about);
    else if (seat) guard(m, [c], seat);
  }
  return true;
}

/** Whether all that is left of the rivals, as far as we know, is one town that the army can take twice over. Waiting beside it for a countdown is no end to a war. */
function lastStand(m: Mind, main: readonly Company[]): boolean {
  if (!isLong(m) || m.marks.length !== 1 || severalLeft(m) || unseenStarts(m).length) return false;
  return powerOf(main) > 2 * (powerOf(m.foes) + 1 + m.marks[0].people / 45);
}

/** While another clock runs for us, the army stays with the towns it stands on. */
function holdLead(m: Mind, main: Company[]): boolean {
  const keys = toHold(m);
  if (!keys?.length || lastStand(m, main)) return false;
  for (const c of main) { const t = nearest(keys, c)!; if (c.state !== 'fighting' && !hunting(m, c)) guard(m, [c], t); }
  return true;
}

/** Enemies close to a town, and guns that can hit it from further off with whoever stands beside them. */
function besiegers(m: Mind, t: Town): Company[] {
  const close = near(m.foes, t, m.level.sally), guns = m.foes.filter(c => !close.includes(c) && c.kind === 'siege' && gunReach(c) > 0 && dist(c.x, c.z, t.x, t.z) < gunReach(c) + 8 && !resting(c));
  return guns.length ? m.foes.filter(c => close.includes(c) || guns.some(g => dist(g.x, g.z, c.x, c.z) < 45)) : close;
}

/** Sends as many as it takes, and no more, to each town in danger. Returns who is on it. */
function defend(m: Mind, main: Company[]): Set<number> {
  const busy = new Set<number>(), { world } = m;
  const alarms = m.mine.map(t => ({ t, enemies: besiegers(m, t) })).map(a => ({ ...a, danger: powerOf(a.enemies) }))
    // Guns batter a town from beyond the reach of a sally. Whoever stands and takes it has lost already.
    .filter(a => a.danger > 0.15).sort((a, b) => b.danger * (b.t.capital ? 1.5 : 1) - a.danger * (a.t.capital ? 1.5 : 1));
  for (const { t, enemies, danger } of alarms) {
    const reach = danger > 1.5 || t.capital ? 400 : 200, help: Company[] = [];
    // A siege that is under way goes on, unless home may fall.
    const free = main.filter(c => !busy.has(c.id) && dist(c.x, c.z, t.x, t.z) < reach && (isHome(m, c) || danger > 2 || t.storm))
      .sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z));
    let strength = 0;
    for (const c of free) { if (strength > danger * 1.6 + 0.3) break; if (c.kind === 'siege' && free.length > 1) continue; help.push(c); strength += power(c); }
    if (!help.length) continue;
    for (const c of help) busy.add(c.id);
    // Only those who are there can strike together. The others come in first.
    const hall = refuge(m, t) ?? t, ready = waits(m) && !t.storm ? help.filter(c => dist(c.x, c.z, t.x, t.z) < BESET || dist(c.x, c.z, hall.x, hall.z) < 40 || hunting(m, c) || c.state === 'fighting') : help;
    strength = powerOf(ready);
    const begun = powerOf(ready.filter(c => hunting(m, c) || c.state === 'fighting')) > strength * 0.4;
    if (t.storm || strength >= danger * m.level.odds * (begun ? 0.6 : 1.1)) {
      const prey = enemies.find(c => c.kind === 'siege') ?? nearest(enemies, t)!;
      strike(m, ready.filter(c => c.state !== 'fighting' && !hunting(m, c) && !(c.order.type === 'move' && c.queue.length)), prey, enemies);
      if (ready.length < help.length) shelter(m, help.filter(c => !ready.includes(c)), t);
    } else if (!world.towns.some(o => attacks(help[0], o.id) && allied(world, o.owner, m.player))) shelter(m, help, t);
  }
  return busy;
}

/** Metres that an army walks to a partner's capital. */
const RESCUE = 450;
/** Whether a partner's capital holds is worth as much as our own: together we lose by it. Nobody goes who could change nothing. Returns who is on it. */
function helpPartner(m: Mind, main: Company[]): number[] {
  const { world, player } = m, out: number[] = [];
  if (!m.level.returns) return out;
  for (const t of world.towns.filter(t => t.capital && !t.free && t.owner !== player && world.players[t.owner].team === world.players[player].team)) {
    const enemies = besiegers(m, t), danger = powerOf(enemies), theirs = powerOf(near(world.companies.filter(c => c.owner === t.owner && !c.scouts && c.state !== 'broken' && c.state !== 'mustering'), t, BESET));
    if (danger < 0.8 || theirs > danger * 1.3) continue;
    const free = main.filter(c => !out.includes(c.id) && c.kind !== 'siege' && c.state !== 'fighting' && dist(c.x, c.z, t.x, t.z) < RESCUE && (fresh(c) || hunting(m, c))).sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z)), help: Company[] = [];
    for (const c of free) { if (powerOf(help) + theirs > danger * 1.6 + 0.3) break; help.push(c); }
    if (!help.length || powerOf(help) + theirs < danger * 0.7) continue;
    for (const c of help) out.push(c.id);
    const there = help.filter(c => hunting(m, c) || dist(c.x, c.z, t.x, t.z) < CAMP + 20);
    // They come in a body, unless the enemy is on the square already.
    if (there.length && (t.storm || powerOf(there) + theirs >= danger * m.level.odds)) strike(m, there.filter(c => !hunting(m, c)), enemies.find(c => c.kind === 'siege') ?? nearest(enemies, t)!, enemies);
    const late = help.filter(c => !there.includes(c));
    if (late.length) { const from = middleOf(late), at = towards(t, from, Math.min(CAMP, dist(t.x, t.z, from.x, from.z))); move(m, late.filter(c => !goingTo(c, at, 25)), { x: Math.round(at.x), z: Math.round(at.z) }, t); }
  }
  return out;
}

// ---------------------------------------------------------------- abroad

/**
 * Minute before which a nation leaves a rival's towns alone, and another for the seat.
 * In a match of seven ages nobody stakes everything on one siege while the first
 * towns are still growing: raids come first, then towns, then capitals. The minute for
 * capitals is drawn by lot, so that nobody can set a clock by it. With several
 * rivals the wars have to begin sooner, or the last of them would never be over.
 */
const peaceUntil = (m: Mind, seat: boolean): number => Math.max(m.level.warFrom, (m.world.config.maxAge - 2) * (seat ? 10.5 + 2.5 * hash2(m.world.config.seed, m.player, 57) : 6) * (severalLeft(m) ? 0.75 : 1) * m.level.patient);

/** The town worth most for the walk: seats, old layers, weak towns, and above all open gates. */
function chooseTarget(m: Mind, from: Spot, race: Race | null): Town | undefined {
  const { world, player } = m;
  let best: Town | undefined, most = -Infinity;
  // With several rivals there is always someone nearer. An army that crosses the whole map arrives hungry and in pieces.
  const far = severalLeft(m) ? 30 : 60;
  const seats = world.players.filter(p => p.alive && !atPeace(world, p.id, player)).map(p => seatOf(world, p.id));
  // However far it is, only the towns that a countdown stands on can still stop it. Any other siege would be won too late.
  const keys = race && isLong(m) ? m.marks.filter(t => race.keys.includes(t)) : [];
  for (const t of keys.length ? keys : m.marks) {
    const seen = canSeeTown(m, t);
    let score = -dist(t.x, t.z, from.x, from.z) / far + (seats.includes(t) ? world.config.maxAge > 2 && world.tick < peaceUntil(m, true) * 600 ? -6 : 4 : 0) + t.layers.length * 0.4 + (race?.keys.includes(t) ? 8 : 0);
    if (seen) score += (t.turning ? 2 : 0) - powerOf(near(m.foes, t, 80)) * 0.4;
    // Stay with what has begun, or the army walks to and fro.
    // Working out where the camp would be takes long, so only for towns that someone is near or on the way to.
    const about = m.army.filter(c => attacks(c, t.id) || goingTo(c, t, CAMP + 21) || (resting(c) && dist(c.x, c.z, t.x, t.z) < CAMP + 41));
    if (about.length) {
      const camp = camping(m, t);
      if (about.some(c => attacks(c, t.id) || goingTo(c, camp, 20) || (resting(c) && dist(c.x, c.z, camp.x, camp.z) < 40))) score += 2;
    }
    if (score > most) { most = score; best = t; }
  }
  return best;
}
const canSeeTown = (m: Mind, t: Town): boolean => seesTown(m.world, m.player, t);

/** Where to draw up against a town, and where to wait in front of one's own. */
const camping = (m: Mind, target: Town): Spot => standBy(m, target, m.capital ?? nearest(m.mine, target)!, CAMP, true);

/** A place `far` metres from a town on the side of `side`, or further round when the land leaves no way there. */
function standBy(m: Mind, town: Town, side: Spot, far: number, through: boolean): Spot {
  const { world, ctx } = m, from = m.capital ?? m.mine[0], aim = towards(town, side, far), straight = { x: Math.round(aim.x), z: Math.round(aim.z) }, key = `${town.id} ${straight.x} ${straight.z} ${far} ${through} ${from.id}`, known = m.spots.get(key);
  if (known) return known;
  const dx = straight.x - town.x, dz = straight.z - town.z;
  // One search spreading out from each end answers for every place tried, which a search for each would not do in time.
  const finder = new Finder(world, ctx), walk = (end: Spot, at: Spot): number => {
    const { path } = finder.shared(finder.grid(m.player, 'spears', end.x, end.z, true), at.x, at.z, end.x, end.z, end.x, end.z);
    return path ? lineLength([at.x, at.z, ...path]) : Infinity;
  };
  let best: Spot = town, shortest = Infinity;
  for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3, 3.1]) {
    const c = Math.cos(turn), s = Math.sin(turn), spot = { x: town.x + dx * c - dz * s, z: town.z + dx * s + dz * c };
    if (!inside(world.map, spot.x, spot.z, 14) || !canStand(world, ctx, spot.x, spot.z)) continue;
    // No way is shorter than a straight line, so most places need no look.
    const least = through ? dist(from.x, from.z, spot.x, spot.z) + dist(spot.x, spot.z, town.x, town.z) * 1.5 : dist(spot.x, spot.z, town.x, town.z) + Math.abs(turn) * far;
    if (least >= shortest * 0.93) continue;
    const there = walk(from, spot), on = there < Infinity ? walk(town, spot) : Infinity;
    if (on === Infinity) continue;
    const long = through ? there + on * 1.5 : on + Math.abs(turn) * far;
    if (long < shortest * 0.93) { shortest = long; best = spot; }
  }
  m.spots.set(key, best);
  return best;
}

/** Whether there is a way to a place from home. */
function reachable(m: Mind, at: Spot): boolean {
  const from = m.capital ?? m.mine[0], key = `${at.x} ${at.z} ${from.id}`, known = m.spots.get(key);
  if (known) return known.x === at.x;
  const way = hasPath(m.world, m.ctx, from.x, from.z, at.x, at.z, m.player);
  m.spots.set(key, way ? { x: at.x, z: at.z } : { x: -1, z: -1 });
  return way;
}

/** Companies at rest that are shot at from where they cannot hit back go for whoever shoots, or out of its reach. Returns who is on it. */
function underFire(m: Mind, list: readonly Company[]): number[] {
  const out: number[] = [];
  if (!m.level.tidy) return out;
  for (const c of list) {
    if (!resting(c) || c.kind === 'siege') continue;
    const by = nearest(m.foes.filter(f => { const d = dist(f.x, f.z, c.x, c.z), reach = unitOf(f).reach; return reach > unitOf(c).reach && d < reach + 4 && d > Math.max(12, unitOf(c).reach); }), c);
    if (!by) continue;
    const about = near(m.foes, by, 45), friends = near(m.army, c, 60);
    if (powerOf(friends) >= powerOf(about) * m.level.flee) strike(m, [c], by, about);
    else { const away = towards(c, by, -40); if (m.can({ type: 'move', companyIds: [c.id], x: away.x, z: away.z, fx: 0, fz: 1, queue: false })) move(m, [c], away, by); else continue; }
    out.push(c.id);
  }
  return out;
}

/** Turns back whoever is outnumbered or out of bread, and answers enemies met on the way. */
function watchField(m: Mind, main: Company[], target: Town, desperate: boolean): void {
  const { world } = m, retreat: Company[] = [];
  for (const c of main) {
    if (isHome(m, c) && !attacks(c, target.id)) continue;
    if (goingHome(m, c) && !goingTo(c, camping(m, target), 40)) continue;
    if (target.storm && allied(world, target.storm.by, m.player) && dist(c.x, c.z, target.x, target.z) < 45) continue;
    const beside = near(main, c, 60), enemies = near(m.foes, c, 65), danger = powerOf(enemies), friends = powerOf(near(m.army, c, 75));
    const cart = world.carts.some(k => k.cargo === 'bread' && k.toId === c.id && dist(k.x, k.z, c.x, c.z) < 120);
    if ((c.bread < BALANCE.bread.hungry && !cart) || (!desperate && danger > 0.8 && friends < danger * m.level.flee)) { retreat.push(c); continue; }
    if (!enemies.length || c.state === 'fighting' || c.kind === 'siege' || hunting(m, c) || (c.order.type === 'move' && c.queue.length)) continue;
    const prey = nearest(enemies, c)!;
    // Friends in a fight are joined at once. Those behind a shut wall are for later.
    if ((dist(prey.x, prey.z, c.x, c.z) > 45 && !beside.some(f => f !== c && f.state === 'fighting')) || (!(canSeeTown(m, target) && gatesOpen(m.world, target)) && dist(prey.x, prey.z, target.x, target.z) < 32)) continue;
    const storms = attacks(c, target.id);
    strike(m, [c], prey, enemies);
    if (storms) m.say({ type: 'attack', companyIds: [c.id], targetId: target.id, queue: true });
  }
  if (retreat.length) goHome(m, retreat);
}

/** Whether an army has to go now or come too late. A long way counts, so that it arrives with minutes left to do something. */
function lastChance(m: Mind, race: Race | null, main: readonly Company[], target: Town): boolean {
  if (!race) return false;
  const from = middleOf(main), walk = isLong(m) ? dist(from.x, from.z, target.x, target.z) / PACE : 0;
  return race.clock.ticksLeft < (LAST_CHANCE + walk) * TICKS_PER_SECOND;
}

/** Gathers, marches out in a body, draws up near the enemy and storms. */
function advance(m: Mind, main: Company[], target: Town, race: Race | null): void {
  const { level } = m, seen = canSeeTown(m, target), open = target.walls.length === 0 || (seen && gatesOpen(m.world, target));
  const camp = camping(m, target), rams = (list: readonly Company[]): boolean => now || list.some(c => unitOf(c).siege >= 0.5);
  // What waits inside: the companies in sight and the people on the wall, or a guess.
  const garrison = Math.max(seen ? 0.5 : 2, powerOf(near(m.foes, target, 85))) * 1.25 + (seen ? target.people / 45 : 1);
  // With a countdown running against us, waiting for rams or better odds is in the end the same as losing.
  // Everyone who would lose by it marches at the same time, so nobody needs to be strong enough alone.
  const now = lastChance(m, race, main, target), asks = Math.max(level.least * m.who.waits, garrison * level.odds) * (now ? 0.5 : 1) / (race && isLong(m) ? Math.min(3, race.hunters) : 1);
  // Against twice their number most of them will fall. But staying at home has never stopped a countdown, and whoever comes may find a gate open or a gift to break.
  const need = now && isLong(m) ? Math.min(asks, powerOf(main) * 0.7) : asks;
  // Nobody waits in front of a capital with open gates and next to nobody in it, once the first towns have had their time.
  const bare = isLong(m) && seen && open && garrison < BARE && m.world.tick > peaceUntil(m, true) * 0.75 * 60 * TICKS_PER_SECOND;
  const early = !race && !bare && m.world.tick < peaceUntil(m, seatOf(m.world, target.owner) === target || target.capital) * 60 * TICKS_PER_SECOND && !(m.world.config.maxAge > 2 && seen && target.storm);
  const front = early ? [] : main.filter(c => resting(c) && dist(c.x, c.z, camp.x, camp.z) < 60), coming = main.filter(c => goingTo(c, camp, 40)), storming = main.filter(c => attacks(c, target.id));
  const spare = main.length - (race ? 0 : Math.ceil(main.length * level.staysHome)) - front.length - coming.length - storming.length;
  // Whoever walks about at home can be called on too.
  const free = main.filter(c => fresh(c) && !front.includes(c) && (resting(c) || (isHome(m, c) && c.order.type === 'move' && !c.queue.length && c.state !== 'fighting' && !coming.includes(c))));
  const rest = free.slice(0, early ? 0 : Math.max(0, spare));

  if (front.length) {
    const late = coming.filter(c => dist(c.x, c.z, camp.x, camp.z) < 130), group = [...front, ...late];
    if ((open || rams(group) || rams(storming)) && (storming.length ? powerOf(front) + powerOf(storming) >= need * 0.8 : (isLong(m) && powerOf(front) >= need) || (powerOf(group) >= need && (open || powerOf(late.filter(c => dist(c.x, c.z, camp.x, camp.z) > 60)) < 0.2)))) { assault(m, open ? group : front, target); return; }
    if (level.camps && !atHome(m.world, front[0]) && !m.world.depots.some(d => d.owner === m.player && dist(d.x, d.z, camp.x, camp.z) < 60)) m.say({ type: 'build-depot', x: Math.round(front[0].x), z: Math.round(front[0].z) });
  }

  // Everyone goes in a body, never one by one.
  const out = [...front, ...coming, ...storming], begun = powerOf(out) > 1, all = [...rest, ...out];
  const walk = rest.length ? dist(middleOf(rest).x, middleOf(rest).z, target.x, target.z) / 3.2 : Infinity, strength = powerOf(rest);
  if (seen && target.turning && walk * TICKS_PER_SECOND < target.turning.ticksLeft && strength >= need) { assault(m, rest.filter(c => c.kind !== 'siege'), target); return; }
  const enough = rest.length > 1 && strength >= need;
  if ((open || rams(all)) && (begun ? strength >= 2.5 && strength + powerOf(out) >= need : enough)) {
    if (level.every > 4) assault(m, rest, target); else move(m, rest, camp, target);
    return;
  }
  // Too few are left out there, and nobody is coming to help.
  if (front.length && !storming.length && !coming.length && powerOf(front) < need * 0.8) goHome(m, front);
  // Otherwise stand between home and the enemy.
  const town = nearest(havens(m), target)!;
  if (waits(m) && !isSafe(m, town) && m.capital) { shelter(m, main.filter(c => resting(c) && !front.includes(c)), m.capital); return; }
  const rally = standBy(m, town, target, moundFoot(stepsOf(town)) + 14, false);
  const back = main.filter(c => resting(c) && fresh(c) && !front.includes(c)), threat = waits(m) ? powerOf(near(m.foes, rally, 80)) : 0;
  if (threat > 0.3 && threat > powerOf(near(m.army, rally, 80)) * 0.9) shelter(m, back, town);
  else move(m, back.filter(c => dist(c.x, c.z, rally.x, rally.z) > 50), rally, target);
  const lost = main.filter(c => resting(c) && !fresh(c) && !isHome(m, c) && !front.includes(c));
  if (lost.length) goHome(m, lost);
}

/** Places where a rival could have started and that nobody has looked at. */
const unseenStarts = (m: Mind): Spot[] => m.world.map.starts.filter((s, i) => !m.world.players[i]?.role && sightAt(m.world, m.player, s.x, s.z) === 0 && !knownTowns(m.world, m.player).some(t => dist(t.x, t.z, s.x, s.z) < 20));

/** One company looks where a rival could have started, for a war is won at the capitals. Returns who is on it. */
function explore(m: Mind): Set<number> {
  const unseen = unseenStarts(m), home = m.capital ?? m.mine[0], on = new Set<number>();
  if (!unseen.length || m.world.tick < m.level.warFrom * 60 * TICKS_PER_SECOND) return on;
  // Near enough to see it, on the second try nearer, and in the end to the very place.
  const views = unseen.flatMap(s => [towards(s, home, 45), towards(s, home, 12), s]);
  let eyes = m.army.find(c => views.some(v => goingTo(c, v, 6)));
  if (!eyes) {
    const ready = m.army.filter(c => resting(c) && fresh(c) && c.kind !== 'siege');
    eyes = ready.find(c => c.kind === 'riders') ?? ready[0];
    const goal = eyes && nearest(unseen, eyes);
    if (!eyes || !goal) return on;
    const far = dist(eyes.x, eyes.z, goal.x, goal.z);
    move(m, [eyes], far < 32 ? goal : towards(goal, home, far < 60 ? 12 : 45), goal);
  }
  return on.add(eyes.id);
}

/** Nobody found yet, though the army is ready: it goes to look all together. */
function scout(m: Mind, main: Company[]): void {
  const ready = main.filter(c => resting(c) && fresh(c)), goal = ready.length ? nearest(unseenStarts(m), middleOf(ready)) : undefined;
  if (goal && powerOf(ready) >= m.level.least * 1.3 && m.world.tick > m.level.warFrom * 60 * TICKS_PER_SECOND) move(m, ready, towards(goal, m.capital ?? m.mine[0], 45), goal);
}

// ---------------------------------------------------------------- raids

/** Ticks that raiders work at one place. */
const TURN = 700;
/** Riders who live off the enemy: carts first, then fields and pits. Returns who is on it. */
function raid(m: Mind, eyes: ReadonlySet<number>): Set<number> {
  const { world } = m, riders = m.army.filter(c => c.kind === 'riders' && !eyes.has(c.id)).sort((a, b) => a.id - b.id), on = new Set<number>();
  const many = Math.max(0, m.level.raiders + m.who.raiders);
  if (!many || !m.marks.length || conquestClock(world)) return on;
  // Home comes first when its own fields are being raided.
  if (m.mine.some(t => powerOf(near(m.foes, t, 95)) > 1)) return on;
  for (const c of riders.slice(0, Math.min(many, Math.ceil(riders.length * 0.6)))) {
    on.add(c.id);
    const out = !atHome(world, c), danger = powerOf(near(m.foes, c, 42).filter(f => f.kind !== 'archers' && f.kind !== 'siege'));
    if (out && (danger > power(c) * 0.7 || c.bread < 50 || c.nerve < 55)) { if (!goingHome(m, c)) goHome(m, [c]); continue; }
    if (c.state === 'fighting' || hunting(m, c) || c.queue.length || (out ? goingHome(m, c) : !fresh(c))) continue;
    // Archers and rams caught alone are the best prey of all.
    const prey = nearest(near(m.foes, c, 80).filter(f => (f.kind === 'archers' || f.kind === 'siege') && powerOf(near(m.foes, f, 35)) < 1.2), c);
    if (prey) { strike(m, [c], prey, [prey]); continue; }
    const cart = nearest(visibleCarts(world, m.player).filter(k => !atPeace(world, k.owner, m.player) && powerOf(near(m.foes, k, 45)) < 0.5), c);
    // Having set out for somewhere safe, they see it through.
    const o = c.order, under = o.type === 'move' && powerOf(near(m.foes, o, 50)) < 0.5;
    if (cart && dist(cart.x, cart.z, c.x, c.z) < (under ? 60 : 110)) {
      const at = { x: 0, z: 0 };
      alongLine(cart.line, cart.at + dist(cart.x, cart.z, c.x, c.z) * 0.7, at);
      if (!goingTo(c, at, 25)) move(m, [c], at, cart);
      continue;
    }
    // They ride out from home once in a turn. Chased back, they would otherwise be on their way again at once, to and fro for minutes.
    if (under || (!out && world.tick % TURN > 150)) continue;
    // Work at one place for a minute, then at another. Lots are drawn for each place, so a danger at one changes nothing for the rest.
    const turn = Math.floor(world.tick / TURN);
    const places = m.marks.flatMap(t => t.worksites.filter(s => sightAt(world, m.player, s.x, s.z) > 0 && dist(s.x, s.z, t.x, t.z) > 45 && powerOf(near(m.foes, s, 50)) < 0.5))
      .map(s => ({ s, lot: hash2(turn, c.id, s.id) })).sort((a, b) => b.lot - a.lot);
    // Best first, so that a way is looked for only until one is found.
    const best = places.find(p => reachable(m, p.s))?.s;
    if (best && dist(best.x, best.z, c.x, c.z) > 14 && !goingTo(c, best, 10)) move(m, [c], best, best);
  }
  return on;
}
