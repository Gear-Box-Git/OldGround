/** Makes new things and puts them in the world. */
import { AGES } from './data/ages.ts';
import { BALANCE } from './data/balance.ts';
import { PEOPLES } from './data/peoples.ts';
import { UNITS } from './data/units.ts';
import { dcos, dist, dsin, TAU } from './core/dmath.ts';
import { alongLine, cellOf, cellX, cellZ, heightAt, inside, lineLength, moundFoot, PLOTS, shapeMound, WALL_SECTIONS } from './geometry.ts';
import { canStand, findPath } from './path.ts';
import { newId, noGoods, type SimContext } from './systems/system.ts';
import { Ground, type Age, type Company, type Road, type Town, type UnitKind, type World } from './types.ts';

export const fullWalls = (age: Age): number[] => (AGES[age].wall > 0 ? Array<number>(WALL_SECTIONS).fill(AGES[age].wall) : []);

export function addTown(world: World, owner: number, x: number, z: number, capital: boolean, people: number): Town {
  const used = world.towns.filter(t => world.players[t.owner].people === world.players[owner].people).length;
  const names = PEOPLES[world.players[owner].people].towns;
  const town: Town = {
    id: newId(world), owner, name: names[used % names.length], x, z, baseHeight: heightAt(world.map, x, z), capital, age: 0,
    layers: [], plots: Array(PLOTS).fill(null), worksites: [], people, priority: 'building',
    waiting: noGoods(), walls: [], repairs: 0, free: false, turning: null, resistsUntil: 0, storm: null, hungry: false, study: null, captor: null,
  };
  shapeMound(world.map, x, z, town.baseHeight, 0);
  world.towns.push(town);
  addWorksites(world, town);
  return town;
}

/** Lays out four fields, two timber camps, and pits at the clay and metal in reach. */
function addWorksites(world: World, town: Town): void {
  const map = world.map;
  const taken = (x: number, z: number, gap: number): boolean =>
    world.towns.some(t => dist(t.x, t.z, x, z) < 42 || t.worksites.some(s => dist(s.x, s.z, x, z) < gap));
  const add = (good: Town['worksites'][number]['good'], x: number, z: number, maxWorkers: number): void => {
    town.worksites.push({ id: newId(world), good, x, z, workers: 0, maxWorkers });
  };
  for (const d of map.deposits) if (dist(d.x, d.z, town.x, town.z) < 82 && !taken(d.x, d.z, 6)) add(d.good, d.x, d.z, d.good === 'metal' ? BALANCE.places.metal : BALANCE.places.clay);

  for (let camps = 0; camps < 2; camps++) {
    let camp = -1, campAt = 110;
    for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Forest) {
      const d = dist(cellX(map, c), cellZ(map, c), town.x, town.z);
      if (d < campAt && !taken(cellX(map, c), cellZ(map, c), 24)) { camp = c; campAt = d; }
    }
    if (camp >= 0) add('timber', cellX(map, camp), cellZ(map, camp), BALANCE.places.timber);
  }

  let fields = 0;
  for (const radius of [50, 58, 70]) for (let i = 0; i < 20 && fields < 4; i++) {
    const a = (i / 20) * TAU + radius, x = town.x + dsin(a) * radius, z = town.z + dcos(a) * radius;
    if (!inside(map, x, z, 16) || taken(x, z, 21)) continue;
    let flat = true;
    for (const [ox, oz] of [[-7, -6], [7, -6], [-7, 6], [7, 6], [0, 0]]) {
      const g = map.ground[cellOf(map, x + ox, z + oz)];
      if (g !== Ground.Grass || Math.abs(heightAt(map, x + ox, z + oz) - heightAt(map, x, z)) > 2.2) flat = false;
    }
    if (flat) { add('grain', x, z, BALANCE.places.grain); fields++; }
  }
}

