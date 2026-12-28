/** Makes new things and puts them in the world. */
import { AGES } from './data/ages.ts';
import { BALANCE } from './data/balance.ts';
import { PEOPLES } from './data/peoples.ts';
import { unitAt } from './data/units.ts';
import { boost } from './effects.ts';
import { clamp, dcos, dist, dsin, TAU } from './core/dmath.ts';
import { alongLine, cellOf, cellX, cellZ, heightAt, inside, lineLength, moundFoot, PLOTS, shapeMound, stepsOf, WALL_SECTIONS } from './geometry.ts';
import { canStand, findPath, findWater, hasPath } from './path.ts';
import { nearestWater, quaysOf, raftSpots, waysOf } from './water.ts';
import { byLandmark } from './town.ts';
import { newId, noGoods, type SimContext } from './systems/system.ts';
import { Ground, type Age, type Company, type Good, type PeopleKind, type Road, type RoadWay, type Ruin, type Town, type UnitKind, type World } from './types.ts';

export const fullWalls = (age: Age): number[] => (AGES[age].wall > 0 ? Array<number>(WALL_SECTIONS).fill(AGES[age].wall) : []);

/** Every name on the map is taken, and so is every name that a nation is about to bring. */
function freshName(world: World, names: string[]): string | undefined {
  const taken = new Set([...world.towns, ...world.ruins, ...world.config.players.flatMap(({ setup }) => [setup?.capital, ...(setup?.towns ?? [])])].map(o => o?.name));
  for (const of of ['', 'New ', 'Upper ', 'Lower ', 'Far ', 'Little ']) for (const n of names) if (!taken.has(of + n)) return of + n;
  return undefined;
}

/**
 * With `on`, the town stands on that old mound, and what is buried there is its own. The ruin itself has to be taken away by the caller.
 * With `as`, it stood before the match: on what ground, and whether on an old mound.
 */
export function addTown(world: World, owner: number, x: number, z: number, capital: boolean, people: number, folk: PeopleKind = world.players[owner].people, on?: Ruin, as?: { baseHeight?: number; mound?: boolean; steps?: number }): Town {
  const used = world.towns.filter(t => t.folk === folk).length, names = PEOPLES[folk].towns;
  // On a land with a past, a name that still stands on the map is not given twice.
  const fresh = world.config.land && freshName(world, names);
  const town: Town = {
    id: newId(world), owner, folk, name: on?.name ?? fresh ?? names[used % names.length], x, z, baseHeight: on?.baseHeight ?? as?.baseHeight ?? heightAt(world.map, x, z), capital, age: 0,
    layers: on?.layers ?? [], plots: Array(PLOTS).fill(null), worksites: [], people, priority: 'building',
    waiting: noGoods(), walls: [], repairs: 0, free: false, turning: null, resistsUntil: 0, storm: null, hungry: false, studies: [], captor: null,
  };
  // An old mound is what it is, whoever lives on it: no steps below it, and no wagons on it.
  const ways = waysOf(world, town), rafts = ways?.rafts ?? 0, old = on !== undefined || as?.mound === true;
  if (ways?.steps && !old) town.steps = as?.steps ?? ways.steps;
  if (ways?.wagons && !old) { town.wagons = true; town.camped = world.tick; }
  shapeMound(world.map, x, z, town.baseHeight, stepsOf(town));
  if (rafts > 0) { town.rafts = raftSpots(world.map, town, rafts); for (const _ of town.rafts) town.plots.push(null); }
  world.towns.push(town);
  addWorksites(world, town);
  return town;
}

/**
 * Whether a town at `at` could work a deposit: near enough, not buried under this or another town, and nobody else's.
 * `self` is a town that means to move there, and `towns` are those to reckon with. The screen promises pits by the same rule.
 */
export const canWork = (world: World, d: { x: number; z: number }, at: { x: number; z: number }, self?: Town, towns: readonly Town[] = world.towns): boolean =>
  dist(d.x, d.z, at.x, at.z) < PIT.reach && dist(d.x, d.z, at.x, at.z) >= PIT.clear && !byLandmark(world, d.x, d.z, 8) &&
  !towns.some(t => t !== self && (dist(t.x, t.z, d.x, d.z) < PIT.clear || t.worksites.some(s => dist(s.x, s.z, d.x, d.z) < 6)));
/** Metres from the middle of a town within which its people work a pit, and within which its houses cover one. */
export const PIT = { reach: 82, clear: 42 } as const;

