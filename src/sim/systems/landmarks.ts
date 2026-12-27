/**
 * Three great landmarks an age, one builder each. Several nations may raise the same
 * one at once. The first to finish keeps it, and the others get part of the price back.
 */
import { AGES } from '../data/ages.ts';
import { LANDMARKS, SITE, type LandmarkKind } from '../data/landmarks.ts';
import { isSoon } from '../data/soon.ts';
import { walks } from '../data/units.ts';
import { dcos, dist, dsin, TAU } from '../core/dmath.ts';
import { atPeace, capitalOf, cellOf, findTown, heightAt, inside, moundFoot, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { canStand } from '../path.ts';
import { PEOPLES } from '../data/peoples.ts';
import { STEPS } from '../data/trek.ts';
import { byLandmark } from '../town.ts';
import { GOODS, Ground, type Company, type Goods, type Landmark, type PlayerId, type Town, type World } from '../types.ts';
import { lacks, newId, NOT_YET, pay, type SimContext, type System } from './system.ts';
import { owned } from './towns.ts';

const R = SITE.radius;
/** Metres of open ground between the middle of a town and the edge of a landmark. Leaves room for every layer the town can still grow. */
export const landmarkGap = (world: World): number => moundFoot(world.config.maxAge + (world.config.peoples && world.players.some(p => PEOPLES[p.people].steps) ? STEPS.most : 0)) + SITE.clear;

/** Metres from a point to a line of way points. */
function toLine(line: readonly number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], l = dx * dx + dz * dz, t = l > 0 ? Math.min(1, Math.max(0, ((x - line[i]) * dx + (z - line[i + 1]) * dz) / l)) : 0;
    best = Math.min(best, dist(x, z, line[i] + dx * t, line[i + 1] + dz * t));
  }
  return best;
}
const AROUND: readonly (readonly [number, number])[] = Array.from({ length: 12 }, (_, i) => [dsin((i / 12) * TAU), dcos((i / 12) * TAU)]);

/** Why no landmark of this town can stand here, or null. */
export function landmarkSite(world: World, ctx: SimContext, town: Town, x: number, z: number): string | null {
  const { map } = world, far = dist(town.x, town.z, x, z);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !inside(map, x, z, R + 8)) return 'Too close to the edge of the land';
  if (far > SITE.reach) return `Too far from ${town.name}`;
  if (world.land[cellOf(map, x, z)] !== town.owner + 1) return 'You can only build on land your towns can see';
  const crowds = (t: { x: number; z: number }): boolean => dist(t.x, t.z, x, z) < landmarkGap(world) + R;
  if (world.towns.some(crowds)) return 'Too close to a town. Leave its mound room to grow';
  if (world.ruins.some(crowds)) return 'Too close to an old mound';
  if (byLandmark(world, x, z, R + 6)) return 'Another landmark stands here';
  const y = heightAt(map, x, z);
  for (const r of [0, R * 0.5, R]) for (const [dx, dz] of AROUND) {
    const g = map.ground[cellOf(map, x + dx * r, z + dz * r)];
    if (g === Ground.Water) return 'Too wet to build on';
    if (g === Ground.Forest || g === Ground.Rock) return 'Needs open ground, without trees or rock';
    if (Math.abs(heightAt(map, x + dx * r, z + dz * r) - y) > SITE.level) return 'Too steep to build on';
  }
  if (world.roads.some(r => toLine(r.line, x, z) < R + 4)) return 'A road runs here';
  if (world.towns.some(t => t.worksites.some(s => dist(s.x, s.z, x, z) < R + 9))) return 'People work here. Leave them room';
  if (map.deposits.some(d => dist(d.x, d.z, x, z) < R + 7)) return 'Something worth digging for lies here';
  if ([...world.depots, ...world.lookouts].some(d => dist(d.x, d.z, x, z) < R + 7)) return 'Something else stands here';
  // Nobody can walk through it, so there must be a way round.
  if (AROUND.some(([dx, dz]) => !canStand(world, ctx, x + dx * (R + 6), z + dz * (R + 6)))) return 'Leave room to walk round it';
  return null;
}

/** What comes back to a nation that was too late. */
export function refund(kind: LandmarkKind): Partial<Goods> {
  const cost: Partial<Goods> = LANDMARKS[kind].cost, back: Partial<Goods> = {};
  for (const g of GOODS) if (cost[g]) back[g] = Math.floor(cost[g] * SITE.back);
  return back;
}

