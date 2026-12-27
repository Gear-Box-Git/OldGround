/** The land itself: old mounds to reach before anyone else, towers on high ground, and enemy towers to burn. */
import { BALANCE } from '../sim/data/balance.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { allied, atPeace, cellOf, heightAt, inside, TOWN_SPACING } from '../sim/geometry.ts';
import { settleCost } from '../sim/systems/ruins.ts';
import { GOODS, type Company, type Ruin } from '../sim/types.ts';
import { canSee, knowsRuin, visibleCompanies } from '../sim/view.ts';
import { near, nearest, power, powerOf, type Mind, type Spot } from './mind.ts';
import { townsWanted } from './nation.ts';

/** Where someone who is to hold a mound stands: on it, or on the way there. */
export const holds = (c: Company, r: Ruin): boolean => (c.order.type === 'move' ? dist(c.order.march?.x ?? c.order.x, c.order.march?.z ?? c.order.z, r.x, r.z) < 8 : c.order.type === 'hold' && dist(c.x, c.z, r.x, r.z) < 16);
/** Someone of ours is near enough to settle it. */
export const occupied = (m: Mind, r: Ruin): boolean => m.world.land[cellOf(m.world.map, r.x, r.z)] === m.player + 1 || m.world.companies.some(c => c.owner === m.player && c.state !== 'broken' && dist(c.x, c.z, r.x, r.z) < BALANCE.ruin.reach);

/** The old mound worth the most for the walk, among those that nobody else can take from us first. */
export function wantedRuin(m: Mind): Ruin | undefined {
  const { world, player, capital, mine, level } = m;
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
  if (m.level.lookouts > 0) { watch(m); burn(m); }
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
    const send = [...party.filter(c => !c.scouts), ...spare].filter((c, i, list) => list.indexOf(c) === i).sort((a, b) => dist(a.x, a.z, ruin.x, ruin.z) - dist(b.x, b.z, ruin.x, ruin.z)).slice(0, 2);
    if (!on.length && powerOf(send) > powerOf(there) * 1.1 && m.say({ type: 'attack', companyIds: send.map(c => c.id), targetId: enemy.id, queue: false })) on.push(...send);
    keep(m, [...party, ...on]);
    return;
  }
  keep(m, party);
  if (party.length || !ready(m)) return;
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
  const have = world.lookouts.filter(l => l.owner === player);
  if (have.length >= Math.floor(mine.length * m.level.lookouts) || have.some(l => l.progress < 1) || GOODS.some(g => goods[g] < (cost[g as 'timber'] ?? 0) * 3)) return;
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

/** The nearest company at rest puts out an enemy's eyes close to home. */
function burn(m: Mind): void {
  const { world, player } = m;
  for (const l of world.lookouts) {
    if (atPeace(world, l.owner, player) || !canSee(world, player, l) || powerOf(near(m.foes, l, 70)) > 0.5) continue;
    const at = { x: Math.round(l.x), z: Math.round(l.z) }, on = m.army.find(c => (c.order.type === 'move' || c.order.type === 'hold') && dist(c.order.type === 'move' ? c.order.x : c.x, c.order.type === 'move' ? c.order.z : c.z, l.x, l.z) < 10);
    if (on) { keep(m, [on]); continue; }
    const goer = nearest(near(m.army, l, 170).filter(c => c.kind !== 'siege' && c.state !== 'fighting' && c.order.type === 'hold' && c.bread > BALANCE.bread.carried * 0.5), l);
    if (goer && m.say({ type: 'move', companyIds: [goer.id], ...at, fx: at.x - goer.x || 1, fz: at.z - goer.z, queue: false })) keep(m, [goer]);
  }
}
