/**
 * Writes the music, one bar at a time. The tunes are this game's own. What the
 * nation has buried decides who plays, and what is happening decides how.
 *
 * An hour has to stay fresh, so little is ever played twice the same way. Tunes
 * come round late and changed, half of one is answered by half of another, and
 * between them somebody plays a line that is made up on the spot.
 */
import { capitalOf } from '../sim/geometry.ts';
import type { World } from '../sim/index.ts';
import { dice, type Dice } from './dsp.ts';
import type { Tension } from './ears.ts';

/** `who` is the age an instrument belongs to. Times are in beats from the start of the bar. */
export interface Note { who: number; midi: number; at: number; long: number; loud: number }
/** `tune` names what the lead is playing, for tests and tools. */
export interface Bar { beats: number; bpm: number; notes: Note[]; tune?: string }
export const MOODS = ['peace', 'watch', 'war', 'siege', 'turning', 'victory', 'defeat', 'title', 'chronicle'] as const;
export type Mood = (typeof MOODS)[number];
/** Moods that cannot wait for the end of a bar. */
export const URGENT_MOODS: readonly Mood[] = ['war', 'siege', 'victory', 'defeat'];
export interface Scene { players: readonly boolean[]; mood: Mood; /** The age whose manner the band plays in. */ age: number }

const [FLUTE, DRUM, STRINGS, BELLS, BRASS, PIANO, RADIO] = [0, 1, 2, 3, 4, 5, 6];
/** Who mourns: the first instrument there ever was, a bow and a bell. */
const MOURNERS: readonly boolean[] = [true, false, true, true, false, false, false];

/**
 * Who plays. The age a capital is in always has its instrument. An older one
 * plays while its layer lies under the capital with something still whole in it.
 */
export function playersOf(world: World, me: number): boolean[] {
  const t = capitalOf(world, me), out: boolean[] = Array(7).fill(false);
  if (!t) return out;
  out[t.age] = true;
  for (const l of t.layers) if (l.buried.some(b => !b.broken)) out[l.age] = true;
  return out;
}
/** Null when there is nobody left to play for. */
export function sceneOf(world: World, me: number, tension: Tension): Scene | null {
  const t = capitalOf(world, me), over = world.outcome, won = over !== null && over.team === world.players[me].team;
  // A nation can fall while its side still wins, and then its friends' music is all there is.
  if (won) return { players: t ? playersOf(world, me) : [true, true, true, false, false, false, false], mood: 'victory', age: t?.age ?? 0 };
  if (over || !world.players[me].alive) return { players: MOURNERS, mood: 'defeat', age: 0 };
  if (!t) return null;
  return { players: playersOf(world, me), age: t.age, mood: tension === 3 ? 'siege' : tension === 2 ? 'war' : t.turning ? 'turning' : tension === 1 ? 'watch' : 'peace' };
}

// ---------------------------------------------------------------- tunes

/** Steps of the scale and beats. A null step is a rest. */
type Line = readonly (readonly [step: number | null, beats: number])[];
/** Four beats to a bar where it says so, and three elsewhere. */
interface Tune { beats?: 4; chords: readonly number[]; bars: readonly Line[] }

