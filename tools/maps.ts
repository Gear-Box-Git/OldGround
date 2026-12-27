/**
 * Draws maps from above and says how fair they are: npm run maps -- [kind] [players] [how many seeds] [first seed]
 * The pictures go to shots/maps. Each start is measured on foot: walks to the nearest pits, rare goods, mounds and rivals.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { dist } from '../src/sim/core/dmath.ts';
import { heightAt, lineLength } from '../src/sim/geometry.ts';
import { createWorld, makeContext, type World } from '../src/sim/index.ts';
import { findPath } from '../src/sim/path.ts';
import { Ground, type MapKind, type MatchConfig } from '../src/sim/types.ts';

export const seats = (map: MapKind, players: number, seed: number): MatchConfig => ({
  seed, map, maxAge: 6, scouts: true,
  players: Array.from({ length: players }, (_, i) => ({ name: `Seat ${i + 1}`, people: (['oru', 'keth', 'tamsi', 'veyle'] as const)[i % 4], team: i, controller: 'computer' as const, difficulty: 'fair' as const })),
});

const RARE: Record<string, number> = { salt: 0xffffff, amber: 0xffa000, horses: 0x6b3f22, dye: 0xc020c0, oil: 0x000000 };
function picture(w: World): Uint8Array {
  const m = w.map, k = 3, side = m.size * k, rgb = new Uint8Array(side * side * 3);
  const put = (x: number, y: number, c: number): void => { if (x >= 0 && y >= 0 && x < side && y < side) rgb.set([c >> 16, (c >> 8) & 255, c & 255], (y * side + x) * 3); };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const wx = ((x + 0.5) / k) * 4, wz = ((y + 0.5) / k) * 4, g = m.ground[Math.floor(y / k) * m.size + Math.floor(x / k)], h = heightAt(m, wx, wz), lit = 1 + (h - heightAt(m, wx + 3, wz + 3)) * 0.12 + (h - 9) * 0.008;
    const c = { [Ground.Grass]: 0x9aa455, [Ground.Forest]: 0x4d7038, [Ground.Rock]: 0xa39882, [Ground.Sand]: 0xcab88e, [Ground.Water]: 0x2ca4aa }[g]!;
    put(x, y, ([16, 8, 0] as const).reduce<number>((n, s) => n | (Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * lit))) << s), 0));
  }
  const dot = (x: number, z: number, r: number, c: number, ring = false): void => { const X = Math.round((x / 4) * k), Y = Math.round((z / 4) * k); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const d = Math.hypot(i, j); if (d <= r && (!ring || d > r - 2)) put(X + i, Y + j, c); } };
  for (const s of m.starts) dot(s.x, s.z, 16, 0xc22c17);
  for (const r of w.ruins) { dot(r.x, r.z, 24, 0x2b1a12, true); for (let i = 0; i < r.layers.length; i++) dot(r.x + (i - (r.layers.length - 1) / 2) * 14, r.z, 4, 0x2b1a12); }
  for (const d of m.deposits) if (d.good in RARE) { dot(d.x, d.z, 9, 0xffff00); dot(d.x, d.z, 7, RARE[d.good]); } else dot(d.x, d.z, 4, d.good === 'clay' ? 0xb8683f : 0x4a4744);
  for (const f of m.finds ?? []) dot(f.x, f.z, 3, 0xe9e6e0);
  return png(side, rgb);
}
function png(side: number, rgb: Uint8Array): Uint8Array {
  const raw = Buffer.alloc((side * 3 + 1) * side);
  for (let y = 0; y < side; y++) Buffer.from(rgb.buffer, y * side * 3, side * 3).copy(raw, y * (side * 3 + 1) + 1);
  const part = (name: string, body: Buffer): Buffer => { const b = Buffer.concat([Buffer.from(name), body]), out = Buffer.alloc(b.length + 8); out.writeUInt32BE(body.length); b.copy(out, 4); out.writeUInt32BE(crc32(b), b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(side); head.writeUInt32BE(side, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}

export interface Seat { fields: number; pits: number; rare: number; mound: number; mounds: number; rival: number; missing: number }
/** What each start has, by walking. Distances in metres, and -1 where there is no such thing. */
export function measure(w: World): Seat[] {
  const ctx = makeContext();
  return w.map.starts.map((s, i) => {
    const walk = (t: { x: number; z: number }): number => { const p = findPath(w, ctx, s.x, s.z, t.x, t.z, i); return p ? lineLength([s.x, s.z, ...p]) : Infinity; };
    const near = (list: { x: number; z: number }[], many = 1): number[] => [...list].sort((a, b) => dist(a.x, a.z, s.x, s.z) - dist(b.x, b.z, s.x, s.z)).slice(0, many + 2).map(walk).sort((a, b) => a - b).slice(0, many);
    const pits = near(w.map.deposits.filter(d => !(d.good in RARE)), 4), rare = near(w.map.deposits.filter(d => d.good in RARE))[0] ?? -1, mounds = near(w.ruins, 3);
    return { fields: w.towns[i].worksites.filter(x => x.good === 'grain').length, pits: pits.reduce((a, b) => a + b, 0) / pits.length, rare, mound: mounds[0] ?? -1, mounds: mounds.length ? mounds.reduce((a, b) => a + b, 0) / mounds.length : -1, rival: near(w.map.starts.filter(o => o !== s))[0], missing: [...pits, rare, ...mounds].filter(n => n === Infinity).length };
  });
}

if (process.argv[1]?.endsWith('maps.ts')) {
  const [kind = 'seven-ruins', players = '2', many = '4', from = '1'] = process.argv.slice(2);
  mkdirSync('shots/maps', { recursive: true });
  for (let seed = Number(from); seed < Number(from) + Number(many); seed++) {
    const began = performance.now(), w = createWorld(seats(kind as MapKind, Number(players), seed)), took = performance.now() - began;
    writeFileSync(`shots/maps/${kind}-${players}-${seed}.png`, picture(w));
    console.log(`${kind}, ${players} players, seed ${seed}: ${w.ruins.length} mounds, ${w.map.deposits.filter(d => d.good in RARE).map(d => d.good).join(' ')}, ${took.toFixed(0)} ms`);
    console.table(measure(w).map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Math.round(v)]))));
  }
}
