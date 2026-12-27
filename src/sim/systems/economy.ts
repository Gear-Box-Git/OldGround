/** Who works where, what they make and what everyone eats. */
import { AGES } from '../data/ages.ts';
import { BALANCE } from '../data/balance.ts';
import { LATER } from '../data/later.ts';
import { dist } from '../core/dmath.ts';
import { walks } from '../data/units.ts';
import { boost, boosts } from '../effects.ts';
import { allied, atPeace, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { countBuildings, fieldShare, freeEaters, giftLevel, grainShare, scholarsOf } from '../town.ts';
import { GOODS, RARES, type Good, type Goods, type PlayerId, type Priority, type Rare, type Town, type World, type Worksite } from '../types.ts';
import { every, type System } from './system.ts';

const SHARES: Record<Priority, Record<Good, number>> = {
  food: { grain: 0.5, timber: 0.2, clay: 0.17, metal: 0.13 },
  building: { grain: 0.26, timber: 0.32, clay: 0.31, metal: 0.11 },
  war: { grain: 0.32, timber: 0.27, clay: 0.13, metal: 0.28 },
};

/**
 * People find their own work. The priority sets each good's share, and a good the
 * store is full of loses its pull, so nobody heaps up grain while timber runs out.
 * `store` is what the player holds, `shut` tells which worksites are unsafe, and
 * `mouths` is how many people this town must feed: its share of the nation, and `share` what its fields give against ordinary ones.
 */
export function assignWorkers(town: Town, store?: Goods, shut?: (s: Worksite) => boolean, mouths = town.people - freeEaters(town), share = 1): void {
  const room: Record<Good, number> = { grain: 0, timber: 0, clay: 0, metal: 0 }, staff = { ...room }, pull = { ...room };
  // A town that has them at work already keeps them there when a company is called up.
  const spares = town.people >= (town.worksites.some(s => !(s.good in room) && s.workers > 0) ? BALANCE.rares.keeps : BALANCE.rares.least);
  for (const s of town.worksites) { s.workers = 0; if (s.good in room && !shut?.(s)) room[s.good as Good] += s.maxWorkers; }
  for (const g of GOODS) {
    const held = store ? store[g] + town.waiting[g] : 0;
    pull[g] = SHARES[town.priority][g] / (1 + held / BALANCE.comfort);
  }
  let left = Math.max(0, Math.floor(town.people) - scholarsOf(town));
  // A few hands go to a rare good before anything else, for what it gives does not grow with more of them.
  if (spares) for (const s of town.worksites) if (!(s.good in room) && !shut?.(s) && left >= s.maxWorkers) left -= s.workers = s.maxWorkers;
  // Bread first when the store is low: enough farmers for every mouth.
  if (store && store.grain < Math.max(60, mouths)) {
    const each = BALANCE.workRate.grain * AGES[town.age].work * share;
    staff.grain = Math.min(left, room.grain, Math.ceil((Math.max(0, mouths) * BALANCE.eats) / each) + 1);
    left -= staff.grain;
  }
  for (; left > 0; left--) {
    let best: Good | null = null, most = 0;
    for (const g of GOODS) if (staff[g] < room[g]) { const want = pull[g] / (staff[g] + 1); if (want > most) { most = want; best = g; } }
    if (!best) break;
    staff[best]++;
  }
  for (const s of town.worksites) if (s.good in room && !shut?.(s)) { const n = Math.min(s.maxWorkers, staff[s.good as Good]); s.workers = n; staff[s.good as Good] -= n; }
}

/** This town's part of everyone the nation must feed. A captured town that still resists eats but grows nothing. */
function mouthsFor(world: World, town: Town): number {
  let mouths = 0, hands = 0;
  for (const t of world.towns) if (t.owner === town.owner && !t.free) {
    mouths += Math.max(0, t.people - freeEaters(t));
    if (t.captor === null && world.tick >= t.resistsUntil) hands += t.people;
  }
  return hands > 0 ? (mouths * town.people) / hands : mouths;
}

/** An enemy company stands so near that nobody dares to work there. */
export function isRaided(world: World, town: Town, s: { x: number; z: number }): boolean {
  for (const c of world.companies) {
    if (c.owner === town.owner || !walks(c) || c.scouts || c.state === 'broken' || c.state === 'mustering') continue;
    if (dist(c.x, c.z, s.x, s.z) < BALANCE.raidReach && !atPeace(world, c.owner, town.owner)) return true;
  }
  return false;
}

/** Nothing gets into a town that has been ringed for a while: it starves unless it stands on a buried well. */
export const isCutOff = (t: Town): boolean => t.cutOff === true && giftLevel(t, 'well') === 0;

/**
 * Once a second: is a stronger enemy camped round the town? A town is cut off when
 * the ring has held for long enough, and free again only when it has been open for a
 * third as long, so stepping out for a moment changes nothing. Soldiers who stand
 * beside a town of their own are at home and ring nobody.
 */
function ring(world: World, t: Town): void {
  let friends = 0, enemies = 0;
  for (const c of world.companies) {
    const d = dist(c.x, c.z, t.x, t.z);
    if (!walks(c) || c.scouts || c.state === 'broken' || c.state === 'mustering' || d > BALANCE.siege.reach) continue;
    if (allied(world, c.owner, t.owner)) friends += c.men;
    else if (!atPeace(world, c.owner, t.owner) && !world.towns.some(o => o !== t && dist(o.x, o.z, c.x, c.z) < Math.min(d, BALANCE.siege.home) && allied(world, o.owner, c.owner))) enemies += c.men;
  }
  const now = t.ringed ?? 0, full = seconds(BALANCE.siege.after);
  t.ringed = enemies >= BALANCE.siege.fewest && enemies > friends * BALANCE.siege.odds ? Math.min(full, now + TICKS_PER_SECOND) : Math.max(0, now - TICKS_PER_SECOND * 3);
  if (t.ringed >= full) t.cutOff = true; else if (t.ringed === 0) t.cutOff = false;
}
const relieve = (t: Town): void => { t.ringed = 0; t.cutOff = false; };

/** The rare goods that reach a nation now: worked by people of a town of its own, with a road from there to the capital. */
function raresOf(world: World, player: PlayerId): Rare[] {
  const has = new Set(world.config.players[player].setup?.rares);
  for (const t of world.towns) {
    if (t.owner !== player || t.free || t.captor !== null || world.tick < t.resistsUntil || isCutOff(t) || !(t.capital || world.roads.some(r => r.a === t.id && r.owner === player))) continue;
    for (const s of t.worksites) if (!(s.good in BALANCE.workRate)) {
      if (s.workers > 0) s.worked = world.tick;
      // What is in store lasts a little, so a rider who gallops past takes nothing away.
      if (s.worked !== undefined && world.tick - s.worked < seconds(BALANCE.rares.lasts)) has.add(s.good as Rare);
    }
  }
  return RARES.filter(r => has.has(r));
}

export const economy: System = {
  name: 'economy',
  onCapture(_world, _ctx, town) { relieve(town); },
  run(world, ctx) {
    const perTick = 1 / (60 * TICKS_PER_SECOND), eats = boosts(world, 'eats');
    const work: Record<Good, number[]> = { grain: boosts(world, 'work-grain'), timber: boosts(world, 'work-timber'), clay: boosts(world, 'work-clay'), metal: boosts(world, 'work-metal') };
    for (const t of world.towns) {
      const store = world.players[t.owner].goods;
      if (t.free) { t.hungry = false; relieve(t); continue; }
      if (every(world, TICKS_PER_SECOND, t.id)) assignWorkers(t, store, s => t.sheltering === true || isRaided(world, t, s), mouthsFor(world, t), grainShare(world, t));
      const before = isCutOff(t);
      if (every(world, TICKS_PER_SECOND, t.id)) ring(world, t);
      const cut = isCutOff(t);
      if (cut && !before) ctx.events.push({ type: 'cut-off', townId: t.id });
      if (cut && every(world, seconds(BALANCE.siege.leaves * boost(world, t.owner, 'starve-time')), t.id) && t.people > BALANCE.siege.least) t.people--;
      const meal = Math.max(0, t.people - freeEaters(t)) * BALANCE.eats * eats[t.owner] * perTick;
      // A buried well keeps a town going when the store is empty.
      t.hungry = cut || (store.grain < meal && giftLevel(t, 'well') === 0);
      store.grain = Math.max(0, store.grain - meal);
      if (t.captor !== null || world.tick < t.resistsUntil) continue;
      const made = countBuildings(t, 'factory') > 0 ? LATER.factory : 1;
      const into = t.capital ? store : t.waiting;
      for (const s of t.worksites) {
        if (!(s.good in BALANCE.workRate)) continue;
        const good = s.good as Good;
        const bonus = (good === 'grain' && countBuildings(t, 'granary') > 0) || (good === 'clay' && countBuildings(t, 'kiln') > 0) ? 1.2 : 1;
        into[good] += s.workers * BALANCE.workRate[good] * work[good][t.owner] * AGES[t.age].work * bonus * made * (good === 'grain' && (t.steps || t.wagons) ? fieldShare(world, t, s) : 1) * perTick;
      }
    }
    for (const p of world.players) if (every(world, TICKS_PER_SECOND, p.id)) {
      const now = raresOf(world, p.id);
      for (const rare of now) if (!p.rares.includes(rare)) ctx.events.push({ type: 'rare-gained', player: p.id, rare });
      for (const rare of p.rares) if (!now.includes(rare)) ctx.events.push({ type: 'rare-lost', player: p.id, rare });
      p.rares = now;
    }
  },
};
