/**
 * Miners, tunnels, counter-tunnels and broken gifts.
 *
 * A company told to dig walks to the foot of the mound (movement.ts) and breaks
 * ground there. From then on it stays at the mouth in the state 'digging', and
 * its tunnel gets longer. It can be stopped from above, by whoever drives the
 * company off, or from below, by a counter-tunnel.
 */
import { dist } from '../core/dmath.ts';
import { AGES } from '../data/ages.ts';
import { BATTLE } from '../data/battle.ts';
import { MARCH } from '../data/march.ts';
import { TUNNELS as T } from '../data/tunnels.ts';
import { unitOf } from '../data/units.ts';
import { boost } from '../effects.ts';
import { allied, atPeace, findCompany, findTown, PLOTS, plotPosition, TICKS_PER_SECOND } from '../geometry.ts';
import { canBreakGround, counterTo, digSpeed, findTunnel, givenAway, haveMet, knowsTunnel, metBy, wayLength } from '../tunnel.ts';
import type { Company, EntityId, PlayerId, Town, Tunnel, World } from '../types.ts';
import { knowsTown } from '../view.ts';
import { credit, wound } from './combat.ts';
import { give } from './movement.ts';
import { sectionFacing } from './siege.ts';
import { newId, type SimContext, type System } from './system.ts';

/** Why nobody can dig for what a town has buried, or null. A town on wagons carries its past with it, so there is nothing under it. */
export function nothingToDig(t: Town): string | null {
  if (t.wagons) return 'Its past travels in wagons. There is nothing to dig for';
  if (!t.layers.some(l => l.buried.length)) return 'Nothing is buried there yet';
  return t.layers.some(l => l.buried.some(b => !b.broken)) ? null : 'Every gift there is lost already';
}

/** Rooms lie side by side along the front of the mound, as the cutaway shows them. */
const ROOMS = { ahead: 22.2, apart: 14.2 } as const;

/** Plots of the buildings that stand right above a buried room. */
export function plotsAbove(t: Town, layer: number, slot: number): number[] {
  const many = Math.max(3, t.layers[layer].buried.length), x = t.x + (slot - (many - 1) / 2) * ROOMS.apart * (3 / many), z = t.z + ROOMS.ahead, out: { i: number; d: number }[] = [];
  // Only what stands on the mound. Rafts float beside it.
  for (let i = 0; i < PLOTS; i++) if (t.plots[i]) { const p = plotPosition(t, i), d = dist(p.x, p.z, x, z); if (d < T.reach) out.push({ i, d }); }
  return out.sort((a, b) => a.d - b.d || a.i - b.i).slice(0, T.above).map(p => p.i);
}

/**
 * A buried building is broken open: its gift is lost, whoever was reading it comes
 * up, and the houses above it crack and stand empty until they are mended. Miners
 * and heavy guns do the same harm. Nothing happens to a town on wagons, or where
 * the gift is lost already.
 */
export function breakGift(_world: World, ctx: SimContext, t: Town, layer: number, slot: number, by: PlayerId): void {
  const b = t.layers[layer]?.buried[slot];
  if (!b || b.broken || t.wagons) return;
  b.broken = true;
  t.studies = t.studies.filter(s => s.layer !== layer || s.slot !== slot);
  for (const i of plotsAbove(t, layer, slot)) { const p = t.plots[i]!; p.progress = Math.max(0, p.progress - T.cracked); }
  ctx.events.push({ type: 'gift-lost', townId: t.id, layer, slot, by });
}

/** `soon` takes in those who are still being called up. They keep the order until they are ready. */
const miners = (world: World, ids: EntityId[], player: PlayerId, soon = false): Company[] =>
  (Array.isArray(ids) ? world.companies.filter(c => c.owner === player && c.kind === 'miners' && c.state !== 'broken' && (soon || c.state !== 'mustering') && ids.includes(c.id)) : []);

