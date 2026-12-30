/** Who is out, and who has won. */
import { dist } from '../core/dmath.ts';
import { BALANCE } from '../data/balance.ts';
import { boost } from '../effects.ts';
import { capitalOf, findTown, seconds } from '../geometry.ts';
import { giftCount } from '../town.ts';
import type { Age, Clock, PlayerId, Ruin, Town, Victory, World } from '../types.ts';
import { ALL, every, type SimContext, type System } from './system.ts';

export const victory: System = {
  name: 'victory',
  handlers: {
    resign: { check: (world, c) => (world.players[c.player].alive ? null : 'You are out already'), run(world, c, ctx) { knockOut(world, ctx, c.player); } },
    'set-controller': { check: () => null, run(world, c) { world.players[c.player].controller = c.controller; } },
  },
  run(world, ctx) {
    if (world.outcome || !every(world, 10)) return;
    // Conquest: with every rival capital held, a nation with no town left is out.
    for (const p of world.players) if (p.alive && !world.towns.some(t => t.owner === p.id && !t.free)) knockOut(world, ctx, p.id);
    const teams = new Set(world.players.filter(p => p.alive).map(p => p.team));
    if (teams.size === 0) win(world, ctx, 'last-standing', null);
    else if (teams.size === 1 && sidesOf(world) > 1) win(world, ctx, 'conquest', [...teams][0]);
    runClocks(world, ctx);
    const done = world.outcome ? undefined : clocksOf(world).find(c => c.ticksLeft === 0);
    if (done) win(world, ctx, done.how, done.team);
  },
};

/** The town a player began with. It stays the seat of the nation whoever holds it, and wherever its wagons take it. */
export const seatOf = (world: World, player: number): Town | undefined => {
  const s = world.map.starts[player];
  return world.towns.find(t => t.seat === player || (t.seat === undefined && dist(t.x, t.z, s.x, s.z) < 1));
};

/** The mound of a capital that was emptied. Its own side may settle it at once, whoever claims the land, and then the capital stands again. */
export const emptySeat = (world: World, player: PlayerId): Ruin | undefined => {
  const s = world.map.starts[player];
  return seatOf(world, player) ? undefined : world.ruins.find(r => dist(r.x, r.z, s.x, s.z) < 1);
};
/** Whether this is the mound of an emptied capital of this side. */
export const ownSeat = (world: World, player: PlayerId, r: Ruin): boolean => world.players.some(p => p.alive && p.team === world.players[player].team && emptySeat(world, p.id) === r);

/**
 * The team that holds the seat of every rival still in the match, or -1. A seat
 * that was stripped to a ruin stands in nobody's way until its people settle it again. When two teams hold each
 * other's seats, neither has won.
 */
function conqueror(world: World): number {
  let found = -1;
  for (const team of new Set(world.players.filter(p => p.alive).map(p => p.team))) {
    const rivals = world.players.filter(p => p.alive && p.team !== team);
    if (!rivals.length || !rivals.every(p => { const seat = seatOf(world, p.id); return !seat || world.players[seat.owner].team === team; })) continue;
    if (found >= 0) return -1;
    found = team;
  }
  return found;
}

/** Gifts that Deep roots asks for: three from each of six Turnings. */
export const ALL_GIFTS = 18;
const LAST_AGE = 6;
/** A capital that Deep roots can be won with: of the last age, with every gift whole. */
const isRooted = (t: Town | undefined): t is Town => t !== undefined && t.age === LAST_AGE && giftCount(t) >= ALL_GIFTS;
/** The share of the map that is a side's own: what its towns and lookouts see, and no rival's town sees better. From 0 to 1. */
export function landShare(world: World, team: number): number {
  const ours = [false, ...world.players.map(p => p.team === team)];
  let n = 0;
  for (let i = 0; i < world.land.length; i++) if (ours[world.land[i]]) n++;
  return n / world.land.length;
}
/**
 * The age that opens the Long view: the Signal Age, or the last one of a match that ends before it.
 * Open from the start, it went to whoever settled the most land before the first army had marched: a newcomer on Seven Ruins
 * had won after nine minutes without a fight. A long war of a Chronicle opens it to everyone.
 */
