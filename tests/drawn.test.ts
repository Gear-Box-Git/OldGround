/** The ground as drawn: mounds taller than they count, how they rise, and rooms that fit inside them. */
import { describe, expect, it } from 'vitest';
import { DRAWN_LAYER, drawnHeight, drawnVersion, dropMound, groundAt, landAt, moundShape, raise, restAt, RISE_TICKS, risen, setMound } from '../src/render/ground.ts';
import { CUT_AHEAD, ROOM, roomHeight, roomPosition } from '../src/render/layers/cutaway.ts';
import { moundFoot, TOWN_RADIUS } from '../src/sim/geometry.ts';
import type { GiftKind, Town } from '../src/sim/index.ts';
import { botMatch } from './helpers.ts';

const room = (kind: GiftKind = 'granary') => ({ kind, broken: false, studied: false });

describe('drawn mounds', () => {
  it('only go down from the town to the foot', () => {
    for (let layers = 0; layers <= 6; layers++) {
      let last = moundShape(layers, 0);
      expect(last).toBe(drawnHeight(layers));
      for (let d = 0; d <= moundFoot(layers) + 2; d += 0.25) { const h = moundShape(layers, d); expect(h).toBeLessThanOrEqual(last + 1e-9); expect(last - h).toBeLessThan(2.5); last = h; }
      expect(last).toBe(0);
    }
  });

  it('rise from the old top to the new one, then rest', () => {
    const { map, towns: [t] } = botMatch(1).world, base = t.baseHeight;
    setMound(map, { id: t.id, x: t.x, z: t.z, base, layers: 2, from: 1, since: 100, risen: 0 });
    raise(map, 100);
    expect(groundAt(map, t.x, t.z)).toBeCloseTo(base + drawnHeight(1));
    expect(restAt(map, t.x, t.z)).toBeCloseTo(base + drawnHeight(2));
    let last = -Infinity;
    for (let n = 0; n <= RISE_TICKS; n++) { raise(map, 100 + n); const h = groundAt(map, t.x + 10, t.z); expect(h).toBeGreaterThanOrEqual(last); last = h; }
    expect(risen(map, t.id)).toBe(1);
    expect(last).toBeCloseTo(base + drawnHeight(2));
    const version = drawnVersion(map);
    raise(map, 100 + RISE_TICKS * 2);
    expect(drawnVersion(map)).toBe(version);
    // Far away nothing is different, and a town that is gone leaves the land as it was.
    expect(groundAt(map, t.x + 90, t.z)).toBe(landAt(map, t.x + 90, t.z));
    dropMound(map, t.id);
    expect(groundAt(map, t.x, t.z)).toBe(landAt(map, t.x, t.z));
  });

  it('hold every room, also those carried home from a captured town', () => {
    const { towns: [first] } = botMatch(1).world;
    for (const many of [1, 3, 5, 9]) for (let layers = 1; layers <= 6; layers++) {
      const t: Town = { ...first, layers: Array.from({ length: layers }, () => ({ age: 1, buried: Array.from({ length: many }, () => room()) })) };
      t.layers.forEach((_, i) => {
        const wide = ROOM.wide * Math.min(1, 3 / many);
        for (let s = 0; s < many; s++) {
          const p = roomPosition(t, i, s), top = p.y + roomHeight(t, i) - t.baseHeight;
          expect(top).toBeLessThan((i + 1) * DRAWN_LAYER);
          for (const side of [-1, 1]) expect(moundShape(layers, Math.hypot(p.x + (side * wide) / 2 - t.x, CUT_AHEAD))).toBeGreaterThan(top);
          if (s) expect(p.x - roomPosition(t, i, s - 1).x).toBeGreaterThan(wide);
        }
      });
    }
  });
  it('leave the living town flat', () => { for (let l = 0; l <= 6; l++) expect(moundShape(l, TOWN_RADIUS)).toBe(drawnHeight(l)); });
});