/** Whether two roads run side by side anywhere outside the two towns, where one company could shut both. */
function together(a: number[], b: number[], from: Town, to: Town): boolean {
  const p = { x: 0, z: 0 }, q = { x: 0, z: 0 }, near = BALANCE.roads.apart, clear = BALANCE.roads.shared, la = lineLength(a), lb = lineLength(b);
  for (let i = 0; i < lb; i += 6) {
    alongLine(b, i, p);
    if (dist(p.x, p.z, from.x, from.z) < clear || dist(p.x, p.z, to.x, to.z) < clear) continue;
    for (let j = 0; j < la; j += 6) { alongLine(a, j, q); if (dist(p.x, p.z, q.x, q.z) < near) return true; }
  }
  return false;
}

/** A way that swings out to one side of the straight line, so one raid cannot shut both roads. */
function secondRoute(world: World, ctx: SimContext, from: Town, to: Town): number[] | null {
  const dx = to.x - from.x, dz = to.z - from.z, l = dist(from.x, from.z, to.x, to.z), first = world.roads.find(r => r.a === from.id && r.b === to.id);
  if (!first || l < 1) return null;
  const mid = { x: 0, z: 0 };
  alongLine(first.line, first.length / 2, mid);
  let best: number[] | null = null, shortest = Infinity;
  for (const swing of BALANCE.roads.swing) for (const side of [1, -1]) {
    const x = mid.x - (dz / l) * swing * side, z = mid.z + (dx / l) * swing * side;
    if (!inside(world.map, x, z, 12) || !canStand(world, ctx, x, z)) continue;
    const out = findPath(world, ctx, from.x, from.z, x, z, from.owner), back = out && findPath(world, ctx, x, z, to.x, to.z, from.owner);
    if (!out || !back) continue;
    const line = [...out, ...back], long = lineLength([from.x, from.z, ...line]);
    if (long < shortest && long < first.length * 2.5 && !together(first.line, [from.x, from.z, ...line], from, to)) { shortest = long; best = line; }
  }
  return best;
}

export function addRoad(world: World, ctx: SimContext, from: Town, to: Town): Road | null {
  const line = world.roads.some(r => r.a === from.id && r.b === to.id) ? secondRoute(world, ctx, from, to) : findPath(world, ctx, from.x, from.z, to.x, to.z, from.owner);
  if (!line) return null;
  line.unshift(from.x, from.z);
  const road: Road = {
    id: newId(world), owner: from.owner, a: from.id, b: to.id, line, length: lineLength(line),
    lanes: 1, laneProgress: -1, laneFreeAt: [0], cutUntil: 0,
  };
  world.roads.push(road);
  return road;
}

const NUMBERS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];

export function addCompany(world: World, ctx: SimContext, town: Town, kind: UnitKind, standing: boolean, rank: number): Company {
  const u = UNITS[kind];
  const n = world.companies.filter(c => c.owner === town.owner && c.kind === kind).length;
  const slot = world.companies.filter(c => c.homeId === town.id).length;
  // Form up outside the south gate, or as near to it as there is ground that leads somewhere.
  let a = ((slot % 8) - 3.5) * 0.3, r = moundFoot(town.layers.length) + 4;
  for (let i = 0; i < 40; i++) {
    const ta = a + i * 0.7, tr = r + Math.floor(i / 9) * 7 - (i > 17 ? 16 : 0), x = town.x + dsin(ta) * tr, z = town.z + dcos(ta) * tr;
    if (inside(world.map, x, z, 4) && canStand(world, ctx, x, z) && findPath(world, ctx, x, z, town.x, town.z, town.owner)) { a = ta; r = tr; break; }
  }
  const company: Company = {
    id: newId(world), owner: town.owner, kind, name: `${NUMBERS[n % NUMBERS.length]} ${town.name} ${u.name}`, homeId: town.id, standing,
    men: u.men, maxMen: u.men, wound: 0, nerve: 100, bread: BALANCE.bread.carried,
    x: town.x + dsin(a) * r, z: town.z + dcos(a) * r, fx: dsin(a), fz: dcos(a), frontage: u.frontage,
    order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank,
    record: { fights: 0, felled: 0, since: town.age },
  };
  world.companies.push(company);
  return company;
}