export function viewOpens(world: World): Age {
  const { chronicle, maxAge } = world.config, V = BALANCE.victory;
  if (chronicle && world.tick >= seconds(V.longViewWar.anyAge * 60)) return 0;
  return maxAge < V.longViewAge ? maxAge : V.longViewAge;
}
/** Sides that began the match. */
function sidesOf(world: World): number { return new Set(world.players.filter(p => !p.role).map(p => p.team)).size; }
const isStory = (world: World): boolean => world.config.chronicle !== undefined;
/** The minute from which the Long view asks for less land with every minute. A war of a Chronicle begins with old borders, so there it does so from the start. */
export const viewFallsFrom = (world: World): number => { const { short, long } = BALANCE.victory.longViewLate.from; return isStory(world) ? 0 : world.config.maxAge > 2 ? long : short; };
/** How fast it falls, and how far. */
export const viewFalls = (world: World): { perMinute: number; least: number } => (isStory(world) ? BALANCE.victory.longViewWar : BALANCE.victory.longViewLate);
function bySides(world: World, shares: readonly number[]): number {
  const share = shares[Math.min(sidesOf(world), shares.length - 1)], { perMinute, least } = viewFalls(world);
  // Between nations that own half the land already nothing may be settled in the first minutes, and no war may go on for ever.
  const more = isStory(world) ? BALANCE.victory.longViewWar.more : 0, minute = Math.floor(world.tick / seconds(60));
  const late = Math.max(0, minute - viewFallsFrom(world)) + (isStory(world) ? Math.max(0, minute - BALANCE.victory.longViewWar.anyAge) : 0);
  return Math.max(Math.min(share, least), share + more - late * perMinute);
}
/** Once less than half the land can be enough because it took so long, it also has to be more than anyone else's. */
const leads = (world: World, team: number, slack: number): boolean => (!isStory(world) && world.tick < seconds(viewFallsFrom(world) * 60)) || teamsLeft(world).every(t => t === team || landShare(world, t) < landShare(world, team) + slack);
/** The share of the map that starts the Long view. It goes by the sides that began, so that nobody's fall moves the goal. It falls with time: see `viewFallsFrom`. */
export const viewShare = (world: World): number => bySides(world, BALANCE.victory.longViewShare);
/** The share that keeps it going once it runs. */
export const viewKeeps = (world: World): number => bySides(world, BALANCE.victory.longViewKeeps);
/** Whether a side has come far enough to win by the Long view. */
export const watches = (world: World, team: number): boolean => world.players.some(p => p.alive && p.team === team && (capitalOf(world, p.id)?.age ?? -1) >= viewOpens(world));
const teamsLeft = (world: World): number[] => [...new Set(world.players.filter(p => p.alive).map(p => p.team))];

type Close = Pick<Clock, 'team' | 'townId'>;
/** Who would win each way if nobody stopped them. A clock runs for as long as it is named here. */
const CLOSE: Record<Clock['how'], (world: World) => Close[]> = {
  conquest: world => { const team = conqueror(world); return team < 0 ? [] : [{ team }]; },
  // Each capital has a clock of its own, because the same eighteen gifts have to last the whole time.
  'deep-roots': world => world.players.filter(p => p.alive).map(p => capitalOf(world, p.id)).filter(isRooted).map(t => ({ team: world.players[t.owner].team, townId: t.id })),
  'long-view': world => teamsLeft(world).filter(team => {
    const runs = world.clocks.some(c => c.how === 'long-view' && c.team === team);
    return watches(world, team) && landShare(world, team) >= (runs ? viewKeeps(world) : viewShare(world)) && leads(world, team, runs ? BALANCE.victory.longViewSlack : 0);
  }).map(team => ({ team })),
};

