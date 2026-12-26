/** Makes new things and puts them in the world. */
import { AGES } from './data/ages.ts';
import { BALANCE } from './data/balance.ts';
import { PEOPLES } from './data/peoples.ts';
import { UNITS } from './data/units.ts';
import { dcos, dist, dsin, TAU } from './core/dmath.ts';
import { cellOf, cellX, cellZ, heightAt, inside, lineLength, PLOTS, shapeMound, WALL_SECTIONS } from './geometry.ts';
import { findPath } from './path.ts';
import { newId, noGoods, type SimContext } from './systems/system.ts';
import { Ground, type Age, type Company, type Road, type Town, type UnitKind, type World } from './types.ts';

export const fullWalls = (age: Age): number[] => (AGES[age].wall > 0 ? Array<number>(WALL_SECTIONS).fill(AGES[age].wall) : []);

export function addTown(world: World, owner: number, x: number, z: number, capital: boolean, people: number): Town {
  const used = world.towns.filter(t => world.players[t.owner].people === world.players[owner].people).length;
  const names = PEOPLES[world.players[owner].people].towns;
  const town: Town = {
    id: newId(world), owner, name: names[used % names.length], x, z, baseHeight: heightAt(world.map, x, z), capital, age: 0,
    layers: [], plots: Array(PLOTS).fill(null), worksites: [], people, priority: 'building',
    waiting: noGoods(), walls: [], turning: null, resistsUntil: 0, captor: null,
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
  for (const d of map.deposits) if (dist(d.x, d.z, town.x, town.z) < 82 && !taken(d.x, d.z, 6)) add(d.good, d.x, d.z, 7);

  for (let camps = 0; camps < 2; camps++) {
    let camp = -1, campAt = 110;
    for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Forest) {
      const d = dist(cellX(map, c), cellZ(map, c), town.x, town.z);
      if (d < campAt && !taken(cellX(map, c), cellZ(map, c), 24)) { camp = c; campAt = d; }
    }
    if (camp >= 0) add('timber', cellX(map, camp), cellZ(map, camp), 8);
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
    if (flat) { add('grain', x, z, 6); fields++; }
  }
}

export function addRoad(world: World, ctx: SimContext, from: Town, to: Town): Road | null {
  const line = findPath(world, ctx, from.x, from.z, to.x, to.z, from.owner);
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

export function addCompany(world: World, town: Town, kind: UnitKind, standing: boolean, rank: number): Company {
  const u = UNITS[kind];
  const n = world.companies.filter(c => c.owner === town.owner && c.kind === kind).length;
  const slot = world.companies.filter(c => c.homeId === town.id).length;
  const a = ((slot % 8) - 3.5) * 0.3;
  const company: Company = {
    id: newId(world), owner: town.owner, kind, name: `${NUMBERS[n % NUMBERS.length]} ${town.name} ${u.name}`, homeId: town.id, standing,
    men: u.men, maxMen: u.men, wound: 0, nerve: 100, bread: BALANCE.bread.carried,
    x: town.x + dsin(a) * 40, z: town.z + dcos(a) * 40, fx: dsin(a), fz: dcos(a), frontage: u.frontage,
    order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank,
    record: { fights: 0, felled: 0, since: town.age },
  };
  world.companies.push(company);
  return company;
}
