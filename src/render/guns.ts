/** Which siege companies are shelling a town. The picture and the sound both ask, because a hit on a wall does not say whose it was. */
import { dist } from '../sim/core/dmath.ts';
import { unitOf } from '../sim/data/units.ts';
import { TOWN_RADIUS } from '../sim/geometry.ts';
import type { Company, World } from '../sim/index.ts';

/** Companies with guns, not rams, that stand within range of this town and have orders to take it. */
export function gunsAt(world: World, townId: number): Company[] {
  const t = world.towns.find(t => t.id === townId);
  return t ? world.companies.filter(c => {
    if (c.kind !== 'siege' || c.gear < 3 || c.order.type !== 'attack' || c.order.targetId !== townId || c.state === 'broken' || c.state === 'mustering' || c.state === 'fighting') return false;
    const d = dist(c.x, c.z, t.x, t.z);
    return d < TOWN_RADIUS + 11 || (c.state !== 'marching' && d < TOWN_RADIUS + unitOf(c).reach);
  }) : [];
}
