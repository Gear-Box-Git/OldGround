/**
 * Pacts, and rivals who are close to winning. A computer weighs a pact by what every
 * player can see too, and says which of these reasons decided it. It remembers
 * nothing: the pacts and refusals it needs to know of are part of the world.
 */
import { hash2 } from '../sim/core/rng.ts';
import { dist } from '../sim/core/dmath.ts';
import { PACTS, type PactReason } from '../sim/data/pacts.ts';
import { atPeace, pactOf, seconds } from '../sim/geometry.ts';
import { hasMet, isEarly, PACT_KINDS, tradeLost, type PactKind } from '../sim/systems/pacts.ts';
import { clocksOf, keysOf } from '../sim/systems/victory.ts';
import type { Clock, Player, PlayerId, Town, Why, World } from '../sim/types.ts';
import { knownTowns } from '../sim/view.ts';
import { near, powerOf, type Mind } from './mind.ts';

interface Opinion { yes: boolean; why: Why }
const say = (yes: boolean, reason: PactReason, third: PlayerId | null = null): Opinion => ({ yes, why: { reason, third } });

/** A side is this many times as strong as we are before it frightens us, and before we end a pact over it. */
const STRONG = 1.35, TOO_STRONG = 1.6;
/** The Wolf turns on a friend once it is this many times as strong. */
const PREY = 1.2;

/** What a nation is worth: its towns that we know, their ages and what lies below them. One never seen has at least a town, and one just taken may be a ruin in a moment. */
function weigh(m: Mind, player: PlayerId): number {
  let sum = 0;
  for (const t of knownTowns(m.world, player === m.player ? player : m.player)) if (t.owner === player && !t.free && t.captor === null) sum += 1 + t.age * 0.6 + t.layers.length * 0.3;
  return Math.max(1.6, sum);
}
const sideOf = (m: Mind, team: number): number => m.world.players.filter(p => p.alive && p.team === team).reduce((n, p) => n + weigh(m, p.id), 0);

/** Whether there will still be a war after this one. */
export const severalLeft = (m: Mind): boolean => new Set(m.world.players.filter(p => p.alive).map(p => p.team)).size > 2;

/**
 * Whether the match gives a beaten nation the time to come back. A short match between two sides doesn't: whoever waits
 * behind the walls there only waits for the end, so it is better fought out in the field. What helps in long matches, such as
 * a Turning with raiders about or fewer riders, made the short ones slower: 57% of 120 ended in 15 to 25 minutes, not 75%.
 */
export const isLong = (m: Mind): boolean => m.level.tidy && (m.world.config.maxAge > 2 || severalLeft(m));

export function runRivals(m: Mind): void {
  const { world, player } = m, me = world.players[player], rivals = world.players.filter(p => p.alive && p.team !== me.team);
  if (!rivals.length || !m.capital) return;
  for (const o of world.offers.filter(o => o.to === player && !o.refused)) {
    const { yes, why } = opinion(m, rivals, world.players[o.from], o.kind);
    // Whoever was quicker to sign may have changed what the next answer should be, so one at a time.
    if (m.say({ type: 'answer-pact', from: o.from, kind: o.kind, accept: yes, why })) return;
  }
  for (const p of rivals) {
    const pact = pactOf(world, player, p.id);
    if (!pact || pact.ending) continue;
    const { yes, why } = opinion(m, rivals, p, null);
    // A word is kept for as long as it was given, unless the other side is about to win.
    if (!yes && (why.reason === 'winning' || !isEarly(world, pact)) && m.say({ type: 'break-pact', to: p.id, why })) return;
  }
  ask(m, rivals);
}

/** With how many others a nation is at peace. Everyone is told of every pact. */
const peaces = (world: World, player: PlayerId): number => world.players.filter(p => p.alive && p.id !== player && p.team !== world.players[player].team && atPeace(world, player, p.id)).length;
/** A pact with half of the others and war with the rest. With more, a match of four stood still for an hour. */
const friendsWanted = (rivals: readonly Player[]): number => Math.floor(rivals.length / 2);

