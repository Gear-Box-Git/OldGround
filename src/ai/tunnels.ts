/**
 * Below ground: miners dig where the army draws up, and answer whoever digs under
 * home. They are kept out of the army's hands, for in a line of battle they only die.
 * What a company is doing can be read from its order, so nothing is remembered.
 */
import { BALANCE } from '../sim/data/balance.ts';
import { unitAt, unitOf } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { allied, atPeace, findTown } from '../sim/geometry.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { nothingToDig } from '../sim/systems/tunnels.ts';
import { countBuildings } from '../sim/town.ts';
import { counterTo, knowsTunnel, mouthRing, secondsToRoom } from '../sim/tunnel.ts';
import { GOODS, type Company, type GiftKind, type Town, type Tunnel } from '../sim/types.ts';
import { near, nearest, powerOf, type Mind } from './mind.ts';

/** How much it hurts a town to lose each gift. */
const HURTS: Record<GiftKind, number> = { barracks: 3, granary: 2.6, shrine: 2.2, kiln: 2, well: 1.8, market: 1.5 };
/** Friends an army must have at a town, or on the way there, before miners follow it. A full company of spears counts 1. */
const COVER = 1.5;
/** Companies a nation has before it calls up miners of its own accord. */
const ARMY = 6;

export function runTunnels(m: Mind): void {
  if (!m.level.digs || !m.mine.length) return;
  const all = m.army.filter(c => c.kind === 'miners');
  m.army = m.army.filter(c => c.kind !== 'miners');
  const free = answer(m, all.filter(c => c.state !== 'fighting' && c.order.type !== 'counter-dig' && c.order.type !== 'dig'));
  dig(m, [...all.filter(c => c.order.type === 'dig'), ...free]);
}

/** Sends the nearest miners to meet each tunnel under a town of ours or of a friend, or calls some up. Returns whoever is left. */
function answer(m: Mind, miners: Company[]): Company[] {
  const { world, player } = m;
  const threats = world.tunnels.filter(tn => { const t = findTown(world, tn.townId); return !tn.counter && t && allied(world, t.owner, player) && !allied(world, tn.owner, player) && knowsTunnel(world, player, tn) && !met(m, tn); })
    .sort((a, b) => secondsToRoom(world, a) - secondsToRoom(world, b));
  let coming = world.companies.filter(c => c.owner === player && c.kind === 'miners' && c.state === 'mustering').length;
  for (const tn of threats) {
    const t = findTown(world, tn.townId)!, left = secondsToRoom(world, tn), takes = (c: Company): number => Math.max(0, dist(c.x, c.z, t.x, t.z) - mouthRing(t)) / unitOf(c).speed;
    const c = [...miners].sort((a, b) => takes(a) - takes(b))[0];
    if (c && takes(c) * 1.2 < left - 3 && m.say({ type: 'counter-dig', companyIds: [c.id], tunnelId: tn.id })) { miners = miners.filter(o => o !== c); continue; }
    // Those being called up go as soon as they are ready.
    if (coming > 0) { coming--; continue; }
    // The town itself may have no workshop, but a neighbour's miners can still be in time.
    const from = [...m.mine].sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z)).find(o => countBuildings(o, 'workshop') > 0 && BALANCE.muster.seconds + 4 + (Math.max(0, dist(o.x, o.z, t.x, t.z) - mouthRing(t)) / unitAt('miners', o.age).speed) * 1.2 < left && m.can({ type: 'muster', townId: o.id, kind: 'miners', standing: false }));
    if (from) callUp(m, from);
  }
  // Miners at the gate mean digging. Soldiers called up in haste would leave nobody to answer it.
  const at = !threats.length && !miners.length && !world.companies.some(c => c.owner === player && c.kind === 'miners' && c.state !== 'broken')
    ? m.mine.find(t => countBuildings(t, 'workshop') > 0 && m.foes.some(f => f.kind === 'miners' && dist(f.x, f.z, t.x, t.z) < 110)) : undefined;
  if (at) callUp(m, at);
  return miners;
}
/** Whether somebody on our side is on the way to meet a tunnel, or there already. */
const met = (m: Mind, tn: Tunnel): boolean => counterTo(m.world, tn) !== undefined || m.world.companies.some(c => c.order.type === 'counter-dig' && c.order.tunnelId === tn.id && c.state !== 'broken' && allied(m.world, c.owner, m.player));