/** Each age brings a tune with its instrument, in the order of the ages. */
const OWN: readonly (Tune & { name: string })[] = [
  { name: 'heron', chords: [0, 0, 6, 6, 0, 0, 4, 0], bars: [[[4, 3]], [[6, 1], [4, 1], [3, 1]], [[3, 2], [1, 1]], [[-1, 2], [null, 1]], [[2, 1], [3, 1], [4, 1]], [[6, 1.5], [7, 0.5], [4, 1]], [[4, 1], [3, 1], [1, 1]], [[0, 3]]] },
  { name: 'hammers', chords: [0, 6, 0, 6, 3, 3, 4, 0], bars: [[[0, 0.5], [0, 0.5], [2, 1], [4, 1]], [[3, 1], [1, 1], [null, 1]], [[0, 0.5], [0, 0.5], [4, 1], [7, 1]], [[6, 2], [null, 1]], [[7, 0.5], [7, 0.5], [5, 1], [3, 1]], [[5, 0.5], [4, 0.5], [3, 2]], [[4, 0.5], [4, 0.5], [3, 1], [1, 1]], [[0, 2], [null, 1]]] },
  { name: 'milestones', beats: 4, chords: [0, 3, 0, 4, 2, 6, 4, 0], bars: [[[0, 1], [1, 1], [2, 1], [4, 1]], [[5, 1.5], [4, 0.5], [3, 2]], [[4, 1], [2, 1], [4, 1], [7, 1]], [[6, 1.5], [5, 0.5], [4, 2]], [[7, 1], [6, 1], [4, 1], [2, 1]], [[3, 1], [4, 1], [6, 2]], [[4, 1], [3, 1], [1, 1], [-1, 1]], [[0, 3], [null, 1]]] },
  { name: 'vesper', chords: [0, 4, 3, 0, 6, 2, 4, 0], bars: [[[7, 3]], [[6, 2], [4, 1]], [[5, 3]], [[4, 2], [null, 1]], [[8, 3]], [[7, 1], [6, 1], [4, 1]], [[6, 1], [4, 1], [1, 1]], [[0, 3]]] },
  { name: 'foundry', beats: 4, chords: [0, 0, 3, 3, 6, 6, 4, 0], bars: [[[0, 1.5], [0, 0.5], [4, 2]], [[4, 1], [3, 1], [2, 2]], [[3, 1.5], [3, 0.5], [7, 2]], [[7, 1], [5, 3]], [[6, 1.5], [6, 0.5], [8, 1], [6, 1]], [[4, 1], [3, 1], [1, 2]], [[1, 1], [4, 1], [6, 1], [8, 1]], [[7, 3], [null, 1]]] },
  { name: 'updraft', chords: [0, 2, 6, 4, 3, 6, 4, 0], bars: [[[0, 1], [4, 1], [7, 1]], [[9, 2], [7, 1]], [[8, 1.5], [7, 0.5], [6, 1]], [[4, 3]], [[5, 1], [7, 1], [10, 1]], [[8, 2], [6, 1]], [[6, 1], [4, 1], [1, 1]], [[0, 3]]] },
  { name: 'carrier', beats: 4, chords: [0, 0, 2, 2, 6, 6, 3, 0], bars: [[[4, 0.5], [4, 0.5], [null, 1], [4, 2]], [[7, 0.5], [6, 0.5], [null, 1], [4, 2]], [[4, 0.5], [4, 0.5], [null, 1], [6, 2]], [[9, 1], [7, 1], [6, 2]], [[8, 0.5], [8, 0.5], [null, 1], [6, 2]], [[3, 3], [null, 1]], [[5, 1], [4, 1], [3, 1], [2, 1]], [[0, 3], [null, 1]]] },
];
/** Tunes that belong to no age. The river is the tune of the whole game. */
const SHARED: Readonly<Record<string, Tune>> = {
  river: { chords: [0, 0, 6, 6, 3, 3, 0, 0], bars: [[[0, 2], [4, 1]], [[3, 1], [2, 1], [1, 1]], [[1, 2], [3, 1]], [[-1, 2], [null, 1]], [[5, 1], [4, 1], [3, 1]], [[5, 1.5], [6, 0.5], [5, 1]], [[4, 2], [2, 1]], [[0, 2], [null, 1]]] },
  hill: { chords: [2, 2, 6, 6, 3, 3, 0, 0], bars: [[[4, 1], [4, 0.5], [6, 0.5], [7, 1]], [[6, 2], [4, 1]], [[3, 1], [1, 1], [3, 1]], [[4, 2], [3, 1]], [[5, 2], [7, 1]], [[8, 0.5], [7, 0.5], [5, 1], [3, 1]], [[4, 1], [2, 1], [1, 1]], [[0, 2], [null, 1]]] },
  road: { chords: [0, 4, 2, 6, 3, 0, 4, 0], bars: [[[4, 1.5], [3, 0.5], [2, 1]], [[1, 2], [null, 1]], [[2, 1], [4, 1], [6, 1]], [[6, 1], [5, 0.5], [3, 0.5], [1, 1]], [[3, 1], [5, 1], [7, 1]], [[7, 1.5], [6, 0.5], [4, 1]], [[4, 1], [1, 1], [-1, 1]], [[0, 2], [null, 1]]] },
  ford: { chords: [0, 0, 3, 3, 6, 6, 4, 0], bars: [[[0, 1], [2, 1], [4, 1]], [[4, 2], [2, 1]], [[5, 1.5], [4, 0.5], [3, 1]], [[3, 2], [null, 1]], [[1, 1], [3, 1], [6, 1]], [[8, 1], [6, 1], [3, 1]], [[4, 1.5], [3, 0.5], [1, 1]], [[0, 2], [null, 1]]] },
  fold: { chords: [2, 6, 3, 0, 2, 6, 4, 0], bars: [[[6, 2], [4, 1]], [[3, 1], [1, 1], [3, 1]], [[5, 1], [3, 1], [5, 1]], [[4, 2], [null, 1]], [[6, 1], [7, 1], [6, 1]], [[8, 1.5], [6, 0.5], [3, 1]], [[4, 1], [1, 1], [3, 1]], [[0, 2], [null, 1]]] },
  ash: { chords: [0, 0, 4, 4, 3, 3, 4, 0], bars: [[[0, 1.5], [1, 0.5], [2, 1]], [[4, 2], [null, 1]], [[1, 1.5], [0, 0.5], [-1, 1]], [[-3, 2], [null, 1]], [[0, 1], [3, 1], [5, 1]], [[5, 1], [4, 1], [3, 1]], [[4, 1], [3, 1], [1, 1]], [[0, 2], [null, 1]]] },
  lantern: { chords: [3, 3, 0, 0, 6, 6, 4, 0], bars: [[[3, 1], [5, 1], [7, 1]], [[7, 1.5], [6, 0.5], [5, 1]], [[4, 2], [2, 1]], [[2, 1], [1, 1], [0, 1]], [[1, 1], [3, 1], [1, 1]], [[-1, 2], [1, 1]], [[4, 1], [6, 1], [4, 1]], [[0, 2], [null, 1]]] },
};
const PEACE: Readonly<Record<string, Tune>> = { ...SHARED, ...Object.fromEntries(OWN.map(t => [t.name, t])) };

