/** The handful sent out at the start: from one smoke to the next, and home to the fields when there is nothing left to find. */
import { dist } from '../sim/core/dmath.ts';
import type { Company, Find } from '../sim/types.ts';
import { knowsFind, visibleCompanies } from '../sim/view.ts';
import { allied } from '../sim/geometry.ts';
import type { Mind } from './mind.ts';

/** Metres of walking that one person, or five goods, are worth. */
const WORTH = 9;

export function runScouts(m: Mind): void {
  const { world, player } = m, finds = world.map.finds, home = m.capital;
  if (!finds || !home) return;
  const mine = world.companies.filter(c => c.owner === player && c.scouts && c.state !== 'broken' && c.order.type !== 'home');
  if (!mine.length) return;
  const others = visibleCompanies(world, player).filter(c => c.owner !== player && c.state !== 'broken' && c.state !== 'mustering');
  /** Someone else will be there first, or is too strong to walk up to. */
  const lost = (c: Company, f: Find): boolean => others.some(o => { const d = dist(o.x, o.z, f.x, f.z); return d < 60 && (allied(world, o.owner, player) || o.men > c.men * 1.3) && (d < 20 || d < dist(c.x, c.z, f.x, f.z)); });
  for (const c of mine) {
    if (c.state === 'fighting') continue;
    const heading = finds.find(f => (c.order.type === 'move' && dist(c.order.x, c.order.z, f.x, f.z) < 4) || (c.order.type === 'hold' && f.claim?.by === player && dist(c.x, c.z, f.x, f.z) < 12));
    if (heading && !lost(c, heading)) continue;
    // What it is counts only once it has been seen. Smoke alone is worth a guess.
    const worth = (f: Find): number => (knowsFind(world, player, f) ? (f.kind === 'family' ? f.amount : f.amount / 10) : 5) * WORTH - dist(c.x, c.z, f.x, f.z);
    const left = finds.filter(f => dist(f.x, f.z, home.x, home.z) < m.level.roams && !lost(c, f)).sort((a, b) => worth(b) - worth(a) || a.id - b.id);
    if (left.some(f => m.say({ type: 'move', companyIds: [c.id], x: f.x, z: f.z, fx: f.x - c.x, fz: f.z - c.z, queue: false }))) continue;
    m.say({ type: 'send-home', companyIds: [c.id], queue: false });
  }
}
