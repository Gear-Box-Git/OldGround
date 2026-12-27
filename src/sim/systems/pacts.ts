/** Trade, shared sight and alliances between two players: offers, answers, notice, and the carts that trade sends. */
import { BALANCE } from '../data/balance.ts';
import { PACTS } from '../data/pacts.ts';
import { boost } from '../effects.ts';
import { atPeace, capitalOf, findTown, pactOf, seconds, TICKS_PER_SECOND, TOWN_RADIUS } from '../geometry.ts';
import { findPath } from '../path.ts';
import { GOODS, type Good, type Offer, type Pact, type PlayerId, type Why, type World } from '../types.ts';
import { isCutOff } from './economy.ts';
import { toll } from './roads.ts';
import { every, newId, noGoods, totalGoods, addGoods, type SimContext, type System } from './system.ts';

export type PactKind = Pact['kind'];
/** Each kind includes the ones before it. */
export const PACT_KINDS: readonly PactKind[] = ['trade', 'sight', 'ally'];
const rank = (k: PactKind): number => PACT_KINDS.indexOf(k);
const between = (o: { a: PlayerId; b: PlayerId }, x: PlayerId, y: PlayerId): boolean => (o.a === x && o.b === y) || (o.a === y && o.b === x);

/** One of them once broke a pact early, so no cart ever goes between them again. */
export const tradeLost = (world: World, a: PlayerId, b: PlayerId): boolean => world.pacts.some(p => p.brokenBy !== null && between(p, a, b));
/** The tick until which a pact is promised. */
export const promisedUntil = (p: Pact): number => p.since + seconds(PACTS.promise);
export const isEarly = (world: World, p: Pact): boolean => world.tick < promisedUntil(p);
/** Nobody can talk to a nation whose towns they have never seen. */
export const hasMet = (world: World, player: PlayerId, other: PlayerId): boolean => world.players[player].met?.includes(other) === true || world.towns.some(t => t.owner === other && world.players[player].known.includes(t.id));
const waiting = (world: World, from: PlayerId, to: PlayerId, kind: PactKind): Offer | undefined => world.offers.find(o => o.from === from && o.to === to && o.kind === kind && !o.refused);
const left = (world: World, tick: number): number => Math.ceil((tick - world.tick) / TICKS_PER_SECOND);

function sign(world: World, ctx: SimContext, from: PlayerId, by: PlayerId, kind: PactKind, why: Why | null): void {
  world.pacts = world.pacts.filter(p => p.brokenBy !== null || !between(p, from, by));
  world.pacts.push({ a: from, b: by, kind, since: world.tick, brokenBy: null });
  world.offers = world.offers.filter(o => !between({ a: o.from, b: o.to }, from, by));
  ctx.events.push({ type: 'pact', a: from, b: by, kind, made: true, by, early: false, why });
}

