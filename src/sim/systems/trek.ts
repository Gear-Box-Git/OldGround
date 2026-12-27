/**
 * Towns of wagons on the move, and the raiders who rob them.
 *
 * The wagons pack, travel at a walk along a way found when they set out, and make
 * camp where they were sent. Everything goes with them: people, buildings, gifts.
 * Until then nobody works, and the ring of wagons, which is their wall, is open.
 */
import { dist, dcos, dsin, TAU } from '../core/dmath.ts';
import { BATTLE } from '../data/battle.ts';
import { TREK } from '../data/trek.ts';
import { walks } from '../data/units.ts';
import { alongLine, allied, atPeace, capitalOf, cellOf, findTown, heightAt, inside, lineLength, moundFoot, seconds, shapeMound, stepsOf, TICKS_PER_SECOND } from '../geometry.ts';
import { canStand, findPath } from '../path.ts';
import { addRoad, addWorksites, fullWalls } from '../spawn.ts';
import { GOODS, type BuriedBuilding, type Company, type PlayerId, type Town, type World } from '../types.ts';
import { knowsTown, seesTown } from '../view.ts';
import { addGoods, every, newId, noGoods, type SimContext, type System } from './system.ts';
import { groundProblem, owned } from './towns.ts';

const PACK = TREK.pack * TREK.speed;
/** Seconds until the wagons roll, or 0 when they do already. */
export const packsFor = (t: Town): number => (t.trek ? Math.ceil(Math.max(0, -t.trek.at) / TREK.speed) : 0);
/** Seconds on the road if nothing gets in the way. */
export const trekSeconds = (t: Town): number => (t.trek ? Math.max(0, lineLength(t.trek.line) - Math.max(0, t.trek.at)) / TREK.speed : 0);

/** Enemies in good order round the wagons, the nearest first. */
function raiders(world: World, t: Town, reach: number): Company[] {
  return world.companies.filter(c => walks(c) && !c.scouts && c.state !== 'broken' && c.state !== 'mustering' && c.men > 0 && dist(c.x, c.z, t.x, t.z) < reach && !atPeace(world, c.owner, t.owner))
    .sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z) || a.id - b.id);
}

/** Why a town cannot set out now, wherever it is sent, or null. */
export function leaveProblem(world: World, player: PlayerId, id: number): string | null {
  const t = findTown(world, id), bad = owned(world, id, player);
  // Wagons on the road can be sent another way.
  if (bad && !(t?.trek && t.owner === player && t.captor === null)) return bad;
  if (!t!.wagons) return 'Only a town on wagons can move';
  if (t!.turning) return 'Wait for the Turning to end';
  if (t!.trek) return null;
  if (t!.storm) return 'The enemy is among the wagons';
  return raiders(world, t!, TREK.clear).length ? 'The enemy is too near to pack' : null;
}

/** Why the town cannot make camp there, or null. */
function campProblem(world: World, ctx: SimContext, t: Town, x: number, z: number): string | null {
  const bad = groundProblem(world, t.owner, x, z, t);
  if (bad) return bad;
  if (world.players[t.owner].sight[cellOf(world.map, x, z)] === 0) return 'Nobody has been there yet';
  const land = world.land[cellOf(world.map, x, z)] - 1;
  if (land >= 0 && !allied(world, land, t.owner)) return `That is the land of ${world.players[land].name}`;
  if (!t.trek && dist(x, z, t.x, t.z) < TREK.least) return 'That is the same grass. Go further';
  if (!canStand(world, ctx, x, z)) return 'No wagon can stand there';
  if (t.capital) return null;
  const home = capitalOf(world, t.owner);
  return home && !home.trek && !findPath(world, ctx, x, z, home.x, home.z, t.owner) ? 'No cart could reach the capital from there' : null;
}

