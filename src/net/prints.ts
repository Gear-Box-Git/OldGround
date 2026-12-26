/** Says where two worlds differ, when their hashes do. */
import { hashWorld, type World } from '../sim/index.ts';

/** A hash for each part of the world: one for each thing with an id, one for each player, and one for everything else. */
export function fingerprint(world: World): Record<string, number> {
  const out: Record<string, number> = {};
  // hashWorld walks any plain data, not only whole worlds.
  const hash = (v: unknown): number => hashWorld(v as World);
  for (const [key, value] of Object.entries(world)) {
    const things = Array.isArray(value) && value.length > 0 && typeof value[0] === 'object' && value[0] !== null && 'id' in value[0];
    if (things) {
      out[`${key}.order`] = hash((value as { id: number }[]).map(v => v.id));
      for (const v of value as { id: number }[]) out[`${key} ${v.id}`] = hash(v);
    } else if (key === 'map') for (const [k, v] of Object.entries(value as object)) out[`map.${k}`] = hash(v);
    else out[key] = hash(value);
  }
  return out;
}

/** The parts that differ, the first few by name. */
export function differences(a: Record<string, number>, b: Record<string, number>): string[] {
  const all = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
  return all.length > 12 ? [...all.slice(0, 12), `and ${all.length - 12} more`] : all;
}
