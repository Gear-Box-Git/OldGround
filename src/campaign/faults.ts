import { dist } from '../sim/core/dmath.ts';
import { MATCHES, type Chronicle } from './types.ts';

/** What must be true of every map between two matches. */
export function faultsOf(c: Chronicle): string[] {
  const out: string[] = [], places = [...c.towns, ...c.ruins];
  if (new Set(places.map(p => p.name)).size !== places.length) out.push('two places have one name');
  if (new Set(places.map(p => p.id)).size !== places.length) out.push('two places have one number');
  for (const a of places) for (const b of places) if (a.id < b.id && dist(a.x, a.z, b.x, b.z) < 75) out.push(`${a.name} stands on ${b.name}`);
  c.nations.forEach((n, i) => { const own = c.towns.filter(t => t.nation === i), seats = own.filter(t => t.capital).length; if (own.length ? seats !== 1 : seats) out.push(`${n.name} has ${seats} capitals`); if (n.gone && own.length) out.push(`${n.name} is gone and has towns`); });
  if (!c.towns.some(t => t.nation === 0 && t.capital)) out.push('the player has no capital');
  for (const r of c.roads) if (![r.a, r.b].every(id => c.towns.some(t => t.id === id))) out.push('a road leads nowhere');
  if (c.chapters.length < MATCHES && c.marches.length < 2) out.push(`only ${c.marches.length} marches`);
  if (new Set(c.marches.map(m => m.id)).size !== c.marches.length) out.push('two marches are the same');
  if (JSON.stringify(JSON.parse(JSON.stringify(c))) !== JSON.stringify(c)) out.push('it is not plain data');
  return out;
}
