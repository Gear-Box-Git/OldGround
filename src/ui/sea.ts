/** Everything on the screen that has to do with the sea: buttons, news and tags. */
import { BUILDINGS, GIFTS } from '../sim/data/buildings.ts';
import { SEA } from '../sim/data/sea.ts';
import { WAYS } from '../sim/data/ways.ts';
import { dist } from '../sim/core/dmath.ts';
import { allied, atPeace, plotPosition, TOWN_RADIUS } from '../sim/geometry.ts';
import type { CommandBody, Road, SimEvent, Town, World } from '../sim/index.ts';
import { roadCapacity } from '../sim/systems/roads.ts';
import { canBuyGifts, giftCost, isShut, merchantLoad } from '../sim/systems/sea.ts';
import { canSee, knownTowns, knowsRuin, readsRuin, sightAt } from '../sim/view.ts';
import { giftLevel } from '../sim/town.ts';
import type { GiftKind } from '../sim/types.ts';
import { bodyAt, isShip, piersOf, quaysOf, sails, waysOf, type Quay } from '../sim/water.ts';
import { groundAt } from '../render/ground.ts';
import { price } from './actions.ts';
import { follow, follows } from './follow.ts';
import type { NewsPanel } from './news.ts';
import type { Offer, Offers } from './offers.ts';
import type { Game, Placement, Spot } from './panel.ts';
import { middle } from './pins.ts';

const knownPorts = ({ world, me }: Game): { x: number; z: number; quay: Quay }[] => knownTowns(world, me).filter(t => !atPeace(world, t.owner, me) && piersOf(world.map, t).length).map(t => ({ x: t.x, z: t.z, quay: quaysOf(world.map, t)[0] }));
/** Ruins shown in the list of gifts, the nearest first. */
const SELLERS = 4;
/** And no more gifts than fit above the bar on a small screen. */
const WARES = 8;

const homeOf = (world: World, player: number): Town | undefined => world.towns.find(t => t.owner === player && t.capital);
/** The port of an enemy that a point on the water lies before, or whose town it lies in. */
function portBefore(game: Game, at: Spot): Quay | null {
  const { world, me } = game;
  let best: Quay | null = null, bd: number = SEA.blockade.reach;
  for (const t of knownTowns(world, me)) if (!atPeace(world, t.owner, me)) if (piersOf(world.map, t).length) for (const q of quaysOf(world.map, t)) { const d = dist(q.x, q.z, at.x, at.z); if (d < bd && q.body === bodyAt(world.map, at.x, at.z)) { bd = d; best = q; } }
  return best ?? knownPorts(game).find(t => dist(t.x, t.z, at.x, at.z) < TOWN_RADIUS + 12)?.quay ?? null;
}