function callUp(m: Mind, t: Town): void {
  const { world, player } = m, cost = musterCost(world, player, 'miners', t.age);
  if (m.say({ type: 'muster', townId: t.id, kind: 'miners', standing: false })) for (const g of GOODS) m.spent[g] = (m.spent[g] ?? 0) + (cost[g] ?? 0);
}

/** Digs wherever the army is, and keeps one company of miners ready for that. */
function dig(m: Mind, miners: readonly Company[]): void {
  const { world, player } = m, home = m.capital ?? m.mine[0];
  const places = m.marks.filter(t => !atPeace(world, t.owner, player) && nothingToDig(t) === null && powerOf(m.army.filter(c => follows(c, t))) >= COVER);
  for (const c of miners) {
    const o = c.order, at = o.type === 'dig' ? findTown(world, o.townId) : undefined;
    if (at) {
      // Better to come back with the miners than to lose them in a hole.
      const danger = powerOf(near(m.foes, c, 45));
      if (danger > 0.5 && danger > powerOf(near(m.army, c, 90)) * 1.5) m.say({ type: 'guard', companyIds: [c.id], targetId: home.id, queue: false });
      continue;
    }
    const target = c.nerve > 60 && c.bread > BALANCE.bread.hungry ? nearest(places.filter(t => !world.companies.some(k => k.owner === player && k.order.type === 'dig' && k.order.townId === t.id && k.state !== 'broken')), c) : undefined;
    if (target && aim(m, target, c)) return;
    if (c.men < c.maxMen * 0.5 && o.type !== 'move' && dist(c.x, c.z, home.x, home.z) < 90) m.say({ type: 'send-home', companyIds: [c.id], queue: false });
    else if (!(o.type === 'guard' && o.targetId === home.id)) m.say({ type: 'guard', companyIds: [c.id], targetId: home.id, queue: false });
  }
  const have = world.companies.some(c => c.owner === player && c.kind === 'miners' && c.state !== 'broken');
  if (have || m.army.length < ARMY || !m.marks.some(t => nothingToDig(t) === null)) return;
  const { goods } = world.players[player], from = m.mine.find(t => t.age >= unitAt('miners', t.age).age && countBuildings(t, 'workshop') > 0 && !t.turning && t.people > 34);
  const cost = from && musterCost(world, player, 'miners', from.age);
  if (from && cost && GOODS.every(g => goods[g] >= (cost[g] ?? 0) * 2)) callUp(m, from);
}
/** Whether a company stands before a town, or is on the way to it. */
const follows = (c: Company, t: Town): boolean => (c.order.type === 'attack' && c.order.targetId === t.id) || dist(c.x, c.z, t.x, t.z) < 160 || (c.order.type === 'move' && dist(c.order.x, c.order.z, t.x, t.z) < 160);

/** The gift that hurts most to lose. Where there are more of a kind, one less matters less. */
function aim(m: Mind, t: Town, c: Company): boolean {
  const rooms = t.layers.flatMap((l, layer) => l.buried.flatMap((b, slot) => (b.broken ? [] : [{ layer, slot, kind: b.kind }])));
  const many = (kind: GiftKind): number => rooms.filter(r => r.kind === kind).length;
  const best = rooms.sort((a, b) => HURTS[b.kind] / many(b.kind) - HURTS[a.kind] / many(a.kind) || a.layer - b.layer || a.slot - b.slot)[0];
  return !!best && m.say({ type: 'dig', companyIds: [c.id], townId: t.id, layer: best.layer, slot: best.slot, queue: false });
}