/** What we think of a pact with somebody. `kind` is what is on the table, or null for the pact that we have already. */
function opinion(m: Mind, rivals: readonly Player[], p: Player, kind: PactKind | null): Opinion {
  const { world, player } = m, keep = kind === null, clocks = clocksOf(world), pact = pactOf(world, player, p.id), amber = p.rares.includes('amber');
  const mine = sideOf(m, world.players[player].team), theirs = sideOf(m, p.team);
  // This comes first: a friend who counts down to victory is left at once, also when only two sides are left.
  if (clocks.some(c => c.team === p.team)) return say(false, 'winning');
  if (new Set(rivals.map(r => r.team)).size < 2) return say(false, 'last-two');
  // Somebody has to be left to fight, or the match would never end. The weakest friend goes first.
  const enemies = rivals.filter(r => !atPeace(world, player, r.id) && r !== p);
  if (!enemies.length && (!keep || !rivals.some(r => r !== p && weigh(m, r.id) < weigh(m, p.id)))) return say(false, 'last-foe');
  const race = clocks.find(c => c.team !== world.players[player].team), leader = enemies.map(r => ({ r, by: sideOf(m, r.team) })).sort((a, b) => b.by - a.by || a.r.id - b.r.id)[0];
  if (race) return say(true, 'clock', world.players.find(q => q.alive && q.team === race.team)?.id ?? null);
  // Peace with the neighbour and war with someone across the map is no war at all: an army gets there hungry, in twos and threes.
  // A pact that is running out counts as over, or two neighbours would get notice at once.
  if (!amber && inReach(m, p) && !rivals.some(r => r !== p && (enemies.includes(r) || pactOf(world, player, r.id)?.ending) && inReach(m, r))) return say(false, 'near');
  if (!keep && world.pacts.some(k => k.brokenBy === p.id && (k.a === player || k.b === player))) return amber ? say(true, 'amber') : say(false, 'broke');
  if (!keep && !pact && !amber && peaces(world, player) >= friendsWanted(rivals)) return say(false, 'enough');
  const danger = leader && leader.by > mine * STRONG && leader.by > theirs * 0.9 ? leader.r.id : null;
  if (!keep && kind === 'trade') {
    const foes = m.foes.filter(c => c.owner === p.id), here = m.mine.some(t => powerOf(near(foes, t, 150)) > Math.max(1, powerOf(near(m.army, t, 150))));
    if (here && theirs <= mine * TOO_STRONG) return say(true, 'war');
    if (m.army.some(c => c.order.type === 'attack' && world.towns.some(t => c.order.type === 'attack' && t.id === c.order.targetId && t.owner === p.id)) && !amber) return say(false, 'spoils');
  }
  if (theirs > mine * (keep ? TOO_STRONG : STRONG) && danger === null) return amber ? say(true, 'amber') : say(false, 'strong');
  if (m.who.faithless && !amber && danger === null && mine > theirs * PREY && isNearest(m, rivals, p)) return say(false, 'prey');
  if (keep) return say(true, 'trust');
  const held = pact ? world.tick - pact.since : 0;
  if (kind === 'trade') return danger !== null ? say(true, 'danger', danger) : m.who.trades ? say(true, 'goods') : amber ? say(true, 'amber') : say(false, 'calm');
  if (danger !== null && held > seconds(kind === 'sight' ? 60 : 120)) return say(true, 'danger', danger);
  if (held < seconds(PACTS.promise) * (kind === 'sight' ? 0.6 : 1)) return say(false, 'early');
  if (kind === 'sight') return say(true, 'trust');
  return amber ? say(true, 'amber') : say(false, 'calm');
}

/** Metres between two towns that an army can march and still fight at the end. */
const MARCH = 300;
/** Whether a war with somebody could be fought. Of someone never found nobody can tell, so they might be near. */
function inReach(m: Mind, p: Player): boolean {
  const theirs = knownTowns(m.world, m.player).filter(t => t.owner === p.id && !t.free);
  return !theirs.length || theirs.some(t => m.mine.some(o => dist(t.x, t.z, o.x, o.z) < MARCH));
}

function isNearest(m: Mind, rivals: readonly Player[], p: Player): boolean {
  const far = (q: Player): number => Math.min(...m.marks.concat(knownTowns(m.world, m.player)).filter(t => t.owner === q.id).map(t => dist(t.x, t.z, m.capital!.x, m.capital!.z)), 1e6);
  return rivals.every(q => q === p || far(p) <= far(q));
}

/** Asks somebody for the next step, seldom enough that nobody feels pestered. */
function ask(m: Mind, rivals: readonly Player[]): void {
  const { world, player } = m, race = world.clocks.some(c => c.team !== world.players[player].team);
  if (world.offers.some(o => o.from === player && !o.refused)) return;
  if (!race && world.tick < seconds(240)) return;
  const spell = Math.floor(world.tick / seconds(PACTS.promise));
  for (const p of [...rivals].sort((a, b) => hash2(spell, player, a.id) - hash2(spell, player, b.id))) {
    if (!hasMet(world, player, p.id) || (!race && hash2(world.config.seed + spell, player * 8 + p.id, 5) > m.who.talks)) continue;
    const pact = pactOf(world, player, p.id), next = PACT_KINDS[(pact ? PACT_KINDS.indexOf(pact.kind) : tradeLost(world, player, p.id) ? 0 : -1) + 1];
    if (!next) continue;
    // Somebody who has friends enough would only say no.
    if (!race && !pact && peaces(world, p.id) >= friendsWanted(rivals)) continue;
    const { yes, why } = opinion(m, rivals, p, next);
    // Beginners are asked only for what helps them against somebody else.
    if (!yes || (m.level.every > 4 && why.reason !== 'clock' && why.reason !== 'war')) continue;
    if (m.say({ type: 'offer-pact', to: p.id, kind: next, why })) return;
  }
}

// ---------------------------------------------------------------- answering a countdown

export interface Race { clock: Clock & { ticksLeft: number }; /** The towns it stands on. */ keys: Town[]; /** Nations that have to stop it, this one too. */ hunters: number }
/** The countdown that ends first among those against us, or null. */
export function raceAgainst(m: Mind): Race | null {
  const team = m.world.players[m.player].team, clock = clocksOf(m.world).filter(c => c.team !== team).sort((a, b) => a.ticksLeft - b.ticksLeft)[0];
  return clock ? { clock, hunters: m.world.players.filter(p => p.alive && p.team !== clock.team).length, keys: keysOf(m.world, clock).filter(t => !atPeace(m.world, m.player, t.owner)) } : null;
}
/** Towns of our own that we only have to hold to win, or null when no clock runs for us. Conquest has rules of its own in army.ts. */
export function toHold(m: Mind): Town[] | null {
  const team = m.world.players[m.player].team, clock = clocksOf(m.world).filter(c => c.team === team && c.how !== 'conquest')[0];
  return clock ? keysOf(m.world, clock).filter(t => t.owner === m.player && !t.free) : null;
}