/** The soldiers who are tearing at a landmark. */
export const burners = (world: World, l: Landmark): Company[] =>
  world.companies.filter(c => walks(c) && !c.scouts && c.men >= SITE.fewest && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, l.x, l.z) < SITE.burnFrom && !atPeace(world, c.owner, l.owner));

export const landmarks: System = {
  name: 'landmarks',
  handlers: {
    'build-landmark': {
      check(world, c, ctx) {
        const bad = owned(world, c.townId, c.player);
        if (bad) return bad;
        const t = findTown(world, c.townId)!, l = LANDMARKS[c.kind], built = world.landmarks.find(o => o.kind === c.kind && o.progress >= 1), rising = world.landmarks.find(o => o.owner === c.player && o.progress < 1);
        if (isSoon(l)) return NOT_YET;
        if ((capitalOf(world, c.player)?.age ?? 0) < l.age) return `Needs the ${AGES[l.age].name}`;
        if (built) return built.owner === c.player ? 'You have this one' : `${world.players[built.owner].name} finished it first`;
        if (rising) return `One at a time. You are raising ${inText(LANDMARKS[rising.kind].name)}`;
        // The price comes last: a plan waits for it.
        return landmarkSite(world, ctx, t, c.x, c.z) ?? lacks(world.players[c.player].goods, l.cost);
      },
      run(world, c, ctx) {
        const { cost, health } = LANDMARKS[c.kind], id = newId(world);
        pay(world.players[c.player].goods, cost);
        world.landmarks.push({ id, owner: c.player, kind: c.kind, townId: c.townId, x: c.x, z: c.z, progress: 0, health });
        world.map.version++;
        ctx.events.push({ type: 'landmark-started', landmarkId: id, owner: c.player, kind: c.kind, x: c.x, z: c.z });
      },
    },
  },

  run(world, ctx) {
    if (!world.landmarks.length) return;
    const gone = new Set<Landmark>(), finished: Landmark[] = [];
    for (const l of world.landmarks) {
      const { time, health } = LANDMARKS[l.kind], town = findTown(world, l.townId), men = burners(world, l).reduce((n, c) => n + (c.state === 'fighting' ? 0 : c.men), 0);
      if (men > 0) l.health -= (men * SITE.burn) / TICKS_PER_SECOND;
      // It stands and falls with its town.
      if (!town || l.health <= 0) { gone.add(l); lose(ctx, l, null); continue; }
      // Nobody builds for a town whose wagons have left, until they are back.
      if (town.trek || (town.wagons && dist(town.x, town.z, l.x, l.z) > SITE.reach)) continue;
      if (men > 0 || burners(world, l).length || town.captor !== null || world.tick < town.resistsUntil) continue;
      l.health = Math.min(health, l.health + (health * SITE.mends) / TICKS_PER_SECOND);
      if (l.progress < 1 && (l.progress += 1 / seconds(time)) > 1 - 1e-9) finished.push(l);
    }
    // Whoever began first wins when two are ready in the same tick, for the list is in that order.
    for (const l of finished) {
      if (gone.has(l)) continue;
      l.progress = 1;
      ctx.events.push({ type: 'landmark-finished', landmarkId: l.id });
      for (const o of world.landmarks) if (o !== l && o.kind === l.kind && !gone.has(o)) {
        gone.add(o); lose(ctx, o, l.owner);
        const back = refund(o.kind), store = world.players[o.owner].goods;
        for (const g of GOODS) store[g] += back[g] ?? 0;
      }
    }
    if (gone.size) drop(world, l => gone.has(l));
  },

  // Whoever holds the town holds what it raised.
  onCapture(world, _ctx, town) { for (const l of world.landmarks) if (l.townId === town.id) l.owner = town.owner; },
  onPlayerOut(world, ctx, player: PlayerId) {
    const theirs = world.landmarks.filter(l => l.owner === player);
    for (const l of theirs) lose(ctx, l, null);
    if (theirs.length) drop(world, l => l.owner === player);
  },
};

/** "The First Fire" in the middle of a sentence. */
const inText = (name: string): string => name.replace(/^The /, 'the ');
const lose = (ctx: SimContext, l: Landmark, by: PlayerId | null): void => { ctx.events.push({ type: 'landmark-lost', landmarkId: l.id, owner: l.owner, by, kind: l.kind, x: l.x, z: l.z }); };
function drop(world: World, which: (l: Landmark) => boolean): void { world.landmarks = world.landmarks.filter(l => !which(l)); world.map.version++; }
