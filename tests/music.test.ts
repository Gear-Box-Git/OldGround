import { Band } from '../src/audio/band.ts';
import { describe, expect, it } from 'vitest';
import { loudness } from '../src/audio/dsp.ts';
import { BAND, hertz, makeNote, samplesOf } from '../src/audio/instruments.ts';
import { Composer, MOODS, playersOf, sceneOf, type Bar, type Mood, type Scene } from '../src/audio/score.ts';
import type { Age, Layer } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

const first = (n: number): boolean[] => Array.from({ length: 7 }, (_, i) => i < n);
/** A nation that has all of the first `n` ages and stands in the last of them. */
const scene = (players: boolean[], mood: Mood, age = players.lastIndexOf(true)): Scene => ({ players, mood, age });
const bars = (players: boolean[], mood: Mood, count = 56, seed = 7): Bar[] => { const c = new Composer(seed); return Array.from({ length: count }, () => c.next(scene(players, mood))); };
const layer = (age: Age): Layer => ({ age, buried: [{ kind: 'kiln', broken: false, studied: false }, { kind: 'well', broken: false, studied: false }] });

describe('instruments', () => {
  it.each(BAND.map((_, i) => i))('number %i is in tune and clean', who => {
    for (const midi of samplesOf(BAND[who])) {
      const d = makeNote(who, midi).data;
      expect(d.every(x => Math.abs(x) <= 1)).toBe(true);
      expect(loudness(d)).toBeGreaterThan(0.01);
      // Drums and the crackle of a radio have no clear pitch.
      if (who === 1 || who === 6) continue;
      const at = 9600, n = 16000, power = (hz: number): number => { let c = 0, s = 0; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * hz * i) / 32000, w = 1 - Math.cos((2 * Math.PI * i) / n); c += d[at + i] * w * Math.cos(a); s += d[at + i] * w * Math.sin(a); } return Math.hypot(c, s); };
      const hz = hertz(midi), right = power(hz);
      expect(right).toBeGreaterThan(power(hz * 1.03)); expect(right).toBeGreaterThan(power(hz * 0.97));
    }
  });
});

describe('who plays', () => {
  it('gains an instrument with each age and loses it with the layer', () => {
    const b = new Bench(), t = b.town;
    expect(playersOf(b.world, 0)).toEqual(first(1));
    t.layers = [layer(0), layer(1)]; t.age = 2;
    expect(playersOf(b.world, 0)).toEqual(first(3));
    t.layers[0].buried[0].broken = true;
    expect(playersOf(b.world, 0)).toEqual(first(3));
    t.layers[0].buried[1].broken = true;
    expect(playersOf(b.world, 0)).toEqual([false, true, true, false, false, false, false]);
  });
  it('stops for a nation with no capital, and has a piece for either end', () => {
    const b = new Bench();
    expect(([0, 1, 2] as const).map(t => sceneOf(b.world, 0, t)?.mood)).toEqual(['peace', 'watch', 'war']);
    b.town.turning = { to: 1, bury: [], ticks: 400, ticksLeft: 9 };
    expect(([0, 1, 2] as const).map(t => sceneOf(b.world, 0, t)?.mood)).toEqual(['turning', 'turning', 'war']);
    expect(sceneOf(b.world, 0, 3)?.mood).toBe('siege');
    b.world.outcome = { how: 'conquest', team: 0, tick: 1 };
    expect(sceneOf(b.world, 0, 2)?.mood).toBe('victory'); expect(sceneOf(b.world, 1, 2)?.mood).toBe('defeat');
    b.world.outcome = null; b.world.players[1].alive = false;
    expect(sceneOf(b.world, 1, 0)?.mood).toBe('defeat');
    b.world.towns.shift();
    expect(sceneOf(b.world, 0, 0)).toBeNull();
  });
});

