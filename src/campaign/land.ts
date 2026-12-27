/** The one land of a Chronicle: its starting places, its old mounds, and where a new town can stand. */
import { dist, dcos, dsin, TAU } from '../sim/core/dmath.ts';
import { cellOf, heightAt, inside, TOWN_SPACING } from '../sim/geometry.ts';
import { landFor } from '../sim/index.ts';
import { Ground, type LandPlan, type MapKind, type MapState, type Ruin } from '../sim/types.ts';

export interface Spot { x: number; z: number }
type Land = { map: MapState; ruins: Ruin[] };

/** Making the land takes a third of a second, and one story asks for it again and again. Only a shortcut. */
let made: { key: string; land: Land } | null = null;
export function landOf(plan: LandPlan & { map: MapKind }): Land {
  const key = JSON.stringify([plan.map, plan.seed, plan.places]);
  if (made?.key !== key) {
    let id = 1;
    made = { key, land: landFor({
      seed: plan.seed, map: plan.map, maxAge: 6, peoples: true, land: { seed: plan.seed, places: plan.places },
      players: plan.places.map((people, i) => ({ name: `${i}`, people, team: i, controller: 'computer', difficulty: 'fair' })),
    }, () => id++) };
  }
  return made.land;
}

/**
 * The starting place of each nation. The first four stand in a row down one side,
 * so the player's is the second: with a neighbour on either hand.
 */
const PLACE = [1, 0, 2, 3, 6, 5, 7, 4] as const;
export const placeOf = (nation: number): number => PLACE[nation];
export const homeOf = (plan: LandPlan & { map: MapKind }, nation: number): Spot => landOf(plan).map.starts[placeOf(nation)];

/** Cells that can be walked to from a point without wading through deep water. */
function walkable(map: MapState, from: Spot): Uint8Array {
  const n = map.size, out = new Uint8Array(n * n), queue = [cellOf(map, from.x, from.z)];
  out[queue[0]] = 1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], x = c % n;
    for (const d of [x > 0 ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) {
      if (d < 0 || d >= n * n || out[d] || map.ground[d] === Ground.Water || map.ground[d] === Ground.Rock) continue;
      out[d] = 1; queue.push(d);
    }
  }
  return out;
}

/** Whether a town could stand there: dry and fairly level under it, and open ground for fields. */
export function goodGround(map: MapState, s: Spot): boolean {
  if (!inside(map, s.x, s.z, 70)) return false;
  const h = heightAt(map, s.x, s.z);
  if (h < map.waterLevel + 1.5) return false;
  let level = 0, fields = 0;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, at = (r: number): Spot => ({ x: s.x + dsin(a) * r, z: s.z + dcos(a) * r }), near = at(28), far = at(58);
    if (map.ground[cellOf(map, near.x, near.z)] !== Ground.Water && Math.abs(heightAt(map, near.x, near.z) - h) < 6) level++;
    if (map.ground[cellOf(map, far.x, far.z)] === Ground.Grass && Math.abs(heightAt(map, far.x, far.z) - h) < 12) fields++;
  }
  return level === 12 && fields >= 5;
}

/** The place nearest to `aim` metres from `from` where a new town can stand, or null. Nearer to `toward` is better. */
export function siteFor(map: MapState, from: Spot, aim: number, taken: readonly Spot[], toward: Spot | null, deposits = true): Spot | null {
  const reach = walkable(map, from), clear = TOWN_SPACING + 6;
  let best: Spot | null = null, most = -Infinity;
  for (let r = Math.max(clear, aim - 90); r <= aim + 90; r += 15) for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU, s = { x: Math.round(from.x + dsin(a) * r), z: Math.round(from.z + dcos(a) * r) };
    if (taken.some(t => dist(t.x, t.z, s.x, s.z) < clear) || !goodGround(map, s) || !reach[cellOf(map, s.x, s.z)]) continue;
    const pits = deposits ? new Set(map.deposits.filter(d => { const far = dist(d.x, d.z, s.x, s.z); return far < 80 && far > 44; }).map(d => d.good)).size : 0;
    const score = pits * 25 - Math.abs(r - aim) * 0.4 - (toward ? dist(s.x, s.z, toward.x, toward.z) * 0.15 : 0);
    if (score > most) { most = score; best = s; }
  }
  return best;
}