const WAR: readonly Tune[] = [
  { chords: [0, 0, 5, 6, 0, 3, 5, 4], bars: [[[0, 1.5], [0, 0.5], [2, 1], [4, 1]], [[4, 2], [null, 2]], [[5, 1.5], [4, 0.5], [2, 1], [0, 1]], [[1, 3], [null, 1]], [[7, 1.5], [6, 0.5], [4, 1], [2, 1]], [[3, 2], [5, 2]], [[5, 1], [4, 1], [2, 1], [3, 1]], [[1, 1], [-1, 1], [1, 2]]] },
  { chords: [0, 3, 0, 5, 6, 6, 4, 0], bars: [[[7, 1], [4, 1], [7, 0.5], [8, 0.5], [9, 1]], [[7, 1.5], [5, 0.5], [3, 2]], [[4, 1], [2, 1], [0, 2]], [[5, 1.5], [4, 0.5], [2, 2]], [[3, 1], [6, 1], [8, 1], [6, 1]], [[8, 3], [null, 1]], [[8, 1.5], [7, 0.5], [4, 1], [1, 1]], [[0, 2], [null, 2]]] },
  { chords: [0, 0, 3, 3, 5, 6, 0, 4], bars: [[[4, 0.5], [4, 0.5], [4, 1], [2, 1], [0, 1]], [[2, 3], [null, 1]], [[3, 0.5], [3, 0.5], [3, 1], [5, 1], [7, 1]], [[5, 3], [null, 1]], [[7, 1], [5, 1], [2, 2]], [[8, 1], [6, 1], [3, 2]], [[4, 1.5], [3, 0.5], [2, 1], [0, 1]], [[1, 2], [null, 2]]] },
  { chords: [0, 5, 6, 0, 3, 5, 6, 0], bars: [[[0, 1], [2, 0.5], [3, 0.5], [4, 2]], [[5, 1], [4, 0.5], [3, 0.5], [2, 2]], [[3, 1], [4, 0.5], [5, 0.5], [6, 2]], [[7, 3], [null, 1]], [[7, 1], [5, 1], [3, 2]], [[5, 1], [7, 1], [9, 2]], [[8, 1.5], [6, 0.5], [3, 2]], [[0, 2], [null, 2]]] },
  { chords: [0, 0, 6, 6, 5, 5, 4, 4], bars: [[[7, 0.5], [7, 0.5], [7, 0.5], [6, 0.5], [4, 2]], [[2, 1], [4, 1], [0, 2]], [[6, 0.5], [6, 0.5], [6, 0.5], [4, 0.5], [3, 2]], [[1, 1], [3, 1], [-1, 2]], [[5, 1.5], [5, 0.5], [7, 2]], [[9, 1], [7, 1], [5, 2]], [[4, 1], [6, 1], [8, 2]], [[8, 2], [null, 2]]] },
  { chords: [3, 3, 0, 0, 5, 6, 0, 0], bars: [[[3, 1.5], [5, 0.5], [7, 2]], [[5, 1], [7, 1], [3, 2]], [[4, 1.5], [2, 0.5], [0, 2]], [[2, 1], [4, 1], [7, 2]], [[9, 1], [7, 1], [5, 2]], [[8, 1], [6, 1], [3, 2]], [[7, 1], [4, 1], [2, 1], [1, 1]], [[0, 3], [null, 1]]] },
];

/** A nation has the tunes of the ages it still has, and those of no age. What is lost with its layer is not hummed any more. */
const known = (s: Scene, name: string): boolean => name in SHARED || OWN.some((t, i) => t.name === name && s.players[i]);

/** D, with a bright sixth in peace, a dark one in war, and the open third of a won match. */
const BRIGHT = [0, 2, 3, 5, 7, 9, 10], DARK = [0, 2, 3, 5, 7, 8, 10], GLAD = [0, 2, 4, 5, 7, 9, 10];
const pitch = (scale: readonly number[], step: number, home: number): number => home + 12 * Math.floor(step / 7) + scale[((step % 7) + 7) % 7];
/** Who can carry a tune, and the D it starts from. */
const LEADS: readonly (readonly [who: number, home: number])[] = [[FLUTE, 74], [STRINGS, 62], [PIANO, 74], [BRASS, 62], [BELLS, 74]];
const homeOf = (who: number): number => LEADS.find(([w]) => w === who)?.[1] ?? 74;

type Beat = readonly [at: number, midi: number, loud: number];
/** How each age plays in peace, whoever is in the band: its pace, what the drum does in three and in four, and how strings and piano move. */
interface Manner { bpm: number; three: readonly Beat[]; four: readonly Beat[]; bow: 'hold' | 'walk' | 'pulse'; keys: readonly number[] }
const MANNER: readonly Manner[] = [
  { bpm: 70, three: [[0, 38, 0.4]], four: [[0, 38, 0.4]], bow: 'hold', keys: [0, 4, 7] },
  { bpm: 88, three: [[0, 38, 0.6], [1, 50, 0.22], [1.5, 50, 0.3], [2, 43, 0.38], [2.5, 50, 0.22]], four: [[0, 38, 0.6], [1.5, 50, 0.3], [2, 43, 0.4], [3, 50, 0.3], [3.5, 50, 0.22]], bow: 'hold', keys: [0, 4, 7] },
  { bpm: 94, three: [[0, 38, 0.5], [2, 50, 0.3]], four: [[0, 38, 0.5], [1, 50, 0.25], [2, 43, 0.42], [3, 50, 0.25]], bow: 'walk', keys: [0, 4, 7] },
  { bpm: 66, three: [[0, 38, 0.42]], four: [[0, 38, 0.42]], bow: 'hold', keys: [0, 4, 7, 9, 7, 4] },
  { bpm: 100, three: [[0, 38, 0.55], [1, 43, 0.32], [2, 43, 0.32]], four: [[0, 38, 0.6], [1, 50, 0.3], [1.5, 50, 0.2], [2, 38, 0.5], [3, 50, 0.34]], bow: 'pulse', keys: [0, 7, 4, 7] },
  { bpm: 112, three: [[0, 38, 0.4], [1, 50, 0.18], [2, 50, 0.18]], four: [[0, 38, 0.4], [2, 50, 0.22]], bow: 'hold', keys: [0, 4, 9, 7, 9, 4] },
  { bpm: 80, three: [[0, 38, 0.45], [0.75, 38, 0.26]], four: [[0, 38, 0.45], [0.75, 38, 0.26], [2.5, 43, 0.3]], bow: 'pulse', keys: [0, 4, 7, 11, 7, 4] },
];