/** The nearest place to a point where wagons can make camp, or null. */
function campNear(world: World, ctx: SimContext, t: Town, x: number, z: number): { x: number; z: number } | null {
  for (let r = 0; r <= TREK.search; r += 12) for (let i = 0, n = Math.max(1, Math.floor(r / 4)); i < n; i++) {
    const a = (i / n) * TAU, px = x + dsin(a) * r, pz = z + dcos(a) * r;
    if (inside(world.map, px, pz, 44) && canStand(world, ctx, px, pz) && !groundProblem(world, t.owner, px, pz, t)) return { x: px, z: pz };
  }
  return null;
}

const newLine = (world: World, ctx: SimContext, t: Town, x: number, z: number): number[] | null => { const way = findPath(world, ctx, t.x, t.z, x, z, t.owner); return way && [t.x, t.z, ...way]; };

/** A gift finds room in a capital, in the layer that has fewest. With no layer there, it is worth goods. */
export function homeGift(world: World, ctx: SimContext, by: PlayerId, gift: BuriedBuilding): void {
  const home = capitalOf(world, by);
  if (!home) return;
  const into = home.layers.length ? home.layers.reduce((a, b) => (b.buried.length < a.buried.length ? b : a)) : null;
  if (into) into.buried.push({ kind: gift.kind, broken: false, studied: false }); else for (const g of GOODS) world.players[by].goods[g] += BATTLE.capture.giftWorth;
  ctx.events.push({ type: 'gift-homed', townId: home.id, by, kind: gift.kind });
}

/** Takes the newest gift off the wagons and sends it to the robber's capital. */
function rob(world: World, ctx: SimContext, t: Town, by: PlayerId): void {
  for (let l = t.layers.length - 1; l >= 0; l--) {
    const { buried } = t.layers[l], i = buried.findLastIndex(b => !b.broken), home = capitalOf(world, by);
    if (i < 0) continue;
    const [gift] = buried.splice(i, 1), way = home && !home.trek ? newLine(world, ctx, { ...t, owner: by }, home.x, home.z) : null;
    // What lies in the gaps of a study is gone with it.
    t.studies = t.studies.filter(s => s.layer !== l || s.slot !== i);
    for (const s of t.studies) if (s.layer === l && s.slot > i) s.slot--;
    ctx.events.push({ type: 'wagon-robbed', townId: t.id, by, kind: gift.kind, x: t.x, z: t.z });
    if (home && way) world.carts.push({ id: newId(world), owner: by, cargo: 'home', load: noGoods(), gift, roadId: null, toId: home.id, line: way, at: 0, health: BATTLE.capture.giftCart, x: t.x, z: t.z });
    else homeGift(world, ctx, by, gift);
    return;
  }
}

/** The fields are left behind, and so are the roads. What was on them turns back to where it came from. */
function leave(world: World, t: Town): void {
  t.worksites = [];
  for (const r of world.roads) if (r.a === t.id || r.b === t.id) {
    t.trek!.roads.push({ a: r.a, b: r.b, way: r.way === 'sea' ? 'sea' : 'road', lanes: r.way === 'rail' ? r.lanes * 2 : r.lanes });
    const from = findTown(world, r.a);
    for (const c of world.carts) if (c.roadId === r.id && from) { addGoods(from.capital ? world.players[from.owner].goods : from.waiting, c.load); c.health = 0; }
  }
  world.carts = world.carts.filter(c => c.health > 0);
  world.roads = world.roads.filter(r => r.a !== t.id && r.b !== t.id);
}

function camp(world: World, ctx: SimContext, t: Town): void {
  const { roads } = t.trek!, clear = !groundProblem(world, t.owner, t.x, t.z, t);
  delete t.trek;
  t.baseHeight = Math.max(world.map.waterLevel + 1, heightAt(world.map, t.x, t.z)); t.camped = world.tick;
  // Where there was no better place, they take the ground as it is, so that no mound is cut and no river filled.
  if (clear) shapeMound(world.map, t.x, t.z, t.baseHeight, stepsOf(t)); else world.map.version++;
  t.walls = fullWalls(t.age).map(h => h * TREK.ring);
  addWorksites(world, t);
  for (const r of roads) {
    const a = findTown(world, r.a), b = findTown(world, r.b);
    // Someone else may have moved, fallen or become the capital since.
    if (!a || !b || a.trek || b.trek || !b.capital || a.owner !== t.owner || b.owner !== t.owner || a.free || b.free || a.captor !== null) { const o = r.a === t.id ? b : a; if (o?.trek && o.owner === t.owner && !o.trek.roads.some(q => q.a === r.a && q.b === r.b)) o.trek.roads.push(r); continue; }
    const road = addRoad(world, ctx, a, b, r.way);
    if (road) { road.lanes = r.lanes; road.laneFreeAt = Array<number>(r.lanes).fill(world.tick); road.cutUntil = world.tick + seconds(TREK.roads); }
  }
  ctx.events.push({ type: 'town-settled', townId: t.id }, { type: 'terrain-changed', x: t.x, z: t.z, radius: moundFoot(0) + 12 });
}

