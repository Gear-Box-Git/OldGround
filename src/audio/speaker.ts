/**
 * Plays what the ears decide. The only file that touches Web Audio.
 *
 *   beds, shots ─► world ─► air ─► step back ─┐
 *                    └────► valley (echo) ────┤
 *   news ──────────────────────────────────── ├─► all ─► limiter ─► round ─► out
 *   music ───────────────────────► step back ─┘
 */
import { Band } from './band.ts';
import { dice, RATE, soft } from './dsp.ts';
import type { Beds, Cue } from './ears.ts';
import type { Forged } from './forge.ts';
import type { Volumes } from './settings.ts';
import type { Bed, Shot } from './sounds.ts';

/** Loudness of each loop when it is all you hear. */
const BED_LEVEL: Record<Bed, number> = { wind: 0.28, meadow: 0.3, water: 0.24, town: 0.3, fire: 0.3, march: 0.36, hooves: 0.45, wheels: 0.35, battle: 0.6, rumble: 0.4, engines: 0.42, planes: 0.4, works: 0.26, under: 0.45 };
/** Turns a cue's loudness into gain. Leaves headroom for a few at once. */
const TRIM = 0.42;
const MOST_VOICES = 24;

interface Playing { gain: GainNode; pan: StereoPannerNode; dull: BiquadFilterNode }
interface Voice { ends: number; level: number; news: boolean; stop(): void }

/** Hearing is logarithmic, so half way up a slider should sound half as loud. */
const curve = (v: number): number => v * v;
/** The pitch above which distance swallows a sound. */
const clearTo = (far: number): number => 15000 * 0.045 ** far;