/** What follows what in peace. Every round ends in silence, and no round is the same as the one before it. */
type Part = 'own' | 'tune' | 'answer' | 'wander' | 'breath' | 'silence';
const ROUNDS: readonly (readonly Part[])[] = [
  ['own', 'wander', 'tune', 'silence'],
  ['tune', 'breath', 'answer', 'wander', 'silence'],
  ['answer', 'tune', 'breath', 'wander', 'silence'],
  ['wander', 'own', 'breath', 'answer', 'silence'],
  ['tune', 'wander', 'breath', 'silence'],
];
/** Ground for a line made up on the spot. */
const GROUNDS = [[0, 0, 3, 3, 6, 6, 4, 0], [0, 6, 3, 0, 2, 6, 4, 0], [3, 0, 6, 2, 3, 6, 4, 0], [2, 2, 0, 0, 3, 6, 4, 0], [0, 4, 3, 6, 2, 3, 4, 0], [6, 3, 0, 0, 6, 2, 4, 0]] as const;
const STRIDES: Readonly<Record<3 | 4, readonly (readonly number[])[]>> = {
  3: [[3], [2, 1], [1, 2], [1, 1, 1], [1.5, 0.5, 1], [1, 0.5, 0.5, 1], [2, 0.5, 0.5]],
  4: [[4], [2, 2], [3, 1], [1, 1, 2], [1.5, 0.5, 2], [2, 1, 1], [1, 0.5, 0.5, 2]],
};
const SIEGES = [[0, 0, 5, 5, 3, 3, 4, 4], [0, 5, 0, 5, 6, 6, 4, 4], [0, 0, 3, 3, 5, 5, 4, 0], [0, 6, 5, 5, 0, 3, 4, 4]] as const;
const FIGHTS: readonly (readonly Beat[])[] = [
  [[0, 38, 1], [0.75, 43, 0.5], [1, 50, 0.55], [1.5, 38, 0.8], [2, 38, 0.75], [2.75, 43, 0.5], [3, 50, 0.65], [3.5, 43, 0.5]],
  [[0, 38, 1], [0.5, 50, 0.4], [0.75, 50, 0.4], [1, 43, 0.7], [1.5, 50, 0.4], [1.75, 50, 0.4], [2, 38, 0.9], [2.5, 50, 0.4], [2.75, 50, 0.4], [3, 43, 0.7], [3.5, 43, 0.55]],
  [[0, 38, 1], [1, 38, 0.7], [1.5, 50, 0.5], [2, 38, 0.9], [2.5, 50, 0.45], [3, 38, 0.7], [3.25, 50, 0.4], [3.5, 50, 0.5]],
];
/** Ways up while the gates stand open. */
const LADDERS = [[0, 1, 2, 3, 4, 5, 6, 7], [4, 0, 3, 2, 4, 5, 8, 7], [0, 3, 1, 4, 3, 5, 6, 7]] as const;
const WATCHES = [[74, 77, 76, 72], [77, 74, 69, 72], [74, 0, 81, 0], [69, 72, 74, 0], [0, 77, 0, 76]] as const;

export class Composer {
  private readonly roll: Dice;
  private mood: Mood | null = null;
  private bar = 0;
  /** Bars in this phrase. */
  private length = 8;
  /** Phrases since the mood began. */
  private count = 0;
  private round: readonly Part[] = ROUNDS[0];
  private part = 0;
  private tuneName = 'river';
  /** Empty while nobody has the tune. */
  private line: readonly Line[] = [];
  private chords: readonly number[] = [];
  private beats: 3 | 4 = 3;
  private past: string[] = [];
  private readonly played = new Map<string, number>();
  private war = 0;
  private fight = 0;
  /** Late in a match there is war for half an hour on end. After a minute and a half the band draws back, and comes on again later. */
  private lull: 'none' | 'low' | 'still' = 'none';
  private lead = -1;
  private bpm = 82;
  /** Players sitting this phrase out. */
  private resting: readonly boolean[] = [];
  private had: readonly boolean[] = [];

  /** A match opens with the tune of its age. */
  constructor(seed: number) { this.roll = dice(seed); }

  private pick<T>(from: readonly T[]): T { return from[Math.floor(this.roll() * from.length)]; }

  /** Another few bars of a tune. The first time it is played as written, and later never quite so again. */
  private take(name: string, from = 0, to = 8): Line[] {
    const n = this.played.get(name) ?? 0;
    this.played.set(name, n + 1);
    const bars = PEACE[name].bars.slice(from, to);
    return n === 0 ? [...bars] : bars.map(b => this.vary(b, Math.min(0.75, 0.34 + n * 0.08)));
  }
  /** Fills some of the longer steps, off the strong beat, so the harmony holds. */
  private vary(bar: Line, much = 0.42): Line {
    return bar.flatMap(([step, beats], i): [number | null, number][] => {
      if (step === null || beats < 1 || this.roll() > much) return [[step, beats]];
      const next = bar[i + 1]?.[0] ?? step - 1, by = next > step ? 1 : -1, first = beats >= 2 ? beats - 1 : beats / 2;
      return beats >= 2 && this.roll() < 0.5 ? [[step, first], [step + by, 0.5], [step, 0.5]] : [[step, first], [step + by, beats - first]];
    });
  }
  /** A line nobody wrote: it starts each bar on a note of the chord, walks in steps, and comes home. */
  private invent(chords: readonly number[], beats: 3 | 4, calm = false): Line[] {
    let at = this.pick([0, 2, 4, 7]);
    const strides = STRIDES[beats].filter(s => !calm || s.length < 3), idea = [this.pick(strides), this.pick(strides)];
    return chords.map((chord, b): Line => {
      const near = [chord - 7, chord - 5, chord - 3, chord, chord + 2, chord + 4, chord + 7].filter(s => s >= -2 && s <= 9);
      // The nearest note of the chord that is not the one just played, or sometimes the one after.
      const by = near.filter(s => s !== at).sort((a, c) => Math.abs(a - at) - Math.abs(c - at) || a - c);
      at = by[this.roll() < 0.3 ? 1 : 0] ?? chord;
      if (b === chords.length - 1) return [[0, beats - 1], [null, 1]];
      if (b % 4 === 3 && this.roll() < 0.6) return [[at, beats - 1], [null, 1]];
      const way = this.roll() < 0.5 ? 1 : -1;
      return (this.roll() < 0.65 ? idea[b % 2] : this.pick(strides)).map((long, i): [number, number] => { if (i) at = Math.max(-2, Math.min(9, at + way * (this.roll() < 0.25 ? 2 : 1))); return [at, long]; });
    });
  }
  /** A tune that has rested longest, or nearly. */
  private rested(want: (name: string) => boolean): string {
    const names = Object.keys(PEACE).filter(want), age = (n: string): number => { const i = this.past.lastIndexOf(n); return i < 0 ? 99 + this.roll() : this.past.length - i; };
    return this.pick(names.sort((a, b) => age(b) - age(a)).slice(0, Math.max(1, Math.ceil(names.length / 3))));
  }
  private tell(name: string): void { this.tuneName = name; this.past = [...this.past, name].slice(-40); }

