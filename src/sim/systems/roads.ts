/** Carts carry goods to the capital. A lane takes one cart at a time through its gate, so roads fill up. */
import { BALANCE } from '../data/balance.ts';
import { AGES } from '../data/ages.ts';
import { LATER } from '../data/later.ts';
import { walks } from '../data/units.ts';
import { MARCH } from '../data/march.ts';
import { WAYS } from '../data/ways.ts';
import { boost, boosts } from '../effects.ts';
import { alongLine, atPeace, capitalOf, findCompany, findRoad, findTown, heightAt, lineLength, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { dist } from '../core/dmath.ts';
import { SEA } from '../data/sea.ts';
import { addRoad } from '../spawn.ts';
import { afloat, isShip } from '../water.ts';
import { hullOf, isShut, portOpen } from './sea.ts';
import { homeGift } from './trek.ts';
import { countBuildings, giftLevel } from '../town.ts';
import { GOODS, type Goods, type Road, type Town, type World } from '../types.ts';
import { addGoods, every, lacks, newId, noGoods, pay, priced, totalGoods, type System } from './system.ts';

const R = BALANCE.roads;
/** Goods that one cart, train or ship takes on this road, before a market helps. */
export const cartLoad = (world: World, road: Road): number => WAYS[road.way].load * boost(world, road.owner, road.way === 'sea' ? 'ship-load' : 'cart-load');
/** Goods a minute a road can carry. */
export const roadCapacity = (world: World, road: Road): number => (road.lanes * 60 * cartLoad(world, road)) / WAYS[road.way].headway;
/** 0 is clear, 1 is full: how much is waiting, in carts per lane. Two roads from one town share the load. */
export function roadLoad(world: World, road: Road): number {
  const from = findTown(world, road.a);
  let lanes = 0;
  for (const r of world.roads) if (r.a === road.a) lanes += r.lanes * cartLoad(world, r);
  return from && lanes > 0 ? Math.min(1, totalGoods(from.waiting) / (3 * lanes)) : 0;
}
/** Tracks that a road becomes: one for every two lanes. */
export const tracksFor = (road: Road): number => Math.min(WAYS.rail.maxLanes, Math.ceil(road.lanes / 2));
/** What a railway costs in place of a road, or one more track beside it. */
export function railCost(world: World, road: Road, tracks = tracksFor(road)): Partial<Goods> {
  const { cost } = LATER.rails, times = Math.max(0.75, road.length / 120) * tracks, whole = (n: number): number => Math.round((n * times) / 5) * 5;
  return priced({ timber: whole(cost.timber), metal: whole(cost.metal) }, boost(world, road.owner, 'lane-cost'));
}
/** What the next lane costs. Long roads and wide roads cost more, so at some point a second town or road is the better buy. */
export function laneCost(world: World, road: Road): Partial<Goods> {
  if (road.way === 'rail') return railCost(world, road, 1);
  const times = Math.max(0.75, road.length / 120) * (0.5 + road.lanes * 0.5), whole = (n: number): number => Math.round((n * times) / 5) * 5;
  return priced({ timber: whole(R.laneCost.timber), clay: whole(R.laneCost.clay) }, boost(world, road.owner, 'lane-cost'));
}

/** A town with a buried market takes a toll, in whatever its nation is shortest of. `full` is how full the cart is, so empty carts pay nothing. */
export function toll(world: World, town: Town | undefined, full = 1): void {
  const level = town ? giftLevel(town, 'market') : 0;
  if (!town || level === 0) return;
  const store = world.players[town.owner].goods;
  let least: (typeof GOODS)[number] = 'grain';
  for (const g of GOODS) if (store[g] < store[least]) least = g;
  store[least] += BALANCE.gifts.toll * boost(world, town.owner, 'toll') * level * Math.min(1, full);
}

const p = { x: 0, z: 0 }, NOWHERE = {} as Town;

export const roads: System = {
  name: 'roads',
  handlers: {
    'add-lane': {
      check(world, c) {
        const road = findRoad(world, c.roadId);
        if (!road || road.owner !== c.player) return 'That is not your road';
        if (road.rails !== undefined) return 'Rails are being laid here';
        if (road.laneProgress >= 0) return 'A lane is being laid already';
        if (road.lanes >= WAYS[road.way].maxLanes) return 'This road is as wide as it can be';
        return lacks(world.players[c.player].goods, laneCost(world, road));
      },
      run(world, c) { const road = findRoad(world, c.roadId)!; pay(world.players[c.player].goods, laneCost(world, road)); road.laneProgress = 0; },
    },
    'lay-rails': {
      check(world, c) {
        const road = findRoad(world, c.roadId);
        if (!road || road.owner !== c.player) return 'That is not your road';
        if (road.way !== 'road') return road.way === 'rail' ? 'There are rails here already' : 'Rails need a road on land';
        if (road.rails !== undefined) return 'Rails are being laid here';
        if ((capitalOf(world, c.player)?.age ?? 0) < 4) return `Needs the ${AGES[4].name}`;
        if (road.laneProgress >= 0) return 'Wait for the new lane to be finished';
        return lacks(world.players[c.player].goods, railCost(world, road));
      },
      run(world, c) { const road = findRoad(world, c.roadId)!; pay(world.players[c.player].goods, railCost(world, road)); road.rails = 0; },
    },
    'build-road': {
      check(world, c) {
        const a = findTown(world, c.fromId), b = findTown(world, c.toId);
        if (!a || !b || a === b || a.owner !== c.player || b.owner !== c.player) return 'A road joins two of your towns';
        if (a.free || a.captor !== null) return a.free ? 'A free town keeps its goods' : 'Decide what to do with this town first';
        if (a.trek || b.trek) return `Wait until ${(a.trek ? a : b).name} has made camp`;
        if (!b.capital) return 'Goods only count at the capital, so the road must lead there';
        if (world.roads.filter(r => r.a === a.id && r.b === b.id && r.way !== 'sea').length >= R.maxRoutes) return 'Two roads join these towns already. Add a lane';
        return lacks(world.players[c.player].goods, R.newRoadCost);
      },
      run(world, c, ctx) {
        if (addRoad(world, ctx, findTown(world, c.fromId)!, findTown(world, c.toId)!)) pay(world.players[c.player].goods, R.newRoadCost);
        else ctx.events.push({ type: 'rejected', player: c.player, command: c.type, reason: 'There is no other way through' });
      },
    },
  },

  run(world, ctx) {
    for (const road of world.roads) {
      if (road.laneProgress >= 0) {
        road.laneProgress += 1 / seconds(R.laneSeconds * boost(world, road.owner, 'lane-time'));
        if (road.laneProgress >= 1 - 1e-9) { road.laneProgress = -1; road.lanes++; road.laneFreeAt.push(world.tick); ctx.events.push({ type: 'lane-finished', roadId: road.id }); }
      }
      if (road.rails !== undefined) {
        road.rails += 1 / seconds(LATER.rails.seconds * boost(world, road.owner, 'lane-time'));
        if (road.rails >= 1 - 1e-9) {
          road.lanes = tracksFor(road); road.laneFreeAt = Array<number>(road.lanes).fill(world.tick); road.way = 'rail'; delete road.rails;
          ctx.events.push({ type: 'rails-laid', roadId: road.id });
        }
      }
      const from = findTown(world, road.a), to = findTown(world, road.b);
      if (!from || !to || world.tick < road.cutUntil || (road.way === 'sea' && !(portOpen(world, from) && portOpen(world, to)))) continue;
      const waiting = totalGoods(from.waiting), { headway } = WAYS[road.way], size = cartLoad(world, road) * (countBuildings(from, 'market') > 0 ? 1.25 : 1);
      for (let lane = 0; lane < road.lanes; lane++) {
        const idle = world.tick - road.laneFreeAt[lane];
        if (idle < 0 || waiting < 1 || (waiting < size && idle < seconds(R.patience - headway))) continue;
        const load = noGoods(), share = Math.min(1, size / waiting);
        for (const g of GOODS) { load[g] = from.waiting[g] * share; from.waiting[g] -= load[g]; }
        road.laneFreeAt[lane] = world.tick + seconds(headway);
        world.carts.push({
          id: newId(world), owner: road.owner, cargo: 'goods', load, roadId: road.id, toId: to.id,
          line: road.line, at: 0, health: road.way === 'sea' ? hullOf(world, road.owner) : R.cartHealth * (road.way === 'rail' ? LATER.rails.tough : 1) * boost(world, road.owner, 'cart-health'), x: road.line[0], z: road.line[1],
        });
        break;
      }
    }

    // Told once when a road fills, and again only after half the pile has gone. Two routes from one town fill together, so the first speaks for both.
    if (every(world, TICKS_PER_SECOND)) for (const road of world.roads) {
      const load = roadLoad(world, road);
      if (load >= 0.95 && !road.full) {
        road.full = true;
        if (world.roads.find(r => r.a === road.a) === road) ctx.events.push({ type: 'road-full', roadId: road.id });
      } else if (load < 0.5 && road.full) road.full = false;
    }

    // Strangers trade too, so a buried market pays a little even before there is a second town.
    if (every(world, seconds(BALANCE.gifts.traderEvery))) for (const t of world.towns) if (world.tick >= t.resistsUntil && t.captor === null && !t.free) toll(world, t);

    // Every cart moves here, bread carts too. The supply system sends bread and hands it over.
    let gone = false;
    const pace = boosts(world, 'cart-speed');
    const quick = new Set(world.towns.filter(t => t.capital && t.age >= 2).map(t => t.owner));
    for (const cart of world.carts) {
      const bySea = afloat(world, cart), way = cart.roadId === null ? undefined : findRoad(world, cart.roadId)?.way ?? 'road';
      // Nobody sails into a port that is shut. They wait out of the way.
      const waits = bySea && isShut(findTown(world, cart.toId) ?? NOWHERE) && lineLength(cart.line) - cart.at < SEA.standOff;
      const slope = bySea ? 0 : Math.abs(heightAt(world.map, cart.x, cart.z) - heightAt(world.map, cart.x + 1, cart.z + 1));
      const speed = WAYS[bySea ? 'sea' : way ?? 'road'].speed * (bySea ? 1 : pace[cart.owner]);
      if (!waits) cart.at += (speed * (bySea ? 1 : !way ? 0.8 : way === 'road' && quick.has(cart.owner) ? MARCH.roadSpeed : 1)) / (1 + slope * 0.6) / TICKS_PER_SECOND;
      const arrived = alongLine(cart.line, cart.at, p);
      cart.x = p.x; cart.z = p.z;
      for (const e of world.companies) {
        if (e.owner === cart.owner || e.scouts || e.state === 'broken' || !(bySea ? isShip(e) : walks(e)) || dist(e.x, e.z, cart.x, cart.z) > (bySea ? SEA.hunt : 9) || (bySea && (e.state === 'fighting' || e.state === 'mustering')) || atPeace(world, e.owner, cart.owner)) continue;
        cart.health -= (bySea ? SEA.sinks : 60) / TICKS_PER_SECOND;
        if (cart.health <= 0) {
          gone = true;
          // A robbed gift goes to whoever has the cart now.
          if (cart.cargo === 'home') { if (cart.gift) homeGift(world, ctx, e.owner, cart.gift, cart.robbedFrom); break; }
          // The raiders take half and the rest burns. The road stays shut for a short while.
          const loot = boost(world, e.owner, 'loot');
          for (const g of GOODS) world.players[e.owner].goods[g] += (cart.load[g] / 2) * loot;
          const road = cart.roadId === null ? undefined : findRoad(world, cart.roadId);
          if (road) road.cutUntil = world.tick + seconds(R.cutSeconds);
          ctx.events.push({ type: 'cart-lost', cartId: cart.id, owner: cart.owner, by: e.owner, x: cart.x, z: cart.z, ...(bySea && { ship: true }) });
          break;
        }
      }
      if (cart.health > 0 && arrived && cart.cargo === 'goods') {
        const town = findTown(world, cart.toId);
        if (town && town.owner === cart.owner) {
          addGoods(town.capital ? world.players[cart.owner].goods : town.waiting, cart.load);
          const full = totalGoods(cart.load) / WAYS[findRoad(world, cart.roadId ?? -1)?.way ?? 'road'].load;
          toll(world, town, full);
          toll(world, findTown(world, findRoad(world, cart.roadId ?? -1)?.a ?? -1), full);
          ctx.events.push({ type: 'goods-arrived', townId: town.id, amount: totalGoods(cart.load) });
        }
        cart.health = 0; gone = true;
      } else if (cart.health > 0 && arrived && cart.cargo === 'home') {
        if (cart.gift) homeGift(world, ctx, cart.owner, cart.gift, cart.robbedFrom);
        cart.health = 0; gone = true;
      } else if (arrived && cart.cargo === 'bread' && !findCompany(world, cart.toId) && !world.depots.some(d => d.id === cart.toId)) { cart.health = 0; gone = true; }
    }
    if (gone) world.carts = world.carts.filter(c => c.health > 0);
  },
};