/** The one that gets the order: whoever is on the job already, or else the nearest. The rest of a group carries on, because only one company fits into a tunnel. */
function digger(list: Company[], t: Town, busy: (c: Company) => boolean): Company {
  const far = (c: Company): number => (busy(c) ? -1 : dist(c.x, c.z, t.x, t.z));
  return list.reduce((a, b) => (far(b) < far(a) ? b : a));
}
const digsAt = (c: Company, townId: EntityId): boolean => c.order.type === 'dig' && c.order.townId === townId;
const meets = (c: Company, tunnelId: EntityId): boolean => c.order.type === 'counter-dig' && c.order.tunnelId === tunnelId;

function send(c: Company, order: Company['order']): void {
  c.order = order; c.queue = []; c.path = []; c.stall = 0; c.charging = false;
  if (c.state === 'digging') c.state = 'ready';
}

/** Why nobody of this nation can dig for a room, or null. `who` may already be on the way there. */
function whyNot(world: World, player: PlayerId, townId: EntityId, layer: number, slot: number, who: readonly Company[]): string | null {
  const t = findTown(world, townId);
  if (!t || !knowsTown(world, player, t)) return 'Nobody knows of a town there';
  if (atPeace(world, t.owner, player)) return allied(world, t.owner, player) ? 'That is a friend' : 'You are at peace with them';
  const none = nothingToDig(t);
  if (none) return none;
  const b = t.layers[layer]?.buried[slot];
  if (!b) return 'Nothing is buried there';
  if (b.broken) return 'That gift is lost already';
  return world.companies.filter(c => c.owner === player && digsAt(c, t.id) && !who.includes(c)).length >= T.each ? 'Your miners are digging under this town already' : null;
}

export const tunnels: System = {
  name: 'tunnels',
  handlers: {
    dig: {
      check(world, c) {
        const who = miners(world, c.companyIds, c.player);
        return !who.length ? 'Only miners can dig' : c.queue && who.every(k => k.queue.length >= MARCH.queue) ? 'They have as many orders as they can remember' : whyNot(world, c.player, c.townId, c.layer, c.slot, who);
      },
      run(world, c) {
        const t = findTown(world, c.townId)!, m = digger(miners(world, c.companyIds, c.player), t, k => digsAt(k, t.id)), o = m.order;
        // Asking twice for the same room must not fill in what is dug.
        if (o.type === 'dig' && o.townId === t.id && o.layer === c.layer && o.slot === c.slot) return;
        const order = { type: 'dig', townId: t.id, layer: c.layer, slot: c.slot } as const;
        if (c.queue) give(world, m, order, true); else send(m, order);
      },
    },
    'counter-dig': {
      check(world, c) {
        const who = miners(world, c.companyIds, c.player, true), to = findTunnel(world, c.tunnelId), t = to && findTown(world, to.townId);
        if (!who.length) return 'Only miners can dig to meet them';
        if (!to || !t || to.counter || !knowsTunnel(world, c.player, to)) return 'There is no tunnel to meet';
        if (!allied(world, t.owner, c.player)) return 'You can only defend your own side below ground';
        return world.companies.some(k => meets(k, to.id) && !who.includes(k) && allied(world, k.owner, c.player)) ? 'Miners are on their way to meet them already' : null;
      },
      run(world, c) {
        const to = findTunnel(world, c.tunnelId)!, m = digger(miners(world, c.companyIds, c.player, true), findTown(world, to.townId)!, k => meets(k, to.id));
        if (!meets(m, to.id)) send(m, { type: 'counter-dig', tunnelId: to.id });
      },
    },
  },

  run(world, ctx) {
    for (const tn of [...world.tunnels]) if (!goesOn(world, tn)) close(world, ctx, tn, null);
    for (const c of world.companies) {
      // Ordered away, or the ground they dug in is gone.
      if (c.state === 'digging' && !world.tunnels.some(tn => tn.companyId === c.id)) c.state = 'ready';
      if (c.state === 'ready' && (c.order.type === 'dig' || c.order.type === 'counter-dig')) breakGround(world, ctx, c);
    }

    const fights: [Tunnel, Tunnel][] = [];
    for (const tn of world.tunnels) {
      if (tn.counter) continue;
      const c = findCompany(world, tn.companyId)!, t = findTown(world, tn.townId)!, k = counterTo(world, tn), d = k && findCompany(world, k.companyId), way = wayLength(t, tn.mouthX, tn.mouthZ);
      if (!haveMet(tn, k)) {
        tn.progress = Math.min(1, tn.progress + digSpeed(world, c, false) / way / TICKS_PER_SECOND);
        if (k && d) k.progress += digSpeed(world, d, true) / way / TICKS_PER_SECOND;
        if (haveMet(tn, k)) { k!.progress = 1 - tn.progress; ctx.events.push({ type: 'tunnel-met', tunnelId: tn.id, byId: k!.id, townId: t.id }); tn.spotted = true; }
      }
      if (haveMet(tn, k)) fights.push([tn, k!]);
      if (!tn.spotted && givenAway(world, tn, t, c)) { tn.spotted = true; ctx.events.push({ type: 'tunnel-spotted', tunnelId: tn.id, townId: t.id }); }
    }
    for (const [a, b] of fights) fightBelow(world, ctx, a, b);
    // Whoever is stopped at the last step has still been stopped.
    for (const tn of [...world.tunnels]) if (!tn.counter && tn.progress >= 1 && !counterFights(fights, tn)) breakIn(world, ctx, tn);
  },
};
const counterFights = (fights: [Tunnel, Tunnel][], tn: Tunnel): boolean => fights.some(f => f[0] === tn);

