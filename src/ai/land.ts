/** The land itself: old mounds to reach before anyone else, towers on high ground, and enemy towers to burn. */
import { BALANCE } from '../sim/data/balance.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { allied, atPeace, cellOf, cellX, cellZ, heightAt, inside, TOWN_SPACING } from '../sim/geometry.ts';
import { lookoutsAllowed } from '../sim/systems/lookouts.ts';
import { settleCost } from '../sim/systems/ruins.ts';
import { conquestClock, landShare, ownSeat, viewShare, watches } from '../sim/systems/victory.ts';
import { GOODS, type Company, type Ruin } from '../sim/types.ts';
import { knownLookouts, knowsRuin, visibleCompanies } from '../sim/view.ts';
import { canGo } from './army.ts';
import { near, nearest, power, powerOf, type Mind, type Spot } from './mind.ts';
import { townsWanted } from './nation.ts';
import { isLong, raceAgainst } from './rivals.ts';

/** Where someone who is to hold a mound stands: on it, or on the way there. */
export const holds = (c: Company, r: Ruin): boolean => (c.order.type === 'move' ? dist(c.order.march?.x ?? c.order.x, c.order.march?.z ?? c.order.z, r.x, r.z) < 8 : c.order.type === 'hold' && dist(c.x, c.z, r.x, r.z) < 16);
/** Someone of ours is near enough to settle it. */
export const occupied = (m: Mind, r: Ruin): boolean => m.world.land[cellOf(m.world.map, r.x, r.z)] === m.player + 1 || m.world.companies.some(c => c.owner === m.player && c.state !== 'broken' && dist(c.x, c.z, r.x, r.z) < BALANCE.ruin.reach);

/** The mound of our own emptied capital, or of a partner's, while a conquest runs out because of it. Settled again, it stops the countdown, so it comes before any other. */
export function lostSeat(m: Mind): Ruin | undefined {
  const { world, player } = m, clock = m.level.returns && m.capital ? conquestClock(world) : null;
  return clock && clock.team !== world.players[player].team ? world.ruins.find(r => ownSeat(world, player, r)) : undefined;
}

/** The old mound worth the most for the walk, among those that nobody else can take from us first. */
export function wantedRuin(m: Mind): Ruin | undefined {
  const { world, player, capital, mine, level } = m, seat = lostSeat(m);
  if (seat) return seat;
  if (!capital || !world.ruins.length || mine.length >= Math.min(BALANCE.town.max, townsWanted(m) + level.mounds)) return undefined;
  const others = visibleCompanies(world, player).filter(c => c.owner !== player && c.state !== 'broken' && c.state !== 'mustering');
  let best: Ruin | undefined, most = -Infinity;
  for (const r of world.ruins) {
    if (!knowsRuin(world, player, r)) continue;
    const owner = world.land[cellOf(world.map, r.x, r.z)] - 1, far = nearest(mine, r)!;
    if ((owner >= 0 && owner !== player) || m.marks.some(t => dist(t.x, t.z, r.x, r.z) < TOWN_SPACING) || dist(far.x, far.z, r.x, r.z) > level.roams) continue;
    // Scouts cannot drive anyone off. Without soldiers to send, another mound is better than waiting.
    const there = near(others, r, 60).filter(c => !allied(world, c.owner, player));
    if (there.length && powerOf(there) > powerOf(m.army) * 0.6) continue;
    const foe = nearest(m.marks, r), risk = foe ? Math.max(0, 260 - dist(foe.x, foe.z, r.x, r.z)) * 0.5 : 0;
    // One that is as good as ours is not dropped for another that is a little nearer.
    const begun = world.companies.some(c => c.owner === player && c.state !== 'broken' && holds(c, r)) ? 60 : 0;
    const score = r.layers.length * 45 - dist(capital.x, capital.z, r.x, r.z) - risk - there.length * 40 + begun;
    if (score > most) { most = score; best = r; }
  }
  return best;
}

export function runLand(m: Mind): void {
  if (!m.capital) return;
  claim(m);
  if (m.level.lookouts > 0) watch(m);
  if (m.level.lookouts > 0 || (m.level.returns && isLong(m))) burn(m);
}

