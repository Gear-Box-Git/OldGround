import { beforeEach, describe, expect, it } from 'vitest';
import { actionFor, ACTIONS, bind, defaults, keyOf, keys, loadKeys } from '../src/ui/keys.ts';
import { scaleFor } from '../src/ui/scale.ts';
import { configFor, FIRST_CHOICE, OPEN_MAPS, readChoice, setupProblem, sides, type Choice, type RivalChoice } from '../src/ui/setup.ts';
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
    loadKeys({ build: 7, turn: 'Escape', charge: 'KeyU' }); expect(keys()).toMatchObject({ build: 'KeyB', turn: 'KeyT', charge: 'KeyU' });
    loadKeys({ build: 'KeyT', turn: 'KeyT' }); expect(keys()).toEqual(defaults());
    loadKeys('nonsense'); expect(keys()).toEqual(defaults());
  });
  it('keeps the keys somebody chose when a new action wants one of them', () => {
    const { study: _, landmark: __, ...old } = { ...defaults(), charge: 'KeyU', halt: 'KeyM' }; loadKeys(old);
    expect(keys().charge).toBe('KeyU'); expect(keys().halt).toBe('KeyM'); expect(new Set(Object.values(keys())).size).toBe(Object.keys(ACTIONS).length);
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
  const rival = (team: number, people: RivalChoice['people'] = 'any'): RivalChoice => ({ people, difficulty: 'fair', team });
  it('mends a saved choice', () => {
    expect(readChoice(null)).toEqual(FIRST_CHOICE); expect(readChoice({ map: 'moon', rivals: [], people: 'giants', team: 99 })).toEqual(FIRST_CHOICE);
    expect(readChoice({ length: 'whole' }).length).toBe('whole');
    const full = { map: 'seven-ruins', length: 'whole', people: 'veyle', team: 1, rivals: [rival(0, 'oru'), rival(1)] }; expect(readChoice(structuredClone(full))).toEqual(full);
    // All on one side would be no match.
    expect(readChoice({ team: 2, rivals: [rival(2)] })).toMatchObject({ team: 0, rivals: [{ team: 1 }] });
  });
  it('still reads what 0.2 and the test versions kept', () => { expect(readChoice({ map: 'broken-ridge', rivals: 3, difficulty: 'hard', people: 'oru', length: 'whole' })).toEqual({ map: 'broken-ridge', length: 'whole', people: 'oru', team: 0, rivals: [1, 2, 3].map(team => ({ people: 'any', difficulty: 'hard', team })) }); });
  it('makes a match that runs on every map, for two to eight players', () => {
    for (const map of OPEN_MAPS) for (const [people, length, rivals] of [['alike', 'short', 1], ['oru', 'whole', 2], ['keth', 'short', 3], ['tamsi', 'whole', 5], ['veyle', 'whole', 7]] as const) {
      const c: Choice = { map, people, length, team: 0, rivals: Array.from({ length: rivals }, (_, i) => rival(i + 1)) }, m = new Match(configFor(c, 5));
      expect(m.world.config.maxAge).toBe(length === 'whole' ? 6 : 2);
      for (let i = 0; i < 30; i++) m.tick();
      expect(m.world.towns.length).toBe(rivals + 1);
      expect(new Set(m.world.players.map(p => p.name)).size).toBe(rivals + 1);
    }
  }, 60_000);
  it('gives everyone the people that were asked for, and draws the rest by lot, the same for the same land', () => {
    const c: Choice = { ...FIRST_CHOICE, people: 'oru', rivals: [rival(1, 'oru'), rival(2, 'oru'), rival(3, 'oru'), rival(4), rival(5)] }, players = configFor(c, 9).players;
    expect(players.slice(0, 4).map(p => p.people)).toEqual(['oru', 'oru', 'oru', 'oru']); expect(new Set(['oru', ...players.slice(4).map(p => p.people)]).size).toBe(3);
    expect(new Set(players.map(p => p.name)).size).toBe(6); expect(configFor(c, 9)).toEqual(configFor(c, 9));
  });
  it('splits into two sides, and refuses a match with nobody to beat', () => {
    const c: Choice = { ...FIRST_CHOICE, rivals: [1, 2, 3, 4, 5, 6, 7].map(t => rival(t)) };
    sides(c, true); expect([c.team, ...c.rivals.map(r => r.team)]).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    c.rivals.length = 2; sides(c, true); expect([c.team, ...c.rivals.map(r => r.team)]).toEqual([0, 1, 1]);
    expect(setupProblem(c)).toBeNull(); for (const r of c.rivals) r.team = 0; expect(setupProblem(c)).toContain('your side');
    sides(c, false); expect(new Set([c.team, ...c.rivals.map(r => r.team)]).size).toBe(3);
  });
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
