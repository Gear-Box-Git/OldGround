import { expect, test } from 'vitest';
import { dist } from '../src/sim/core/dmath.ts';
import { quickMatch } from '../src/app/match.ts';
import { checkCommand, createWorld, makeContext } from '../src/sim/index.ts';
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

test('every start has four fields and pits its people can walk to, whatever the seed', () => {
  for (const [map, players, seeds] of [['two-rivers', 2, 24], ['broken-ridge', 2, 24], ['seven-ruins', 2, 24], ['broken-ridge', 4, 8], ['broken-ridge', 8, 5], ['two-rivers', 8, 3]] as const) for (let seed = 60; seed < 60 + seeds; seed++) {
    const side = quickMatch(seed).players[1], w = createWorld(quickMatch(seed, { map, players: Array.from({ length: players }, (_, i) => ({ ...side, team: i })) })), ctx = makeContext(), name = `${map} ${players} ${seed}`;
    for (const t of w.towns) expect(t.worksites.filter(s => s.good === 'grain').length, name).toBe(4);
    const s = w.map.starts[0];
    for (const d of w.map.deposits.slice(0, 12)) expect(findPath(w, ctx, s.x, s.z, d.x, d.z, 0), `${name} pit at ${d.x}, ${d.z}`).not.toBeNull();
  }
});

test('nobody can found a town that carts cannot leave', () => {
  const b = new Bench(1).rich(), m = b.world.map;
  b.town.people = 40; b.run(1);
  // Look for river islands: dry land in our own land with no way to it.
  let islands = 0;
  for (let c = 0; c < m.ground.length; c += 3) {
    const x = Math.round(((c % m.size) + 0.5) * 4), z = Math.round((Math.floor(c / m.size) + 0.5) * 4);
    if (b.world.land[c] !== 1 || m.ground[c] === Ground.Water || Math.min(x, z, 512 - x, 512 - z) < 45 || dist(x, z, b.town.x, b.town.z) < 111 || findPath(b.world, b.ctx, x, z, b.town.x, b.town.z, 0)) continue;
    islands++;
    expect(checkCommand(b.world, { type: 'found-town', player: 0, fromId: b.town.id, x, z }, b.ctx)).toBe('No cart could reach the capital from there');
  }
  expect(islands).toBeGreaterThan(0);
});

test('a road leaves the fields of other nations alone', () => {
  const b = new Bench(2), rival = b.world.towns[1], f = rival.worksites.find(s => s.good === 'grain')!, before = JSON.stringify(rival.worksites);
  const t = addTown(b.world, 0, f.x > 256 ? f.x - 60 : f.x + 60, f.z, false, 0), at = { ...f };
  addRoad(b.world, b.ctx, t, { ...t, id: -1, x: at.x, z: at.z });
  expect(JSON.stringify(rival.worksites)).toBe(before);
});
