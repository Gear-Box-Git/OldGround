/** Who is out, and who has won. */
import type { Victory, World } from '../types.ts';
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
    // Deep roots and Long view arrive in stage 2 (docs/PLAN.md).
  },
};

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
