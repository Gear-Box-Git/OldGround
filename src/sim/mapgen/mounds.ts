/** Where the old mounds of a map lie and what is buried in them. All of it comes in pairs, so both halves of the players find the same. */
import { dcos, dist, dsin, TAU } from '../core/dmath.ts';
import { rand, randRange, type RngState } from '../core/rng.ts';
import { TOWN_SPACING } from '../geometry.ts';
import { GIFT_KINDS, type Age, type GiftKind, type Layer } from '../types.ts';

export interface Spot { x: number; z: number }
/** `depth` is how many ages lie there. */
export interface MoundPlan extends Spot { depth: 1 | 2 | 3 }

/** Clear of towns and of each other, so that every one of them can be settled. */
const APART = TOWN_SPACING + 8;
/** Clear of the edge of the land, so that there is room for fields. */
const EDGE = 60;
/** Metres kept between a mound and the usual course of a river. The river gives way for the rest. */
export const DRY = 62;

/**
 * Chooses places for `count` mounds. An odd one lies in the very middle and is the
 * deepest. First every start gets one of its own at about the same distance, then the
 * rest go where both sides want them. Of many drafts the fairest is kept: the one in
 * which the starts of one half have the most even reach.
 */
export function planMounds(rng: RngState, width: number, count: number, plan: readonly Spot[], river: number | null): MoundPlan[] {
  const mid = width / 2, turned = (s: Spot): Spot => ({ x: width - s.x, z: width - s.z }), all = [...plan, ...plan.map(turned)];
  const pairs = Math.floor(count / 2), centre = count % 2 === 1, homes = pairs >= plan.length ? plan.length : 0;
  let best: MoundPlan[] = [], fairest = Infinity;
  for (let draft = 0; draft < 60; draft++) {
    const made: MoundPlan[] = centre ? [{ x: mid, z: mid, depth: 3 }] : [];
    const fits = (s: Spot): boolean => Math.min(s.x, s.z, width - s.x, width - s.z) >= EDGE && (river === null || (Math.abs(s.x - river) >= DRY && Math.abs(width - s.x - river) >= DRY))
      && dist(s.x, s.z, width - s.x, width - s.z) >= APART && all.every(t => dist(t.x, t.z, s.x, s.z) >= APART) && made.every(m => dist(m.x, m.z, s.x, s.z) >= APART);
    let uneven = 0, missing = 0;
    for (let i = 0; i < pairs; i++) {
      let spot: Spot | null = null, home = i < homes;
      for (let t = 0; t < 90 && !spot; t++) {
        const a = rand(rng) * TAU, d = randRange(rng, APART, 146);
        const s = home ? { x: Math.round(plan[i].x + dsin(a) * d), z: Math.round(plan[i].z + dcos(a) * d) } : { x: Math.round(randRange(rng, EDGE, width - EDGE)), z: Math.round(randRange(rng, EDGE, width - EDGE)) };
        if (fits(s)) spot = s;
      }
      if (!spot) { missing++; continue; }
      // How much nearer it lies to one side than to the other.
      const near = (side: readonly Spot[]): number => Math.min(...side.map(p => dist(p.x, p.z, spot.x, spot.z))), lean = Math.abs(near(plan) - near(plan.map(turned)));
      if (!home) uneven += lean / width;
      const depth = !home && lean < width * 0.22 ? 2 : 1;
      made.push({ ...spot, depth }, { ...turned(spot), depth });
    }
    const reach = plan.map(p => made.reduce((n, m) => n + (m.depth * 100) / dist(p.x, p.z, m.x, m.z), 0)), spread = Math.max(...reach) - Math.min(...reach);
    const score = missing * 10 + uneven + spread * 2;
    if (score < fairest) { fairest = score; best = made; }
  }
  return best;
}

/** Whoever lived here is forgotten, but not the names. */
const NAMES = ['Arrash', 'Belun', 'Corvath', 'Dessen', 'Eskarrow', 'Fenhold', 'Gorrim', 'Hethen', 'Immerfell', 'Jorrim', 'Kessim', 'Luthen', 'Morrod', 'Nethry', 'Ossuin', 'Perrach', 'Quillow'];
/** Names for a map, no two alike. */
export function moundNames(rng: RngState, count: number): string[] {
  const left = [...NAMES], out: string[] = [];
  for (let i = 0; i < count; i++) out.push(left.length ? left.splice(Math.floor(rand(rng) * left.length), 1)[0] : `Old mound ${i + 1}`);
  return out;
}

/** What is buried in a mound. Time has broken a room here and there: one in every layer where there is more than one, and in the nearest mounds one in all. */
export function buryIn(rng: RngState, depth: number): Layer[] {
  const layers: Layer[] = [], bag: GiftKind[] = [];
  const draw = (): GiftKind => { if (!bag.length) bag.push(...GIFT_KINDS); return bag.splice(Math.floor(rand(rng) * bag.length), 1)[0]; };
  for (let age = 0; age < depth; age++) {
    const broken = Math.floor(rand(rng) * 3);
    layers.push({ age: age as Age, buried: [0, 1, 2].map(i => ({ kind: draw(), broken: i === broken, studied: false })) });
  }
  return layers;
}
