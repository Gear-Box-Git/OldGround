/** Plays the score: keeps a bar or so ahead of the clock, and fades an instrument out when its layer is lost. */
import { BAND, samplesOf } from './instruments.ts';
import { dice, RATE } from './dsp.ts';
import { URGENT_MOODS, type Composer, type Mood, type Scene } from './score.ts';

/** Seconds a bar is written before it is heard. Long enough for a slow frame, short enough to answer an attack. */
const AHEAD = 0.6;
/** The whole band against the rest of the game. */
const TRIM = 0.45;
/** Seconds that a fanfare or a gong at the end of a match has to itself. */
const AFTER_THE_END = 5;

interface Part { gain: GainNode; samples: Map<number, { buffer: AudioBuffer; loud: number }> }

export class Band {
  private readonly ctx: BaseAudioContext;
  /** Turned down in a pause. */
  readonly level: GainNode;
  private readonly parts: Part[];
  private sounding: { gain: GainNode; source: AudioBufferSourceNode; at: number; ends: number }[] = [];
  private composer: Composer | null = null;
  private at = 0;
  private mood: Mood | null = null;

  constructor(ctx: BaseAudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.level = ctx.createGain(); this.level.connect(out);
    const hall = ctx.createConvolver();
    hall.buffer = room(ctx);
    hall.connect(this.level);
    this.parts = BAND.map(b => {
      const gain = ctx.createGain(), pan = ctx.createStereoPanner(), echo = ctx.createGain();
      gain.gain.value = 0; pan.pan.value = b.pan; echo.gain.value = b.echo;
      gain.connect(pan).connect(this.level); pan.connect(echo).connect(hall);
      return { gain, samples: new Map() };
    });
  }

  receive(who: number, midi: number, data: Float32Array<ArrayBuffer>, loud: number): void {
    const buffer = this.ctx.createBuffer(1, data.length, RATE);
    buffer.copyToChannel(data, 0);
    this.parts[who].samples.set(midi, { buffer, loud });
  }

  /** A new match brings new music. Null stops. */
  start(composer: Composer | null): void { this.composer = composer; this.at = 0; this.mood = null; this.hush(0.4); }

  update(scene: Scene | null): void {
    const now = this.ctx.currentTime;
    this.sounding = this.sounding.filter(s => s.ends > now);
    this.parts.forEach((p, i) => p.gain.gain.setTargetAtTime(scene?.players[i] ? 1 : 0, now, scene?.players[i] ? 0.05 : 0.7));
    if (!scene || !this.composer) { if (this.mood) { this.mood = null; this.hush(0.8); } return; }
    // Nothing is written until every player who should be heard is ready. The title begins with the flute alone, and the rest have time to come.
    if (scene.players.some((p, i) => p && (i === 0 || scene.mood !== 'title') && !this.ready(i))) return;
    const ended = scene.mood === 'victory' || scene.mood === 'defeat';
    // An attack does not wait for the bar to end.
    if (this.mood && scene.mood !== this.mood && URGENT_MOODS.includes(scene.mood)) { this.hush(0.2, now + 0.05); this.at = now + (ended ? AFTER_THE_END : 0.25); this.mood = scene.mood; }
    if (this.at < now) this.at = now + 0.05;
    while (this.at < now + AHEAD) {
      // Long notes of the old mood must not hang over the new one.
      if (this.mood && scene.mood !== this.mood) this.hush(0.25, this.at);
      this.mood = scene.mood;
      const bar = this.composer.next(scene), beat = 60 / bar.bpm;
      // Players are people: never quite together.
      for (const n of bar.notes) this.note(n.who, n.midi, this.at + n.at * beat + Math.random() * 0.012, n.long * beat, n.loud);
      this.at += bar.beats * beat;
    }
  }

  /** Has every note. With half of them it would play out of tune. */
  private ready(who: number): boolean { return this.parts[who].samples.size >= samplesOf(BAND[who]).length; }

  private hush(seconds: number, from = this.ctx.currentTime): void {
    for (const s of this.sounding) if (s.ends > from) {
      // A note that has not begun must never begin: without its own level it would sound at full strength.
      if (s.at >= from) { s.source.stop(from); s.ends = from; continue; }
      s.gain.gain.cancelScheduledValues(from); s.gain.gain.setTargetAtTime(0, from, seconds / 2); s.source.stop(from + seconds * 3); s.ends = from + seconds * 3;
    }
  }

  private note(who: number, midi: number, at: number, long: number, loud: number): void {
    const { ctx } = this, part = this.parts[who], b = BAND[who];
    if (!this.ready(who)) return;
    let near = -1;
    for (const m of part.samples.keys()) if (near < 0 || Math.abs(m - midi) < Math.abs(near - midi)) near = m;
    const s = part.samples.get(near);
    if (!s) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain(), rate = 2 ** ((midi - near) / 12), end = at + Math.min(long, s.buffer.duration / rate);
    source.buffer = s.buffer; source.playbackRate.value = rate;
    gain.gain.setValueAtTime((loud * TRIM * 10 ** (b.db / 20)) / s.loud, at);
    gain.gain.setTargetAtTime(0, end, b.release / 2);
    source.connect(gain).connect(part.gain);
    source.start(at); source.stop(end + b.release * 3);
    source.addEventListener('ended', () => gain.disconnect());
    this.sounding.push({ gain, source, at, ends: end + b.release * 3 });
  }
}

/** A wooden hall: close walls, a warm tail. */
function room(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate, b = ctx.createBuffer(2, 2.6 * rate, rate);
  for (let side = 0; side < 2; side++) {
    const d = b.getChannelData(side), roll = dice(side + 77);
    let low = 0;
    for (let i = 0; i < d.length; i++) { const t = i / rate; low += (roll() * 2 - 1 - low) * (0.4 * Math.exp(-t * 1.6) + 0.04); d[i] = t < 0.012 ? 0 : low * Math.exp(-t * 2.6) * Math.min(1, (t - 0.012) / 0.015); }
  }
  return b;
}
