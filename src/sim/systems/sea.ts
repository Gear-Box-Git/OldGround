/** Ports, sea roads, merchants, bought gifts, and the warships that stop all of it. Trade ships themselves sail in roads.ts. */
import { dist } from '../core/dmath.ts';
import { AGES } from '../data/ages.ts';
import { BUILDINGS } from '../data/buildings.ts';
import { PEOPLES } from '../data/peoples.ts';
import { SEA } from '../data/sea.ts';
import { unitOf } from '../data/units.ts';
import { boost } from '../effects.ts';
import { allied, atPeace, capitalOf, cellX, cellZ, findTown, lineLength, plotPosition, PLOTS, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { findWater } from '../path.ts';
import { addRoad } from '../spawn.ts';
import { GOODS, type BuriedBuilding, type Cart, type Company, type Goods, type PlayerId, type Ruin, type Town, type World } from '../types.ts';
import { knowsRuin } from '../view.ts';
import { bodyAt, isShip, piersOf, quaysOf, watersOf, waysOf, type Quay } from '../water.ts';
import { every, lacks, newId, noGoods, pay, priced, type SimContext, type System } from './system.ts';
import { owned } from './towns.ts';

/** How long enemy warships lie before a port until it is shut. */
export const BLOCKADE_TICKS = seconds(SEA.blockade.after);
export const isShut = (t: Town): boolean => (t.blockade?.ticks ?? 0) >= BLOCKADE_TICKS;
/** Ships can come and go. */
export const portOpen = (world: World, t: Town): boolean => piersOf(world.map, t).length > 0 && !isShut(t);

const atWar = (c: Company): boolean => isShip(c) && c.state !== 'mustering' && c.state !== 'broken' && c.men > 0;

/** Why a town has no part in trade by sea, or null. */
const portProblem = (world: World, t: Town): string | null =>
  piersOf(world.map, t).length === 0 ? (t.plots.some(p => p?.kind === 'dock') ? `The dock of ${t.name} is not finished yet` : `${t.name} needs a dock`) : isShut(t) ? `Enemy warships have shut the port of ${t.name}` : null;

// ---------------------------------------------------------------- gifts out of ruins

/** Bought gifts that lie in the capital or are on their way. Each makes the next one dearer. */
export const bought = (world: World, player: PlayerId): number => (capitalOf(world, player)?.layers.reduce((n, l) => n + l.buried.filter(b => b.bought).length, 0) ?? 0) + coming(world, player);
const coming = (world: World, player: PlayerId): number => world.carts.filter(c => c.cargo === 'gift' && c.owner === player).length;
/** How many more gifts could lie under a town. */
const roomIn = (town: Town): number => town.layers.reduce((n, l) => n + Math.max(0, SEA.gift.layer - l.buried.filter(b => !b.broken).length), 0);
export function giftCost(world: World, player: PlayerId): Partial<Goods> { return priced(SEA.gift.cost, 1 + SEA.gift.more * bought(world, player)); }
export const canBuyGifts = (world: World, player: PlayerId): boolean => world.config.peoples === true && PEOPLES[world.players[player].people].buysGifts === true;
/** Where the next gift goes: the layer with the most room, the older one first. */
export function layerFor(town: Town): number {
  let best = -1, least: number = SEA.gift.layer;
  town.layers.forEach((l, i) => { const n = l.buried.filter(b => !b.broken).length; if (n < least) { least = n; best = i; } });
  return best;
}

/** Why nothing can be bought out of a ruin now, whatever it is and whatever it costs, or null. */
export function saleProblem(world: World, player: PlayerId, ruin: Ruin): string | null {
  const home = capitalOf(world, player);
  if (!home || home.captor !== null) return 'You have no capital to ship it to';
  const port = portProblem(world, home);
  if (port) return port;
  if (home.layers.length === 0) return 'It has to lie under your capital, which has no buried layer yet';
  if (roomIn(home) <= coming(world, player)) return 'There is no room for more gifts under your capital';
  if (world.companies.some(c => !c.scouts && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, ruin.x, ruin.z) < SEA.gift.guarded && !atPeace(world, c.owner, player))) return 'Nobody digs there with enemy soldiers so near';
  return null;
}

