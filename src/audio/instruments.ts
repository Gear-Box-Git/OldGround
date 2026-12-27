/**
 * The band: one instrument for each age, made the same way as every other
 * sound. Each is sampled every few notes and bent to reach those between.
 */
import { dice, Filter, held, swell, Tape, type Dice, type Mode } from './dsp.ts';
import { bronze } from './sounds.ts';

const TAU = Math.PI * 2;
export const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

interface Instrument {
  /** MIDI notes, first and last, and how far apart the samples are. */
  low: number; high: number; step: number;
  /** Seconds to die away once a note is let go. */
  release: number;
  /** Loudness in the band, in decibels, and where it sits. */
  db: number; pan: number; echo: number;
  make: (hz: number, roll: Dice) => Tape;
}

/** In the order of the ages, so instrument 3 belongs to age 3. */
export const BAND: readonly Instrument[] = [
  { // Reed Age: a reed flute, half breath
    low: 69, high: 90, step: 3, release: 0.12, db: -19, pan: -0.15, echo: 0.5,
    make: (hz, roll) => {
      const t = new Tape(3.6), air = new Filter(hz * 2, 3);
      t.sing(0, { hz: q => hz * (1 - 0.025 * Math.exp(-q * 30)) * (1 + 0.0055 * Math.sin(TAU * 4.9 * q) * Math.min(1, Math.max(0, q - 0.25) / 0.5)), length: 3.6, amp: 0.5, count: 7, attack: 0.055, release: 0.3, harmonics: (n, q) => [1, 0.3, 0.2, 0.06, 0.05, 0.02, 0.015][n - 1] * (n === 1 ? 1 : 0.7 + 0.3 * Math.sin(TAU * 4.9 * q)) });
      return t.lay(0, 3.6, q => air.run(roll() * 2 - 1).band * (0.05 + 0.22 * Math.exp(-q * 28)) * held(q, 3.6, 0.01, 0.3)).finish();
    },
  },
  { // Bronze Age: a frame drum. Low notes are the middle of the skin, high ones the rim
    low: 38, high: 50, step: 6, release: 0.4, db: -22, pan: 0.1, echo: 0.25,
    make: (hz, roll) => {
      const rim = hz > 110, body: Mode[] = rim ? [[240, 0.16, 0.7], [382, 0.1, 0.6], [610, 0.07, 0.5], [890, 0.05, 0.35]] : [[hz, 0.7, 1], [hz * 1.59, 0.35, 0.45], [hz * 2.3, 0.2, 0.3], [hz * 3.2, 0.1, 0.15]];
      return new Tape(1).strike(0, body, 1, 0.001).rush(0, roll, { from: rim ? 3200 : 700, decay: rim ? 0.05 : 0.03, amp: rim ? 0.5 : 0.35 }).finish();
    },
  },
  { // Road Age: bowed strings, three players a hair apart
    low: 38, high: 78, step: 4, release: 0.35, db: -23, pan: 0.3, echo: 0.45,
    make: (hz, roll) => {
      const t = new Tape(5.2);
      for (const off of [-0.0035, 0.0005, 0.004]) { const beat = 4.8 + roll() * 0.9, lean = roll() * TAU; t.sing(roll() * 0.02, { hz: q => hz * (1 + off) * (1 + 0.004 * Math.sin(TAU * beat * q + lean) * Math.min(1, q / 0.6)), length: 5.1, amp: 0.3, count: 18, attack: 0.13, release: 0.4, harmonics: (n, q) => (1 / n) * Math.exp(-((n * hz) / 2600) * (1.5 - Math.min(0.5, q))) }); }
      return t.filter(110, 'high').finish();
    },
  },
  { // Bell Age: bells
    low: 62, high: 86, step: 4, release: 1.6, db: -22.5, pan: -0.4, echo: 0.6,
    make: hz => new Tape(4).strike(0, bronze(hz, 0.8), 1, 0.002).finish(0.9, 0.4),
  },
  { // Engine Age: brass, which brightens as it is blown
    low: 45, high: 74, step: 4, release: 0.14, db: -22, pan: 0.45, echo: 0.4,
    make: (hz, roll) => {
      const t = new Tape(3.8);
      for (const off of [-0.002, 0.0025]) { const beat = 4.6 + roll(); t.sing(0, { hz: q => hz * (1 + off) * (1 - 0.02 * Math.exp(-q * 25)) * (1 + 0.003 * Math.sin(TAU * beat * q) * Math.min(1, q)), length: 3.8, amp: 0.4, count: 16, attack: 0.045, release: 0.25, harmonics: (n, q) => Math.exp(-(n - 1) * (0.34 + 0.6 * Math.exp(-q * 14) + hz / 1500)) }); }
      return t.finish();
    },
  },
  { // Flight Age: a piano, its overtones a little sharp as in a real one
    low: 38, high: 86, step: 4, release: 0.3, db: -22, pan: -0.3, echo: 0.3,
    make: (hz, roll) => {
      const t = new Tape(3.8), long = 3.6 * Math.min(1.1, (260 / hz) ** 0.35);
      for (const off of [0.9994, 1.0005]) t.strike(0, Array.from({ length: 14 }, (_, i): Mode => { const n = i + 1; return [hz * off * n * Math.sqrt(1 + 0.0004 * n * n), long / (1 + i * 0.32), Math.abs(Math.sin(n * TAU / 16)) * n ** -0.9 * Math.exp((-n * hz) / 3800)]; }), 1, 0.0015);
      return t.rush(0, roll, { from: 900, decay: 0.03, amp: 0.12 }).finish(0.9, 0.2);
    },
  },
  { // Signal Age: a radio between stations. Low notes hum, high ones are the signal
    low: 38, high: 86, step: 8, release: 0.25, db: -28, pan: 0, echo: 0.3,
    make: (hz, roll) => {
      const t = new Tape(5), hum = hz < 200, air = new Filter(hum ? 1500 : 2600, 1.2);
      if (hum) { t.sing(0, { hz, length: 5, amp: 0.5, count: 9, attack: 0.5, release: 0.8, harmonics: (n, q) => (n % 2 ? 0.8 : 0.35) / n * (1 + 0.25 * Math.sin(TAU * 0.7 * q + n)) }); let drift = 0; t.lay(0, 5, q => { drift += (1200 + 500 * Math.sin(q * 1.3)) / 32000; return Math.sin(TAU * drift) * 0.012 * held(q, 5, 1, 1); }); }
      else t.lay(0, 0.5, q => Math.sin(TAU * hz * q) * swell(q, 0.004, 0.4) * 0.6);
      return t.lay(0, hum ? 5 : 0.3, q => air.run(roll() * 2 - 1).band * 0.09 * (roll() < 0.0006 ? 9 : 1) * held(q, hum ? 5 : 0.3, hum ? 0.4 : 0.01, hum ? 0.8 : 0.2)).finish();
    },
  },
];

export const samplesOf = (i: Instrument): number[] => { const out: number[] = []; for (let m = i.low; m < i.high + i.step; m += i.step) out.push(m); return out; };
export const makeNote = (who: number, midi: number): Tape => BAND[who].make(hertz(midi), dice(who * 1000 + midi));