/** Whether a tunnel still has miners in it, and something to dig for. */
function goesOn(world: World, tn: Tunnel): boolean {
  const c = findCompany(world, tn.companyId), t = findTown(world, tn.townId);
  if (!c || !t || c.state !== 'digging') return false;
  if (tn.counter) { const to = metBy(world, tn); return !!to && allied(world, t.owner, tn.owner); }
  const o = c.order;
  return o.type === 'dig' && o.townId === t.id && o.layer === tn.layer && o.slot === tn.slot && !atPeace(world, t.owner, tn.owner) && !t.wagons && t.layers[tn.layer]?.buried[tn.slot]?.broken === false;
}

function breakGround(world: World, ctx: SimContext, c: Company): void {
  const o = c.order;
  if (o.type !== 'dig' && o.type !== 'counter-dig') return;
  const to = o.type === 'counter-dig' ? findTunnel(world, o.tunnelId) : undefined, t = findTown(world, o.type === 'dig' ? o.townId : to?.townId ?? -1);
  // What they came for may have gone while they walked.
  const why = o.type === 'dig' ? whyNot(world, c.owner, o.townId, o.layer, o.slot, [c]) : !to || !t || !allied(world, t.owner, c.owner) ? 'There is no tunnel to meet any more' : null;
  if (why || !t) { ctx.events.push({ type: 'rejected', player: c.owner, command: o.type, reason: why ?? 'The town is gone' }); goOn(c); return; }
  if (!canBreakGround(world, c, t)) return;
  const d = dist(c.x, c.z, t.x, t.z), tn: Tunnel = {
    id: newId(world), owner: c.owner, companyId: c.id, townId: t.id, mouthX: c.x, mouthZ: c.z,
    layer: o.type === 'dig' ? o.layer : to!.layer, slot: o.type === 'dig' ? o.slot : to!.slot, progress: 0, counter: o.type === 'counter-dig', spotted: false,
  };
  world.tunnels.push(tn);
  c.state = 'digging'; c.path = []; c.stall = 0;
  if (d > 1) { c.fx = (t.x - c.x) / d; c.fz = (t.z - c.z) / d; }
  ctx.events.push({ type: 'tunnel-started', tunnelId: tn.id, townId: t.id });
}