/** Puts a gift that has come ashore under the town. A broken room is cleared for it before a new one is dug. */
function land(world: World, ctx: SimContext, town: Town, gift: BuriedBuilding): void {
  const layer = layerFor(town);
  // Something else has taken its place since. Whoever paid for it is not the poorer.
  if (layer < 0) {
    for (const g of GOODS) world.players[town.owner].goods[g] += (SEA.gift.cost as Partial<Goods>)[g] ?? 0;
    ctx.events.push({ type: 'rejected', player: town.owner, command: 'buy-gift', reason: 'No room is left for the gift. You have its price back' });
    return;
  }
  const { buried } = town.layers[layer], hole = buried.findIndex(b => b.broken), slot = hole < 0 ? buried.length : hole;
  buried[slot] = gift;
  ctx.events.push({ type: 'gift-landed', townId: town.id, layer, slot });
}

// ---------------------------------------------------------------- merchants

/** The way in for a merchant: from out at sea, or from as far off as this water goes. They come from two sides in turn. */
function merchantWay(world: World, ctx: SimContext, quay: Quay, turn: number): number[] | null {
  const { map } = world, n = map.size, { body, cost } = watersOf(map), M = SEA.merchant;
  let from = -1, other = -1, best = Infinity, second = Infinity;
  const edge: number[] = [];
  for (let i = 1; i < n - 1; i++) edge.push(n + i, n * (n - 2) + i, i * n + 1, i * n + n - 2);
  const gap = (c: number): number => Math.abs(dist(cellX(map, c), cellZ(map, c), quay.x, quay.z) - M.from);
  const fits = (c: number): boolean => body[c] === quay.body && cost[c] <= SEA.shore;
  for (const c of edge) if (fits(c) && gap(c) < best) { best = gap(c); from = c; }
  if (from < 0) for (let c = 0; c < n * n; c++) if (fits(c) && gap(c) < best) { best = gap(c); from = c; }
  if (from < 0) return null;
  if (turn % 2) for (const c of edge) if (fits(c) && gap(c) < second && dist(cellX(map, c), cellZ(map, c), cellX(map, from), cellZ(map, from)) > M.from * 0.6) { second = gap(c); other = c; }
  const x = cellX(map, other < 0 ? from : other), z = cellZ(map, other < 0 ? from : other), line = findWater(world, ctx, x, z, quay.x, quay.z);
  if (line) line.unshift(x, z);
  return line;
}

/** What a merchant brings a town: whatever its nation is shortest of. */
export const merchantLoad = (world: World, t: Town): number => SEA.merchant.load * AGES[t.age].work * boost(world, t.owner, 'ship-load');

function merchants(world: World, ctx: SimContext): void {
  for (const t of world.towns) {
    if (!waysOf(world, t)?.merchants || t.free || t.captor !== null || world.tick < t.resistsUntil || !every(world, seconds(SEA.merchant.every), t.id * 7) || !portOpen(world, t)) continue;
    const store = world.players[t.owner].goods;
    piersOf(world.map, t).forEach((quay, i) => {
      const line = merchantWay(world, ctx, quay, Math.floor(world.tick / seconds(SEA.merchant.every)) + i);
      if (!line) return;
      const load = noGoods(), coming = noGoods();
      for (const c of world.carts) if (c.owner === t.owner && c.cargo === 'goods') for (const g of GOODS) coming[g] += c.load[g];
      let least: (typeof GOODS)[number] = 'grain';
      // Nobody has a use for metal before the Bronze Age.
      for (const g of GOODS) if ((g !== 'metal' || t.age > 0) && store[g] + coming[g] < store[least] + coming[least]) least = g;
      load[least] = merchantLoad(world, t);
      world.carts.push(ship(world, t.owner, 'goods', load, t, line));
    });
  }
}

