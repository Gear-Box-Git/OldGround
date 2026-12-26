/**
 * Computer opponents. A bot looks at the world the way a player does and answers
 * with commands; it never changes the world. Bots run only on the host, so they
 * may use any maths they like, but they must read rivals only through sim/view.ts.
 */
import { BUILDINGS } from '../sim/data/buildings.ts';
import { UNITS } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { cellOf, inside, TICKS_PER_SECOND, TOWN_SPACING } from '../sim/geometry.ts';
import { checkCommand, type BuildingKind, type Command, type CommandBody, type PlayerId, type SimContext, type Town, type World } from '../sim/index.ts';
import { roadLoad } from '../sim/systems/roads.ts';
import { turningNeeds } from '../sim/systems/towns.ts';
import { gatesOpen, homesIn, peopleOf } from '../sim/town.ts';
import { knownTowns, visibleCompanies } from '../sim/view.ts';

export interface Bot {
  readonly player: PlayerId;
  /** Called every tick. Most calls return nothing. */
  think(world: World, ctx: SimContext): CommandBody[];
}

const PLAN: BuildingKind[] = ['kiln', 'granary', 'house', 'barracks', 'house', 'market', 'well', 'house', 'shrine', 'stable', 'workshop', 'house'];
/** Seconds between thoughts, how many companies it wants before it marches, and how many towns and companies it keeps. An easy rival only defends, so that the first match can be won by following its lessons. */
const LEVELS = { easy: { every: 6, army: 4, towns: 2, most: 3 }, fair: { every: 3, army: 4, towns: 3, most: 99 }, hard: { every: 1.5, army: 4, towns: 3, most: 99 } } as const;

export function createBot(player: PlayerId, difficulty: 'easy' | 'fair' | 'hard'): Bot {
  const level = LEVELS[difficulty], pause = Math.round(level.every * TICKS_PER_SECOND);
  return {
    player,
    think(world, ctx) {
      if ((world.tick + player * 7) % pause !== 0 || !world.players[player].alive) return [];
      const out: CommandBody[] = [];
      const can = (body: CommandBody): boolean => checkCommand(world, { ...body, player } as Command, ctx) === null;
      const mine = world.towns.filter(t => t.owner === player);
      for (const t of mine) runTown(world, t, level.most, can, out);

      const capital = mine.find(t => t.capital);
      if (capital && mine.length < level.towns && capital.age >= 1) {
        const site = findSite(world, player, capital);
        if (site && can({ type: 'found-town', fromId: capital.id, ...site })) out.push({ type: 'found-town', fromId: capital.id, ...site });
      }
      for (const r of world.roads) if (r.owner === player && roadLoad(world, r) >= 1 && can({ type: 'add-lane', roadId: r.id })) out.push({ type: 'add-lane', roadId: r.id });
      if (capital) for (const t of mine) if (!t.capital && !world.roads.some(r => r.a === t.id) && can({ type: 'build-road', fromId: t.id, toId: capital.id })) out.push({ type: 'build-road', fromId: t.id, toId: capital.id });
      runArmy(world, player, level.army, out);
      return out;
    },
  };
}