export const seaOffers: Offers = (game, on) => {
  const { world, me } = game, out: Offer[] = [];
  if (on.type === 'army' && on.companies.some(isShip)) {
    const companyIds = on.companies.filter(isShip).map(c => c.id);
    const lie: Placement = {
      name: 'blockade', size: SEA.blockade.reach, ask: 'Choose the water before an enemy port', ready: 'The port lies within reach. Click to shut it', none: knownPorts(game).length ? 'Point at an enemy town with a dock, or at the water before it' : 'You have not found an enemy port yet. Send someone to look along the shores',
      body: spot => { const q = portBefore(game, spot), at = q && !sails(world.map, spot.x, spot.z) ? { x: q.x + q.dx * 24, z: q.z + q.dz * 24 } : spot; return q && { type: 'move', companyIds, x: at.x, z: at.z, fx: q.x - at.x, fz: q.z - at.z || 1, queue: false }; },
    };
    out.push({ id: 'blockade', label: 'Shut a port', about: `Lie before an enemy port. After ${SEA.blockade.after} seconds no ship goes in or out, until stronger ships drive yours away`, does: lie });
  }
  const gift = on.type === 'nation' || on.type === 'town' ? world.carts.find(c => c.owner === me && c.cargo === 'gift') : undefined;
  if (gift) out.push({ id: 'follow-gift', label: follows(gift.id) ? 'Stop following' : 'Follow the gift', about: 'Keeps the view on the gift that is on its way home, until you look elsewhere', does: () => follow(game, gift.id) });
  if (on.type !== 'town') return out;
  const { town } = on, home = homeOf(world, me);
  if (home && home !== town && !world.roads.some(r => r.way === 'sea' && r.a === town.id && r.b === home.id)) {
    const [a] = quaysOf(world.map, town), [b] = quaysOf(world.map, home);
    // Said as soon as one of the two has a dock, so that nobody has to guess what the other one needs.
    if (a && b && a.body === b.body && [town, home].some(t => piersOf(world.map, t).length)) out.push({ id: 'open-sea-road', label: 'Open a sea road', about: `Ships carry this town's goods to the capital, out of reach of anyone on foot. Each takes ${WAYS.sea.load}. Costs ${price(SEA.roadCost)}`, does: { type: 'open-sea-road', fromId: town.id, toId: home.id } });
  }
  if (!town.capital || !canBuyGifts(world, me)) return out;
  out.push({ id: 'gifts', label: 'Buy a gift', about: `Buy what others buried out of a ruin, and ship it home. ${town.layers.length ? `The next one costs ${price(giftCost(world, me))}` : 'It has to lie in a buried layer, so you can start after your first Turning'}`, does: () => {
    if (!town.layers.length) { game.tell('A gift has to lie in a buried layer. You can buy one after your first Turning', { bad: true }); return; }
    game.menu = game.menu === 'gifts' ? 'none' : 'gifts'; } });
  if (game.menu !== 'gifts' || !town.layers.length) return out;
  const ruins = world.ruins.filter(r => knowsRuin(world, me, r) && r.layers.some(l => l.buried.some(b => !b.broken))).sort((a, b) => dist(a.x, a.z, town.x, town.z) - dist(b.x, b.z, town.x, town.z)).slice(0, SELLERS);
  if (!ruins.length) out.push({ id: 'no-gifts', label: 'No ruins with gifts', about: 'Nobody knows of a ruin that still has something in it', does: () => { game.menu = 'none'; }, card: true });
  for (const r of ruins) {
    const read = readsRuin(world, me, r), seen = new Set<string>();
    r.layers.forEach((l, layer) => l.buried.forEach((b, slot) => {
      const name = read ? GIFTS[b.kind].name : 'Unknown gift';
      // Two of a kind are one card, and what nobody has looked at is a guess whichever it is.
      if (b.broken || seen.has(name) || out.filter(o => o.card).length >= WARES) return;
      seen.add(name);
      const body: CommandBody = { type: 'buy-gift', ruinId: r.id, layer, slot };
      out.push({ id: `gift-${r.id}-${layer}-${slot}`, label: `${name}, ${r.name}`, about: `${price(giftCost(world, me))}. ${read ? givesHere(town, b.kind, 0) : 'Send someone to look, and you can choose'}`, does: body, card: true });
    }));
  }
  return out;
};

const portOf = (world: World, t: Town): Spot => { const [q] = quaysOf(world.map, t); return q ?? t; };

/** News from the sea. */
export function seaNews(news: NewsPanel, game: Game, e: SimEvent): void {
  const { world, me } = game, bad = true;
  switch (e.type) {
    case 'sea-road-opened': {
      const r = world.roads.find(r => r.id === e.roadId), from = r && world.towns.find(t => t.id === r.a);
      if (r && from && e.owner === me) news.say(game, `A sea road is open from ${from.name}. Its ships carry ${Math.round(roadCapacity(world, r))} goods a minute`, { at: middle(r.line), then: () => game.select([r.id]) });
      break;
    }
    case 'blockade': {
      const t = world.towns.find(t => t.id === e.townId); if (!t) break;
      const at = portOf(world, t);
      if (allied(world, t.owner, me)) news.say(game, e.shut ? `Enemy warships have shut the port of ${t.name}. Nothing goes in or out. Drive them off with war boats` : `The port of ${t.name} is open again`, { bad: e.shut, at });
      else if (allied(world, e.by, me)) news.say(game, e.shut ? `${e.by === me ? 'You have' : `${world.players[e.by].name} has`} shut the port of ${t.name}` : `Ships sail from ${t.name} again`, { at });
      break;
    }
    case 'raft-lost': {
      const t = world.towns.find(t => t.id === e.townId), what = BUILDINGS[e.kind].name.toLowerCase();
      if (t?.owner === me) news.say(game, `Warships burned the ${what} on a raft at ${t.name}`, { bad, at: { x: e.x, z: e.z } }); else if (e.by === me) news.say(game, `You burned a ${what} on its raft`, { at: { x: e.x, z: e.z } });
      break;
    }
    case 'gift-bought': {
      const c = world.carts.find(c => c.id === e.cartId), at = c && { x: c.x, z: c.z };
      if (e.by === me) news.say(game, 'The gift is dug out, and on its way home. Click to follow it', { at, then: () => { if (!follows(e.cartId)) follow(game, e.cartId); } });
      else if (at && canSee(world, me, { owner: e.by, ...at })) news.say(game, `${world.players[e.by].name} carries off a gift${atPeace(world, e.by, me) ? '' : '. Stop it before it is home'}`, { at });
      break;
    }
    case 'gift-landed': {
      const t = world.towns.find(t => t.id === e.townId), b = t?.layers[e.layer]?.buried[e.slot];
      if (t?.owner === me && b) news.say(game, `A ${GIFTS[b.kind].name.toLowerCase()} now lies under ${t.name}. ${givesHere(t, b.kind, 1)}`, { at: t });
      break;
    }
  }
}

