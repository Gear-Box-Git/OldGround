/** What a nation's people, ideas, landmarks and rare goods do to its numbers. */
import { IDEAS } from './data/ideas.ts';
import { LANDMARKS } from './data/landmarks.ts';
import { PEOPLES } from './data/peoples.ts';
import { RARES_DATA } from './data/rares.ts';
import type { Effects, Stat } from './data/effects.ts';
import type { PlayerId, World } from './types.ts';

/**
 * What to multiply a number by for one player: 1 when nothing changes it. It is
 * worked out afresh each time, so there is nothing to keep up to date. It costs a
 * walk through a few dozen entries: in a loop over companies, ask once per player.
 */
export function boost(world: World, player: PlayerId, stat: Stat): number {
  const p = world.players[player];
  let by = (world.config.peoples ? PEOPLES[p.people].effects[stat] : undefined) ?? 1;
  for (const i of p.ideas) by *= IDEAS[i].effects[stat] ?? 1;
  for (const r of p.rares) by *= RARES_DATA[r].effects[stat] ?? 1;
  for (const l of world.landmarks) if (l.progress >= 1) {
    const { effects, others } = LANDMARKS[l.kind], now: Effects | undefined = l.owner === player ? effects : others;
    by *= now?.[stat] ?? 1;
  }
  return by;
}

/** The same stat for every player, by player id. */
export const boosts = (world: World, stat: Stat): number[] => world.players.map(p => boost(world, p.id, stat));
