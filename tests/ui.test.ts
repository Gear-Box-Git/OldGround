import { beforeEach, describe, expect, it } from 'vitest';
import { actionFor, ACTIONS, bind, defaults, keyOf, keys, loadKeys } from '../src/ui/keys.ts';
import { scaleFor } from '../src/ui/scale.ts';
import { configFor, FIRST_CHOICE, readChoice } from '../src/ui/setup.ts';
import { Story } from '../src/ui/story.ts';
import { toggleBurial } from '../src/ui/turning.ts';
import { Match } from '../src/app/match.ts';
import { Bench, botMatch } from './helpers.ts';

describe('keys', () => {
  beforeEach(() => loadKeys(null));
  it('starts with one key for each action', () => { expect(new Set(Object.values(defaults())).size).toBe(Object.keys(ACTIONS).length); });
  it('swaps when a key is taken, so no action is left without one', () => {
    expect(bind('build', 'KeyT')).toBe(true);
    expect(actionFor('KeyT')).toBe('build'); expect(actionFor('KeyB')).toBe('turn'); expect(keyOf('turn')).toBe('B');
  });
  it('keeps the keys that the game needs for itself', () => { for (const code of ['Escape', 'Digit3', 'ArrowUp', 'ShiftLeft', 'F11']) expect(bind('build', code)).toBe(false); expect(keyOf('build')).toBe('B'); });
  it('mends saved keys that make no sense', () => {
    loadKeys({ build: 7, turn: 'Escape', charge: 'KeyU' }); expect(keys()).toEqual({ ...defaults(), charge: 'KeyU' });
    loadKeys({ build: 'KeyT' }); expect(keys()).toEqual(defaults());
    loadKeys('nonsense'); expect(keys()).toEqual(defaults());
  });
});

describe('fitting the window', () => {
  it('matches the concept pictures at 1600 by 900 and grows to 4K', () => { expect(scaleFor(1600, 900)).toBe(1); expect(scaleFor(3840, 2160)).toBeCloseTo(2.4); });
  it('keeps words readable in the smallest window', () => { expect(scaleFor(1024, 640)).toBeGreaterThanOrEqual(0.76); });
});

describe('choosing what to bury', () => {
  it('takes one building at a time, up to three, and lets go again', () => {
    const t = new Bench().build('kiln', 'granary', 'granary', 'well', 'shrine').town;
    let plots = toggleBurial(t, [], 'granary'); expect(plots).toEqual([1]);
    plots = toggleBurial(t, plots, 'granary'); expect(plots).toEqual([1, 2]);
    plots = toggleBurial(t, plots, 'kiln'); expect(plots).toEqual([1, 2, 0]);
    expect(toggleBurial(t, plots, 'well')).toEqual([1, 2, 0]);
    expect(toggleBurial(t, plots, 'granary')).toEqual([0]);
  });
  it('leaves out buildings that are not finished', () => { const b = new Bench().build('kiln'); b.town.plots[0]!.progress = 0.5; expect(toggleBurial(b.town, [], 'kiln')).toEqual([]); });
});

describe('match setup', () => {
  it('mends a saved choice', () => { expect(readChoice({ map: 'moon', rivals: 9, difficulty: 'hard' })).toEqual({ ...FIRST_CHOICE, difficulty: 'hard' }); expect(readChoice({ length: 'whole' }).length).toBe('whole'); expect(readChoice(null)).toEqual(FIRST_CHOICE); });
  // Two halves, so that neither takes a slow machine too long.
  it.each([['alike', 'oru', 'veyle'], ['keth', 'tamsi']] as const)('makes a match that runs on every map with every number of rivals, for %s and %s', (...folk) => {
    for (const map of ['two-rivers', 'broken-ridge'] as const) for (const rivals of [1, 2, 3]) for (const people of folk) for (const length of ['short', 'whole'] as const) {
      const m = new Match(configFor({ map, rivals, difficulty: 'fair', people, length }, 5));
      expect(m.world.config.maxAge).toBe(length === 'whole' ? 6 : 2);
      for (let i = 0; i < 60; i++) m.tick();
      expect(m.world.towns.length).toBe(rivals + 1);
    }
  }, 20_000);
});

describe('the story of a match', () => {
  it('tells the important things in order, and survives a save', () => {
    const m = botMatch(3); let s = new Story(2);
    for (let i = 0; i < 9000 && !m.world.outcome; i++) { s.events(m.tick()!, m.world); if (i === 4000) s = new Story(2, structuredClone(s.tale)); }
    const told = s.told();
    expect(told.length).toBeGreaterThan(3); expect(told.length).toBeLessThanOrEqual(9);
    expect(told.map(l => l.tick)).toEqual([...told.map(l => l.tick)].sort((a, b) => a - b));
    expect(told.some(l => l.text.includes('on top of'))).toBe(true);
    expect(s.tale.totals[0].people).toBeGreaterThan(15);
  }, 30_000);
});
