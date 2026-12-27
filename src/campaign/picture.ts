/** The land between two matches as a world that nobody plays in, so that the map of the Chronicle is drawn by the same hands as the matches on it. */
import { dist } from '../sim/core/dmath.ts';
import { CELL, cellOf, heightAt } from '../sim/geometry.ts';
import { createWorld, makeContext, step, type MatchConfig, type Player, type RoadSetup, type World } from '../sim/index.ts';
import type { Chronicle, ChronicleTown } from './types.ts';

export interface Picture {
  world: World;
  /** Where a place on the land is in the picture. */
  place(x: number, z: number): { x: number; z: number };
}
/** The land between towns is drawn this much shorter than it is. On a true map of a whole land nobody could tell a bell tower from a chimney. */
const SHRINK = 0.7;
/** Metres round a town or ruin that keep their true size, moat and fields included. */
const TRUE = 64;

/** Everything the Chronicle keeps stands in it and is in plain sight. A nation has the same number here as in the Chronicle, so its colour never changes between matches. */
export function pictureOf(c: Chronicle): Picture {
  // Someone always has to stand on a land to make it, even if the story has left nobody.
  const standing = c.nations.map((_, i) => i).filter(i => c.towns.some(t => t.nation === i)), who = standing.length ? standing : [0];
  const config: MatchConfig = {
    seed: c.land.seed, map: c.land.map, maxAge: 6, peoples: true, land: { seed: c.land.seed, places: c.land.places },
    ruins: c.ruins.map(({ name, x, z, baseHeight, layers }) => ({ name, x, z, baseHeight, layers })),
    players: who.map((n, i) => {
      const mine = c.towns.filter(t => t.nation === n), seat = mine.find(t => t.capital) ?? mine[0], order: ChronicleTown[] = seat ? [seat, ...mine.filter(t => t !== seat)] : [], at = (id: number): number => order.findIndex(t => t.id === id);
      const roads: RoadSetup[] = c.roads.map(r => ({ ...r, a: at(r.a), b: at(r.b) })).filter(r => r.a >= 0 && r.b >= 0);
      return { name: c.nations[n].name, people: c.nations[n].people, team: i, controller: 'human' as const, difficulty: c.difficulty, setup: seat && { capital: order[0], towns: order.slice(1), roads } };
    }),
  };
  const world = createWorld(config);
  if (!standing.length) world.towns = [];
  // One tick, so that every nation sees its land and holds it.
  step(world, [], makeContext());
  const of = (player: number): number => who[player], cells = world.land.length;
  for (const t of world.towns) t.owner = of(t.owner);
  for (const r of world.roads) r.owner = of(r.owner);
  for (let i = 0; i < cells; i++) if (world.land[i]) world.land[i] = of(world.land[i] - 1) + 1;
  const had = world.players, known = world.towns.map(t => t.id);
  world.players = c.nations.map((n, id): Player => ({ ...had[Math.max(0, who.indexOf(id))], id, name: n.name, people: n.people, team: id, sight: new Uint8Array(cells).fill(2), known }));
  world.carts = []; world.companies = [];
  return { world, place: shorten(world) };
}

/** Pulls the towns closer together and leaves each as it is: near a town the land keeps its size, and what lies half way to the next one makes up for it. */
function shorten(world: World): Picture['place'] {
  const from = world.map, n = Math.round((from.size * SHRINK) / 2) * 2, k = n / from.size, w = n + 1, all = [...world.towns, ...world.ruins].map(({ x, z }) => ({ x, z }));
  // Each keeps to its own half of the way to its neighbour, so no two ever pull at the same spot. `out` is measured on the short land.
  const spots = all.map(s => { const out = Math.min(110, ...all.filter(o => o !== s).map(o => (dist(s.x, s.z, o.x, o.z) * k) / 2)); return { ...s, out, keep: Math.min(TRUE, out * 0.8) }; });
  const place = (x: number, z: number): { x: number; z: number } => {
    for (const s of spots) {
      const dx = x - s.x, dz = z - s.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d >= s.out / k) continue;
      const to = d <= s.keep ? 1 : (s.keep + ((d - s.keep) * (s.out - s.keep)) / (s.out / k - s.keep)) / d;
      return { x: s.x * k + dx * to, z: s.z * k + dz * to };
    }
    return { x: x * k, z: z * k };
  };
  const back = (x: number, z: number): { x: number; z: number } => {
    for (const s of spots) {
      const dx = x - s.x * k, dz = z - s.z * k, d = Math.sqrt(dx * dx + dz * dz);
      if (d >= s.out) continue;
      const to = d <= s.keep ? 1 : (s.keep + ((d - s.keep) * (s.out / k - s.keep)) / (s.out - s.keep)) / d;
      return { x: s.x + dx * to, z: s.z + dz * to };
    }
    return { x: x / k, z: z / k };
  };
  const height = new Float32Array(w * w), ground = new Uint8Array(n * n), land = new Uint8Array(n * n);
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) { const p = back(x * CELL, z * CELL); height[z * w + x] = heightAt(from, p.x, p.z); }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const p = back((x + 0.5) * CELL, (z + 0.5) * CELL), c = cellOf(from, p.x, p.z); ground[z * n + x] = from.ground[c]; land[z * n + x] = world.land[c]; }
  const move = (o: { x: number; z: number }): void => { Object.assign(o, place(o.x, o.z)); };
  for (const t of world.towns) { t.worksites.forEach(move); move(t); }
  for (const o of [...world.ruins, ...from.deposits, ...from.starts]) move(o);
  for (const r of world.roads) for (let i = 0; i < r.line.length; i += 2) { const p = place(r.line[i], r.line[i + 1]); r.line[i] = p.x; r.line[i + 1] = p.z; }
  world.map = { ...from, size: n, height, ground, version: 1 };
  world.land = land;
  for (const p of world.players) p.sight = new Uint8Array(n * n).fill(2);
  return place;
}
