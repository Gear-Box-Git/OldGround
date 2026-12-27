/** Smoke on the land: families who will join, and goods that someone left behind. Whoever gets there first has it. */
import { BALANCE } from '../data/balance.ts';
import { dist } from '../core/dmath.ts';
import { allied, seconds } from '../geometry.ts';
import { nearestTown } from '../town.ts';
import type { Find, World } from '../types.ts';
import type { System } from './system.ts';

const F = BALANCE.finds;
export const CLAIM_TICKS = seconds(F.seconds);

/** Who could have it now: null for nobody, or when rivals stand there together. */
function claimant(world: World, f: Find): number | null {
  let by: number | null = null;
  const stands = (owner: number): boolean => { if (by === null) by = owner; return allied(world, by, owner); };
  for (const c of world.companies) if (c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, f.x, f.z) < F.reach && !stands(c.owner)) return null;
  // A town founded on the spot takes it in.
  for (const t of world.towns) if (!t.free && t.captor === null && dist(t.x, t.z, f.x, f.z) < F.town && !stands(t.owner)) return null;
  return by;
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