/** Lays out four fields, two timber camps, and pits at the clay and metal in reach. */
export function addWorksites(world: World, town: Town): void {
  const map = world.map;
  const taken = (x: number, z: number, gap: number): boolean =>
    byLandmark(world, x, z, 8) || world.towns.some(t => dist(t.x, t.z, x, z) < PIT.clear || t.worksites.some(s => dist(s.x, s.z, x, z) < gap));
  const add = (good: Town['worksites'][number]['good'], x: number, z: number, maxWorkers: number): void => {
    town.worksites.push({ id: newId(world), good, x, z, workers: 0, maxWorkers });
  };
  for (const d of map.deposits) if (canWork(world, d, town, town) && !town.worksites.some(s => dist(s.x, s.z, d.x, d.z) < 6)) add(d.good, d.x, d.z, d.good in BALANCE.places ? BALANCE.places[d.good as Good] : BALANCE.places.rare);

  for (let camps = 0; camps < 2; camps++) {
    let camp = -1, campAt = 110;
    for (let c = 0; c < map.ground.length; c++) if (map.ground[c] === Ground.Forest) {
      const d = dist(cellX(map, c), cellZ(map, c), town.x, town.z);
      if (d < campAt && !taken(cellX(map, c), cellZ(map, c), 24)) { camp = c; campAt = d; }
    }
    if (camp >= 0) add('timber', cellX(map, camp), cellZ(map, camp), BALANCE.places.timber);
  }

  for (let fields = 0; fields < 4; fields++) {
    const spot = fieldSpot(world, town);
    if (spot) add('grain', spot.x, spot.z, BALANCE.places.grain);
  }
}

/** Metres between a road and the middle of a field: half a field and half a wide road. */
const FIELD_CLEAR = 13;
/** Distance from a point to a line of way points. */
function toLine(line: number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], l = dx * dx + dz * dz;
    const t = l > 0 ? clamp(((x - line[i]) * dx + (z - line[i + 1]) * dz) / l, 0, 1) : 0;
    best = Math.min(best, dist(x, z, line[i] + dx * t, line[i + 1] + dz * t));
  }
  return best;
}

/** The nearest flat, open ground for one more field, clear of towns, worksites and roads. */
function fieldSpot(world: World, town: Town): { x: number; z: number } | null {
  const map = world.map;
  for (const radius of [50, 58, 70, 82]) for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + radius, x = town.x + dsin(a) * radius, z = town.z + dcos(a) * radius;
    if (!inside(map, x, z, 16) || byLandmark(world, x, z, 9) || world.towns.some(t => dist(t.x, t.z, x, z) < 42 || t.worksites.some(s => dist(s.x, s.z, x, z) < 21)) || world.ruins.some(r => dist(r.x, r.z, x, z) < moundFoot(r.layers.length) + 6 && dist(r.x, r.z, town.x, town.z) > 1)) continue;
    if (world.roads.some(r => r.way !== 'sea' && toLine(r.line, x, z) < FIELD_CLEAR)) continue;
    let flat = true;
    for (const [ox, oz] of [[-7, -6], [7, -6], [-7, 6], [7, 6], [0, 0]]) {
      const g = map.ground[cellOf(map, x + ox, z + oz)];
      if (g !== Ground.Grass || Math.abs(heightAt(map, x + ox, z + oz) - heightAt(map, x, z)) > 2.2) flat = false;
    }
    if (flat) return { x, z };
  }
  return null;
}

