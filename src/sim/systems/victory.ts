/** Who is out, and who has won. */
import { dist } from '../core/dmath.ts';
import { BALANCE } from '../data/balance.ts';
import { seconds } from '../geometry.ts';
import type { Town, Victory, World } from '../types.ts';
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
    for (const p of world.players) if (p.alive && !world.towns.some(t => t.owner === p.id)) knockOut(world, ctx, p.id);
    const teams = new Set(world.players.filter(p => p.alive).map(p => p.team));
    if (teams.size === 0) win(world, ctx, 'last-standing', null);
    else if (teams.size === 1 && new Set(world.players.map(p => p.team)).size > 1) win(world, ctx, 'conquest', [...teams][0]);
    const clock = conquestClock(world);
    if (!world.outcome && clock && clock.ticksLeft <= 0) win(world, ctx, 'conquest', clock.team);
    // Deep roots and Long view arrive in stage 2 (docs/PLAN.md).
  },
};

/** The town a player began with. It stays the seat of the nation whoever holds it. */
export const seatOf = (world: World, player: number): Town | undefined => {
  const s = world.map.starts[player];
  return world.towns.find(t => dist(t.x, t.z, s.x, s.z) < 1);
};

/**
 * Conquest: one team holds the seat of every rival still in the match. The clock
 * runs from the last one taken, and stops when a seat is won back. Null when no
 * team holds them all.
 */
export function conquestClock(world: World): { team: number; ticksLeft: number } | null {
  let team = -1, last = 0;
  for (const p of world.players) {
    if (!p.alive) continue;
    const seat = seatOf(world, p.id);
    if (!seat || seat.owner === p.id) continue;
    const by = world.players[seat.owner].team;
    if (by === p.team) continue;
    if (team >= 0 && by !== team) return null;
    team = by;
    // A town resists from the moment it is taken, which tells us when that was.
    last = Math.max(last, seat.resistsUntil - seconds(BALANCE.town.resists));
  }
  if (team < 0) return null;
  for (const p of world.players) {
    if (!p.alive || p.team === team) continue;
    const seat = seatOf(world, p.id);
    if (!seat || world.players[seat.owner].team !== team) return null;
  }
  return { team, ticksLeft: Math.max(0, last + seconds(BALANCE.victory.conquestSeconds) - world.tick) };
}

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
