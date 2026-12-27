/** Where the picked companies are going, one step after another. The signs on the land and their numbers both come from here. */
import { dist } from '../sim/core/dmath.ts';
import { findTown } from '../sim/geometry.ts';
import { nearestTown } from '../sim/town.ts';
import { canSee, knowsTown } from '../sim/view.ts';
import type { Order } from '../sim/types.ts';
import { picked } from './actions.ts';
import type { Game, Spot } from './panel.ts';

export interface Stop extends Spot { step: number; what: 'march' | 'attack' | 'guard' | 'dig' | 'home'; fx: number; fz: number; /** The stop before it. */ from: Spot | null }
const MOST = 24;

/** The stops of every picked company. Those that go together share theirs. */
export function stops(game: Game): Stop[] {
  const out: Stop[] = [];
  for (const c of picked(game)) {
    let from: Spot | null = null;
    [c.order, ...c.queue].forEach((o, step) => {
      const to = placeOf(game, o, c.homeId, from ?? c);
      if (!to) return;
      const had = out.find(s => s.step === step && dist(s.x, s.z, to.x, to.z) < 30);
      if (!had && out.length < MOST) out.push({ x: to.x, z: to.z, step, what: o.type === 'attack' ? 'attack' : o.type === 'guard' ? 'guard' : o.type === 'home' ? 'home' : o.type === 'dig' ? 'dig' : 'march', fx: o.type === 'move' ? o.fx : 0, fz: o.type === 'move' ? o.fz : 0, from });
      from = had ?? to;
    });
  }
  return out;
}

function placeOf({ world, me }: Game, o: Order, homeId: number, at: Spot): Spot | null {
  if (o.type === 'move') return o.march ?? o;
  if (o.type === 'home') { const t = findTown(world, homeId); return t?.owner === me ? t : nearestTown(world, me, at.x, at.z) ?? null; }
  if (o.type === 'dig') return world.towns.find(t => t.id === o.townId) ?? null;
  if (o.type !== 'attack' && o.type !== 'guard') return null;
  // An enemy who has slipped out of sight is not given away.
  return world.companies.find(t => t.id === o.targetId && canSee(world, me, t)) ?? world.towns.find(t => t.id === o.targetId && knowsTown(world, me, t)) ?? world.carts.find(k => k.id === o.targetId && canSee(world, me, k)) ?? null;
}