const ship = (world: World, owner: PlayerId, cargo: Cart['cargo'], load: Goods, to: Town, line: number[]): Cart =>
  ({ id: newId(world), owner, cargo, load, roadId: null, toId: to.id, line, at: 0, health: hullOf(world, owner), x: line[0], z: line[1] });
/** Damage a trade ship takes before it sinks. */
export const hullOf = (world: World, owner: PlayerId): number => SEA.hull * boost(world, owner, 'cart-health');

// ---------------------------------------------------------------- blockades

/** Once a second for each port: do more enemy warships lie before it than friendly ones? */
function watch(world: World, ctx: SimContext, t: Town): void {
  const quays = quaysOf(world.map, t), side = world.players.map(() => 0);
  let friends = 0, by = -1;
  if (quays.length && piersOf(world.map, t).length) for (const c of world.companies) {
    if (!atWar(c) || !quays.some(q => dist(q.x, q.z, c.x, c.z) < SEA.blockade.reach && q.body === bodyAt(world.map, c.x, c.z))) continue;
    const weight = c.men * unitOf(c).health;
    if (allied(world, c.owner, t.owner)) friends += weight; else if (!atPeace(world, c.owner, t.owner)) side[c.owner] += weight;
  }
  const enemies = side.reduce((a, b) => a + b, 0);
  if (enemies > friends) by = side.indexOf(Math.max(...side));
  const was = isShut(t), had = t.blockade;
  // Without a dock there is no port to shut or to open.
  if (!piersOf(world.map, t).length) { delete t.blockade; return; }
  if (by >= 0) t.blockade = { by, ticks: Math.min(BLOCKADE_TICKS * 2, (had?.ticks ?? 0) + TICKS_PER_SECOND) };
  else if (had && (had.ticks -= TICKS_PER_SECOND) <= 0) delete t.blockade;
  if (isShut(t) !== was) ctx.events.push({ type: 'blockade', townId: t.id, by: (t.blockade ?? had)!.by, shut: !was });
}

/** Warships burn what floats beside a town. What is left alone gets mended. */
function rafts(world: World, ctx: SimContext, t: Town): void {
  for (let i = PLOTS; i < t.plots.length; i++) {
    const b = t.plots[i];
    if (!b) continue;
    const p = plotPosition(t, i);
    let hurt = 0, by = -1;
    for (const c of world.companies) if (atWar(c) && c.state !== 'fighting' && dist(c.x, c.z, p.x, p.z) < SEA.burn.reach && !atPeace(world, c.owner, t.owner)) { hurt += c.men * SEA.burn.each; by = c.owner; }
    if (by < 0) { b.health = Math.min(BUILDINGS[b.kind].health, b.health + SEA.burn.mends / TICKS_PER_SECOND); continue; }
    b.health -= hurt / TICKS_PER_SECOND;
    if (b.health > 0) continue;
    // What was to be buried from here in a Turning under way is saved from the fire.
    if (t.turning?.bury.includes(i)) { b.health = 1; continue; }
    t.plots[i] = null;
    ctx.events.push({ type: 'raft-lost', townId: t.id, plot: i, kind: b.kind, by, x: p.x, z: p.z });
  }
}