function runClocks(world: World, ctx: SimContext): void {
  const had = world.clocks;
  // With nobody left to stop it there is nothing to count down.
  world.clocks = teamsLeft(world).length < 2 ? [] : (Object.keys(CLOSE) as Clock['how'][]).flatMap(how => CLOSE[how](world).map(c => had.find(o => o.how === how && o.team === c.team && o.townId === c.townId) ?? { how, ...c, since: world.tick }));
  for (const c of had) if (!world.clocks.includes(c)) ctx.events.push({ type: 'victory-clock', how: c.how, team: c.team, running: false });
  for (const c of world.clocks) {
    if (!had.includes(c)) ctx.events.push({ type: 'victory-clock', how: c.how, team: c.team, running: true });
    // Everyone is told where, or nobody could stop it. A town founded later counts as well.
    for (const t of keysOf(world, c)) for (const p of world.players) if (!p.known.includes(t.id)) p.known.push(t.id);
  }
}

/** How long a clock runs in all, in seconds. */
function lasts(world: World, c: Clock): number {
  const V = BALANCE.victory;
  if (c.how === 'conquest') return V.conquestSeconds;
  if (c.how === 'long-view') return V.longViewSeconds;
  const owner = findTown(world, c.townId ?? -1)?.owner;
  return V.deepRootsSeconds * (owner === undefined ? 1 : boost(world, owner, 'roots-time'));
}
/** Every victory countdown, for the screen and for computer opponents. */
export const clocksOf = (world: World): (Clock & { ticksLeft: number })[] => world.clocks.map(c => ({ ...c, ticksLeft: Math.max(0, c.since + seconds(lasts(world, c)) - world.tick) }));

/** The towns a clock stands on. Take one, or for Deep roots break a gift below it, and the clock stops or comes close to it. */
export function keysOf(world: World, c: Pick<Clock, 'how' | 'team' | 'townId'>): Town[] {
  const theirs = (t: Town | undefined): t is Town => t !== undefined && world.players[t.owner].team === c.team;
  if (c.how === 'deep-roots') return world.towns.filter(t => t.id === c.townId);
  if (c.how === 'long-view') return world.towns.filter(theirs);
  return world.players.filter(p => p.alive && p.team !== c.team).map(p => seatOf(world, p.id)).filter(theirs);
}

/** How far a side has come on each way to win. */
export interface Ways {
  /** Rival capitals held, out of how many. */
  conquest: { have: number; need: number };
  /** Whole gifts under its best capital, and whether that has reached the last age. Null when the match ends before the last age. */
  roots: { have: number; need: number; lastAge: boolean } | null;
  /** Shares of the map. */
  view: { have: number; need: number; /** The age it waits for, or null when it is open to them. */ waits: Age | null };
}
export function waysOf(world: World, team: number): Ways {
  const rivals = world.players.filter(p => p.team !== team && !p.role), held = rivals.filter(p => { const s = seatOf(world, p.id); return !p.alive || !s || world.players[s.owner].team === team; }).length;
  const best = world.players.filter(p => p.team === team).map(p => capitalOf(world, p.id)).filter(t => t !== undefined).sort((a, b) => giftCount(b) - giftCount(a))[0];
  return {
    conquest: { have: held, need: rivals.length },
    roots: world.config.maxAge < LAST_AGE ? null : { have: Math.min(ALL_GIFTS, best ? giftCount(best) : 0), need: ALL_GIFTS, lastAge: best?.age === LAST_AGE },
    view: { have: landShare(world, team), need: viewShare(world), waits: watches(world, team) ? null : viewOpens(world) },
  };
}

/** The conquest countdown, or null when nobody holds every rival's seat. */
export const conquestClock = (world: World): { team: number; ticksLeft: number } | null => clocksOf(world).find(c => c.how === 'conquest') ?? null;

function knockOut(world: World, ctx: SimContext, player: number): void {
  world.players[player].alive = false;
  world.companies = world.companies.filter(c => c.owner !== player);
  world.carts = world.carts.filter(c => c.owner !== player);
  ctx.events.push({ type: 'player-out', player });
  for (const s of ALL) s.onPlayerOut?.(world, ctx, player);
}
export function win(world: World, ctx: SimContext, how: Victory, team: number | null): void {
  world.outcome = { how, team, tick: world.tick };
  ctx.events.push({ type: 'match-over', team });
}
