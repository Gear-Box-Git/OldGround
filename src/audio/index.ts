/**
 * Sound for one match. The match loop calls `events` each tick and `frame` each
 * frame; everything else happens here. One loudspeaker lasts for the whole
 * program, because browsers allow only a few.
 */
import type { CommandBody, SimEvent, World } from '../sim/index.ts';
import { Ears, KEPT, type Cue, type Listener } from './ears.ts';
import type { Forged } from './forge.ts';
import { Composer, sceneOf, type Scene } from './score.ts';
import { onVolumes, volumes } from './settings.ts';
import { Speaker } from './speaker.ts';

export type { Listener } from './ears.ts';

let speaker: Speaker | null = null;
let context: AudioContext | null = null;

/** Browsers stay silent until the first click or key. The desktop game need not wait. */
function open(): void {
  if (context) return;
  try { context = new AudioContext({ latencyHint: 'interactive' }); } catch { return; /* No sound device: the game plays on without. */ }
  const s = speaker = new Speaker(context);
  s.volumes(volumes);
  onVolumes(() => { s.volumes(volumes); attend(); });
  const worker = new Worker(new URL('./forge.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (e: MessageEvent<Forged>) => s.receive(e.data));
  worker.addEventListener('error', e => console.warn('Sounds could not be made', e.message));
  for (const name of ['blur', 'focus']) addEventListener(name, attend);
  document.addEventListener('visibilitychange', attend);
  // Waking and sleeping take a moment, and the player may have changed windows again by then.
  context.addEventListener('statechange', attend);
  document.addEventListener('click', e => { if (e.target instanceof Element && e.target.closest('button')) s.play([{ shot: 'click', level: 0.056, pan: 0, far: 0, news: false }]); }, true);
  attend();
}

/** Silent while the player is in another window, unless they asked to hear it. */
function attend(): void {
  if (!context) return;
  const here = volumes.behind || (!document.hidden && document.hasFocus());
  if (here && context.state !== 'running') void context.resume().catch(() => { /* The next click tries again. */ });
  else if (!here && context.state === 'running') void context.suspend();
}

if (typeof document !== 'undefined') {
  if (location.protocol === 'app:') open();
  for (const name of ['pointerdown', 'keydown']) addEventListener(name, () => { open(); attend(); }, true);
}

/** The title screen has a band of its own: a taste of what is to come. */
const TITLE: Scene = { players: [true, true, true, true, false, true, false], mood: 'peace' };

export class Sound {
  private readonly ears: Ears;
  private readonly world: World;
  /** The match behind the title screen makes no news. */
  private readonly show: boolean;
  private listener: Listener = { x: 0, z: 0, zoom: 150, spin: 0, cut: false };
  private since = 0;
  private composer: Composer | null;
  private readonly me: number;
  /** The last great thing that happened while the player was away. */
  private missed: Cue | null = null;

  constructor(world: World, me: number, show = false) { this.world = world; this.show = show; this.me = me; this.ears = new Ears(world, me); this.composer = new Composer(world.config.seed); }

  events(events: readonly SimEvent[]): void {
    const cues = this.ears.hear(events, this.listener, performance.now() / 1000);
    if (speaker && context?.state === 'running') speaker.play(this.show ? cues.filter(c => !c.news) : cues);
    else if (!this.show) this.missed = cues.find(c => KEPT.includes(c.shot)) ?? this.missed;
  }

  /** The player has just given an order. */
  ordered(body: CommandBody): void { if (speaker && context?.state === 'running') speaker.play(this.ears.ordered(body, performance.now() / 1000)); }

  frame(dt: number, listener: Listener, paused: boolean): void {
    this.listener = listener;
    this.since += dt;
    if (!speaker || context?.state !== 'running' || this.since < 0.1) return;
    const passed = this.since;
    this.since = 0;
    if (this.composer) { speaker.band.start(this.composer); this.composer = null; }
    speaker.band.update(this.show ? TITLE : sceneOf(this.world, this.me, this.ears.tension));
    if (this.missed) { speaker.play([this.missed]); this.missed = null; }
    speaker.hush(paused ? 0.15 : this.world.outcome ? 0.4 : this.show ? 0.5 : 1, paused ? 0.35 : 1);
    speaker.mix(this.ears.beds(listener));
    if (!paused) speaker.play(this.ears.chores(listener, passed, performance.now() / 1000));
  }

  dispose(): void { speaker?.hush(0); speaker?.silence(); speaker?.band.start(null); }
}
