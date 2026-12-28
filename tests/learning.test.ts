import { describe, expect, it } from 'vitest';
import { CHARACTERS, characterOf } from '../src/ai/characters.ts';
import { pickIdea } from '../src/ai/learning.ts';
import { LEVELS } from '../src/ai/levels.ts';
import type { Mind } from '../src/ai/mind.ts';
import { Match, quickMatch } from '../src/app/match.ts';
import { landmark, topOf } from '../src/render/models/landmarks.ts';
import { FORKS, IDEAS, type IdeaKind } from '../src/sim/data/ideas.ts';
import { LANDMARKS, SITE, type LandmarkKind } from '../src/sim/data/landmarks.ts';
import type { SimEvent, World } from '../src/sim/index.ts';

describe('computers that learn', () => {
  it('take both ideas of every fork, and lean towards their character', () => {
    const taken = new Set<IdeaKind>(), leant = { yes: 0, no: 0 };
    for (let seed = 0; seed < 60; seed++) for (const player of [0, 1]) {
      const world = { config: { seed }, players: [{ difficulty: 'hard' }, { difficulty: 'hard' }] } as unknown as World, who = characterOf(world, player), m = { world, player, who } as Mind;
      for (const fork of Object.values(FORKS).flat()) { const i = pickIdea(m, fork); expect(pickIdea(m, fork)).toBe(i); taken.add(i); if (who.leans.includes(fork[0]) !== who.leans.includes(fork[1])) leant[who.leans.includes(i) ? 'yes' : 'no']++; }
    }
    expect([...taken].sort()).toEqual(Object.keys(IDEAS).sort());
    expect(leant.yes / (leant.yes + leant.no)).toBeGreaterThan(0.6); expect(leant.no).toBeGreaterThan(0);
    for (const c of CHARACTERS) for (const f of Object.values(FORKS).flat()) expect(f.every(i => c.leans.includes(i)), `${c.name} leans both ways`).toBe(false);
  });
  it('study what they buried and raise landmarks, and never give an order that is refused', () => {
    const c = quickMatch(3, { scouts: true }); c.players.forEach((p, i) => { p.controller = 'computer'; p.difficulty = i ? 'easy' : 'hard'; });
    const match = new Match(c), seen: SimEvent[] = [];
    while (match.world.tick < 9000) seen.push(...match.tick()!.filter(e => /^(study|idea|landmark|rejected)/.test(e.type)));
    const { players } = match.world;
    expect(players[0].ideas.length).toBeGreaterThan(0); expect(players[0].pendingIdeas).toEqual([]);
    expect(seen.some(e => e.type === 'landmark-finished')).toBe(true);
    expect(seen.filter(e => e.type === 'rejected' && /landmark|study|idea/.test(e.command))).toEqual([]);
    expect(LEVELS.easy.scholars).toBeLessThan(LEVELS.hard.scholars);
  }, 60_000);
});

describe('the pictures of landmarks', () => {
  it('stand inside the ground that nobody can walk on, and grow as they rise', () => {
    for (const kind of Object.keys(LANDMARKS) as LandmarkKind[]) {
      const g = landmark(kind, 1), p = g.attributes.position, wide = Math.max(...Array.from({ length: p.count }, (_, i) => Math.hypot(p.getX(i), p.getZ(i))));
      expect(wide, kind).toBeLessThan(SITE.radius + 5); expect(p.array.every(Number.isFinite), kind).toBe(true); expect(topOf(kind), kind).toBeGreaterThan(8);
      expect(p.count / 3, `${kind} has too many faces`).toBeLessThan(9000);
      const half = landmark(kind, 0.5).attributes.position.count; expect(half, kind).toBeGreaterThan(300);
    }
  });
});
