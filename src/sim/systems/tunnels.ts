/** Miners, tunnels, counter-tunnels and broken gifts. Stage 2: digging has no rules yet, so its commands answer "not in this version". */
import { dist } from '../core/dmath.ts';
import { TUNNELS as T } from '../data/tunnels.ts';
import { PLOTS, plotPosition } from '../geometry.ts';
import type { PlayerId, Town, World } from '../types.ts';
import type { SimContext, System } from './system.ts';

/** Why nobody can dig for what a town has buried, or null. A town on wagons carries its past with it, so there is nothing under it. */
export function nothingToDig(t: Town): string | null {
  if (t.wagons) return 'Its past travels in wagons. There is nothing to dig for';
  if (!t.layers.some(l => l.buried.length)) return 'Nothing is buried there yet';
  return t.layers.some(l => l.buried.some(b => !b.broken)) ? null : 'Every gift there is lost already';
}

/** Rooms lie side by side along the front of the mound, as the cutaway shows them. */
const ROOMS = { ahead: 22.2, apart: 14.2 } as const;

/** Plots of the buildings that stand right above a buried room. */
export function plotsAbove(t: Town, layer: number, slot: number): number[] {
  const many = Math.max(3, t.layers[layer].buried.length), x = t.x + (slot - (many - 1) / 2) * ROOMS.apart * (3 / many), z = t.z + ROOMS.ahead, out: { i: number; d: number }[] = [];
  // Only what stands on the mound. Rafts float beside it.
  for (let i = 0; i < PLOTS; i++) if (t.plots[i]) { const p = plotPosition(t, i), d = dist(p.x, p.z, x, z); if (d < T.reach) out.push({ i, d }); }
  return out.sort((a, b) => a.d - b.d || a.i - b.i).slice(0, T.above).map(p => p.i);
}

/**
 * A buried building is broken open: its gift is lost, whoever was reading it comes
 * up, and the houses above it crack and stand empty until they are mended. Miners
 * and heavy guns do the same harm. Nothing happens to a town on wagons, or where
 * the gift is lost already.
 */
export function breakGift(_world: World, ctx: SimContext, t: Town, layer: number, slot: number, by: PlayerId): void {
  const b = t.layers[layer]?.buried[slot];
  if (!b || b.broken || t.wagons) return;
  b.broken = true;
  t.studies = t.studies.filter(s => s.layer !== layer || s.slot !== slot);
  for (const i of plotsAbove(t, layer, slot)) { const p = t.plots[i]!; p.progress = Math.max(0, p.progress - T.cracked); }
  ctx.events.push({ type: 'gift-lost', townId: t.id, layer, slot, by });
}

export const tunnels: System = { name: 'tunnels' };
