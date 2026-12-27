/**
 * Computers and towns on wagons. Tamsi go to fresh grass when nobody is about, and get out of the way of an army
 * they cannot stop. Everyone else goes after wagons they see on the road, for they are never easier to take.
 */
import { TREK } from '../sim/data/trek.ts';
import { RARES_DATA } from '../sim/data/rares.ts';
import { dist } from '../sim/core/dmath.ts';
import { atPeace, TOWN_SPACING } from '../sim/geometry.ts';
import { turningNeeds } from '../sim/systems/towns.ts';
import { campGround, stepCost } from '../sim/systems/trek.ts';
import { pasture } from '../sim/town.ts';
import type { Town } from '../sim/types.ts';
import { knowsDeposit } from '../sim/view.ts';
import { near, powerOf, type Mind, type Spot } from './mind.ts';

/** Metres at which an army is close enough to run from, and at which a lone raider makes the road unsafe. */
const FLEE = 190, SAFE = 260;
/** A step is cut when the store holds this many times its price. */
const SPARE = 2.5;
/** Grass this far down is worth a move. A capital waits longer, because more stands still while it travels. */
const THIN = 0.95, THIN_CAPITAL = 0.88;

/** From this age on towns stay where they are, unless they have to flee. */
const SETTLED = 3;

export function runTrek(m: Mind): void {
  hunt(m);
  const { world, mine } = m, home = m.capital;
  if (!home || !m.level.tidy) return;
  // Keth cut a step when clay and timber lie idle and the next age is not waiting for them.
  if (home.steps && home.age > 0) { const has = world.players[m.player].goods, price = stepCost(home); if (has.clay > price.clay! * SPARE && has.timber > price.timber! * SPARE) m.say({ type: 'raise-town', townId: home.id }); }
  let away = mine.some(t => t.trek);
  for (const t of mine) {
    if (!t.wagons || t.trek || t.turning || t.captor !== null || world.tick < t.resistsUntil) continue;
    const foes = near(m.foes, t, FLEE), danger = powerOf(foes);
    // Townsfolk throw stones and hold the square, so a town is never as weak as its army. Behind a whole ring they hold out longer,
    // and a capital has more to lose on the road than anyone, so it runs only when all is lost.
    const strength = powerOf(near(m.army, t, 140)) + t.people / 45;
    if (world.config.maxAge <= 2 && danger > strength * (t.capital ? 4 : t.walls.length ? 3 : 1.8)) { if (!near(m.foes, t, TREK.clear).length) go(m, t, foes); continue; }
    // In the later ages a road is too dangerous for a nation's whole past, and one walk costs more than grass gives.
    if (away || (world.config.maxAge > 2 || t.age >= SETTLED) || near(m.foes, t, SAFE).length || pasture(world, t) > (t.capital ? THIN_CAPITAL : THIN) || turningNeeds(world, t).reason === null) continue;
    // Nobody leaves the place that is winning the match, nor a building half done.
    if (world.clocks.some(c => c.team === world.players[m.player].team) || t.plots.some(p => p && p.progress < 1)) continue;
    away = go(m, t, []);
  }
}

/** Sends a town to the best place in reach: pits and rare goods near it, not far from the capital, and well away from rivals. */
function go(m: Mind, t: Town, from: readonly Spot[]): boolean {
  const { world, player } = m, places: (Spot & { score: number })[] = [];
  for (const far of [80, 110, 145]) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + far, x = Math.round(t.x + Math.sin(a) * far), z = Math.round(t.z + Math.cos(a) * far);
    if (campGround(world, t, x, z)) continue;
    const pits = { clay: 0, metal: 0, rare: 0 };
    for (const d of world.map.deposits) if (dist(d.x, d.z, x, z) < 78 && knowsDeposit(world, player, d) && !m.mine.some(o => o !== t && o.worksites.some(s => dist(s.x, s.z, d.x, d.z) < 6))) pits[d.good in RARES_DATA ? 'rare' : d.good as 'clay' | 'metal']++;
    let score = Math.min(2, pits.clay) + Math.min(2, pits.metal) * 1.2 + (pits.clay && pits.metal ? 2 : 0) + Math.min(2, pits.rare) * 1.5;
    if (!t.capital && m.capital) score -= dist(x, z, m.capital.x, m.capital.z) / 90;
    for (const o of m.marks) score -= Math.max(0, 260 - dist(o.x, o.z, x, z)) / 60;
    for (const f of from) score += Math.min(260, dist(f.x, f.z, x, z)) / 40 / from.length * 3;
    places.push({ x, z, score });
  }
  // Finding out whether there is a way takes longest, so only the best are asked.
  return places.sort((a, b) => b.score - a.score).slice(0, 6).some(p => m.say({ type: 'move-town', townId: t.id, x: p.x, z: p.z }));
}

/** Whoever stands about near wagons on the road goes for them, if their guard is not too strong. */
function hunt(m: Mind): void {
  for (const t of m.marks) {
    if (!t.trek || atPeace(m.world, t.owner, m.player)) continue;
    const pack = m.army.filter(c => c.kind !== 'siege' && c.kind !== 'miners' && c.state !== 'fighting' && c.nerve > 40 && dist(c.x, c.z, t.x, t.z) < TOWN_SPACING * 2 && c.order.type !== 'dig'), on = pack.filter(c => c.order.type === 'attack' && c.order.targetId === t.id);
    if (powerOf(pack) < powerOf(near(m.foes, t, 60)) * m.level.odds) continue;
    const free = pack.filter(c => !on.includes(c));
    if (free.length) m.say({ type: 'attack', companyIds: free.map(c => c.id), targetId: t.id, queue: false });
    m.army = m.army.filter(c => !pack.includes(c));
  }
}
