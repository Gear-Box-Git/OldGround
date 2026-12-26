/**
 * The workbench every sound is made on: a strip of tape, and ways to strike,
 * blow, pluck and rustle onto it. Plain arithmetic with no browser in it, so
 * tests and the sound worker use it too.
 */

/** Dull enough for a hand-made world, and a third less to make and keep than 48 kHz. */
export const RATE = 32000;
const TAU = Math.PI * 2;

const WAVE = new Float32Array(8192).map((_, i) => Math.sin((i / 8192) * TAU));

export type Dice = () => number;
/** The same dice every time, so a sound never changes between two builds of the game. */
export function dice(seed: number): Dice {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rises over `attack` seconds, then falls to a thousandth over `decay`. */
export const swell = (t: number, attack: number, decay: number): number => (t < 0 ? 0 : t < attack ? t / attack : Math.exp((-6.9 * (t - attack)) / decay));
/** Rises, stays, and falls at the end. */
export const held = (t: number, length: number, attack: number, release: number): number => (t < 0 || t > length ? 0 : Math.min(1, t / attack, (length - t) / release));

/** A filter whose pitch can move while it runs. `low`, `band` and `high` hold the last sample. */
export class Filter {
  low = 0; band = 0; high = 0;
  private g = 0.1;
  private k = 1;
  private s1 = 0;
  private s2 = 0;
  constructor(hz: number, sharp = 0.7) { this.set(hz, sharp); }
  set(hz: number, sharp = 1 / this.k): void { this.g = Math.tan(Math.PI * Math.min(0.45, hz / RATE)); this.k = 1 / sharp; }
  /** Trapezoid steps (Zavalishin's form), which stay stable however fast the pitch moves. */
  run(x: number): this {
    const { g, k } = this, h = (x - (k + g) * this.s1 - this.s2) / (1 + g * (g + k)), v = g * h, band = v + this.s1, w = g * band;
    this.s1 = band + v; this.low = w + this.s2; this.s2 = this.low + w;
    this.high = h; this.band = band * k;
    return this;
  }
}

/** One mode of a struck thing: pitch in hertz, seconds to die away, loudness. */
export type Mode = readonly [hz: number, decay: number, amp: number];

export interface Breath { from: number; to?: number; sharp?: number; attack?: number; decay: number; amp: number; pass?: 'low' | 'band' | 'high' }
export interface Voice { hz: number | ((t: number) => number); length: number; amp: number; /** Loudness of each harmonic, over time. */ harmonics: (n: number, t: number) => number; count: number; attack?: number; release?: number }

export class Tape {
  readonly data: Float32Array<ArrayBuffer>;
  constructor(seconds: number) { this.data = new Float32Array(Math.ceil(seconds * RATE)); }
  get seconds(): number { return this.data.length / RATE; }

  /** Lays `f` on the tape from `at` for `length` seconds. */
  lay(at: number, length: number, f: (t: number, i: number) => number): this {
    const d = this.data, from = Math.max(0, Math.round(at * RATE)), n = Math.min(d.length - from, Math.ceil(length * RATE));
    for (let i = 0; i < n; i++) d[from + i] += f(i / RATE, i);
    return this;
  }

  /** Wood, clay, bronze, skin: a hit body rings in a few modes, and the high ones die first. */
  strike(at: number, modes: readonly Mode[], amp = 1, attack = 0.0008): this {
    for (const [hz, decay, a] of modes) {
      if (hz > RATE * 0.45) continue;
      // Turning a point round a circle gives a sine for four multiplications.
      const c = Math.cos((TAU * hz) / RATE), s = Math.sin((TAU * hz) / RATE), k = Math.exp(-6.9 / (decay * RATE));
      let x = 0, y = a * amp;
      this.lay(at, decay, (t) => {
        const out = x * Math.min(1, t / attack), nx = (x * c + y * s) * k;
        y = (y * c - x * s) * k; x = nx;
        return out;
      });
    }
    return this;
  }

  /** Air, dust, leaves, gravel: noise through a filter that may slide. */
  rush(at: number, roll: Dice, b: Breath): this {
    const f = new Filter(b.from, b.sharp ?? 0.7), attack = b.attack ?? 0.002, length = attack + b.decay, pass = b.pass ?? 'band', to = b.to ?? b.from;
    return this.lay(at, length, (t, i) => {
      if (to !== b.from && i % 32 === 0) f.set(b.from * (to / b.from) ** (t / length));
      return f.run(roll() * 2 - 1)[pass] * swell(t, attack, b.decay) * b.amp;
    });
  }

  /** Anything with a pitch that is held: horns, reeds, bows and throats. */
  sing(at: number, v: Voice): this {
    const phase = new Float64Array(v.count), hz = v.hz, attack = v.attack ?? 0.02, release = v.release ?? 0.08;
    const level = new Float64Array(v.count);
    return this.lay(at, v.length, (t, i) => {
      const f = typeof hz === 'number' ? hz : hz(t);
      if (i % 32 === 0) for (let n = 0; n < v.count; n++) level[n] = f * (n + 1) < RATE * 0.42 ? v.harmonics(n + 1, t) : 0;
      let out = 0;
      for (let n = 0; n < v.count; n++) {
        if (level[n] === 0) continue;
        const p = phase[n] + (f * (n + 1)) / RATE;
        phase[n] = p >= 1 ? p - 1 : p;
        // A table of sines is three times as fast, and nobody can hear the steps.
        out += WAVE[(phase[n] * 8192) | 0] * level[n];
      }
      return out * held(t, v.length, attack, release) * v.amp;
    });
  }

  /** A plucked string: a burst of noise going round and round, losing its edge. */
  pluck(at: number, hz: number, length: number, amp: number, roll: Dice, bright = 0.5): this {
    const n = RATE / hz, size = Math.floor(n), rest = n - size, line = new Float32Array(size);
    let last = 0;
    for (let i = 0; i < size; i++) line[i] = last = last * (1 - bright) + (roll() * 2 - 1) * bright;
    const keep = Math.exp(-6.9 / (length * hz));
    let p = 0, low = 0;
    return this.lay(at, length, t => {
      const a = line[p], b = line[(p + 1) % size], x = a + (b - a) * (1 - rest);
      low = low * 0.5 + x * 0.5;
      line[p] = low * keep;
      p = (p + 1) % size;
      return x * amp * Math.min(1, (length - t) / 0.05);
    });
  }

  filter(hz: number, pass: 'low' | 'band' | 'high' = 'low', sharp = 0.7): this {
    const f = new Filter(hz, sharp), d = this.data;
    for (let i = 0; i < d.length; i++) d[i] = f.run(d[i])[pass];
    return this;
  }

  /** Rounds off the loudest peaks, like a drum hit too close to the microphone. */
  warm(drive: number): this { const d = this.data; for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * drive); return this; }

  mix(other: Tape, at = 0, amp = 1): this { const o = other.data; return this.lay(at, other.seconds, (_t, i) => (o[i] ?? 0) * amp); }

  /** Sets the loudest point, removes any lean to one side, and rounds both ends so nothing clicks. */
  finish(peak = 0.9, fade = 0.012): this {
    const d = this.data;
    let mean = 0, top = 0;
    for (const x of d) mean += x / d.length;
    for (const x of d) top = Math.max(top, Math.abs(x - mean));
    const k = top > 0 ? peak / top : 0, edge = Math.min(d.length / 2, fade * RATE), start = Math.min(edge, 24);
    for (let i = 0; i < d.length; i++) d[i] = (d[i] - mean) * k * Math.min(1, i / start, (d.length - 1 - i) / edge);
    return this;
  }
}

