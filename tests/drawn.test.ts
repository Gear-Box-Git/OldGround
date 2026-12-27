/** The ground as drawn: mounds taller than they count, how they rise, and rooms that fit inside them. */
import type { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { DRAWN_LAYER, drawnHeight, drawnVersion, dropMound, groundAt, landAt, moundShape, moundsOf, raise, restAt, RISE_TICKS, risen, setMound } from '../src/render/ground.ts';
import { CUT_AHEAD, ROOM, roomHeight, roomPosition } from '../src/render/layers/cutaway.ts';
import { TerrainLayer } from '../src/render/layers/terrain.ts';
import type { View } from '../src/render/view.ts';
import { moundFoot, TOWN_RADIUS } from '../src/sim/geometry.ts';
import type { GiftKind, SimEvent, Town } from '../src/sim/index.ts';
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

describe('mounds in the terrain', () => {
  const layers = (n: number) => Array.from({ length: n }, () => ({ age: 0 as const, buried: [] }));
  /** A match with a stripped town, seen by everybody, and the terrain that shows it. */
  const ruined = () => {
    const world = botMatch(1).world, [a, b] = world.towns;
    for (const p of world.players) p.sight.fill(2);
    const terrain = new TerrainLayer(world), r = { id: 9001, name: 'Old', was: null, x: b.x, z: b.z, baseHeight: b.baseHeight, layers: layers(2) };
    const show = (seen = true) => { if (!seen) world.players[0].sight.fill(1); terrain.update({ world, me: 0, dt: 0.1, time: 1, blend: 0 } as unknown as View); };
    world.towns = [a]; world.ruins.push(r);
    return { world, terrain, r, a, b, show };
  };

  it('show a ruin only once its place is in sight', () => {
    const { world, r, b, show } = ruined();
    show(false);
    expect(moundsOf(world.map).map(m => m.id)).toContain(b.id);
    world.players[0].sight.fill(2); show();
    expect(moundsOf(world.map).map(m => m.id)).not.toContain(b.id);
    expect(moundsOf(world.map).find(m => m.id === r.id)?.layers).toBe(2);
  });

  it('are level under a town founded on or near a ruin, live and after loading', () => {
    for (const off of [0, 20, 40]) {
      const { world, terrain, r, b, show } = ruined();
      show();
      const t: Town = { ...b, id: 9002, x: r.x + off, layers: [] };
      world.towns.push(t);
      terrain.events([{ type: 'terrain-changed', x: t.x, z: t.z, radius: 50 }]);
      show();
      const heights = () => Array.from({ length: 240 }, (_, i) => groundAt(world.map, t.x + Math.sin(i) * (8 + i / 5), t.z + Math.cos(i) * (8 + i / 5))), live = heights();
      for (const h of live.slice(0, 100)) expect(h).toBeCloseTo(t.baseHeight + drawnHeight(0));
      for (const m of [...moundsOf(world.map)]) dropMound(world.map, m.id);
      new TerrainLayer(world);
      expect(heights()).toEqual(live);
    }
  });

  it('leave a ruin alone when a town is founded beside it', () => {
    const { world, terrain, r, b, show } = ruined();
    show();
    const top = groundAt(world.map, r.x, r.z), t: Town = { ...b, id: 9002, x: r.x + 80, layers: [] };
    world.towns.push(t);
    for (const n of [0, 2]) { t.layers = layers(n); terrain.events([{ type: 'terrain-changed', x: t.x, z: t.z, radius: 50 }]); show(); expect(groundAt(world.map, r.x, r.z)).toBe(top); }
  });

  it('are drawn where people stand on them, all the way up', () => {
    const { world, terrain, a, show } = ruined(), { map } = world;
    // A river bank beside the town, where mound and water meet.
    for (let i = 0; i < map.height.length; i++) if (i % (map.size + 1) * 4 > a.x + 36) map.height[i] = map.waterLevel - 1;
    terrain.events([{ type: 'terrain-changed', x: a.x, z: a.z, radius: 60 }]);
    a.layers = layers(1);
    terrain.events([{ type: 'terrain-changed', x: a.x, z: a.z, radius: 60 }, { type: 'turning-finished', townId: a.id } as SimEvent]);
    for (const n of [0, 10, 25, 40]) {
      world.tick += n; show();
      const mesh = [...(terrain as unknown as { patches: Map<number, Mesh> }).patches].find(([id]) => id === a.id)![1], at = mesh.geometry.getAttribute('position');
      let worst = 0;
      for (let i = 0; i < at.count; i++) worst = Math.max(worst, Math.abs(at.getY(i) - groundAt(map, at.getX(i), at.getZ(i))));
      expect(worst).toBeLessThan(0.4);
    }
    expect(risen(map, a.id)).toBe(1);
  });
});