/** Whoever does not see the wagons any more does not know where the town is. */
function forget(world: World, t: Town): void {
  for (const p of world.players) if (p.known.includes(t.id) && !seesTown(world, p.id, t)) p.known = p.known.filter(id => id !== t.id);
}

const p = { x: 0, z: 0 };
export const trek: System = {
  name: 'trek',
  handlers: {
    'move-town': {
      check(world, c, ctx) {
        const bad = leaveProblem(world, c.player, c.townId);
        if (bad) return bad;
        const t = findTown(world, c.townId)!, no = campProblem(world, ctx, t, c.x, c.z);
        return no ?? (newLine(world, ctx, t, c.x, c.z) ? null : 'There is no way there for wagons');
      },
      run(world, c, ctx) {
        const t = findTown(world, c.townId)!, line = newLine(world, ctx, t, c.x, c.z)!;
        if (t.trek) { t.trek.line = line; if (t.trek.at > 0) t.trek.at = 0; return; }
        const knew = world.players.filter(p => knowsTown(world, p.id, t)).map(p => p.id);
        t.trek = { line, at: -PACK, robbed: 0, roads: [] };
        // The ring opens to let the wagons out.
        t.walls = []; t.repairs = 0; t.sheltering = false; delete t.calm;
        ctx.events.push({ type: 'town-moving', townId: t.id, x: t.x, z: t.z, knew });
      },
    },
  },

  run(world, ctx) {
    for (const t of world.towns) {
      const k = t.trek;
      if (!k) continue;
      const near = raiders(world, t, TREK.reach), robber = near.find(c => c.state !== 'fighting');
      // A town that has fallen is the captor's to lead away, and nobody robs it while he decides.
      if (robber && t.captor === null) { if (++k.robbed >= seconds(TREK.robs)) { k.robbed = 0; rob(world, ctx, t, robber.owner); } } else k.robbed = Math.max(0, k.robbed - 1);
      if (k.at >= 0 && every(world, TICKS_PER_SECOND, t.id)) forget(world, t);
      if (near.length || t.storm) continue;
      const packed = k.at >= 0;
      k.at += TREK.speed / TICKS_PER_SECOND;
      if (k.at < 0) continue;
      if (!packed) leave(world, t);
      const there = alongLine(k.line, k.at, p);
      t.x = p.x; t.z = p.z; t.baseHeight = heightAt(world.map, p.x, p.z);
      if (!there) continue;
      if (groundProblem(world, t.owner, t.x, t.z, t)) {
        // Someone was there first, so they look for the nearest place that is free.
        const other = campNear(world, ctx, t, t.x, t.z), line = other && newLine(world, ctx, t, other.x, other.z);
        if (line) { k.line = line; k.at = 0; continue; }
      }
      camp(world, ctx, t);
    }
  },

  /** Wagons that fall on the road make camp at the nearest place, whoever holds them. */
  onCapture(world, ctx, t) {
    if (!t.trek) return;
    if (t.trek.at < 0) leave(world, t);
    const at = campNear(world, ctx, t, t.x, t.z), line = at && newLine(world, ctx, t, at.x, at.z);
    t.trek = { line: line ?? [t.x, t.z, t.x, t.z], at: 0, robbed: 0, roads: [] };
  },
};
