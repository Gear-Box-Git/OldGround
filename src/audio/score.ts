/**
 * Writes the music, one bar at a time. The tunes are this game's own. What the
 * nation has buried decides who plays, and what is happening decides how.
 */
import { capitalOf } from '../sim/geometry.ts';
import type { World } from '../sim/index.ts';
import { dice, type Dice } from './dsp.ts';
import type { Tension } from './ears.ts';

/** `who` is the age an instrument belongs to. Times are in beats from the start of the bar. */
export interface Note { who: number; midi: number; at: number; long: number; loud: number }
export interface Bar { beats: number; bpm: number; notes: Note[] }
export type Mood = 'peace' | 'watch' | 'war' | 'turning';
export interface Scene { players: readonly boolean[]; mood: Mood }

const [FLUTE, DRUM, STRINGS, BELLS, BRASS, PIANO, RADIO] = [0, 1, 2, 3, 4, 5, 6];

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
  const t = capitalOf(world, me);
  if (!t || world.outcome) return null;
  return { players: playersOf(world, me), mood: tension === 2 ? 'war' : t.turning ? 'turning' : tension === 1 ? 'watch' : 'peace' };
}

// ---------------------------------------------------------------- tunes

/** Steps of the scale and beats. A null step is a rest. */
type Line = readonly (readonly [step: number | null, beats: number])[];
interface Tune { chords: readonly number[]; bars: readonly Line[] }

const PEACE: Record<'river' | 'hill' | 'road' | 'ford' | 'fold' | 'ash' | 'lantern', Tune> = {
  river: { chords: [0, 0, 6, 6, 3, 3, 0, 0], bars: [[[0, 2], [4, 1]], [[3, 1], [2, 1], [1, 1]], [[1, 2], [3, 1]], [[-1, 2], [null, 1]], [[5, 1], [4, 1], [3, 1]], [[5, 1.5], [6, 0.5], [5, 1]], [[4, 2], [2, 1]], [[0, 2], [null, 1]]] },
  hill: { chords: [2, 2, 6, 6, 3, 3, 0, 0], bars: [[[4, 1], [4, 0.5], [6, 0.5], [7, 1]], [[6, 2], [4, 1]], [[3, 1], [1, 1], [3, 1]], [[4, 2], [3, 1]], [[5, 2], [7, 1]], [[8, 0.5], [7, 0.5], [5, 1], [3, 1]], [[4, 1], [2, 1], [1, 1]], [[0, 2], [null, 1]]] },
  road: { chords: [0, 4, 2, 6, 3, 0, 4, 0], bars: [[[4, 1.5], [3, 0.5], [2, 1]], [[1, 2], [null, 1]], [[2, 1], [4, 1], [6, 1]], [[6, 1], [5, 0.5], [3, 0.5], [1, 1]], [[3, 1], [5, 1], [7, 1]], [[7, 1.5], [6, 0.5], [4, 1]], [[4, 1], [1, 1], [-1, 1]], [[0, 2], [null, 1]]] },
  ford: { chords: [0, 0, 3, 3, 6, 6, 4, 0], bars: [[[0, 1], [2, 1], [4, 1]], [[4, 2], [2, 1]], [[5, 1.5], [4, 0.5], [3, 1]], [[3, 2], [null, 1]], [[1, 1], [3, 1], [6, 1]], [[8, 1], [6, 1], [3, 1]], [[4, 1.5], [3, 0.5], [1, 1]], [[0, 2], [null, 1]]] },
  fold: { chords: [2, 6, 3, 0, 2, 6, 4, 0], bars: [[[6, 2], [4, 1]], [[3, 1], [1, 1], [3, 1]], [[5, 1], [3, 1], [5, 1]], [[4, 2], [null, 1]], [[6, 1], [7, 1], [6, 1]], [[8, 1.5], [6, 0.5], [3, 1]], [[4, 1], [1, 1], [3, 1]], [[0, 2], [null, 1]]] },
  ash: { chords: [0, 0, 4, 4, 3, 3, 4, 0], bars: [[[0, 1.5], [1, 0.5], [2, 1]], [[4, 2], [null, 1]], [[1, 1.5], [0, 0.5], [-1, 1]], [[-3, 2], [null, 1]], [[0, 1], [3, 1], [5, 1]], [[5, 1], [4, 1], [3, 1]], [[4, 1], [3, 1], [1, 1]], [[0, 2], [null, 1]]] },
  lantern: { chords: [3, 3, 0, 0, 6, 6, 4, 0], bars: [[[3, 1], [5, 1], [7, 1]], [[7, 1.5], [6, 0.5], [5, 1]], [[4, 2], [2, 1]], [[2, 1], [1, 1], [0, 1]], [[1, 1], [3, 1], [1, 1]], [[-1, 2], [1, 1]], [[4, 1], [6, 1], [4, 1]], [[0, 2], [null, 1]]] },
};
type TuneName = keyof typeof PEACE;
const TUNES = Object.keys(PEACE) as TuneName[];
/** Two tunes, room to breathe, two more, then silence, so an hour of it never wears thin. */
const ORDER = ['tune', 'tune', 'breath', 'tune', 'tune', 'silence'] as const;
const WAR: readonly Tune[] = [
  { chords: [0, 0, 5, 6, 0, 3, 5, 4], bars: [[[0, 1.5], [0, 0.5], [2, 1], [4, 1]], [[4, 2], [null, 2]], [[5, 1.5], [4, 0.5], [2, 1], [0, 1]], [[1, 3], [null, 1]], [[7, 1.5], [6, 0.5], [4, 1], [2, 1]], [[3, 2], [5, 2]], [[5, 1], [4, 1], [2, 1], [3, 1]], [[1, 1], [-1, 1], [1, 2]]] },
  { chords: [0, 3, 0, 5, 6, 6, 4, 0], bars: [[[7, 1], [4, 1], [7, 0.5], [8, 0.5], [9, 1]], [[7, 1.5], [5, 0.5], [3, 2]], [[4, 1], [2, 1], [0, 2]], [[5, 1.5], [4, 0.5], [2, 2]], [[3, 1], [6, 1], [8, 1], [6, 1]], [[8, 3], [null, 1]], [[8, 1.5], [7, 0.5], [4, 1], [1, 1]], [[0, 2], [null, 2]]] },
  { chords: [0, 0, 3, 3, 5, 6, 0, 4], bars: [[[4, 0.5], [4, 0.5], [4, 1], [2, 1], [0, 1]], [[2, 3], [null, 1]], [[3, 0.5], [3, 0.5], [3, 1], [5, 1], [7, 1]], [[5, 3], [null, 1]], [[7, 1], [5, 1], [2, 2]], [[8, 1], [6, 1], [3, 2]], [[4, 1.5], [3, 0.5], [2, 1], [0, 1]], [[1, 2], [null, 2]]] },
];