  /** A new phrase: another tune, another leader, another few to accompany. */
  private phrase(s: Scene, tune?: string, lead?: number): void {
    this.bar = 0; this.length = 8;
    const can = LEADS.map(([who]) => who).filter(who => s.players[who]), others = can.filter(who => who !== this.lead), own = s.players[s.age] && can.includes(s.age) ? s.age : -1;
    const part: Part = tune ? 'own' : this.round[this.part];
    this.lead = lead ?? (own >= 0 && (part === 'own' || this.roll() < 0.3) ? own : can.length ? this.pick(others.length ? others : can) : -1);
    this.bpm = (MANNER[s.age] ?? MANNER[0]).bpm + Math.floor(this.roll() * 7) - 3;
    const many = s.players.filter(Boolean).length > 2;
    this.resting = s.players.map((_, who) => many && who !== this.lead && who !== s.age && this.roll() < 0.22);
    if (s.mood === 'peace') this.calm(s, part, tune);
    if (s.mood === 'war') { this.war = (this.war + 1 + Math.floor(this.roll() * (WAR.length - 1))) % WAR.length; this.fight = s.age > 3 && this.roll() < 0.6 ? 2 : Math.floor(this.roll() * FIGHTS.length); this.lull = this.count < 5 ? 'none' : (['low', 'still', 'low', 'none', 'none', 'none'] as const)[(this.count - 5) % 6]; if (this.count % 3 === 2 && this.lull === 'none') this.length = 4; if (this.lull !== 'none') { this.chords = this.pick(SIEGES); this.line = this.invent(this.chords, 4, true); } }
    if (s.mood === 'siege') { this.chords = this.pick(SIEGES); this.line = this.invent(this.chords, 4, true); }
    if (s.mood === 'chronicle') this.remember(s);
  }
  private calm(s: Scene, part: Part, tune?: string): void {
    const name = tune ?? (part === 'own' && !this.past.slice(-3).includes(OWN[s.age].name) ? OWN[s.age].name : this.rested(n => n !== OWN[s.age].name && known(s, n)));
    if (part === 'silence') {
      // Twenty to fifty seconds in which only the land is heard.
      this.beats = 3; this.length = Math.round(((20 + this.roll() * 30) * this.bpm) / 180);
    } else if (part === 'wander' || part === 'breath') {
      this.beats = this.roll() < 0.5 ? 3 : 4; this.chords = this.pick(GROUNDS); this.line = part === 'wander' ? this.invent(this.chords, this.beats) : [];
      this.tuneName = part;
      if (part === 'breath') this.length = this.roll() < 0.5 ? 4 : 8;
    } else if (part === 'answer') {
      // The only tune in its measure answers itself, changed.
      const other = this.rested(n => n !== name && known(s, n) && PEACE[n].beats === PEACE[name].beats) ?? name;
      this.beats = PEACE[name].beats ?? 3; this.chords = [...PEACE[name].chords.slice(0, 4), ...PEACE[other].chords.slice(4)];
      this.line = [...this.take(name, 0, 4), ...this.take(other, 4)];
      this.tell(other); this.tell(name);
      this.tuneName = `${name}/${other}`;
    } else { this.beats = PEACE[name].beats ?? 3; this.chords = PEACE[name].chords; this.line = this.take(name); this.tell(name); }
  }
  /** The map between two evenings: the first half of some old tune, slowly, and then only what it leaves behind. */
  private remember(s: Scene): void {
    const name = this.rested(n => known(s, n));
    this.tell(name); this.beats = PEACE[name].beats ?? 3; this.chords = PEACE[name].chords;
    this.line = this.take(name, 0, 4); this.length = 7;
  }

  next(s: Scene): Bar {
    const come = s.players.findIndex((p, i) => p && this.had.length > 0 && !this.had[i]);
    this.had = [...s.players];
    const changed = s.mood !== this.mood, back = changed && this.mood !== null;
    this.mood = s.mood;
    if (changed) this.count = 0;
    // A new instrument is introduced by giving it the tune of its age.
    if (come >= 0 && s.mood === 'peace') { this.part = 0; this.phrase(s, OWN[come].name, LEADS.some(([who]) => who === come) ? come : undefined); }
    // Peace after trouble brings a new tune, never the first bars of the last one again.
    else if (changed) { if (back && s.mood === 'peace') this.turnOver(); this.phrase(s); }
    else if (this.bar >= this.length) { this.count++; if (s.mood === 'peace' && ++this.part >= this.round.length) this.turnOver(); this.phrase(s); }
    const lead = LEADS.find(([who]) => who === this.lead && s.players[who]) ?? LEADS.find(([who]) => s.players[who]) ?? null;
    if (lead) this.lead = lead[0];
    const notes: Note[] = [], b = this.bar++;
    const play: Play = (who, midi, at, long, loud) => { if (s.players[who] && !(s.mood === 'peace' && this.resting[who] && who !== this.lead)) notes.push({ who, midi, at, long, loud: loud * (0.92 + this.roll() * 0.12) }); };
    switch (s.mood) {
      case 'peace': return this.peace(s, b, lead, notes, play);
      case 'war': return this.battle(b, notes, play);
      case 'siege': return this.siege(b, notes, play);
      case 'watch': return this.watch(b, notes, play);
      case 'turning': return this.turning(b, notes, play);
      case 'victory': return this.victory(s, b, notes, play);
      case 'defeat': return this.defeat(b, notes, play);
      case 'title': return this.title(s, b, notes);
      case 'chronicle': return this.chronicle(b, lead, notes, play);
    }
  }
  private turnOver(): void { this.part = 0; this.round = this.pick(ROUNDS.filter(r => r !== this.round)); }

  private tune(line: Line, scale: readonly number[], home: number, who: number, loud: number, play: Play, short = 1): void {
    let at = 0;
    for (const [step, beats] of line) {
      if (step !== null) {
        // Now and then a player leans on the note above, off the strong beat.
        const grace = at > 0 && beats >= 1 && this.roll() < 0.16 ? 0.2 : 0;
        if (grace) play(who, pitch(scale, step + 1, home), at, grace, loud * 0.7);
        play(who, pitch(scale, step, home), at + grace, (beats - grace) * short, loud * (at === 0 ? 1 : 0.88));
      }
      at += beats;
    }
  }