function runTown(world: World, t: Town, most: number, can: (b: CommandBody) => boolean, out: CommandBody[]): void {
  if (t.turning) return;
  const goods = world.players[t.owner].goods;
  const priority = goods.grain < 60 ? 'food' : t.age >= 1 && peopleOf(world, t) > 30 ? 'war' : 'building';
  if (priority !== t.priority) out.push({ type: 'set-priority', townId: t.id, priority });

  const { reason } = turningNeeds(world, t);
  if (!reason) {
    const wanted = ['granary', 'barracks', 'kiln', 'well', 'market', 'shrine'];
    const bury = t.plots.map((b, i) => ({ b, i })).filter(p => p.b && p.b.progress >= 1 && wanted.includes(p.b.kind))
      .sort((a, b) => wanted.indexOf(a.b!.kind) - wanted.indexOf(b.b!.kind)).slice(0, 3).map(p => p.i);
    if (can({ type: 'turn', townId: t.id, bury })) { out.push({ type: 'turn', townId: t.id, bury }); return; }
  }
  const crowded = peopleOf(world, t) >= homesIn(t) - 2;
  const have = (k: BuildingKind): number => t.plots.filter(p => p?.kind === k).length;
  const plot = t.plots.indexOf(null);
  const need = PLAN.filter((k, i) => have(k) < PLAN.slice(0, i + 1).filter(x => x === k).length && BUILDINGS[k].age <= t.age);
  const kind = crowded && have('house') < 6 ? 'house' : need[0];
  if (plot >= 0 && kind && can({ type: 'build', townId: t.id, plot, kind })) out.push({ type: 'build', townId: t.id, plot, kind });
  if ((t.people >= 26 || t.age >= 1) && world.companies.filter(c => c.owner === t.owner).length < most) for (const unit of ['siege', 'spears', 'archers', 'riders'] as const) {
    const many = world.companies.filter(c => c.homeId === t.id && c.kind === unit).length;
    if (many < (unit === 'siege' ? 2 : 3) && (unit !== 'siege' || world.companies.filter(c => c.owner === t.owner).length >= 2) && t.people - UNITS[unit].men >= 14 && can({ type: 'muster', townId: t.id, kind: unit, standing: false })) { out.push({ type: 'muster', townId: t.id, kind: unit, standing: false }); break; }
  }
}

function findSite(world: World, player: PlayerId, from: Town): { x: number; z: number } | null {
  for (let i = 0; i < 24; i++) {
    const a = hash2(i, world.tick, player) * Math.PI * 2, d = TOWN_SPACING + 4 + hash2(world.tick, i, player) * 50;
    const x = Math.round(from.x + Math.sin(a) * d), z = Math.round(from.z + Math.cos(a) * d);
    if (inside(world.map, x, z, 46) && world.land[cellOf(world.map, x, z)] === player + 1) return { x, z };
  }
  return null;
}

function runArmy(world: World, player: PlayerId, size: number, out: CommandBody[]): void {
  const army = world.companies.filter(c => c.owner === player && c.state !== 'mustering' && c.state !== 'broken');
  const home = world.towns.find(t => t.owner === player);
  if (!home || !army.length) return;
  const raiders = visibleCompanies(world, player).filter(c => world.players[c.owner].team !== world.players[player].team && c.state !== 'broken');
  const threat = raiders.find(c => world.towns.some(t => t.owner === player && dist(t.x, t.z, c.x, c.z) < 80));
  const idle = army.filter(c => c.order.type === 'hold' && c.state !== 'fighting').map(c => c.id);
  if (!idle.length) return;
  if (threat) { out.push({ type: 'attack', companyIds: idle, targetId: threat.id, queue: false }); return; }
  if (army.length < size) return;
  const target = knownTowns(world, player).filter(t => world.players[t.owner].team !== world.players[player].team)
    .sort((a, b) => dist(a.x, a.z, home.x, home.z) - dist(b.x, b.z, home.x, home.z))[0];
  if (target) {
    // Shut walls need rams and everyone at once, so gather out of reach of the wall first.
    const l = dist(target.x, target.z, home.x, home.z) || 1, gather = { x: target.x + ((home.x - target.x) / l) * 85, z: target.z + ((home.z - target.z) / l) * 85 };
    const free = army.filter(c => idle.includes(c.id)), there = free.filter(c => dist(c.x, c.z, gather.x, gather.z) < 45), ram = (list: typeof army): boolean => list.some(c => c.kind === 'siege');
    if (gatesOpen(target)) out.push({ type: 'attack', companyIds: idle, targetId: target.id, queue: false });
    else if (there.length >= size && ram(there)) out.push({ type: 'attack', companyIds: there.map(c => c.id), targetId: target.id, queue: false });
    else {
      const go = free.filter(c => !there.includes(c)).map(c => c.id);
      if (go.length && ram(army)) out.push({ type: 'move', companyIds: go, ...gather, fx: target.x - home.x, fz: target.z - home.z, queue: false });
    }
    return;
  }
  // Nobody found yet, so look where a rival could have started.
  const start = world.map.starts.filter((_, i) => world.players[i].alive && world.players[i].team !== world.players[player].team)[0];
  if (start) out.push({ type: 'move', companyIds: idle, x: start.x, z: start.z, fx: start.x - home.x, fz: start.z - home.z, queue: false });
}
