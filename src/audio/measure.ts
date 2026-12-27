/**
 * Listens with numbers. Nobody on this project can promise to have heard every
 * sound in every build, so these say what can be said without ears: how loud,
 * how sharp, how much a small loudspeaker loses, and how alike two sounds are.
 */
import { loudness, RATE } from './dsp.ts';

const N = 1024, HOP = 512;
/** Bands a little under a third of an octave wide, 60 Hz to 14 kHz. */
const BANDS = 26, LOW = 60, HIGH = 14000;
const edge = (i: number): number => LOW * (HIGH / LOW) ** (i / BANDS);
const middle = (i: number): number => Math.sqrt(edge(i) * edge(i + 1));
const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

/** In place. The length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len / 2;
    for (let k = 0; k < half; k++) {
      const a = (-2 * Math.PI * k) / len, c = Math.cos(a), s = Math.sin(a);
      for (let i = k; i < n; i += len) { const q = i + half, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[i] - x; im[q] = im[i] - y; re[i] += x; im[i] += y; }
    }
  }
}

/** Power in each band, one row for each step of 16 ms. */
export function bands(d: Float32Array, rate = RATE): Float64Array[] {
  const rows: Float64Array[] = [], re = new Float64Array(N), im = new Float64Array(N);
  for (let at = 0; at === 0 || at + N / 2 <= d.length; at += HOP) {
    for (let i = 0; i < N; i++) { re[i] = (d[at + i] ?? 0) * HANN[i]; im[i] = 0; }
    fft(re, im);
    const row = new Float64Array(BANDS);
    for (let k = 1; k < N / 2; k++) { const b = Math.floor((BANDS * Math.log((k * rate) / N / LOW)) / Math.log(HIGH / LOW)); if (b >= 0 && b < BANDS) row[b] += (re[k] ** 2 + im[k] ** 2) / N ** 2; }
    rows.push(row);
  }
  return rows;
}

/** How much quieter ears find a pitch than 1 kHz, as a share of its power (the A curve). */
function heard(hz: number): number {
  const f = hz * hz, r = (12194 ** 2 * f * f) / ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2));
  return (r * 1.2589) ** 2;
}

export interface Measure {
  seconds: number;
  /** Loudness as the mixer counts it. */
  loud: number; peak: number;
  /** Share of what is heard that lies between 2.3 and 6 kHz, where ears tire first. */
  sharp: number;
  /** Share of its power under 150 Hz, which the loudspeaker of a laptop hardly plays. */
  deep: number;
  /** Samples in a row at the very top: a cut-off wave. */
  flat: number;
  rows: Float64Array[];
}
export function measure(d: Float32Array): Measure {
  const rows = bands(d);
  let all = 0, raw = 0, sharp = 0, deep = 0, peak = 0, flat = 0, run = 0;
  for (const r of rows) r.forEach((p, b) => { const hz = middle(b), h = p * heard(hz); all += h; raw += p; if (hz > 2300 && hz < 6000) sharp += h; if (hz < 150) deep += p; });
  for (const x of d) peak = Math.max(peak, Math.abs(x));
  for (let i = 1; i < d.length; i++) { run = d[i] === d[i - 1] && Math.abs(d[i]) > peak * 0.98 ? run + 1 : 0; flat = Math.max(flat, run); }
  return { seconds: d.length / RATE, loud: loudness(d), peak, sharp: sharp / (all || 1), deep: deep / (raw || 1), flat, rows };
}

/**
 * How alike two sounds are, 0 to 1, over their first two seconds. 1 is the same
 * sound. It compares which pitches are strong and when, whatever the loudness.
 */
export function alike(a: Measure, b: Measure): number {
  const slices = 24, each = Math.round((2 * RATE) / HOP / slices), shape = (m: Measure): number[] => {
    const out: number[] = [];
    let top = 1e-12;
    for (let s = 0; s < slices; s++) for (let k = 0; k < BANDS; k++) { let p = 0; for (let i = 0; i < each; i++) p += m.rows[s * each + i]?.[k] ?? 0; p *= heard(Math.max(150, middle(k))); out.push(p); top = Math.max(top, p); }
    // Forty decibels under the loudest is as good as silent.
    return out.map(p => Math.max(0, 1 + Math.log10(p / top + 1e-12) / 4));
  };
  const x = shape(a), y = shape(b);
  // What nearly all sounds share, a strong middle, says nothing, so only what differs from the average counts.
  const mean = (v: number[]): number => v.reduce((p, q) => p + q, 0) / v.length, mx = mean(x), my = mean(y);
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < x.length; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) ** 2; yy += (y[i] - my) ** 2; }
  return Math.max(0, xy / (Math.sqrt(xx * yy) || 1));
}
