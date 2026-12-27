import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/sim/data/buildings.ts';
import { PEOPLES } from '../src/sim/data/peoples.ts';
import { configFor } from '../src/ui/setup.ts';
import { UNIT_KINDS, type Age, type BuildingKind } from '../src/sim/types.ts';
import { buildingHint, strongAgainst, unitHint, weakTo } from '../src/ui/hints.ts';
import { ACTIONS } from '../src/ui/keys.ts';
import { OFFER_KEYS } from '../src/ui/press.ts';
import { placeTip } from '../src/ui/tips.ts';

describe('tips', () => {
  const screen = { w: 1600, h: 900 }, tip = { w: 300, h: 60 };
  it('stand above what they explain, and stay on the screen', () => {
    expect(placeTip({ x: 700, y: 500, w: 100, h: 40 }, tip, screen, [])).toEqual({ x: 600, y: 430 });
    for (const [x, y] of [[0, 0], [1580, 0], [0, 880], [1580, 880]]) { const p = placeTip({ x, y, w: 20, h: 20 }, tip, screen, []); expect(p.x).toBeGreaterThanOrEqual(8); expect(p.y).toBeGreaterThanOrEqual(8); expect(p.x + tip.w).toBeLessThanOrEqual(1592); expect(p.y + tip.h).toBeLessThanOrEqual(892); }
  });
  it('leave the card below in view when there is room beside', () => {
    // The goods at the top of the screen, with the list of planned work under them.
    const goods = { x: 112, y: 24, w: 200, h: 46 }, plans = { x: 112, y: 88, w: 292, h: 300 }, at = placeTip(goods, tip, screen, [plans]);
    expect(at.y + tip.h <= plans.y || at.x >= plans.x + plans.w || at.x >= goods.x + goods.w).toBe(true);
  });
});

describe('hints', () => {
  it('say something of every building and every company of every age', () => {
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) expect(buildingHint(kind).length).toBeGreaterThan(30);
    for (const kind of UNIT_KINDS) for (let age = 0; age < 7; age++) { const h = unitHint(kind, age as Age, 6); expect(h.length).toBeGreaterThan(40); expect(h).not.toMatch(/undefined|\.\./); }
  });
  it('name what beats what from the numbers themselves', () => {
    expect(strongAgainst('spears', 1)).toContain('riders'); expect(weakTo('spears', 1)).toContain('archers'); expect(weakTo('riders', 6)).toContain('archers');
    // Most cannot hit aircraft at all, so those who can are named.
    expect(weakTo('planes', 5)).toEqual(['archers']); expect(weakTo('planes', 6)).toEqual(['archers', 'ships']);
    // Nobody is told of a company that this age does not have.
    expect(weakTo('siege', 3)).not.toContain('planes'); expect(unitHint('spears', 2, 2)).not.toContain('become');
  });
});

it('every key for a button belongs to an action', () => { for (const a of Object.values(OFFER_KEYS)) expect(ACTIONS).toHaveProperty(a); });

it('no leader is called like a town, or news of the two would sound the same', () => {
  const towns = new Set(Object.values(PEOPLES).flatMap(p => p.towns)), rivals = Array.from({ length: 7 }, (_, i) => ({ people: 'any' as const, difficulty: 'fair' as const, team: i + 1 }));
  for (const people of ['alike', 'oru', 'veyle'] as const) for (const p of configFor({ map: 'two-rivers', length: 'whole', people, team: 0, rivals }, 3).players) expect(towns).not.toContain(p.name);
});