/** A new road never runs over a field of its own nation: the farmers plough another one, where there is room. */
function clearFields(world: World, road: Road): void {
  for (const t of world.towns) if (t.owner === road.owner) for (const s of t.worksites) {
    if (s.good !== 'grain' || toLine(road.line, s.x, s.z) >= FIELD_CLEAR) continue;
    const spot = fieldSpot(world, t);
    // A new id, so whoever draws the land takes the old field away.
    if (spot) Object.assign(s, spot, { id: newId(world) });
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
  const dx = to.x - from.x, dz = to.z - from.z, l = dist(from.x, from.z, to.x, to.z), first = world.roads.find(r => r.a === from.id && r.b === to.id && r.way !== 'sea');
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

/** A sea road runs from pier to pier, any other from the middle of one town to the middle of the other. */
export function addRoad(world: World, ctx: SimContext, from: Town, to: Town, way: RoadWay = 'road'): Road | null {
  const sea = way === 'sea', start = sea ? quaysOf(world.map, from)[0] : from, end = sea ? quaysOf(world.map, to)[0] : to;
  if (!start || !end) return null;
  const line = sea ? findWater(world, ctx, start.x, start.z, end.x, end.z) : world.roads.some(r => r.a === from.id && r.b === to.id && r.way !== 'sea') ? secondRoute(world, ctx, from, to) : findPath(world, ctx, from.x, from.z, to.x, to.z, from.owner);
  if (!line) return null;
  line.unshift(start.x, start.z);
  const road: Road = {
    id: newId(world), owner: from.owner, way, a: from.id, b: to.id, line, length: lineLength(line),
    lanes: 1, laneProgress: -1, laneFreeAt: [0], cutUntil: 0,
  };
  world.roads.push(road);
  if (!sea) clearFields(world, road);
  return road;
}

const NUMBERS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];

export function addCompany(world: World, ctx: SimContext, town: Town, kind: UnitKind, standing: boolean, rank: number): Company {
  const u = unitAt(kind, town.age);
  const n = world.companies.filter(c => c.owner === town.owner && !c.scouts && c.kind === kind).length;
  const slot = world.companies.filter(c => c.homeId === town.id).length;
  // Form up outside the south gate, or as near to it as there is ground that leads somewhere.
  const berth = u.moves === 'water' ? berthFor(world, town) : null;
  let a = ((slot % 8) - 3.5) * 0.3, r = moundFoot(stepsOf(town)) + 4;
  if (!berth) for (let i = 0; i < 40; i++) {
    const ta = a + i * 0.7, tr = r + Math.floor(i / 9) * 7 - (i > 17 ? 16 : 0), x = town.x + dsin(ta) * tr, z = town.z + dcos(ta) * tr;
    if (inside(world.map, x, z, 4) && canStand(world, ctx, x, z) && hasPath(world, ctx, x, z, town.x, town.z, town.owner)) { a = ta; r = tr; break; }
  }
  const company: Company = {
    id: newId(world), owner: town.owner, kind, gear: town.age, name: `${NUMBERS[n % NUMBERS.length]} ${town.name} ${u.name}`, homeId: town.id, standing,
    men: u.men, maxMen: u.men, wound: 0, nerve: 100, bread: BALANCE.bread.carried * boost(world, town.owner, 'bread-carried'),
    x: town.x + dsin(a) * r, z: town.z + dcos(a) * r, fx: dsin(a), fz: dcos(a), frontage: u.frontage,
    order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank,
    record: { fights: 0, felled: 0, since: town.age },
  };
  if (berth) Object.assign(company, berth);
  world.companies.push(company);
  return company;
}

/** Where new boats lie: off a pier, clear of the boats already there, facing out. */
export function berthFor(world: World, town: Town): { x: number; z: number; fx: number; fz: number } | null {
  const quays = quaysOf(world.map, town);
  let best: { x: number; z: number; fx: number; fz: number } | null = null, most = -1;
  for (const q of quays) for (const out of [6, 14, 22]) for (const side of [0, 10, -10]) {
    const at = nearestWater(world.map, q.x + q.dx * out - q.dz * side, q.z + q.dz * out + q.dx * side, q.body, 24);
    if (!at) continue;
    const clear = Math.min(12, ...world.companies.map(c => dist(c.x, c.z, at.x, at.z)));
    if (clear > most) { most = clear; best = { ...at, fx: q.dx, fz: q.dz }; }
  }
  return best;
}

/** The handful that every nation starts with. They are nobody's farmers yet, so they need no homes until they come back. */
export function addScouts(world: World, ctx: SimContext, town: Town): Company {
  const { men, frontage } = BALANCE.scouts;
  return Object.assign(addCompany(world, ctx, town, 'spears', true, 0), { name: `${town.name} Scouts`, scouts: true, men, maxMen: men, frontage });
}

/** The first road of a new town. While the capital rolls there is nowhere to lead it, so it is laid when the wagons make camp. */
export function joinRoad(world: World, ctx: SimContext, town: Town, capital: Town): void {
  if ((capital.trek?.at ?? -1) >= 0) capital.trek!.roads.push({ a: town.id, b: capital.id, way: 'road', lanes: 1, laneProgress: -1 }); else addRoad(world, ctx, town, capital);
}