/** Their work is done or has come to nothing: on to the next order. */
function goOn(c: Company): void {
  c.order = c.queue.shift() ?? { type: 'hold' }; c.path = [];
  if (c.state === 'digging') c.state = 'ready';
}

/** The tunnel falls in. `by` is whoever stopped it, or null when its miners left or were driven off. */
function close(world: World, ctx: SimContext, tn: Tunnel, by: PlayerId | null): void {
  const c = findCompany(world, tn.companyId), to = metBy(world, tn);
  world.tunnels = world.tunnels.filter(o => o !== tn);
  if (c && c.state === 'digging' && (c.order.type === 'dig' ? digsAt(c, tn.townId) && !tn.counter : c.order.type === 'counter-dig' && tn.counter && (!to || by !== null))) goOn(c);
  if (!tn.counter) ctx.events.push({ type: 'tunnel-lost', tunnelId: tn.id, owner: tn.owner, by, townId: tn.townId, spotted: tn.spotted });
}

/** Miners face to face in the dark, only a few abreast. Both blows are worked out before either lands. */
function fightBelow(world: World, ctx: SimContext, tn: Tunnel, counter: Tunnel): void {
  const a = findCompany(world, tn.companyId)!, b = findCompany(world, counter.companyId)!;
  const blow = (c: Company, edge: number): number => Math.min(c.men, T.abreast) * unitOf(c).melee * T.fierce * edge * (1 + c.rank * BATTLE.rankPower) * boost(world, c.owner, 'power') / TICKS_PER_SECOND;
  const onA = blow(b, T.edge), onB = blow(a, 1);
  const take = (c: Company, from: Company, damage: number): void => {
    const fell = wound(c, damage);
    if (fell > 0) credit(world, ctx, from, fell);
    // Combat gives nerve back to whoever it does not see fighting, so that goes too.
    c.nerve -= (damage / unitOf(c).health / c.maxMen) * BATTLE.nerve.casualties * (1 - c.rank * BATTLE.nerve.rank) * boost(world, c.owner, 'nerve-loss') + BATTLE.nerve.rest / TICKS_PER_SECOND;
  };
  take(a, b, onA); take(b, a, onB);
  // The tunnel is decided now. Combat sends the broken home in the next tick, and a moment's rest must not change its mind.
  for (const c of [a, b]) if (c.nerve <= 0) c.nerve = Math.min(c.nerve, -1);
  if (a.nerve <= 0 || a.men <= 0) { close(world, ctx, counter, b.owner); close(world, ctx, tn, b.owner); }
  else if (b.nerve <= 0 || b.men <= 0) { close(world, ctx, counter, a.owner); ctx.events.push({ type: 'counter-lost', tunnelId: tn.id, owner: b.owner, townId: tn.townId }); }
}

/** They are in: the gift is lost, and the ground gives way under the houses and the wall above. */
function breakIn(world: World, ctx: SimContext, tn: Tunnel): void {
  const t = findTown(world, tn.townId)!, c = findCompany(world, tn.companyId)!, k = counterTo(world, tn), s = sectionFacing(t, tn.mouthX, tn.mouthZ);
  breakGift(world, ctx, t, tn.layer, tn.slot, tn.owner);
  if (t.walls[s] > 0) {
    t.walls[s] = Math.max(0, t.walls[s] - AGES[t.age].wall * T.wall * boost(world, t.owner, 'wall-damage'));
    ctx.events.push({ type: 'wall-hit', townId: t.id, section: s, health: t.walls[s] });
    if (t.walls[s] <= 0) { t.repairs = 0; ctx.events.push({ type: 'breach', townId: t.id, section: s }); }
  }
  world.tunnels = world.tunnels.filter(o => o !== tn && o !== k);
  goOn(c);
  const d = k && findCompany(world, k.companyId);
  if (d) goOn(d);
}