/** D, with a bright sixth in peace and a dark one in war. */
const BRIGHT = [0, 2, 3, 5, 7, 9, 10], DARK = [0, 2, 3, 5, 7, 8, 10];
const pitch = (scale: readonly number[], step: number, home: number): number => home + 12 * Math.floor(step / 7) + scale[((step % 7) + 7) % 7];
/** Who can carry a tune, and the D it starts from. */
const LEADS: readonly (readonly [who: number, home: number])[] = [[FLUTE, 74], [STRINGS, 62], [PIANO, 74], [BRASS, 62], [BELLS, 74]];

export class Composer {
  private readonly roll: Dice;
  private mood: Mood | null = null;
  private bar = 0;
  /** Bars in this phrase. */
  private length = 8;
  private part: number;
  private tuneName: TuneName = 'river';
  private past: TuneName[] = [];
  private war = 0;
  private lead = -1;
  private bpm = 82;
  /** Players sitting this phrase out. */
  private resting: readonly boolean[] = [];
  private had: readonly boolean[] = [];

  constructor(seed: number) { this.roll = dice(seed); this.part = this.roll() < 0.5 ? 0 : 3; }

  private pick<T>(from: readonly T[]): T { return from[Math.floor(this.roll() * from.length)]; }

  /** A new phrase: another tune, another leader, another few to accompany. */
  private phrase(s: Scene, tune?: TuneName, lead?: number): void {
    this.bar = 0; this.length = 8;
    this.tuneName = tune ?? this.pick(TUNES.filter(t => !this.past.includes(t)));
    this.past = [...this.past, this.tuneName].slice(-3);
    const can = LEADS.map(([who]) => who).filter(who => s.players[who]), others = can.filter(who => who !== this.lead);
    this.lead = lead ?? (can.length ? this.pick(others.length ? others : can) : -1);
    this.bpm = 77 + Math.floor(this.roll() * 11);
    const many = s.players.filter(Boolean).length > 2;
    this.resting = s.players.map((_, who) => many && who !== this.lead && this.roll() < 0.22);
    if (s.mood === 'peace' && ORDER[this.part] === 'silence') this.length = 5 + Math.floor(this.roll() * 8);
    if (s.mood === 'war') this.war = (this.war + 1 + Math.floor(this.roll() * (WAR.length - 1))) % WAR.length;
  }

