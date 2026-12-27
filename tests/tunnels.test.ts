/** The war below ground. */
import { expect, test } from 'vitest';
import { breakGift, nothingToDig, plotsAbove } from '../src/sim/systems/tunnels.ts';
import { giftLevel, homesIn } from '../src/sim/town.ts';
import type { GiftKind } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const layer = (...kinds: GiftKind[]) => ({ age: 0 as const, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) });

test('a broken room loses its gift and its scholars, and the houses above stand empty until they are mended', () => {
  const b = new Bench(), t = b.town;
  t.layers = [layer('well', 'barracks', 'kiln')];
  for (let i = 0; i < 12; i++) t.plots[i] = { kind: 'house', progress: 1, health: 200 };
  t.studies = [{ layer: 0, slot: 1, ticksLeft: 50 }, { layer: 0, slot: 2, ticksLeft: 50 }];
  const homes = homesIn(t);
  expect(plotsAbove(t, 0, 1).sort((a, c) => a - c)).toEqual([0, 11]);
  breakGift(b.world, b.ctx, t, 0, 1, 1);
  expect(b.ctx.events).toContainEqual({ type: 'gift-lost', townId: t.id, layer: 0, slot: 1, by: 1 });
  expect(giftLevel(t, 'barracks')).toBe(0);
  expect(t.studies.map(s => s.slot)).toEqual([2]);
  expect(homesIn(t)).toBe(homes - 20);
  const told = b.ctx.events.length;
  breakGift(b.world, b.ctx, t, 0, 1, 1);
  expect(b.ctx.events).toHaveLength(told);
  b.run(200);
  expect(homesIn(t)).toBe(homes);
});

test('there is nothing to dig for under wagons, under a young town or under a ruined one', () => {
  const b = new Bench(), t = b.town;
  expect(nothingToDig(t)).toBe('Nothing is buried there yet');
  t.layers = [layer('well', 'barracks', 'kiln')];
  expect(nothingToDig(t)).toBeNull();
  t.wagons = true;
  expect(nothingToDig(t)).toMatch(/wagons/);
  breakGift(b.world, b.ctx, t, 0, 0, 1);
  expect(giftLevel(t, 'well')).toBe(1);
  t.wagons = false;
  for (const s of [0, 1, 2]) breakGift(b.world, b.ctx, t, 0, s, 1);
  expect(nothingToDig(t)).toBe('Every gift there is lost already');
});