describe('the score', () => {
  it.each(['peace', 'watch', 'war', 'siege', 'turning', 'chronicle'] as const)('%s: only those present play, all of them do, in range and in key', mood => {
    for (let n = 1; n <= 7; n++) {
      const notes = bars(first(n), mood).flatMap(b => b.notes);
      expect([...new Set(notes.map(x => x.who))].sort(), `${n} players`).toEqual(Array.from({ length: n }, (_, i) => i));
      for (const x of notes) {
        const b = BAND[x.who];
        expect(x.midi).toBeGreaterThanOrEqual(b.low - 5); expect(x.midi).toBeLessThanOrEqual(b.high + b.step + 5);
        expect(x.loud).toBeGreaterThan(0); expect(x.loud).toBeLessThan(1.2); expect(x.long).toBeGreaterThan(0);
        // D minor, with either sixth.
        if (x.who !== 1) expect([0, 2, 3, 5, 7, 8, 9, 10]).toContain((x.midi - 62 + 120) % 12);
      }
    }
  });
  it('is played by whoever is left when any one layer is lost', () => {
    for (let gone = 0; gone < 7; gone++) for (const mood of ['peace', 'war'] as const) {
      const who = new Set(bars(first(7).map((_, i) => i !== gone), mood).flatMap(b => b.notes).map(n => n.who));
      expect(who.has(gone)).toBe(false); expect(who.size).toBe(6);
    }
  });
  it('gives a new instrument the tune', () => {
    const c = new Composer(7);
    for (let i = 0; i < 5; i++) c.next(scene(first(2), 'peace'));
    const tune = Array.from({ length: 8 }, () => c.next(scene(first(3), 'peace'))).map(b => b.notes.filter(n => n.who === 2 && n.midi >= 60).length);
    expect(tune.reduce((a, b) => a + b)).toBeGreaterThan(14);
  });
  it('is faster and fuller in war, and leaves silence in peace', () => {
    const weight = (l: Bar[]): number => l.reduce((n, b) => n + b.notes.length, 0) / l.reduce((s, b) => s + (b.beats * 60) / b.bpm, 0);
    for (const n of [1, 2, 3, 7]) expect(weight(bars(first(n), 'war'))).toBeGreaterThan(weight(bars(first(n), 'peace')) * 1.3);
    expect(bars(first(3), 'peace').filter(b => b.notes.length === 0).length).toBeGreaterThanOrEqual(6);
  });
  it('never sets a tune a semitone from what sounds with it on a strong beat', () => {
    for (const mood of MOODS) for (const seed of [1, 2, 3]) {
      let held: { midi: number; left: number; who: number }[] = [];
      for (const [i, b] of bars(first(7), mood, 300, seed).entries()) {
        const now = [...held.filter(h => h.left > 0.3), ...b.notes.filter(n => n.at === 0 && n.long > 0.3).map(n => ({ midi: n.midi, left: n.long, who: n.who }))].filter(n => n.who !== 1);
        for (const x of now) for (const y of now) expect([1, 11], `${mood} ${seed} bar ${i}: ${x.who}/${x.midi} with ${y.who}/${y.midi}`).not.toContain(Math.abs(x.midi - y.midi) % 12);
        held = [...held.map(h => ({ ...h, left: h.left - b.beats })), ...b.notes.map(n => ({ midi: n.midi, left: n.at + n.long - b.beats, who: n.who }))].filter(h => h.left > 0);
      }
    }
  });
  it('does not repeat itself', () => {
    const text = (b: Bar): string => b.notes.map(n => `${n.who}:${n.midi}@${n.at}`).join();
    for (const mood of ['peace', 'war'] as const) for (const n of [1, 3, 7]) {
      const hour = bars(first(n), mood, 800).map(text), phrases = new Map<string, number>();
      for (let i = 0; i + 16 <= hour.length; i++) { const k = hour.slice(i, i + 16).join('|'); if (k.length > 40) phrases.set(k, (phrases.get(k) ?? 0) + 1); }
      expect(Math.max(...phrases.values())).toBeLessThan(5);
    }
    expect(bars(first(3), 'peace', 24, 1).map(text)).not.toEqual(bars(first(3), 'peace', 24, 3).map(text));
    // Peace that is broken again and again does not start the same tune each time.
    const c = new Composer(7), openings = new Set<string>();
    for (let i = 0; i < 20; i++) { openings.add(text(c.next(scene(first(1), 'peace')))); c.next(scene(first(1), 'peace')); c.next(scene(first(1), 'watch')); }
    expect(openings.size).toBeGreaterThan(4);
  });
  it('plays for an hour in any age without saying the same thing twice in a row, or often', () => {
    for (let age = 0; age < 7; age++) for (const seed of [1, 2]) {
      const c = new Composer(seed), at = new Map<string, number[]>(), whole = new Map<string, number>();
      let now = 0, silent = 0, line = '', from = 0, name = '';
      while (now < 3600) {
        const bar = c.next(scene(first(age + 1), 'peace')), long = (bar.beats * 60) / bar.bpm, tune = bar.notes.filter(n => n.loud > 0.7);
        if (bar.notes.length === 0) silent += long;
        // The lead's line in fours of bars, wherever on the keyboard it lies.
        if (bar.tune !== name || !tune.length) { line = ''; from = now; name = bar.tune ?? ''; }
        line += tune.map(n => `${n.midi % 12}@${n.at.toFixed(1)}`).join() + '|';
        if (line.split('|').length === 5) { if (line.length > 40) { at.set(line, [...at.get(line) ?? [], from]); whole.set(line, (whole.get(line) ?? 0) + 1); } line = ''; from = now + long; }
        now += long;
      }
      expect(Math.max(...whole.values()), `age ${age}`).toBeLessThanOrEqual(6);
      for (const times of at.values()) for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1], `age ${age}`).toBeGreaterThan(90);
      // Between a sixth and nearly half of an hour is left to the land.
      expect(silent / 3600).toBeGreaterThan(0.15); expect(silent / 3600).toBeLessThan(0.45);
    }
  });
  it('gives each age a pace and a manner of its own, even with the same players', () => {
    const sound = (age: number): string => { const c = new Composer(3), out = Array.from({ length: 40 }, () => c.next(scene(first(7), 'peace', age))); return JSON.stringify([Math.round(out.reduce((s, x) => s + x.bpm, 0) / 400), out.filter(x => x.notes.length > 3).slice(0, 8).map(x => x.notes.filter(n => n.who === 1 || n.who === 2).map(n => n.at))]); };
    expect(new Set([0, 1, 2, 3, 4, 5, 6].map(sound)).size).toBe(7);
  });
  it('tells the moods apart by pace and weight', () => {
    const of = (mood: Mood) => { const l = bars(first(5), mood, 16), seconds = l.reduce((s, b) => s + (b.beats * 60) / b.bpm, 0); return { bpm: l[0].bpm, weight: l.reduce((n, b) => n + b.notes.length, 0) / seconds }; };
    const war = of('war'), siege = of('siege'), watch = of('watch');
    expect(siege.bpm).toBeLessThan(war.bpm * 0.7); expect(siege.weight).toBeGreaterThan(watch.weight * 2);
  });
  it('draws back in a long war, and comes on again', () => {
    for (const n of [1, 3, 7]) { const l = bars(first(n), 'war', 400), full = l.map(b => b.tune !== undefined); expect(full.slice(0, 16).every(Boolean)).toBe(true); const share = full.filter(Boolean).length / 400; expect(share).toBeGreaterThan(0.3); expect(share).toBeLessThan(0.65); }
  });
  it('ends a won match with the river twice and a lost one once, and then is silent', () => {
    for (const [mood, n] of [['victory', 16], ['defeat', 8]] as const) { const l = bars(first(7), mood, 60); expect(l.slice(0, n).every(b => b.notes.length > 0)).toBe(true); expect(l.slice(n).every(b => b.notes.length === 0)).toBe(true); }
  });
  it('builds the title from one flute to the whole band', () => {
    const l = bars(first(7), 'title', 56), who = (k: number): number => new Set(l.slice(k * 8, k * 8 + 8).flatMap(b => b.notes).map(n => n.who)).size;
    expect([0, 1, 2, 3, 4, 5, 6].map(who)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('leaves the tune with its player when another drops out', () => {
    const c = new Composer(7), all = first(7), tune = (b: Bar): number[] => b.notes.filter(n => n.loud > 0.7).map(n => n.who);
    for (let i = 0; i < 60; i++) {
      const before = new Set(tune(c.next(scene(all, 'peace')))), after = new Set(tune(c.next(scene(all.map((_, k) => k !== 1), 'peace'))));
      if (i % 8 < 3 && before.size === 1 && after.size === 1 && !before.has(1)) expect(after).toEqual(before);
      c.next(scene(all, 'peace'));
    }
  });
  it('writes the same music for the same match', () => expect(bars(first(7), 'peace')).toEqual(bars(first(7), 'peace')));
});

/** Enough of Web Audio to see what a band asks of it. */
function stage() {
  const sources: { at: number; stop: number; level: Param }[] = [];
  class Param { value = 1; set: { at: number; v: number }[] = []; setValueAtTime(v: number, at: number) { this.set.push({ at, v }); } setTargetAtTime() {} cancelScheduledValues(t: number) { this.set = this.set.filter(s => s.at < t); } }
  class Node { gain = new Param(); pan = new Param(); playbackRate = new Param(); buffer: unknown = null; to: Node | null = null; at = 0; end = Infinity; connect(n: Node) { this.to ??= n; return n; } disconnect() {} addEventListener() {} start(at: number) { this.at = at; const self = this; sources.push({ at, get stop() { return self.end; }, level: this.to!.gain }); } stop(at: number) { this.end = at; } }
  const make = (): Node => new Node();
  const ctx = { currentTime: 0, sampleRate: 8000, createGain: make, createStereoPanner: make, createConvolver: make, createBufferSource: make, createBuffer: (_: number, n: number) => ({ duration: 5, copyToChannel() {}, getChannelData: () => new Float32Array(n) }) };
  const band = new Band(ctx as unknown as BaseAudioContext, make() as unknown as AudioNode);
  const load = (who: number): void => { for (const m of samplesOf(BAND[who])) band.receive(who, m, new Float32Array(8), 0.3); };
  return { ctx, band, sources, load };
}

describe('the band', () => {
  it('never lets a stopped note begin', () => {
    const { ctx, band, sources, load } = stage();
    for (let i = 0; i < 3; i++) load(i);
    band.start(new Composer(7));
    for (; ctx.currentTime < 5; ctx.currentTime += 0.1) band.update(scene(first(3), 'war'));
    band.update(null);
    const later = sources.filter(s => s.at >= ctx.currentTime);
    expect(later.length).toBeGreaterThan(0);
    for (const s of later) expect(s.stop).toBeLessThanOrEqual(s.at);
    for (const s of sources.filter(s => s.stop > s.at)) { expect(s.level.set.length).toBe(1); expect(s.stop).toBeLessThan(ctx.currentTime + 4); }
  });
  it('leaves no gap between bars, even with slow frames', () => {
    const { ctx, band, sources, load } = stage();
    load(0); load(1); band.start(new Composer(7));
    for (; ctx.currentTime < 30; ctx.currentTime += 0.5) band.update(scene(first(2), 'war'));
    const at = sources.map(s => s.at).sort((a, b) => a - b);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeLessThan(0.56); // A beat, and a hair for hands that are never quite together.
  });
  it('answers an attack at once, and lets a fanfare finish', () => {
    const { ctx, band, sources, load } = stage(), war = (mood: Mood): number => { const from = ctx.currentTime; band.update(scene(first(3), mood)); return Math.min(...sources.filter(s => s.stop > s.at && s.at > from + 0.06).map(s => s.at)) - from; };
    for (let i = 0; i < 3; i++) load(i);
    band.start(new Composer(7));
    for (; ctx.currentTime < 5.03; ctx.currentTime += 0.1) band.update(scene(first(3), 'peace'));
    expect(war('war')).toBeLessThan(0.4);
    ctx.currentTime += 3; sources.length = 0;
    band.update(scene(first(3), 'victory')); expect(sources.filter(s => s.stop > s.at)).toHaveLength(0);
    for (let i = 0; i < 60; i++) { ctx.currentTime += 0.1; band.update(scene(first(3), 'victory')); }
    expect(sources.length).toBeGreaterThan(0);
  });
  it('waits until an instrument is whole', () => {
    const { band, sources, load } = stage();
    band.start(new Composer(7)); band.receive(0, 69, new Float32Array(8), 0.3); band.update(scene(first(1), 'peace'));
    expect(sources).toHaveLength(0);
    load(0); band.update(scene(first(1), 'peace'));
    expect(sources.length).toBeGreaterThan(0);
  });
});