/** Sends the scouts, or a company when they are gone or somebody has to be driven off, as soon as settlers could follow. */
function claim(m: Mind): void {
  const { world, player } = m, ruin = wantedRuin(m), all = world.companies.filter(c => c.owner === player && c.state !== 'broken' && c.state !== 'mustering' && c.order.type !== 'home');
  // Soldiers who are out there are taken off the army's list, or it would call them back. In danger or out of bread they are the army's again.
  const free = (c: Company): boolean => c.scouts || (c.state !== 'fighting' && c.bread > BALANCE.bread.hungry && powerOf(near(m.foes, c, 65)) < power(c) * 1.2);
  if (!ruin) return;
  const there = visibleCompanies(world, player).filter(c => !allied(world, c.owner, player) && c.state !== 'broken' && dist(c.x, c.z, ruin.x, ruin.z) < 60);
  const party = all.filter(c => holds(c, ruin) && free(c));
  const spare = m.army.filter(c => c.kind !== 'siege' && c.state !== 'fighting' && (c.order.type === 'hold' || c.order.type === 'guard') && c.bread > BALANCE.bread.carried * 0.6 && c.nerve > 60);
  if (there.length) {
    // Two bands of scouts could look at each other for ever, so a company sees them off.
    const enemy = nearest(there, ruin)!, on = m.army.filter(c => c.order.type === 'attack' && c.order.targetId === enemy.id);
    const send = [...party.filter(c => !c.scouts), ...spare].filter((c, i, list) => list.indexOf(c) === i).sort((a, b) => dist(a.x, a.z, ruin.x, ruin.z) - dist(b.x, b.z, ruin.x, ruin.z)).slice(0, ruin === lostSeat(m) ? 8 : 2);
    if (!on.length && powerOf(send) > powerOf(there) * 1.1 && m.say({ type: 'attack', companyIds: send.map(c => c.id), targetId: enemy.id, queue: false })) on.push(...send);
    keep(m, [...party, ...on]);
    return;
  }
  keep(m, party);
  if (party.length || (!ready(m) && ruin !== lostSeat(m))) return;
  const goer = nearest(all.filter(c => c.scouts && c.state !== 'fighting'), ruin) ?? nearest(spare, ruin);
  if (goer && m.say({ type: 'move', companyIds: [goer.id], x: ruin.x, z: ruin.z, fx: ruin.x - goer.x || 1, fz: ruin.z - goer.z, queue: false })) keep(m, [goer]);
}
const keep = (m: Mind, list: readonly Company[]): void => { for (const c of list) m.sent.add(c.id); m.army = m.army.filter(c => !list.includes(c)); };
/** Settlers could go in about the time it takes to walk there. */
function ready(m: Mind): boolean {
  const { world, player, capital } = m, cost = settleCost(world, player), goods = world.players[player].goods;
  return capital!.people >= BALANCE.town.settlers + 4 && GOODS.every(g => goods[g] >= (cost[g] ?? 0) * 0.4);
}

/** A tower on the best height near a town, one after another, when timber is not short. */
function watch(m: Mind): void {
  const { world, player, mine } = m, cost = BALANCE.lookout.cost, goods = world.players[player].goods;
  const have = world.lookouts.filter(l => l.owner === player), leads = nearLongView(m), plenty = isLong(m) && goods.timber > cost.timber * 16;
  if (have.length >= (leads || plenty ? lookoutsAllowed(world, player) : Math.floor(mine.length * m.level.lookouts)) || have.some(l => l.progress < 1) || GOODS.some(g => goods[g] < (cost[g as 'timber'] ?? 0) * 3)) return;
  if (leads) { reachOut(m); return; }
  let best: Spot | undefined, most = 5;
  for (let i = 0; i < 12; i++) {
    const t = mine[Math.floor(hash2(i, world.tick, player + 31) * mine.length)], a = hash2(world.tick, i, player + 37) * Math.PI * 2, d = 55 + hash2(i, player + 41, world.tick) * 75;
    const at = { x: Math.round(t.x + Math.sin(a) * d), z: Math.round(t.z + Math.cos(a) * d) };
    if (!inside(world.map, at.x, at.z, 10)) continue;
    // High, far out, and on the side the enemy comes from.
    const foe = nearest(m.marks, at), score = heightAt(world.map, at.x, at.z) * 0.6 + d * 0.04 + (foe ? (dist(foe.x, foe.z, t.x, t.z) - dist(foe.x, foe.z, at.x, at.z)) * 0.03 : 0);
    if (score > most && m.can({ type: 'build-lookout', ...at })) { most = score; best = at; }
  }
  if (best) m.say({ type: 'build-lookout', ...best });
}