/** What a cart that was lost had been, in words for one and for many. */
export const lostGoods = (ship: boolean): { one: string; many: (n: number) => string } =>
  (ship ? { one: 'Warships sank a trade ship of yours', many: n => `${n} of your trade ships were sunk` } : { one: 'A cart was lost on the road', many: n => `${n} carts were lost on the road` });

/** Tags on ports that are shut and on bought gifts under way. */
export function seaTags(game: Game, pin: (key: string, text: string, x: number, y: number, z: number, cls?: string) => HTMLElement | null): void {
  const { world, me } = game, y = world.map.waterLevel;
  for (const t of knownTowns(world, me)) {
    const ours = allied(world, t.owner, me);
    if (t.blockade && piersOf(world.map, t).length && (ours || sightAt(world, me, portOf(world, t).x, portOf(world, t).z) === 2 || allied(world, t.blockade.by, me))) { const q = quaysOf(world.map, t)[0]; pin(`q${t.id}`, isShut(t) ? `Port shut by ${shutters(world, t)}` : 'Warships before the port', q.x, y + 7, q.z, ours ? 'red' : 'dark'); }
    if (ours) t.plots.forEach((b, i) => { if (!b || i < 12 || b.progress < 1 || b.health >= BUILDINGS[b.kind].health * 0.97) return; const p = plotPosition(t, i); pin(`b${t.id}.${i}`, `${BUILDINGS[b.kind].name} burning, ${Math.ceil((b.health / BUILDINGS[b.kind].health) * 100)}%`, p.x, y + 6, p.z, 'red'); });
  }
  for (const c of world.carts) if (c.cargo === 'gift' && canSee(world, me, c)) { const tag = pin(`k${c.id}`, c.owner === me ? `${c.gift ? GIFTS[c.gift.kind].name : 'A gift'}, on its way home${follows(c.id) ? '' : '. Follow'}` : allied(world, c.owner, me) ? 'An ally’s gift' : `A gift for ${atPeace(world, c.owner, me) ? world.players[c.owner].name : 'a rival'}`, c.x, Math.max(y, groundAt(world.map, c.x, c.z)) + 6, c.z, atPeace(world, c.owner, me) ? '' : 'red');
    if (tag && !tag.onclick && c.owner === me) tag.onclick = () => follow(game, c.id);
  }
}

/** What a gift does for a town that has some of its kind already. `less` leaves out one that has just come. */
const givesHere = (t: Town, kind: GiftKind, less: number): string => (giftLevel(t, kind) > less ? `You have it already. ${GIFTS[kind].again}` : GIFTS[kind].gives);
/** How strong the enemy before a port is, in companies. */
function shutters(world: World, t: Town): string {
  const n = world.companies.filter(c => isShip(c) && c.state !== 'broken' && c.state !== 'mustering' && !atPeace(world, c.owner, t.owner) && quaysOf(world.map, t).some(q => dist(q.x, q.z, c.x, c.z) < SEA.blockade.reach)).length;
  return n === 1 ? '1 company of warships' : n ? `${n} companies of warships` : 'warships';
}
/** What one more dock would bring besides. */
export const dockText = (world: World, t: Town): string => (waysOf(world, t)?.merchants ? ` Its merchants bring ${Math.round(merchantLoad(world, t) * 60 / SEA.merchant.every)} goods a minute` : '');

/** What a sea road does now, for the bar at the bottom. */
export function seaRoadText(world: World, r: Road): string {
  const from = world.towns.find(t => t.id === r.a), to = world.towns.find(t => t.id === r.b), shut = [from, to].find(t => t && isShut(t));
  const bare = [from, to].find(t => t && !piersOf(world.map, t).length), cut = Math.ceil((r.cutUntil - world.tick) / 10);
  if (bare) return `No ship sails, because ${bare.name} has no dock any more`;
  return shut ? `Enemy warships lie before ${shut.name}, so the ships wait. Drive them off with war boats` : cut > 0 ? `A ship was sunk here. The next one sails in ${cut} seconds` : `Its ships carry ${Math.round(roadCapacity(world, r))} goods a minute to ${to?.name ?? 'the capital'}. Only warships can stop them`;
}
/** What the merchants bring a town, or null when none call there. */
export function merchantText(world: World, t: Town): string | null {
  if (!waysOf(world, t)?.merchants) return null;
  const n = piersOf(world.map, t).length;
  return isShut(t) ? 'The port is shut, and no merchant comes' : n ? `Merchants bring ${Math.round(n * merchantLoad(world, t) * 60 / SEA.merchant.every)} goods a minute` : 'Merchants would call here if it had a dock';
}
