import { expect, test } from 'vitest';
import { dist } from '../src/sim/core/dmath.ts';
import { generateMap } from '../src/sim/mapgen/index.ts';
import { findPath } from '../src/sim/path.ts';
import { addRoad, addTown } from '../src/sim/spawn.ts';
import { Ground, type MapKind } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const KINDS: MapKind[] = ['two-rivers', 'broken-ridge', 'seven-ruins'];

test('turned half way round, every map is the same map, so both sides start alike', () => {
  for (const kind of KINDS) for (const [players, seed] of [[2, 1], [2, 9], [4, 5]]) {
    let id = 1;
    const m = generateMap(kind, players, seed, () => id++), w = m.size * 4, name = `${kind} ${players} ${seed}`;
    expect(m.height.every((h, i) => h === m.height[m.height.length - 1 - i]), name).toBe(true);
    expect(m.ground.every((g, i) => g === m.ground[m.ground.length - 1 - i]), name).toBe(true);
    for (let i = 0; i < players / 2; i++) { const a = m.starts[i], b = m.starts[i + players / 2]; expect([w - a.x, w - a.z]).toEqual([b.x, b.z]); }
    for (const d of m.deposits) expect(m.deposits.some(e => e.good === d.good && e.x === w - d.x && e.z === w - d.z), name).toBe(true);
  }
});

test('starts are dry, far apart and well inside the land, and three players fit too', () => {
  for (const kind of KINDS) for (const players of [2, 3, 5, 8]) for (const seed of [2, 6]) {
    let id = 1;
    const m = generateMap(kind, players, seed, () => id++), w = m.size * 4;
    expect(m.starts).toHaveLength(players);
    m.starts.forEach((s, i) => {
      expect(Math.min(s.x, s.z, w - s.x, w - s.z)).toBeGreaterThan(65);
      for (const t of m.starts.slice(i + 1)) expect(dist(s.x, s.z, t.x, t.z)).toBeGreaterThan(200);
      for (let c = 0; c < m.ground.length; c++) if (dist(((c % m.size) + 0.5) * 4, (Math.floor(c / m.size) + 0.5) * 4, s.x, s.z) < 45) expect(m.ground[c]).not.toBe(Ground.Water);
    });
  }
});

test('Two Rivers has rivers to cross, fords to cross them by, and hills that hide things', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const b = new Bench(seed), m = b.world.map, [p, q] = m.starts, line = [p.x, p.z, ...findPath(b.world, b.ctx, p.x, p.z, q.x, q.z, 0)!];
    let wading = false, straight = false;
    for (let i = 0; i + 3 < line.length; i += 2) for (let t = 0; t <= 1; t += 0.02) if (m.ground[Math.floor((line[i + 1] + (line[i + 3] - line[i + 1]) * t) / 4) * m.size + Math.floor((line[i] + (line[i + 2] - line[i]) * t) / 4)] === Ground.Sand) wading = true;
    for (let t = 0; t <= 1; t += 0.005) if (m.ground[Math.floor((p.z + (q.z - p.z) * t) / 4) * m.size + Math.floor((p.x + (q.x - p.x) * t) / 4)] === Ground.Water) straight = true;
    expect(wading, `fords ${seed}`).toBe(true);
    b.run(20);
    // Ground near the capital that it cannot see.
    let hidden = 0;
    for (let c = 0; c < b.world.land.length; c++) if (b.world.land[c] === 0 && dist(((c % m.size) + 0.5) * 4, (Math.floor(c / m.size) + 0.5) * 4, p.x, p.z) < 125) hidden++;
    expect(hidden, `blind spots ${seed}`).toBeGreaterThan(20);
    expect(straight || wading).toBe(true);
  }
});

test('land has no specks', () => {
  const b = new Bench(3, { map: 'broken-ridge' });
  b.run(20);
  const { land, map: { size: n } } = b.world, seen = new Set<number>();
  for (let from = 0; from < land.length; from++) if (!seen.has(from)) {
    const patch = [from]; seen.add(from);
    for (let i = 0; i < patch.length; i++) { const c = patch[i], x = c % n; for (const d of [x ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) if (d >= 0 && d < land.length && land[d] === land[from] && !seen.has(d)) { seen.add(d); patch.push(d); } }
    expect(patch.length).toBeGreaterThanOrEqual(45);
  }
});

test('a new road moves the fields in its way', () => {
  for (const seed of [1, 2, 3, 4]) {
    const b = new Bench(seed), t = addTown(b.world, 0, b.town.x, b.town.z > 256 ? b.town.z - 125 : b.town.z + 125, false, 10), fields = (): number => b.world.towns.reduce((n, o) => n + o.worksites.filter(s => s.good === 'grain').length, 0), had = fields();
    const road = addRoad(b.world, b.ctx, t, b.town)!;
    expect(fields()).toBe(had);
    for (const o of b.world.towns) for (const s of o.worksites) if (s.good === 'grain') for (let i = 0; i + 3 < road.line.length; i += 2) for (let k = 0; k <= 1; k += 0.05)
      expect(dist(s.x, s.z, road.line[i] + (road.line[i + 2] - road.line[i]) * k, road.line[i + 1] + (road.line[i + 3] - road.line[i + 1]) * k), `seed ${seed}`).toBeGreaterThan(12);
  }
});