/** From this part of the winning share on, a computer that leads builds its lookouts for the Long view, in a short match and in a long one. */
const WITHIN_REACH = [0.83, 0.7];
/** Metres round a lookout that count when a place for it is judged, and the share of them that has to be new. */
const LOOKS = 80, NEW = 0.35;
function nearLongView(m: Mind): boolean {
  const { world } = m, team = world.players[m.player].team, share = landShare(world, team);
  return watches(world, team) && share >= viewShare(world) * WITHIN_REACH[isLong(m) ? 1 : 0] && !world.players.some(p => p.alive && p.team !== team && landShare(world, p.team) >= share);
}
/** A lookout where it would add the most land. It tries a few places each time, so it needs no list of them. */
function reachOut(m: Mind): void {
  const { world, player } = m, { map } = world, team = world.players[player].team;
  let best: Spot | undefined, most = NEW;
  for (let i = 0; i < 12; i++) {
    const cell = Math.floor(hash2(world.config.seed + world.tick, player, i) * world.land.length), at = { x: cellX(map, cell), z: cellZ(map, cell) };
    if (world.land[cell] !== player + 1) continue;
    let fresh = 0, all = 0;
    for (let dx = -LOOKS; dx <= LOOKS; dx += 16) for (let dz = -LOOKS; dz <= LOOKS; dz += 16) {
      if (dx * dx + dz * dz > LOOKS * LOOKS || !inside(map, at.x + dx, at.z + dz)) continue;
      const o = world.land[cellOf(map, at.x + dx, at.z + dz)];
      all++;
      if (o === 0 || world.players[o - 1].team !== team) fresh++;
    }
    if (fresh / all > most && m.can({ type: 'build-lookout', ...at })) { best = at; most = fresh / all; }
  }
  if (best) m.say({ type: 'build-lookout', ...best });
}

/** Companies sent across the map at once to burn what somebody is winning by. */
const TORCHES = 3;
/** From this part of the winning share on, a rival's lookouts are burned wherever they stand. A dozen of them in empty land bring a side from far behind to a countdown in two minutes. */
const NEARLY = 0.8;
/** The nearest company at rest puts out an enemy's eyes close to home, and anywhere once they are winning by the Long view or soon will be: a tower is quicker to burn than a town is to take. */
function burn(m: Mind): void {
  const { world, player } = m, race = m.level.returns ? raceAgainst(m) : null, home = m.capital!;
  const soon = new Set(m.level.returns && isLong(m) ? world.players.filter(p => p.alive && watches(world, p.team) && landShare(world, p.team) >= viewShare(world) * NEARLY).map(p => p.team) : []);
  let sent = 0;
  for (const l of [...knownLookouts(world, player)].sort((a, b) => dist(a.x, a.z, home.x, home.z) - dist(b.x, b.z, home.x, home.z))) {
    const wins = (race?.clock.how === 'long-view' && world.players[l.owner].team === race.clock.team) || soon.has(world.players[l.owner].team);
    // Whoever keeps no lookouts does not mind those of others until it loses by them.
    if (!wins && !m.level.lookouts) continue;
    if (atPeace(world, l.owner, player) || powerOf(near(m.foes, l, 70)) > (wins ? 1.5 : 0.5)) continue;
    const at = { x: Math.round(l.x), z: Math.round(l.z) }, on = m.army.find(c => (c.order.type === 'move' || c.order.type === 'hold') && dist(c.order.type === 'move' ? c.order.x : c.x, c.order.type === 'move' ? c.order.z : c.z, l.x, l.z) < 10);
    if (on) { keep(m, [on]); sent++; continue; }
    if (wins && sent >= TORCHES) continue;
    const goer = nearest(near(m.army, l, wins ? 1e6 : 170).filter(c => c.kind !== 'siege' && c.state !== 'fighting' && (c.order.type === 'hold' || (wins && c.order.type === 'guard')) && c.bread > BALANCE.bread.carried * 0.5 && canGo(m, c, at)), l);
    if (goer && m.say({ type: 'move', companyIds: [goer.id], ...at, fx: at.x - goer.x || 1, fz: at.z - goer.z, queue: false })) { keep(m, [goer]); sent++; }
  }
}