export class Speaker {
  readonly ctx: BaseAudioContext;
  readonly band: Band;
  private readonly music: GainNode;
  private readonly all: GainNode;
  private readonly world: GainNode;
  private readonly air: GainNode;
  private readonly aside: GainNode;
  private readonly musicAside: GainNode;
  private readonly news: GainNode;
  private readonly echo: GainNode;
  private readonly shots = new Map<Shot, { takes: AudioBuffer[]; loud: number[]; last: number }>();
  private readonly beds = new Map<Bed, Playing>();
  private voices: Voice[] = [];
  private asideUntil = 0;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const gain = (to: AudioNode, value = 1): GainNode => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.ratio.value = 14; limiter.knee.value = 6; limiter.attack.value = 0.003; limiter.release.value = 0.2;
    // The first instant of a hit is over before a limiter can act, so what is left is rounded off.
    const round = ctx.createWaveShaper(), bend = new Float32Array(2049);
    for (let i = 0; i < bend.length; i++) bend[i] = soft((i / 1024 - 1) * 2);
    round.curve = bend;
    const half = gain(round, 0.5);
    limiter.connect(half); round.connect(ctx.destination);
    this.all = gain(limiter);
    this.aside = gain(this.all);
    this.air = gain(this.aside);
    this.world = gain(this.air);
    this.news = gain(this.all);
    this.musicAside = gain(this.all);
    this.music = gain(this.musicAside);
    this.band = new Band(ctx, this.music);
    const valley = ctx.createConvolver();
    valley.buffer = this.valley();
    valley.connect(this.world);
    this.echo = gain(valley);
  }

  /** The echo of a wide valley: nothing for a moment, then a soft tail that loses its top. */
  private valley(): AudioBuffer {
    const rate = this.ctx.sampleRate, b = this.ctx.createBuffer(2, 2.2 * rate, rate);
    for (let side = 0; side < 2; side++) {
      const d = b.getChannelData(side), roll = dice(side + 5);
      let low = 0;
      for (let i = 0; i < d.length; i++) { const t = i / rate, k = 0.5 * Math.exp(-t * 2.2) + 0.03; low += (roll() * 2 - 1 - low) * k; d[i] = t < 0.03 ? 0 : low * Math.exp(-t * 3) * Math.min(1, (t - 0.03) / 0.04); }
    }
    return b;
  }

  /** Takes a finished sound from the worker. */
  receive(f: Forged): void {
    if (f.kind === 'note') { this.band.receive(f.who, f.midi, f.data, f.loud); return; }
    const buffer = (...sides: Float32Array<ArrayBuffer>[]): AudioBuffer => { const b = this.ctx.createBuffer(sides.length, sides[0].length, RATE); sides.forEach((d, i) => b.copyToChannel(d, i)); return b; };
    if (f.kind === 'shot') { this.shots.set(f.name, { takes: f.takes.map(d => buffer(d)), loud: f.loud, last: -1 }); return; }
    const { ctx } = this, source = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    source.buffer = buffer(...f.sides); source.loop = true;
    dull.frequency.value = 15000; gain.gain.value = 0;
    source.connect(dull).connect(gain).connect(pan).connect(this.world);
    source.start(0, Math.random() * source.buffer.duration);
    this.beds.set(f.name, { gain, pan, dull });
  }

  volumes(v: Volumes): void {
    const now = this.ctx.currentTime, to = (g: GainNode, x: number): void => { g.gain.setTargetAtTime(curve(x), now, 0.03); };
    to(this.all, v.all); to(this.world, v.world); to(this.news, v.news); to(this.music, v.music);
  }

  /** Turns the world down, for a pause or the end of a match. */
  hush(level: number, music = 1): void { this.air.gain.setTargetAtTime(level, this.ctx.currentTime, 0.25); this.band.level.gain.setTargetAtTime(music, this.ctx.currentTime, 0.25); }

  mix(beds: Beds): void {
    const now = this.ctx.currentTime;
    for (const [name, b] of this.beds) {
      const p = beds[name];
      b.gain.gain.setTargetAtTime(p.level * BED_LEVEL[name], now, 0.22);
      b.pan.pan.setTargetAtTime(p.pan, now, 0.15);
      b.dull.frequency.setTargetAtTime(clearTo(p.far), now, 0.2);
    }
  }

  play(cues: readonly Cue[]): void { for (const c of cues) this.one(c); }

  private one(c: Cue): void {
    const s = this.shots.get(c.shot), { ctx } = this, now = ctx.currentTime;
    if (!s) return;
    this.voices = this.voices.filter(v => v.ends > now);
    if (this.voices.length >= MOST_VOICES && !c.news) {
      // Full: the quietest voice makes room, unless this one is quieter still.
      const least = this.voices.filter(v => !v.news).sort((a, b) => a.level - b.level)[0];
      if (!least || least.level >= c.level) return;
      least.stop(); this.voices.splice(this.voices.indexOf(least), 1);
    }
    // Never the same take twice in a row.
    let take = Math.floor(Math.random() * s.takes.length);
    if (take === s.last && s.takes.length > 1) take = (take + 1) % s.takes.length;
    s.last = take;
    const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    source.buffer = s.takes[take];
    // News keeps its pitch, because people learn it like a tune.
    if (!c.news) source.playbackRate.value = 0.94 + Math.random() * 0.12;
    gain.gain.value = Math.min(1, (c.level * TRIM) / Math.max(0.02, s.loud[take]));
    pan.pan.value = c.pan;
    let last: AudioNode = source;
    if (c.far > 0.02) { const dull = ctx.createBiquadFilter(); dull.frequency.value = clearTo(c.far); last = last.connect(dull); }
    last.connect(gain).connect(pan).connect(c.news ? this.news : this.world);
    if (!c.news && !DRY.has(c.shot)) { const send = ctx.createGain(); send.gain.value = 0.12 + c.far * 0.5; pan.connect(send).connect(this.echo); source.addEventListener('ended', () => send.disconnect()); }
    const length = source.buffer.duration / source.playbackRate.value;
    source.start(now);
    source.addEventListener('ended', () => { pan.disconnect(); });
    this.voices.push({ ends: now + length, level: c.level, news: c.news, stop: () => { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02); source.stop(ctx.currentTime + 0.1); } });
    if (c.news && c.level > 0.15) this.stepBack(Math.min(length, 3.2));
  }

  /** The world and the music make room for news. */
  private stepBack(seconds: number): void {
    const now = this.ctx.currentTime, until = Math.max(this.asideUntil, now + seconds * 0.75);
    this.asideUntil = until;
    for (const [g, low] of [[this.aside.gain, 0.45], [this.musicAside.gain, 0.4]] as const) { g.cancelScheduledValues(now); g.setTargetAtTime(low, now, 0.05); g.setTargetAtTime(1, until, 0.5); }
  }

  /** Ends every single sound, so one match does not play on into the next. */
  silence(): void {
    const now = this.ctx.currentTime;
    for (const v of this.voices) if (v.ends > now) v.stop();
    this.voices = []; this.asideUntil = 0;
    for (const g of [this.aside.gain, this.musicAside.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.1); }
  }

  get busy(): number { return this.voices.filter(v => v.ends > this.ctx.currentTime).length; }
}
/** Answers under the player's own finger stay dry. */
const DRY: ReadonlySet<Shot> = new Set(['click', 'march', 'charge', 'refuse']);