export const sea: System = {
  name: 'sea',
  handlers: {
    'open-sea-road': {
      check(world, c) {
        const bad = owned(world, c.fromId, c.player) ?? owned(world, c.toId, c.player);
        if (bad) return bad;
        const a = findTown(world, c.fromId)!, b = findTown(world, c.toId)!;
        if (a === b) return 'A sea road joins two of your towns';
        if (!b.capital) return 'Goods only count at the capital, so the sea road must lead there';
        if (world.roads.some(r => r.way === 'sea' && r.a === a.id && r.b === b.id)) return 'A sea road joins these towns already';
        const port = portProblem(world, a) ?? portProblem(world, b);
        if (port) return port;
        if (quaysOf(world.map, a)[0].body !== quaysOf(world.map, b)[0].body) return 'No ship can sail from one to the other';
        return lacks(world.players[c.player].goods, SEA.roadCost);
      },
      run(world, c, ctx) {
        const road = addRoad(world, ctx, findTown(world, c.fromId)!, findTown(world, c.toId)!, 'sea');
        if (!road) return;
        pay(world.players[c.player].goods, SEA.roadCost);
        ctx.events.push({ type: 'sea-road-opened', roadId: road.id, owner: c.player });
      },
    },
    'buy-gift': {
      check(world, c) {
        if (!canBuyGifts(world, c.player)) return 'Your people do not buy what others buried';
        const ruin = world.ruins.find(r => r.id === c.ruinId), gift = ruin?.layers[c.layer]?.buried[c.slot];
        if (!ruin) return 'That ruin is gone';
        if (!knowsRuin(world, c.player, ruin)) return 'You do not know of that ruin';
        if (!gift || gift.broken) return 'There is no gift there any more';
        return saleProblem(world, c.player, ruin) ?? lacks(world.players[c.player].goods, giftCost(world, c.player));
      },
      run(world, c, ctx) {
        const ruin = world.ruins.find(r => r.id === c.ruinId)!, room = ruin.layers[c.layer].buried[c.slot], home = capitalOf(world, c.player)!, quay = quaysOf(world.map, home)[0];
        const line = findWater(world, ctx, ruin.x, ruin.z, quay.x, quay.z, true);
        if (!line) { ctx.events.push({ type: 'rejected', player: c.player, command: c.type, reason: 'There is no way to bring it home' }); return; }
        pay(world.players[c.player].goods, giftCost(world, c.player));
        line.unshift(ruin.x, ruin.z);
        const load = noGoods(), cart = ship(world, c.player, 'gift', load, home, line);
        for (const g of GOODS) load[g] = SEA.gift.worth;
        cart.gift = { kind: room.kind, broken: false, studied: false, bought: true };
        room.broken = true;
        world.carts.push(cart);
        ctx.events.push({ type: 'gift-bought', ruinId: ruin.id, by: c.player, cartId: cart.id });
      },
    },
  },

  run(world, ctx) {
    merchants(world, ctx);
    for (const t of world.towns) {
      if (every(world, TICKS_PER_SECOND, t.id)) watch(world, ctx, t);
      if (t.rafts) rafts(world, ctx, t);
    }
    let gone = false;
    for (const c of world.carts) if (c.cargo === 'gift' && c.at >= lineLength(c.line)) {
      const town = findTown(world, c.toId);
      if (town?.owner === c.owner && c.gift) land(world, ctx, town, c.gift);
      c.health = 0; gone = true;
    }
    if (gone) world.carts = world.carts.filter(c => c.health > 0);
  },
  // Whoever takes a town takes the war out of its harbour, until their enemies come back.
  onCapture(_world, _ctx, t) { delete t.blockade; for (const l of t.layers) for (const b of l.buried) delete b.bought; },
  // The mound has grown over the old shore, so the piers have moved, and the sea roads with them.
  onTurned(world, ctx, t) {
    for (const r of world.roads.filter(r => r.way === 'sea' && (r.a === t.id || r.b === t.id))) {
      const [a, b] = [r.a, r.b].map(id => { const o = findTown(world, id); return o && quaysOf(world.map, o)[0]; }), line = a && b ? findWater(world, ctx, a.x, a.z, b.x, b.z) : null, old = r.length;
      if (!line) { world.roads = world.roads.filter(o => o !== r); continue; }
      line.unshift(a!.x, a!.z);
      r.line = line; r.length = lineLength(line);
      for (const c of world.carts) if (c.roadId === r.id) { c.line = line; c.at *= r.length / (old || 1); }
    }
  },
};