  next(s: Scene): Bar {
    const come = s.players.findIndex((p, i) => p && this.had.length > 0 && !this.had[i]);
    this.had = [...s.players];
    const changed = s.mood !== this.mood, back = changed && this.mood !== null;
    this.mood = s.mood;
    // A new instrument is introduced by giving it the main tune.
    if (come >= 0) { this.part = 0; this.phrase(s, 'river', LEADS.some(([who]) => who === come) ? come : undefined); }
    // Peace after trouble brings a new tune, never the first bars of the last one again.
    else if (changed) { if (back && s.mood === 'peace') this.part = this.part < 3 ? 3 : 0; this.phrase(s); }
    else if (this.bar >= this.length) { if (s.mood === 'peace') this.part = (this.part + 1) % ORDER.length; this.phrase(s); }
    const lead = LEADS.find(([who]) => who === this.lead && s.players[who]) ?? LEADS.find(([who]) => s.players[who]) ?? null;
    if (lead) this.lead = lead[0];
    const notes: Note[] = [], b = this.bar++;
    const play = (who: number, midi: number, at: number, long: number, loud: number): void => { if (s.players[who] && !(s.mood === 'peace' && this.resting[who] && who !== this.lead)) notes.push({ who, midi, at, long, loud: loud * (0.92 + this.roll() * 0.12) }); };
    if (s.mood === 'peace') return this.peace(b, lead, notes, play);
    if (s.mood === 'war') return this.battle(b, notes, play);
    return s.mood === 'watch' ? this.watch(b, notes, play) : this.turning(b, notes, play);
  }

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

  private peace(b: number, lead: readonly [number, number] | null, notes: Note[], play: Play): Bar {
    const part = ORDER[this.part], full = part === 'tune', tune = PEACE[this.tuneName], chord = tune.chords[b % 8];
    const tone = (n: number, home: number): number => pitch(BRIGHT, chord + n, home), leads = (who: number): boolean => full && lead?.[0] === who;
    const bar: Bar = { beats: 3, bpm: this.bpm, notes };
    if (part === 'silence') { if (b === 0) { play(RADIO, 38, 0, 9, 0.5); play(BELLS, 74, 0, 3, 0.35); } return bar; }
    if (full && lead) this.tune(tune.bars[b], BRIGHT, lead[1], lead[0], 0.9, play);
    // With only a flute, a pause in the tune is one long breath.
    if (!leads(FLUTE)) { if (full ? b % 4 === 3 : b % 4 === 0) play(FLUTE, tone(full ? 2 : 4, 74), full ? 1 : 0, full ? 1.8 : 3.6, 0.45); }
    play(DRUM, 38, 0, 1, full ? 0.55 : 0.35);
    if (full) { if (b % 2) play(DRUM, 50, 2, 1, 0.3); if (b === 7) for (const at of [1.5, 2, 2.5]) play(DRUM, at > 2 ? 50 : 43, at, 0.5, 0.3 + at * 0.05); }
    if (!leads(STRINGS)) {
      // The bow stays down for two bars only when the chord does.
      const holds = b % 2 === 0 && tune.chords[b + 1] === chord, held = b % 2 === 1 && tune.chords[b - 1] === chord, long = holds ? 5.8 : 2.8;
      if (!held) { play(STRINGS, tone(0, 50), 0, long, 0.5); play(STRINGS, tone(4, 50), 0, long, 0.4); }
      if (full && b % 2) play(STRINGS, tone(2, 62), 0, 2.8, 0.3); }
    if (!leads(BELLS) && b % 4 === 0) play(BELLS, tone(0, 74), 0, 3, 0.45);
    if (!leads(BRASS) && full && b >= 4) play(BRASS, tone(b % 2 ? 2 : 0, 50), 0, 2.7, 0.38);
    if (!leads(PIANO)) for (const [i, n] of (full ? [0, 4, 7, 9, 7, 4] : [0, 4, 7]).entries()) play(PIANO, tone(n, 50), i * (full ? 0.5 : 1), full && i === 5 ? 0.5 : 1, i ? 0.32 : 0.45);
    if (b === 0) play(RADIO, 38, 0, 9, 0.45);
    if (b % 4 === 2) for (const at of [0, 0.25, 0.75]) play(RADIO, tone(4, 74), 1 + at, 0.2, 0.25);
    return bar;
  }