  private peace(s: Scene, b: number, lead: Lead, notes: Note[], play: Play): Bar {
    const bar: Bar = { beats: this.beats, bpm: this.bpm, notes };
    if (this.round[this.part] === 'silence') { if (b === 0) { play(RADIO, 38, 0, 9, 0.5); play(BELLS, 74, 0, 3, 0.35); } return bar; }
    this.accompany(MANNER[s.age] ?? MANNER[0], b, lead, this.line.length > 0, play);
    return { ...bar, tune: this.tuneName };
  }

  /** One bar in the manner of an age, with the tune over it when there is one. */
  private accompany(m: Manner, b: number, lead: Lead, full: boolean, play: Play): void {
    const { beats, chords } = this, chord = chords[b % 8], tone = (n: number, home: number): number => pitch(BRIGHT, chord + n, home), leads = (who: number): boolean => full && lead?.[0] === who;
    if (full && lead) this.tune(this.line[b], BRIGHT, lead[1], lead[0], lead[0] === BELLS ? 1.06 : 0.9, play);
    // With only a flute, a pause in the tune is one long breath.
    if (!leads(FLUTE)) { if (full ? b % 4 === 3 : b % 4 === 0) play(FLUTE, tone(full ? 2 : 4, 74), full ? 1 : 0, full ? beats - 1.2 : beats, 0.45); }
    for (const [at, midi, loud] of beats === 3 ? m.three : m.four) if (full || at === 0) play(DRUM, midi, at, 1, full ? loud : loud * 0.7);
    if (full && b === 7) for (const at of [1.5, 2, 2.5]) play(DRUM, at > 2 ? 50 : 43, at + beats - 3, 0.5, 0.3 + at * 0.05);
    if (!leads(STRINGS)) {
      if (full && m.bow === 'walk') for (let i = 0; i < beats; i++) play(STRINGS, tone([0, 2, 4, 2][i], 50), i, 0.8, i ? 0.36 : 0.48);
      else if (full && m.bow === 'pulse') for (let i = 0; i < beats * 2; i++) play(STRINGS, tone(i % 2 ? 4 : 0, 50), i * 0.5, 0.34, i ? 0.3 : 0.46);
      else {
        // The bow stays down for two bars only when the chord does.
        const holds = b % 2 === 0 && chords[(b + 1) % 8] === chord, held = b % 2 === 1 && chords[b - 1] === chord, long = beats * (holds ? 2 : 1) - 0.2;
        if (!held) { play(STRINGS, tone(0, 50), 0, long, 0.5); play(STRINGS, tone(4, 50), 0, long, 0.4); }
      }
      if (full && b % 2) play(STRINGS, tone(2, 62), 0, beats - 0.2, 0.3);
    }
    if (!leads(BELLS) && b % 4 === 0) play(BELLS, tone(0, 74), 0, beats, 0.45);
    if (!leads(BRASS) && full && b >= 4) play(BRASS, tone(b % 2 ? 2 : 0, 50), 0, beats - 0.3, 0.38);
    if (!leads(PIANO)) { const keys = full ? m.keys : [0, 4, 7], step = keys.length > beats ? 0.5 : 1; for (let i = 0; i * step < beats; i++) play(PIANO, tone(keys[i % keys.length], 50), i * step, Math.min(1, beats - i * step), i ? 0.32 : 0.45); }
    if (b === 0) play(RADIO, 38, 0, 9, 0.45);
    if (b % 4 === 2) for (const at of [0, 0.25, 0.75]) play(RADIO, tone(4, 74), 1 + at, 0.2, 0.25);
    // In its own age the radio finds the tune and sends it on, a beat late.
    if (m === MANNER[RADIO] && full && b % 2 === 0) { const [first] = this.line[b]; if (first[0] !== null) play(RADIO, pitch(BRIGHT, first[0], 74), 1, 0.3, 0.3); }
  }

  /** Someone is out there: a slow heart, a held fifth, and no tune. */
  private watch(b: number, notes: Note[], play: Play): Bar {
    if (b === 0) this.war = Math.floor(this.roll() * WATCHES.length);
    const call = WATCHES[this.war][(b / 2) % 4];
    play(DRUM, 38, 0, 1, 0.6); play(DRUM, 38, 0.5, 1, 0.4);
    if (b % 2 === 0) { play(STRINGS, 38, 0, 7.6, 0.55); play(STRINGS, b % 4 ? 46 : 45, 0, 7.6, 0.4); if (call) play(FLUTE, call, 1, 3.4, 0.5); }
    if (b % 4 === 1) play(BRASS, 50, this.roll() < 0.5 ? 2 : 1, 1.8, 0.35);
    if (b % 4 === 3) { play(BELLS, 62, 0, 4, 0.4); if (this.roll() < 0.5) for (const at of [2.5, 3, 3.5]) play(DRUM, 43, at, 0.5, 0.2 + at * 0.05); }
    play(PIANO, 38, 2, 2, 0.4);
    if (b % 4 === 0) play(RADIO, 38, 0, 6, 0.6);
    return { beats: 4, bpm: 90, notes };
  }

