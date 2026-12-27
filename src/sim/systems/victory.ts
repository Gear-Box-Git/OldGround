/** Who is out, and who has won. */
import { dist } from '../core/dmath.ts';
import { BALANCE } from '../data/balance.ts';
import { seconds } from '../geometry.ts';
import type { Clock, Town, Victory, World } from '../types.ts';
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
    else if (teams.size === 1 && new Set(world.players.map(p => p.team)).size > 1) win(world, ctx, 'conquest', [...teams][0]);
    runClocks(world, ctx);
    const done = world.outcome ? undefined : clocksOf(world).find(c => c.ticksLeft === 0);
    if (done) win(world, ctx, done.how, done.team);
  },
};

/** The town a player began with. It stays the seat of the nation whoever holds it. */
export const seatOf = (world: World, player: number): Town | undefined => {
  const s = world.map.starts[player];
  return world.towns.find(t => dist(t.x, t.z, s.x, s.z) < 1);
};

/**
 * The team that holds the seat of every rival still in the match, or -1. A seat
 * that was stripped to a ruin stands in nobody's way. When two teams hold each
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

/** Teams that would win each way if nobody stopped them. A clock runs for as long as its team is named here. */
const CLOSE: Record<Clock['how'], (world: World) => number[]> = {
  conquest: world => { const team = conqueror(world); return team < 0 ? [] : [team]; },
  // Stage 2, area L3: a capital of the Signal Age with all eighteen gifts whole, and a team whose towns see 60% of the map.
  'deep-roots': () => [],
  'long-view': () => [],
};
const LASTS: Record<Clock['how'], number> = { conquest: BALANCE.victory.conquestSeconds, 'deep-roots': BALANCE.victory.deepRootsSeconds, 'long-view': BALANCE.victory.longViewSeconds };

function runClocks(world: World, ctx: SimContext): void {
  const had = world.clocks;
  world.clocks = (Object.keys(CLOSE) as Clock['how'][]).flatMap(how => CLOSE[how](world).map(team => had.find(c => c.how === how && c.team === team) ?? { how, team, since: world.tick }));
  for (const c of had) if (!world.clocks.includes(c)) ctx.events.push({ type: 'victory-clock', how: c.how, team: c.team, running: false });
  for (const c of world.clocks) if (!had.includes(c)) ctx.events.push({ type: 'victory-clock', how: c.how, team: c.team, running: true });
}

/** Every victory countdown, for the screen and for computer opponents. */
export const clocksOf = (world: World): (Clock & { ticksLeft: number })[] => world.clocks.map(c => ({ ...c, ticksLeft: Math.max(0, c.since + seconds(LASTS[c.how]) - world.tick) }));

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