  /** Someone is out there: a slow heart, a held fifth, and no tune. */
  private watch(b: number, notes: Note[], play: Play): Bar {
    play(DRUM, 38, 0, 1, 0.6); play(DRUM, 38, 0.5, 1, 0.4);
    if (b % 2 === 0) { play(STRINGS, 38, 0, 7.6, 0.55); play(STRINGS, b % 4 ? 46 : 45, 0, 7.6, 0.4); play(FLUTE, [74, 77, 76, 72][(b / 2) % 4], 1, 3.4, 0.5); }
    if (b % 4 === 1) play(BRASS, 50, 2, 1.8, 0.35);
    if (b % 4 === 3) play(BELLS, 62, 0, 4, 0.4);
    play(PIANO, 38, 2, 2, 0.4);
    if (b % 4 === 0) play(RADIO, 38, 0, 6, 0.6);
    return { beats: 4, bpm: 90, notes };
  }

  private battle(b: number, notes: Note[], play: Play): Bar {
    const { chords, bars } = WAR[this.war], chord = chords[b], tone = (n: number, home: number): number => pitch(DARK, chord + n, home);
    for (const [at, midi, loud] of [[0, 38, 1], [0.75, 43, 0.5], [1, 50, 0.55], [1.5, 38, 0.8], [2, 38, 0.75], [2.75, 43, 0.5], [3, 50, 0.65], [3.5, 43, 0.5]] as const) play(DRUM, midi, at, 0.5, loud);
    if (b % 4 === 3) for (const at of [3, 3.25, 3.75]) play(DRUM, 50, at, 0.3, 0.5);
    // Three, three and two: an uneven step that keeps pushing on.
    for (let i = 0; i < 8; i++) play(STRINGS, tone(i === 3 || i === 6 ? 4 : 0, 50), i * 0.5, 0.36, i === 0 || i === 3 || i === 6 ? 0.75 : 0.45);
    for (const at of [0, 1.5, 3]) { play(PIANO, tone(0, 38), at, 0.6, 0.7); play(PIANO, tone(7, 38), at, 0.6, 0.5); }
    // Brass takes the tune when there is any. The flute has it before that.
    const loudest = [BRASS, FLUTE].find(who => this.had[who]);
    if (loudest === BRASS) this.tune(bars[b], DARK, 62, BRASS, 0.8, play, 0.85);
    else if (loudest === FLUTE) this.tune(bars[b], DARK, 74, FLUTE, 0.85, play, 0.6);
    // Alone or behind the brass, the flute is a shrill call.
    if (loudest !== FLUTE && b % 2) for (let i = 0; i < 4; i++) play(FLUTE, tone(i % 2 ? 4 : 2, 74), 2 + i * 0.5, 0.3, 0.6);
    if (b % 4 === 0) play(BELLS, 62, 0, 4, 0.8);
    if (b % 2 === 0) for (let i = 0; i < 6; i++) play(RADIO, 77, 1 + i * 0.25, 0.15, 0.35);
    return { beats: 4, bpm: 116, notes };
  }

  /** The gates stand open. Everyone climbs the scale together, and nobody comes home until it ends. */
  private turning(b: number, notes: Note[], play: Play): Bar {
    if (b % 2 === 0) { play(STRINGS, 45, 0, 7.6, 0.5); play(STRINGS, pitch(BRIGHT, 1 + b / 2, 57), 0, 7.6, 0.45); play(RADIO, 38, 0, 6, 0.5); play(BRASS, b % 4 ? 57 : 50, 0, 3.8, 0.3); }
    play(FLUTE, pitch(BRIGHT, b % 8, 74), 0, 3.4, 0.55);
    play(BELLS, pitch(BRIGHT, b % 8, 74), 0, 4, 0.4);
    for (let i = 0; i < 4; i++) play(PIANO, pitch(BRIGHT, [0, 3, 4, 7][i], 62), i, 1, 0.35);
    for (let i = 0; i < 8; i++) play(DRUM, 43, i * 0.5, 0.5, 0.15 + b * 0.035 + (i % 4 ? 0 : 0.12));
    return { beats: 4, bpm: 84, notes };
  }
}
type Play = (who: number, midi: number, at: number, long: number, loud: number) => void;
