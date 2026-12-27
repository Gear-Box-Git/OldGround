import { describe, expect, it, test } from 'vitest';
import { AUTOSAVE_TICKS, MemoryChronicles, MemoryShelf, problem, Saves, spare, upToDate, type About, type Run } from '../src/app/saves.ts';
import { loadMatch, Match, quickMatch, saveMatch } from '../src/app/match.ts';
import { sampleChronicle } from '../src/campaign/sample.ts';
import { reportText, sendUrl } from '../src/app/crash.ts';
import { Governor, LEVELS } from '../src/render/quality.ts';
import { hashWorld } from '../src/sim/index.ts';
import { botMatch } from './helpers.ts';

const view = { x: 1, z: 2, zoom: 90 };
const run = (match: string, root = match): Run => ({ match, root });
const setUp = () => { let now = 1000; const shelf = new MemoryShelf(); return { shelf, saves: new Saves(shelf, () => now++) }; };

test('a match opened from its save plays on like the original', async () => {
  const { saves } = setUp(), a = botMatch(5);
  for (let i = 0; i < 2000; i++) a.tick();
  const saving = saves.save(a, run('one'), 0, 'auto', view), at = hashWorld(a.world);
  a.tick(); // The save is of the moment it was asked for, even when the match plays on.
  await saving;
  const last = (await saves.last())!, { match: b, run: same } = await saves.load(last);
  expect(last).toMatchObject({ tick: 2000, view, town: a.world.towns[0].name, rivals: ['Vess'] });
  expect(same).toEqual(run('one'));
  expect(hashWorld(b.world)).toBe(at);
  b.tick();
  for (let i = 0; i < 300; i++) { a.tick(); b.tick(); }
  expect(hashWorld(b.world)).toBe(hashWorld(a.world));
});

test('automatic saves stay few, and always reach back a while', () => {
  let kept: About[] = [];
  const row = (match: string, tick: number, at: number, kind: About['kind'] = 'auto'): About => ({ id: `${kind}-${match}-${tick}`, kind, match, root: match, at, tick, age: 0, town: '', rivals: [], view, game: '', world: 1 });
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
  // Another version's saves stay, for anyone who goes back to it.
  const other = { ...row('older', 900, 1), world: 0 };
  expect(spare([other, ...kept], row('five', 150, 30000))).not.toContain(other.id);
});

test('going back to an older save never overwrites what was played since', async () => {
  const { saves } = setUp(), a = botMatch(5);
  await saves.save(a, run('one'), 0, 'hand', view);
  for (let i = 0; i < 600; i++) a.tick();
  await saves.save(a, run('one'), 0, 'auto', view);
  const [newest, older] = await saves.list(), back = await saves.load(older);
  expect(back.run).toMatchObject({ root: 'one', match: expect.not.stringMatching(/^one$/) });
  for (let i = 0; i < 150; i++) back.match.tick();
  await saves.save(back.match, back.run, 0, 'auto', view);
  expect((await saves.list()).map(s => s.id)).toContain(newest.id);
});

test('trying an old save again and again never costs the end of the match', async () => {
  const { saves } = setUp(), a = botMatch(5);
  for (let i = 0; i < 1500; i++) { a.tick(); if (a.world.tick % AUTOSAVE_TICKS === 0) await saves.save(a, run('one'), 0, 'auto', view); }
  const oldest = (await saves.list()).at(-1)!;
  await saves.save(a, run('one'), 0, 'hand', view);
  const back = await saves.load(oldest);
  for (let i = 0; i < 7; i++) await saves.save(back.match, run(`again${i}`, 'one'), 0, 'auto', view);
  const autos = (await saves.list()).filter(s => s.kind === 'auto');
  expect(autos.some(s => s.match === 'one' && s.tick === 1500)).toBe(true);
  expect(autos.length).toBeLessThan(8);
});

test('a match of a Chronicle waits, however many other matches are played meanwhile', async () => {
  const { saves } = setUp(), a = botMatch(5);
  a.world.config.chronicle = { id: 'tale', match: 3 };
  for (let i = 0; i < 900; i++) { a.tick(); if (a.world.tick % AUTOSAVE_TICKS === 0) await saves.save(a, run('tale3'), 0, 'auto', view); }
  delete a.world.config.chronicle;
  for (let i = 0; i < 8; i++) await saves.save(a, run(`other${i}`), 0, 'auto', view);
  const mine = (await saves.list()).filter(s => s.chronicle);
  expect(mine.map(s => [s.tick, s.chronicle])).toEqual([[900, { id: 'tale', match: 3 }]]);
  await saves.forgetChronicle('tale');
  expect((await saves.list()).some(s => s.chronicle)).toBe(false);
});

test('a story that a later version wrote is left alone, and not shown', async () => {
  const shelf = new MemoryChronicles(), c = sampleChronicle();
  await shelf.put(c); await shelf.put({ ...c, id: 'later', version: c.version + 1 });
  expect((await shelf.list()).map(s => s.id)).toEqual([c.id]);
  expect(upToDate(c)).toEqual(c);
});

