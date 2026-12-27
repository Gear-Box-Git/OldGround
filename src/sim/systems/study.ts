/**
 * Scholars, buried rooms and the choice between two ideas.
 *
 * Which fork a study opens is never stored. It follows from the ideas a nation has,
 * the choices that wait for it and the studies under way, so nothing can disagree.
 */
import { FORKS, IDEAS, openForks, STUDY, type Fork, type IdeaKind } from '../data/ideas.ts';
import { boost } from '../effects.ts';
import { findTown, seconds } from '../geometry.ts';
import { scholarsOf } from '../town.ts';
import type { BuriedBuilding, GiftKind, PlayerId, Town, World } from '../types.ts';
import type { System } from './system.ts';
import { owned } from './towns.ts';

export const buriedAt = (t: Town, layer: number, slot: number): BuriedBuilding | undefined => t.layers[layer]?.buried[slot];
export const studyAt = (t: Town, layer: number, slot: number) => t.studies.find(s => s.layer === layer && s.slot === slot);

/** Forks of a kind that this nation has not opened yet, the next one first. */
function forksLeft(world: World, player: PlayerId, kind: GiftKind): readonly Fork[] {
  const p = world.players[player], met = (i: IdeaKind): boolean => p.ideas.includes(i) || p.pendingIdeas.some(c => c.options.includes(i));
  return openForks(kind).filter(f => !f.some(met));
}
const underWay = (world: World, player: PlayerId, kind: GiftKind): number =>
  world.towns.reduce((n, t) => n + (t.owner === player ? t.studies.filter(s => buriedAt(t, s.layer, s.slot)?.kind === kind).length : 0), 0);

/** The two ideas that one more study of this kind would lead to, or null when nothing is left to learn from it. */
export const nextFork = (world: World, player: PlayerId, kind: GiftKind): Fork | null => forksLeft(world, player, kind)[underWay(world, player, kind)] ?? null;

/** How long a study takes this nation, in ticks. */
export const studyTicks = (world: World, player: PlayerId): number => Math.max(1, seconds(STUDY.seconds * boost(world, player, 'study-time')));

export const study: System = {
  name: 'study',
  handlers: {
    study: {
      check(world, c) {
        const bad = owned(world, c.townId, c.player);
        if (bad) return bad;
        const t = findTown(world, c.townId)!, b = buriedAt(t, c.layer, c.slot);
        if (!b) return 'Nothing is buried there';
        if (b.broken) return 'Miners broke in. There is nothing left to read';
        if (b.studied) return 'Scholars have read this one';
        if (studyAt(t, c.layer, c.slot)) return 'Scholars are down there already';
        if (t.turning) return 'Wait for the Turning to end';
        if (!nextFork(world, c.player, b.kind)) return 'It has nothing new to teach you';
        const need = scholarsOf(t) + STUDY.scholars + STUDY.least;
        return t.people < need ? `Needs ${need} people at home` : null;
      },
      run(world, c, ctx) {
        findTown(world, c.townId)!.studies.push({ layer: c.layer, slot: c.slot, ticksLeft: studyTicks(world, c.player) });
        ctx.events.push({ type: 'study-started', townId: c.townId, layer: c.layer, slot: c.slot });
      },
    },
    'choose-idea': {
      check: (world, c) => (world.players[c.player].pendingIdeas.some(p => p.townId === c.townId && p.options.includes(c.idea)) ? null : 'That idea is not on offer'),
      run(world, c, ctx) {
        const p = world.players[c.player];
        p.pendingIdeas = p.pendingIdeas.filter(o => !o.options.includes(c.idea));
        p.ideas.push(c.idea);
        ctx.events.push({ type: 'idea-chosen', player: c.player, idea: c.idea });
      },
    },
  },

  run(world, ctx) {
    for (const t of world.towns) {
      if (!t.studies.length) continue;
      // Miners who break in put an end to the reading.
      t.studies = t.studies.filter(s => { const b = buriedAt(t, s.layer, s.slot); return b !== undefined && !b.broken; });
      // Nobody is left to read when hunger or war has emptied the town. The newest study goes first.
      while (scholarsOf(t) > Math.floor(t.people)) t.studies.pop();
      const done = t.studies.filter(s => --s.ticksLeft <= 0);
      if (!done.length) continue;
      t.studies = t.studies.filter(s => s.ticksLeft > 0);
      for (const s of done) {
        const b = buriedAt(t, s.layer, s.slot)!, fork = forksLeft(world, t.owner, b.kind)[0];
        b.studied = true;
        if (!fork) continue;
        world.players[t.owner].pendingIdeas.push({ townId: t.id, options: [fork[0], fork[1]] });
        ctx.events.push({ type: 'study-finished', townId: t.id, player: t.owner });
      }
    }
  },

  // New eyes read old rooms afresh, so a captured town can still teach its captor.
  onCapture(_world, _ctx, town) { for (const l of town.layers) for (const b of l.buried) b.studied = false; },
  onPlayerOut(world, _ctx, player) { world.players[player].pendingIdeas = []; for (const t of world.towns) if (t.owner === player) t.studies = []; },
};

/** The idea that was given up for this one. */
export const otherOf = (idea: IdeaKind): IdeaKind => { for (const forks of Object.values(FORKS)) for (const [a, b] of forks) { if (a === idea) return b; if (b === idea) return a; } throw new Error(`${IDEAS[idea].name} has no fork`); };