  private battle(b: number, notes: Note[], play: Play): Bar {
    if (this.lull !== 'none') return this.smoulder(b, notes, play);
    const { chords, bars } = WAR[this.war], chord = chords[b], tone = (n: number, home: number): number => pitch(DARK, chord + n, home), bridge = this.length === 4;
    for (const [at, midi, loud] of FIGHTS[this.fight]) play(DRUM, midi, at, 0.5, loud);
    if (b % 4 === 3) for (const at of [3, 3.25, 3.75]) play(DRUM, 50, at, 0.3, 0.5);
    // Three, three and two: an uneven step that keeps pushing on.
    for (let i = 0; i < 8; i++) play(STRINGS, tone(i === 3 || i === 6 ? 4 : 0, 50), i * 0.5, 0.36, i === 0 || i === 3 || i === 6 ? 0.75 : 0.45);
    for (const at of [0, 1.5, 3]) { play(PIANO, tone(0, 38), at, 0.6, 0.7); play(PIANO, tone(7, 38), at, 0.6, 0.5); }
    // Brass takes the tune when there is any. The flute has it before that.
    const loudest = bridge && this.had[DRUM] ? undefined : [BRASS, FLUTE].find(who => this.had[who]), line = this.count < WAR.length ? bars[b] : this.vary(bars[b]);
    if (loudest === BRASS) this.tune(line, DARK, 62, BRASS, 0.8, play, 0.85);
    else if (loudest === FLUTE) this.tune(line, DARK, 74, FLUTE, 0.85, play, 0.6);
    // Alone or behind the brass, the flute is a shrill call.
    if (loudest !== FLUTE && b % 2) for (let i = 0; i < 4; i++) play(FLUTE, tone(i % 2 ? 4 : 2, 74), 2 + i * 0.5, 0.3, 0.6);
    // Between two tunes the brass only calls, once from each side.
    if (bridge && b % 2 === 0) for (const [at, n] of [[0, 0], [1.5, 0], [2, 4]] as const) play(BRASS, tone(n, 50), at, at > 1.6 ? 1.6 : 0.4, 0.6);
    if (b % 4 === 0) play(BELLS, 62, 0, 4, 0.8);
    if (b % 2 === 0) for (let i = 0; i < 6; i++) play(RADIO, 77, 1 + i * 0.25, 0.15, 0.35);
    return { beats: 4, bpm: 116, notes, tune: bridge ? undefined : `war ${this.war}` };
  }

  /** War that has gone on for a while: the drums and the low bows, or a drum far away. */
  private smoulder(b: number, notes: Note[], play: Play): Bar {
    if (this.lull === 'still') { if (b % 2 === 0) { play(DRUM, 38, 0, 1, 0.45); play(DRUM, 38, 0.75, 1, 0.25); } if (b === this.war || b === 7) this.tune(this.line[b], DARK, 74, FLUTE, 0.32, play, 0.9); return { beats: 4, bpm: 116, notes }; }
    for (const [at, midi, loud] of [[0, 38, 0.7], [1.5, 38, 0.4], [2, 43, 0.45], [3.5, 43, 0.3]] as const) play(DRUM, midi, at, 1, loud);
    play(STRINGS, pitch(DARK, this.chords[b], 38), 0, 3.8, 0.6);
    // Whoever is not blowing the attack has a few slow notes to themselves.
    this.tune(this.line[b], DARK, 74, this.had[FLUTE] ? FLUTE : PIANO, 0.42, play, 0.95);
    if (b % 4 === 3) play(BRASS, 50, 1, 2.6, 0.4);
    if (b % 2 === 0) for (const at of [0.5, 1.5, 3]) play(PIANO, 38, at, 0.6, 0.45);
    if (b === 0) { play(BELLS, 62, 0, 4, 0.6); play(RADIO, 38, 0, 8, 0.5); }
    return { beats: 4, bpm: 116, notes };
  }

  /** A town and those who want it: a ram's slow swing, bows that shiver, and a chant that belongs to neither. */
  private siege(b: number, notes: Note[], play: Play): Bar {
    const chord = this.chords[b], tone = (n: number, home: number): number => pitch(DARK, chord + n, home), swell = 0.24 + (b % 4) * 0.07;
    for (const [at, midi, loud] of [[0, 38, 1], [0.12, 43, 0.7], [2, 38, 0.8], [2.12, 43, 0.55], [3.5, 43, 0.35]] as const) play(DRUM, midi, at, 1, loud);
    for (let i = 0; i < 16; i++) play(STRINGS, tone(i % 2 ? 4 : 0, i % 8 < 4 ? 50 : 38), i * 0.25, 0.22, swell + (i % 4 ? 0 : 0.12));
    play(PIANO, tone(0, 38), 0, 3.5, 0.75); play(PIANO, tone(4, 38), 2, 1.8, 0.45);
    // The chant goes to the brass, or to the flute when there is nobody else, low in its reach.
    const chants = this.had[BRASS] ? BRASS : FLUTE;
    this.tune(this.line[b], DARK, chants === BRASS ? 50 : 74, chants, 0.75, play, 0.92);
    if (chants === BRASS && b % 4 === 1) play(FLUTE, tone(4, 74), 1, 2.6, 0.45);
    // With nobody to drum, the flute beats time under its own breath.
    if (!this.had[DRUM] && !this.had[STRINGS]) for (let i = 0; i < 8; i++) play(FLUTE, 74, i * 0.5, 0.16, i % 4 ? 0.3 : 0.6);
    if (b % 2 === 0) play(BELLS, 62, 0, 4, 0.7);
    if (b % 4 === 0) play(RADIO, 38, 0, 5, 0.7);
    if (b % 2) for (const at of [0, 0.5, 0.75, 1.5]) play(RADIO, 74, 1 + at, 0.18, 0.3);
    return { beats: 4, bpm: 72, notes, tune: 'siege' };
  }

  /** The gates stand open. Everyone climbs the scale together, and nobody comes home until it ends. */
  private turning(b: number, notes: Note[], play: Play): Bar {
    const step = LADDERS[this.count % LADDERS.length][b];
    if (b % 2 === 0) { play(STRINGS, 45, 0, 7.6, 0.5); play(STRINGS, pitch(BRIGHT, 1 + b / 2, 57), 0, 7.6, 0.45); play(RADIO, 38, 0, 6, 0.5); play(BRASS, b % 4 ? 57 : 50, 0, 3.8, 0.3); }
    play(FLUTE, pitch(BRIGHT, step, 74), 0, 3.4, 0.55);
    play(BELLS, pitch(BRIGHT, step, 74), 0, 4, 0.4);
    for (let i = 0; i < 4; i++) play(PIANO, pitch(BRIGHT, [0, 3, 4, 7][i], 62), i, 1, 0.35);
    for (let i = 0; i < 8; i++) play(DRUM, 43, i * 0.5, 0.5, 0.15 + b * 0.035 + (i % 4 ? 0 : 0.12));
    return { beats: 4, bpm: 84, notes };
  }

