/** Smoke on the land: families who will join, and goods that someone left behind. Whoever gets there first has it. */
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { walks } from '../data/units.ts';
import { allied, seconds } from '../geometry.ts';
import { nearestTown } from '../town.ts';
import type { Find, World } from '../types.ts';
import type { System } from './system.ts';

const F = BALANCE.finds;
export const CLAIM_TICKS = seconds(F.seconds);

/** Who could have it now: null for nobody, or when rivals stand there together. */
function claimant(world: World, f: Find): number | null {
  // A town that stands beside it takes it in, whoever else is about.
  const town = nearestOf(world.towns.filter(t => !t.free && t.captor === null), f, F.town);
  if (town) return town.owner;
  const there = world.companies.filter(c => walks(c) && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, f.x, f.z) < F.reach).map(c => c.owner);
  if (!there.length || there.some(o => !allied(world, o, there[0]))) return null;
  // Among allies, whoever began goes on.
  return f.claim && there.includes(f.claim.by) ? f.claim.by : there[0];
}
function nearestOf<T extends { x: number; z: number }>(list: readonly T[], at: { x: number; z: number }, reach: number): T | null {
  let best: T | null = null, bd = reach;
  for (const t of list) { const d = dist(t.x, t.z, at.x, at.z); if (d < bd) { bd = d; best = t; } }
  return best;
}

export const finds: System = {
  name: 'finds',
  run(world, ctx) {
    const list = world.map.finds;
    if (!list?.length) return;
    let gone = false;
    for (const f of list) {
      const by = claimant(world, f);
      if (by === null) { f.claim = null; continue; }
      if (f.claim?.by !== by) f.claim = { by, ticks: 0 };
      if (++f.claim.ticks < CLAIM_TICKS) continue;
      if (f.kind === 'family') {
        const home = nearestTown(world, by, f.x, f.z);
        if (!home) continue;
        home.people += f.amount;
      } else world.players[by].goods[f.kind] += f.amount;
      ctx.events.push({ type: 'found', findId: f.id, by, kind: f.kind, amount: f.amount, x: f.x, z: f.z });
      f.amount = 0; gone = true;
    }
    if (gone) world.map.finds = list.filter(f => f.amount > 0);
  },
};
