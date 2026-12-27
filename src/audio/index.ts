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

const EVERYONE: readonly boolean[] = Array(7).fill(true);
/** What a screen without a match of its own plays. */
let screen: Scene = { players: EVERYONE, mood: 'title', age: 0 };
let alone = 0;

/**
 * Music for a screen between matches: `chronicle` for the map of a Chronicle,
 * `title` for the title. `ages` is how many ages the story has reached, and so
 * how many instruments remember. The match behind such a screen follows it, and
 * a screen with no match behind it is played to as well. Starting a match ends it.
 */
export function playScreen(mood: 'title' | 'chronicle', ages = 7): void {
  screen = { players: EVERYONE.map((_, i) => i < Math.max(1, ages)), mood, age: 0 };
  if (alone || matches > 0) return;
  let begun = false;
  alone = window.setInterval(() => {
    if (!speaker || context?.state !== 'running') return;
    if (!begun) { begun = true; speaker.hush(0); speaker.band.start(new Composer(Date.now())); }
    speaker.band.update(screen);
  }, 100);
}
function leaveScreen(): void { clearInterval(alone); alone = 0; }
/** Matches that have the loudspeaker now, the one behind the title included. */
let matches = 0;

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
  private gone = false;

  constructor(world: World, me: number, show = false) { this.world = world; this.show = show; this.me = me; this.ears = new Ears(world, me); this.composer = new Composer(show ? Date.now() : world.config.seed); matches++; leaveScreen(); if (!show) screen = { players: EVERYONE, mood: 'title', age: 0 }; }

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
    speaker.band.update(this.show ? screen : sceneOf(this.world, this.me, this.ears.tension));
    if (this.missed) { speaker.play([this.missed]); this.missed = null; }
    speaker.hush(paused ? 0.15 : this.world.outcome ? 0.4 : this.show ? 0.5 : 1, paused ? 0.35 : 1);
    speaker.mix(this.ears.beds(listener));
    if (!paused) speaker.play(this.ears.chores(listener, passed, performance.now() / 1000));
  }

  dispose(): void { speaker?.hush(0); speaker?.silence(); speaker?.band.start(null); if (!this.gone) { this.gone = true; matches--; } }
}
