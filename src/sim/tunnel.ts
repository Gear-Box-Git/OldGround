/** Questions about tunnels that several systems, the screen and computer opponents ask. */
import { dist } from './core/dmath.ts';
import { BALANCE } from './data/balance.ts';
import { TUNNELS as T } from './data/tunnels.ts';
import { boost } from './effects.ts';
import { allied, findCompany, findTown, isWater, moundFoot, stepsOf, TOWN_RADIUS } from './geometry.ts';
import type { Company, EntityId, PlayerId, Town, Tunnel, World } from './types.ts';
import { sightAt } from './view.ts';

export const findTunnel = (w: World, id: EntityId): Tunnel | undefined => w.tunnels.find(t => t.id === id);

/** Metres from the mouth of a tunnel to the room it is heading for. */
export const wayLength = (t: Town, mouthX: number, mouthZ: number): number => Math.max(T.least, dist(mouthX, mouthZ, t.x, t.z) - T.room);

/** How far from the middle of a town digging can begin. */
export const mouthRing = (t: Town): number => moundFoot(stepsOf(t)) + T.mouth;

/** Whether a company stands where it can start to dig. A tunnel under a river would fill with water, so attackers have to cross it first. */
export function canBreakGround(world: World, c: Company, t: Town): boolean {
  const d = dist(c.x, c.z, t.x, t.z);
  if (d > mouthRing(t)) return false;
  if (d < TOWN_RADIUS + 9 || c.order.type === 'counter-dig') return true;
  for (let at = d; at > TOWN_RADIUS; at -= 2) if (isWater(world.map, t.x + ((c.x - t.x) / d) * at, t.z + ((c.z - t.z) / d) * at)) return false;
  return true;
}

/** The attackers' tunnel that a counter-tunnel is dug to meet. */
export function metBy(w: World, counter: Tunnel): Tunnel | undefined {
  const o = findCompany(w, counter.companyId)?.order;
  return counter.counter && o?.type === 'counter-dig' ? findTunnel(w, o.tunnelId) : undefined;
}
export const counterTo = (w: World, tunnel: Tunnel): Tunnel | undefined => w.tunnels.find(k => k.counter && metBy(w, k) === tunnel);
/** The two have broken into each other, and the miners fight. */
export const haveMet = (tunnel: Tunnel, counter: Tunnel | undefined): boolean => counter !== undefined && tunnel.progress + counter.progress >= 1 - 1e-9;

const powder = (c: Company): boolean => c.gear >= T.powderFrom;
/** Metres a company digs in a second. */
export const digSpeed = (w: World, c: Company, home: boolean): number =>
  T.speed * boost(w, c.owner, 'dig') * (powder(c) ? T.powder : 1) * (home ? T.home : 1) * (c.bread < BALANCE.bread.hungry ? T.hungry : 1) * (0.4 + 0.6 * (c.men / c.maxMen));

/** Seconds until these miners are in the room, if nobody stops them. */
export function secondsToRoom(w: World, tunnel: Tunnel): number {
  const c = findCompany(w, tunnel.companyId), t = findTown(w, tunnel.townId);
  return c && t ? Math.ceil(((1 - tunnel.progress) * wayLength(t, tunnel.mouthX, tunnel.mouthZ)) / digSpeed(w, c, false)) : 0;
}
/** Seconds until a counter-tunnel meets the attackers. */
export function secondsToMeet(w: World, tunnel: Tunnel, counter: Tunnel): number {
  const a = findCompany(w, tunnel.companyId), b = findCompany(w, counter.companyId), t = findTown(w, tunnel.townId);
  return a && b && t ? Math.max(0, Math.ceil(((1 - tunnel.progress - counter.progress) * wayLength(t, tunnel.mouthX, tunnel.mouthZ)) / (digSpeed(w, a, false) + digSpeed(w, b, true)))) : 0;
}
/** How near to the room this tunnel can come before the town hears it. */
export function heardFrom(w: World, t: Town, c: Company): number { return T.hears * boost(w, t.owner, 'listen') * (powder(c) ? T.loud : 1); }

/**
 * Whether a player knows of a tunnel: their own side's always, one towards their
 * side once the town has been warned of it, and any other whose fresh soil they can see. A
 * counter-tunnel starts inside the town, so attackers learn of it when it meets them.
 */
export function knowsTunnel(w: World, player: PlayerId, tunnel: Tunnel): boolean {
  if (allied(w, tunnel.owner, player)) return true;
  if (tunnel.counter) { const to = metBy(w, tunnel); return !!to && haveMet(to, tunnel) && allied(w, to.owner, player); }
  const t = findTown(w, tunnel.townId);
  return t && allied(w, t.owner, player) ? tunnel.spotted : sightAt(w, player, tunnel.mouthX, tunnel.mouthZ) === 2;
}

/** Whether the town learns of a tunnel now: it hears the digging, or soldiers of its side stand near enough to the mouth to see what goes on there. */
export function givenAway(w: World, tunnel: Tunnel, t: Town, digger: Company): boolean {
  return (1 - tunnel.progress) * wayLength(t, tunnel.mouthX, tunnel.mouthZ) <= heardFrom(w, t, digger)
    || w.companies.some(c => c.state !== 'mustering' && c.state !== 'broken' && allied(w, c.owner, t.owner) && dist(c.x, c.z, tunnel.mouthX, tunnel.mouthZ) < T.sees);
}