  /** The river again, broad and in the open third: once with a few, once with all, and then only the land. */
  private victory(s: Scene, b: number, notes: Note[], play: Play): Bar {
    if (this.count > 1) return { beats: 3, bpm: 60, notes };
    const chord = GLADLY[b], tone = (n: number, home: number): number => pitch(GLAD, chord + n, home), full = this.count === 1, line = SHARED.river.bars[b];
    const first = [BRASS, STRINGS, FLUTE].find(who => s.players[who]) ?? s.players.indexOf(true);
    this.tune(line, GLAD, homeOf(first), first, 1, play);
    if (full) for (const who of [FLUTE, STRINGS, PIANO, BELLS]) if (who !== first) this.tune(line, GLAD, homeOf(who), who, 0.6, play);
    for (const [at, midi, loud] of [[0, 38, 0.9], [1, 43, 0.4], [2, 43, 0.5], [2.5, 50, 0.4]] as const) play(DRUM, midi, at, 1, full ? loud : loud * 0.6);
    if (first !== STRINGS || full) for (const n of [0, 4]) play(STRINGS, tone(n, 50), 0, 2.8, 0.5);
    if (full) play(BRASS, tone(b % 2 ? 4 : 0, 50), 0, 2.7, 0.5);
    for (const [i, n] of [0, 4, 7, 9, 7, 4].entries()) play(PIANO, tone(n, 50), i * 0.5, 0.8, i ? 0.4 : 0.6);
    if (b % 2 === 0) play(BELLS, tone(0, 74), 0, 3, 0.6);
    if (b === 0) play(RADIO, 38, 0, 9, 0.4);
    return { beats: 3, bpm: 84, notes, tune: 'river' };
  }

  /** The river, slow and dark, by those who were there at the start. Nothing follows. */
  private defeat(b: number, notes: Note[], play: Play): Bar {
    if (this.count > 0) return { beats: 3, bpm: 60, notes };
    this.tune(SHARED.river.bars[b], DARK, 74, FLUTE, 0.7, play);
    if (b % 2 === 0) play(STRINGS, pitch(DARK, SHARED.river.chords[b], 38), 0, 5.8, 0.5);
    if (b % 4 === 0) play(BELLS, 62, 0, 3, 0.6);
    return { beats: 3, bpm: 56, notes, tune: 'river' };
  }

  /** What the whole game is about, in three minutes: one plays, then two, and with each age one more, until they leave as they came. */
  private title(s: Scene, b: number, notes: Note[]): Bar {
    const step = this.count % (OWN.length + 3), age = Math.min(step, OWN.length - 1), after = step - OWN.length;
    // At the end the first flute is alone with the tune it began with, and then it is quiet.
    const here = after < 0 ? s.players.map((p, i) => p && i <= age) : after === 0 ? s.players.map((p, i) => p && i % 2 === 0) : s.players.map((_, i) => i === FLUTE);
    if (after === 2) return { beats: 3, bpm: 60, notes };
    const own = after < 0 ? OWN[age] : { ...SHARED.river, name: 'river' }, who = after < 0 && LEADS.some(([w]) => w === age) ? age : after === 0 ? STRINGS : age === RADIO ? PIANO : FLUTE;
    if (b === 0) { this.line = this.take(own.name); this.chords = own.chords; this.beats = own.beats ?? 3; }
    const play: Play = (w, midi, at, long, loud) => { if (here[w]) notes.push({ who: w, midi, at, long, loud: loud * (0.92 + this.roll() * 0.12) }); };
    this.accompany(TITLE_MANNER, b, here[who] ? [who, homeOf(who)] : [FLUTE, homeOf(FLUTE)], true, play);
    return { beats: this.beats, bpm: this.beats === 3 ? 72 : 84, notes, tune: own.name };
  }

  private chronicle(b: number, lead: Lead, notes: Note[], play: Play): Bar {
    const { beats } = this, bar: Bar = { beats, bpm: 60, notes }, chord = this.chords[b], tone = (n: number, home: number): number => pitch(BRIGHT, chord + n, home);
    if (b === 6) return bar;
    if (b < 4 && lead) this.tune(this.line[b], BRIGHT, lead[1], lead[0], 0.6, play);
    if (b % 2 === 0 && lead?.[0] !== STRINGS) { const long = (this.chords[b + 1] === chord ? 2 * beats : beats) - 0.2; play(STRINGS, tone(0, 38), 0, long, 0.45); play(STRINGS, tone(4, 38), 0, long, 0.32); }
    if (b === 0) { play(DRUM, 38, 0, 1, 0.3); play(DRUM, 38, 0.6, 1, 0.18); play(RADIO, 38, 0, 6, 0.35); }
    if (b >= 4 && lead?.[0] !== PIANO) for (const [i, n] of [0, 4, 7].entries()) play(PIANO, tone(n, 50), i, beats - i, 0.3);
    if (b === 4) { play(BELLS, tone(0, 74), 0, beats, 0.35); play(BRASS, tone(0, 50), 0, beats - 0.3, 0.2); }
    // A breath of the first flute answers whoever remembered.
    if (b === 5 && lead?.[0] !== FLUTE) play(FLUTE, tone(4, 74), 0, beats - 0.5, 0.3);
    return { ...bar, tune: this.tuneName };
  }
}
/** Chords that suit the river in its glad form. */
const GLADLY = [0, 3, 4, 6, 3, 3, 0, 0] as const;
const TITLE_MANNER: Manner = { bpm: 76, three: MANNER[1].three, four: MANNER[2].four, bow: 'hold', keys: [0, 4, 7, 9, 7, 4] };
type Lead = readonly [who: number, home: number] | null;
type Play = (who: number, midi: number, at: number, long: number, loud: number) => void;
