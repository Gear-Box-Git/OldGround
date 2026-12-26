import { expect, test } from 'vitest';
import { AUTOSAVE_TICKS, MemoryShelf, problem, Saves, spare, type About } from '../src/app/saves.ts';
import { reportText } from '../src/app/crash.ts';
import { Governor, LEVELS } from '../src/render/quality.ts';
import { hashWorld } from '../src/sim/index.ts';
import { botMatch } from './helpers.ts';

const view = { x: 1, z: 2, zoom: 90 };
const setUp = () => { let now = 1000; const shelf = new MemoryShelf(); return { shelf, saves: new Saves(shelf, () => now++) }; };

test('a match opened from its save plays on like the original', async () => {
  const { saves } = setUp(), a = botMatch(5);
  for (let i = 0; i < 2000; i++) a.tick();
  const saving = saves.save(a, 'one', 0, 'auto', view), at = hashWorld(a.world);
  a.tick(); // The save is of the moment it was asked for, even when the match plays on.
  await saving;
  const last = (await saves.last())!, { match: b, id } = await saves.load(last);
  expect(last).toMatchObject({ tick: 2000, view, town: a.world.towns[0].name, rivals: ['Vess'] });
  expect(id).toBe('one');
  expect(hashWorld(b.world)).toBe(at);
  b.tick();
  for (let i = 0; i < 300; i++) { a.tick(); b.tick(); }
  expect(hashWorld(b.world)).toBe(hashWorld(a.world));
});

test('automatic saves stay few, and always reach back a while', () => {
  let kept: About[] = [];
  const row = (match: string, tick: number, at: number, kind: About['kind'] = 'auto'): About => ({ id: `${kind}-${match}-${tick}`, kind, match, at, tick, age: 0, town: '', rivals: [], view, game: '', world: 1 });
  kept.push(row('one', 50, 0, 'hand'));
  for (let tick = AUTOSAVE_TICKS; tick <= 15000; tick += AUTOSAVE_TICKS) {
    const now = row('one', tick, tick), gone = new Set(spare(kept, now));
    kept = [...kept.filter(a => !gone.has(a.id) && a.id !== now.id), now];
    expect(kept.length).toBeLessThanOrEqual(5);
    const back = kept.filter(a => a.kind === 'auto').map(a => tick - a.tick);
    if (tick > 1500) expect(back.some(b => b >= 300 && b <= 3000)).toBe(true);
    if (tick > 6500) expect(back.some(b => b >= 3000 && b <= 7000)).toBe(true);
  }
  expect(kept.some(a => a.kind === 'hand')).toBe(true);
  // Only the latest few matches keep theirs.
  for (const [i, m] of ['two', 'three', 'four'].entries()) { const now = row(m, 150, 20000 + i), gone = new Set(spare(kept, now)); kept = [...kept.filter(a => !gone.has(a.id)), now]; }
  expect(new Set(kept.filter(a => a.kind === 'auto').map(a => a.match))).toEqual(new Set(['two', 'three', 'four']));
});

test('going back to an older save never overwrites what was played since', async () => {
  const { saves } = setUp(), a = botMatch(5);
  await saves.save(a, 'one', 0, 'hand', view);
  for (let i = 0; i < 600; i++) a.tick();
  await saves.save(a, 'one', 0, 'auto', view);
  const [newest, older] = await saves.list(), back = await saves.load(older);
  expect(back.id).not.toBe('one');
  for (let i = 0; i < 150; i++) back.match.tick();
  await saves.save(back.match, back.id, 0, 'auto', view);
  expect((await saves.list()).map(s => s.id)).toContain(newest.id);
});

test('a finished match leaves only the saves made by hand', async () => {
  const { saves } = setUp(), a = botMatch(5);
  await saves.save(a, 'one', 0, 'hand', view); a.tick();
  await saves.save(a, 'one', 0, 'auto', view); await saves.save(a, 'two', 0, 'auto', view);
  await saves.finish('one');
  expect((await saves.list()).map(s => `${s.kind} ${s.match}`).sort()).toEqual(['auto two', 'hand one']);
});

test('a save that fails does not stop the next one, and loses nothing', async () => {
  const { shelf, saves } = setUp(), a = botMatch(5);
  await saves.save(a, 'one', 0, 'auto', view); a.tick();
  const change = shelf.change.bind(shelf);
  shelf.change = () => Promise.reject(new Error('disk full'));
  await expect(saves.save(a, 'one', 0, 'auto', view)).rejects.toThrow('disk full');
  expect(await saves.list()).toHaveLength(1);
  shelf.change = change; a.tick();
  await saves.save(a, 'one', 0, 'auto', view);
  expect((await saves.last())!.tick).toBe(2);
});

test('a save from another version says so, and is not offered', async () => {
  const { shelf, saves } = setUp(), a = botMatch(5);
  await saves.save(a, 'one', 0, 'auto', view);
  const [about] = await shelf.list(), old = { ...about, id: 'old', world: about.world - 1, at: 9e9, game: '0.0.9' };
  await shelf.change({ about: old, text: 'x' }, []);
  expect(problem(old)).toContain('0.0.9');
  expect((await saves.last())!.id).toBe(about.id);
});

test('an error report says what happened, and where', () => {
  expect(reportText(new Error('no bread'), 'playing', { seed: 7, tick: 900 })).toMatch(/Old Ground .*\nWhile: playing\nseed: 7\ntick: 900\n\nError: no bread/);
});

test('the picture gets lighter only on a machine that stays slow', () => {
  const g = new Governor(), run = (s: number, n: number, ratio = 1): number => { for (let i = 0; i < n; i++) g.frame(s, ratio); return g.level; };
  g.set('auto');
  expect(run(1 / 60, 1000)).toBe(0);
  for (let i = 0; i < 1000; i++) g.frame(i % 5 ? 1 / 60 : 1 / 20, 1); // now and then is fine
  expect(g.level).toBe(0);
  // On an ordinary screen the first two steps would change nothing.
  expect(run(1 / 30, 90)).toBe(2);
  expect(run(1 / 40, 900)).toBe(LEVELS.length - 1);
  // A screen that never shows more than 30 a second gets its fine picture back.
  g.set('auto');
  expect(run(1 / 30, 1000)).toBe(0);
  g.set('high'); expect(run(1 / 10, 1000)).toBe(0);
});