export const pacts: System = {
  name: 'pacts',
  handlers: {
    'offer-pact': {
      check(world, c) {
        const them = world.players[c.to], pact = pactOf(world, c.player, c.to);
        if (!them || c.to === c.player) return 'A pact is made with someone else';
        if (them.role) return `${them.name} has no part in this war`;
        if (!them.alive) return `${them.name} is out of this match`;
        if (them.team === world.players[c.player].team) return 'You are on the same side already';
        if (!hasMet(world, c.player, c.to)) return `Find a town of ${them.name} first`;
        if (pact?.ending) return `Your pact ends in ${left(world, pact.ending.at)} seconds. Wait until then`;
        if (pact && rank(pact.kind) >= rank(c.kind)) return 'Your pact gives you that already';
        if (c.kind === 'trade' && tradeLost(world, c.player, c.to)) return 'A pact between you was broken early, so you never trade again';
        // A no to a small thing is a no to a bigger one.
        const no = world.offers.find(o => o.from === c.player && o.to === c.to && o.refused && rank(o.kind) <= rank(c.kind));
        if (no) return `${them.name} said no. Ask again in ${left(world, no.until)} seconds`;
        return world.offers.some(o => o.from === c.player && o.to === c.to && !o.refused) ? `${them.name} has not answered your last offer yet` : null;
      },
      run(world, c, ctx) {
        // Both want the same thing, so there is nothing left to ask.
        if (waiting(world, c.to, c.player, c.kind)) { sign(world, ctx, c.to, c.player, c.kind, c.why); return; }
        world.offers.push({ from: c.player, to: c.to, kind: c.kind, until: world.tick + seconds(PACTS.answer), why: c.why });
        ctx.events.push({ type: 'pact-offered', from: c.player, to: c.to, kind: c.kind, why: c.why });
      },
    },
    'answer-pact': {
      check(world, c) { return waiting(world, c.from, c.player, c.kind) ? null : 'That offer no longer stands'; },
      run(world, c, ctx) {
        if (c.accept) sign(world, ctx, c.from, c.player, c.kind, c.why);
        else refuse(world, ctx, waiting(world, c.from, c.player, c.kind)!, c.why);
      },
    },
    'break-pact': {
      check(world, c) {
        const pact = world.players[c.to] && pactOf(world, c.player, c.to);
        if (!pact) return 'You have no pact with them';
        return pact.ending ? `It ends in ${left(world, pact.ending.at)} seconds already` : null;
      },
      run(world, c, ctx) {
        const pact = pactOf(world, c.player, c.to)!, early = isEarly(world, pact), at = world.tick + seconds(PACTS.notice);
        pact.ending = { by: c.player, at, early, why: c.why };
        world.offers = world.offers.filter(o => !between({ a: o.from, b: o.to }, c.player, c.to));
        ctx.events.push({ type: 'pact-ending', by: c.player, to: c.to, kind: pact.kind, at, early, why: c.why });
      },
    },
  },

  *run(world, ctx) {
    for (const o of [...world.offers]) if (world.tick >= o.until) {
      if (o.refused) world.offers.splice(world.offers.indexOf(o), 1); else refuse(world, ctx, o, null);
    }
    for (const p of [...world.pacts]) if (p.ending && p.brokenBy === null && world.tick >= p.ending.at) {
      const { by, early, why } = p.ending;
      if (early) { p.brokenBy = by; delete p.ending; } else world.pacts.splice(world.pacts.indexOf(p), 1);
      ctx.events.push({ type: 'pact', a: p.a, b: p.b, kind: p.kind, made: false, by, early, why });
    }
    for (const p of world.pacts) if (p.brokenBy === null && !p.ending && every(world, seconds(PACTS.every), p.since) && !tradeLost(world, p.a, p.b)) { send(world, ctx, p.a, p.b); yield; send(world, ctx, p.b, p.a); yield; }
    arrive(world, ctx);
  },

  onPlayerOut(world, ctx, player) {
    for (const p of world.pacts) if (p.brokenBy === null && (p.a === player || p.b === player)) ctx.events.push({ type: 'pact', a: p.a, b: p.b, kind: p.kind, made: false, by: null, early: false, why: null });
    world.pacts = world.pacts.filter(p => p.a !== player && p.b !== player);
    world.offers = world.offers.filter(o => o.from !== player && o.to !== player);
  },
};

function refuse(world: World, ctx: SimContext, o: Offer, why: Offer['why']): void {
  o.refused = true; o.until = world.tick + seconds(PACTS.again); o.why = why;
  ctx.events.push({ type: 'pact-refused', from: o.from, to: o.to, kind: o.kind, why });
}

/**
 * One cart sets out from capital to capital, with what the other side is shortest of.
 * It stops at the south gate, because a pact of trade opens no gates. Where no
 * cart can go, boats nobody sees bring the goods.
 */
function send(world: World, ctx: SimContext, from: PlayerId, to: PlayerId): void {
  const a = capitalOf(world, from), b = capitalOf(world, to);
  if (!a || !b || isCutOff(a) || isCutOff(b)) return;
  const store = world.players[to].goods, load = noGoods();
  let least: Good = 'grain';
  for (const g of GOODS) if (store[g] < store[least]) least = g;
  load[least] = PACTS.load;
  const line = findPath(world, ctx, a.x, a.z, b.x, b.z + TOWN_RADIUS + 6, from);
  if (!line) { addGoods(store, load); ctx.events.push({ type: 'goods-arrived', townId: b.id, amount: PACTS.load }); return; }
  line.unshift(a.x, a.z);
  world.carts.push({ id: newId(world), owner: from, cargo: 'trade', load, roadId: null, toId: b.id, line, at: 0, health: BALANCE.roads.cartHealth * boost(world, from, 'cart-health'), x: a.x, z: a.z });
}

/** Carts that have come to the end of their way hand over what they carry, if there is still peace at the gate. */
function arrive(world: World, ctx: SimContext): void {
  let gone = false;
  for (const c of world.carts) {
    const n = c.line.length;
    if (c.cargo !== 'trade' || Math.abs(c.x - c.line[n - 2]) + Math.abs(c.z - c.line[n - 1]) > 0.01) continue;
    const t = findTown(world, c.toId);
    c.health = 0; gone = true;
    if (!t || !atPeace(world, c.owner, t.owner) || tradeLost(world, c.owner, t.owner)) continue;
    addGoods(world.players[t.owner].goods, c.load); toll(world, t);
    ctx.events.push({ type: 'goods-arrived', townId: t.id, amount: totalGoods(c.load) });
  }
  if (gone) world.carts = world.carts.filter(c => c.health > 0);
}