test('two windows on one match leave each other’s saves alone', async () => {
  const { saves } = setUp(), a = botMatch(5);
  await saves.save(a, run('one'), 0, 'auto', view);
  const { match: b } = await saves.load((await saves.last())!);
  for (let i = 0; i < 300; i++) a.tick();
  await saves.save(a, run('one'), 0, 'auto', view);
  b.tick(); await saves.save(b, run('one'), 0, 'auto', view);
  expect((await saves.list()).map(s => s.tick)).toContain(300);
});

test('a finished match leaves only the saves made by hand', async () => {
  const { saves } = setUp(), a = botMatch(5);
  await saves.save(a, run('one'), 0, 'hand', view); a.tick();
  await saves.save(a, run('one'), 0, 'auto', view); await saves.save(a, run('two'), 0, 'auto', view);
  await saves.finish('one');
  expect((await saves.list()).map(s => `${s.kind} ${s.match}`).sort()).toEqual(['auto two', 'hand one']);
});

test('a save that fails does not stop the next one, and loses nothing', async () => {
  const { shelf, saves } = setUp(), a = botMatch(5);
  await saves.save(a, run('one'), 0, 'auto', view); a.tick();
  const change = shelf.change.bind(shelf);
  shelf.change = () => Promise.reject(new Error('disk full'));
  await expect(saves.save(a, run('one'), 0, 'auto', view)).rejects.toThrow('disk full');
  expect(await saves.list()).toHaveLength(1);
  shelf.change = change; a.tick();
  await saves.save(a, run('one'), 0, 'auto', view);
  expect((await saves.last())!.tick).toBe(2);
});

test('a save from another version says so, and is not offered', async () => {
  const { shelf, saves } = setUp(), a = botMatch(5);
  await saves.save(a, run('one'), 0, 'auto', view);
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
  // A quiet scene that is a little slow, and then a battle: lighter helped, so it stays.
  g.set('auto'); run(0.024, 90); run(0.021, 90);
  const cost = [0.09, 0.09, 0.06, 0.045, 0.027];
  for (let i = 0; i < 3000; i++) g.frame(cost[g.level], 1);
  expect(g.level).toBe(LEVELS.length - 1);
  // Three frames a second is slow too, but one long gap is nothing.
  g.set('auto'); expect(run(0.33, 20)).toBeGreaterThan(0);
  g.set('auto'); for (let i = 0; i < 900; i++) g.frame(i % 90 ? 1 / 60 : 2, 1); expect(g.level).toBe(0);
  g.set('high'); expect(run(1 / 10, 1000)).toBe(0);
});

describe('A tick worked out in pieces', () => {
  const config = { ...quickMatch(12, { maxAge: 6, scouts: true }), peoples: true };
  config.players = [0, 1, 2, 3].map(i => ({ ...config.players[i % 2], name: `Seat ${i}`, team: i, controller: 'computer' as const }));

  it('ends as it does in one go, wherever it was broken off', () => {
    const whole = new Match(config), parts = new Match(config);
    let midway = 0;
    for (let i = 0; i < 1200; i++) {
      const seen = whole.tick()!;
      for (let k = 0; k < i % 7; k++) parts.ahead(0);
      if (parts.midway) { midway++; expect(parts.shown).toBe(i); }
      expect(parts.tick()).toEqual(seen);
      expect(parts.shown).toBe(i + 1);
    }
    expect(midway).toBeGreaterThan(900);
    expect(hashWorld(parts.world)).toBe(hashWorld(whole.world));
  }, 60_000);

  it('that throws is never played on or saved', () => {
    const m = new Match(config);
    for (let i = 0; i < 20; i++) m.tick();
    (m.world as { companies: unknown }).companies = null;
    expect(() => m.tick()).toThrow();
    expect(() => m.settle()).toThrow();
    expect(() => saveMatch(m)).toThrow();
    expect(() => m.ahead(1)).toThrow();
    expect(m.world.tick).toBe(21);
  });

  it('is finished before a save is made of it', () => {
    const a = new Match(config), b = new Match(config);
    for (let i = 0; i < 300; i++) { a.tick(); b.tick(); }
    while (!a.midway) a.ahead(0);
    b.tick();
    const again = loadMatch(saveMatch(a));
    expect(again.world.tick).toBe(301);
    expect(hashWorld(again.world)).toBe(hashWorld(b.world));
    // What happened in it is still told, once.
    expect(a.tick()).not.toBeNull();
    expect(a.world.tick).toBe(301);
  });
});

test('a report can be sent as it is, however long it is', () => {
  const url = new URL(sendUrl(reportText(new Error(`Bröken & "odd" #1 ${'é😀'.repeat(9000)}`), 'playing', { seed: 7, map: 'two-rivers' }), true));
  expect(url.href.length).toBeLessThan(8000);
  expect(url.origin + url.pathname).toBe('https://github.com/Gear-Box-Git/OldGround/issues/new');
  expect(url.searchParams.get('title')).toMatch(/^Old Ground .* stopped: playing$/);
  expect(url.searchParams.get('body')).toContain('seed: 7');
  expect(url.searchParams.get('body')).toContain('.match.gz');
});