/** Leaves quiet samples alone and bends loud ones, so nothing is cut flat. Never passes 1. */
export const soft = (x: number): number => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); };

/** A sound that goes round without a seam: the end is folded over the start. */
export function loop(seconds: number, fold: number, make: (length: number) => Tape, rms: number): Float32Array<ArrayBuffer> {
  const d = make(seconds + fold).data, n = Math.round(seconds * RATE), f = Math.round(fold * RATE), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = i < f && n + i < d.length ? d[i] * Math.sin((i / f) * (Math.PI / 2)) + d[n + i] * Math.cos((i / f) * (Math.PI / 2)) : d[i];
  let sum = 0;
  for (const x of out) sum += x * x;
  const k = rms / (Math.sqrt(sum / n) || 1);
  for (let i = 0; i < n; i++) out[i] = soft(out[i] * k);
  return out;
}

/**
 * How loud a sound seems: its loudest tenth of a second, with the lows counted
 * for less, as ears do. Recipes can then be mixed by intent and not by luck.
 */
export function loudness(d: Float32Array): number {
  const f = new Filter(180, 0.7), g = new Filter(1600, 0.7), n = Math.round(RATE * 0.1);
  let sum = 0, top = 0;
  const past = new Float32Array(n);
  for (let i = 0; i < d.length; i++) {
    const h = f.run(d[i]).high, x = h + g.run(h).high * 0.5, p = x * x;
    sum += p - past[i % n]; past[i % n] = p;
    if (sum > top) top = sum;
  }
  return Math.sqrt(top / n);
}
