/**
 * What the later ages add to a computer's day: ringing the bell, new gear for old
 * companies, factories, airfields and what flies from them, and guns that crack a
 * mound when nothing else will stop a rival in time.
 */
import { BUILDINGS } from '../sim/data/buildings.ts';
import { flies, unitOf } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { airBase, airRange } from '../sim/systems/air.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { refitOffer } from '../sim/systems/refit.ts';
import { canCrack } from '../sim/systems/siege.ts';
import { buildCost } from '../sim/systems/towns.ts';
import { clocksOf } from '../sim/systems/victory.ts';
import { countBuildings, gatesOpen } from '../sim/town.ts';
import { GOODS, type BuildingKind, type Company, type Goods, type Town } from '../sim/types.ts';
import { middleOf, near, nearest, power, powerOf, towards, type Mind } from './mind.ts';

/** Has this many times the price, so that paying it holds nothing else up. */
const canSpare = (m: Mind, cost: Partial<Goods>, times: number): boolean => { const have = m.world.players[m.player].goods; return GOODS.every(g => have[g] >= (cost[g] ?? 0) * times); };

export function runLater(m: Mind): void {
  if (!m.level.tidy || !m.mine.some(t => t.age >= 3)) return;
  bells(m);
  refits(m);
  crack(m);
  if (!m.capital || m.capital.age < 4) return;
  for (const t of m.mine) if (t.age >= 4) raise(m, t, 'factory', 1.3);
  if (m.capital.age >= 5) { raise(m, m.capital, 'airfield', 1.4); fly(m); }
}

/** Everyone behind the wall while the enemy is at it and too few soldiers are home. Work goes on as soon as they can cope. */
function bells(m: Mind): void {
  for (const t of m.mine) {
    if (t.age < 3) continue;
    const danger = powerOf(near(m.foes, t, t.sheltering ? 95 : 60)), guard = powerOf(near(m.army, t, 90)), want = t.sheltering ? danger > guard * 0.7 : danger > 0.8 && danger > guard * (gatesOpen(m.world, t) ? 0.8 : 1.2);
    if (want !== (t.sheltering ?? false)) m.say({ type: 'ring-bell', townId: t.id });
  }
}

/** Two companies in a thought take up new weapons. Veterans who lost many men are filled up instead of sent home. */
function refits(m: Mind): void {
  const { world } = m, gone = new Set<number>();
  for (const c of m.army) {
    if (gone.size >= 2) break;
    if ((c.order.type !== 'hold' && c.order.type !== 'guard') || c.state === 'fighting') continue;
    const o = refitOffer(world, c);
    if (typeof o === 'string' || !(o.better || (c.rank > 0 && c.men < c.maxMen * 0.6)) || !canSpare(m, o.cost, 1.5)) continue;
    if (m.say({ type: 'refit', companyIds: [c.id] })) gone.add(c.id);
  }
  if (gone.size) m.army = m.army.filter(c => !gone.has(c.id));
}

/** One of a kind for each town, on a plot that no burial needs. */
function raise(m: Mind, t: Town, kind: BuildingKind, spare: number): void {
  const plot = t.plots.lastIndexOf(null);
  if (t.age < BUILDINGS[kind].age || t.turning || plot < 0 || t.plots.filter(p => !p).length < 2 || t.plots.some(p => p?.kind === kind) || !canSpare(m, buildCost(m.world, m.player, kind), spare)) return;
  m.say({ type: 'build', townId: t.id, plot, kind });
}

/** Whoever is about to win by what lies under a capital has that taken away, if guns stand near enough. */
function crack(m: Mind): void {
  const { world } = m, team = world.players[m.player].team;
  const roots = clocksOf(world).filter(c => c.how === 'deep-roots' && c.team !== team).map(c => c.team);
  if (!roots.length) return;
  const seats = m.marks.filter(t => t.capital && roots.includes(world.players[t.owner].team)), guns = m.army.filter(canCrack);
  for (const g of guns) {
    const t = nearest(seats, g);
    if (!t || (g.order.type === 'attack' && g.order.mound)) continue;
    if (dist(g.x, g.z, t.x, t.z) < 170) m.say({ type: 'crack', companyIds: [g.id], townId: t.id, queue: false });
  }
  m.army = m.army.filter(g => !(g.order.type === 'attack' && g.order.mound));
}

/** How much of what stands round a place can shoot at the sky. */
const flak = (m: Mind, at: { x: number; z: number }): number => powerOf(near(m.foes, at, 55).filter(c => (unitOf(c).against.planes ?? 0) > 0));

/** Calls up two companies of aircraft and finds them work: raiders at home first, then guns, then whoever the army is up against, then a look at the enemy. */
function fly(m: Mind): void {
  const { world, player } = m, home = m.capital!, wings = world.companies.filter(c => c.owner === player && flies(c));
  if (wings.length < 2 * countBuildings(home, 'airfield') && canSpare(m, musterCost(world, player, 'planes', home.age), 1.4)) m.say({ type: 'muster', townId: home.id, kind: 'planes', standing: false });
  const range = airRange(world, player), front = m.army.filter(c => c.state === 'fighting' || c.order.type === 'attack');
  for (const c of wings) {
    if (c.state === 'mustering' || (c.order.type === 'attack' && m.foes.some(f => c.order.type === 'attack' && f.id === c.order.targetId))) continue;
    const base = airBase(world, c);
    if (!base) continue;
    const reach = m.foes.filter(f => dist(f.x, f.z, base.x, base.z) < range && flak(m, f) < 0.8);
    const worth = (f: Company): number => power(f) + (f.kind === 'siege' ? 2 : 0) + (near(m.mine, f, 110).length ? 2 : 0) + (front.length && near(front, f, 70).length ? 1.5 : 0) - dist(f.x, f.z, base.x, base.z) / 200;
    const prey = reach.sort((a, b) => worth(b) - worth(a) || a.id - b.id)[0];
    if (prey) { m.say({ type: 'attack', companyIds: [c.id], targetId: prey.id, queue: false }); continue; }
    if (c.order.type === 'move') continue;
    // Nothing to strike: watch the way that the enemy would come.
    const mark = nearest(m.marks, base), to = mark ?? middleOf([base, { x: world.map.size * 2, z: world.map.size * 2 }]), at = towards(base, to, Math.min(range * 0.9, Math.max(40, dist(base.x, base.z, to.x, to.z) - 60)));
    m.say({ type: 'move', companyIds: [c.id], x: Math.round(at.x), z: Math.round(at.z), fx: 0, fz: 1, queue: false });
  }
}
