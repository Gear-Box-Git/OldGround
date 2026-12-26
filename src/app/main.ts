/** Starts the program: title screen, then a match, then the result. */
import '@fontsource/grenze-gotisch/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '../ui/theme.css';
import { Sound } from '../audio/index.ts';
import { Renderer } from '../render/index.ts';
import { AGES } from '../sim/data/ages.ts';
import { checkCommand, type Command, type CommandBody, type SimEvent } from '../sim/index.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { DockPanel } from '../ui/dock.ts';
import { button, el } from '../ui/dom.ts';
import { LabelPanel } from '../ui/labels.ts';
import { MinimapPanel } from '../ui/minimap.ts';
import type { Game, Panel } from '../ui/panel.ts';
import { soundCard } from '../ui/sound.ts';
import { TopPanel } from '../ui/top.ts';
import { brokenBox, savesBox, settingsBox } from './boxes.ts';
import { describeWith, report, watchErrors } from './crash.ts';
import { Input } from './input.ts';
import { canSave, Match, quickMatch } from './match.ts';
import { AUTOSAVE_TICKS, newRun, openSaves, problem, type About, type Run, type Saves, type View } from './saves.ts';
import { readSettings } from './settings.ts';

const ui = document.getElementById('ui')!;
let session: Session | null = null;
const shelf = openSaves();
let saves: Saves | null = null;
void shelf.then(s => { saves = s.saves; });
const settings = readSettings();
watchErrors();
describeWith(() => ({ ...session?.facts() }));

/** `show` runs a match behind the title screen, with nothing to click. `me` is the player at this machine. */
interface SessionOptions { show?: boolean; me?: number; run?: Run; view?: View }

class Session implements Game {
  readonly me: number;
  readonly selected = new Set<number>();
  cutTown: number | null = null;
  placing: Game['placing'] = null;
  burying: Game['burying'] = null;
  siteProblem: string | null = null;
  paused = false;
  speed = 1;
  readonly renderer: Renderer;
  readonly match: Match;
  private readonly sound: Sound;
  private readonly panels: Panel[] = [];
  private readonly input: Input | null = null;
  private last = performance.now();
  private owed = 0;
  private sinceUi = 1;
  private readonly canvas: HTMLCanvasElement;
  private running = true;
  over = false;
  private readonly show: boolean;
  readonly run: Run;

  constructor(match: Match, { show = false, me = 0, run = newRun(), view }: SessionOptions = {}) {
    this.show = show;
    this.me = me;
    this.match = match;
    this.run = run;
    // A canvas keeps its graphics context for life, so each match gets a new one.
    const old = document.getElementById('land')!;
    this.canvas = el('canvas'); this.canvas.id = 'land'; old.replaceWith(this.canvas);
    this.renderer = new Renderer(this.canvas, this.world, this.me);
    this.sound = new Sound(this.world, this.me, show);
    if (!show) {
      this.panels = [new LabelPanel(), new TopPanel(this), new MinimapPanel(this), new DockPanel()];
      for (const p of this.panels) ui.append(p.root);
      this.input = new Input(this, this.canvas, ui);
    }
    this.renderer.setQuality(settings.quality);
    if (view) { this.renderer.jump(view.x, view.z); this.renderer.setZoom(view.zoom); }
    this.fit();
    addEventListener('resize', this.fit);
    requestAnimationFrame(this.frame);
  }

  get world() { return this.match.world; }
  private readonly fit = (): void => this.renderer.resize(innerWidth, innerHeight, devicePixelRatio);
  send(body: CommandBody): void { this.sound.ordered(body); this.match.turns.submit(this.me, body); }
  why(body: CommandBody): string | null { return checkCommand(this.world, { ...body, player: this.me } as Command, this.match.ctx); }
  select(ids: Iterable<number>): void { const next = [...ids]; this.selected.clear(); for (const id of next) this.selected.add(id); }

  /** Runs ticks at once, without drawing. Tests and screenshots use it. */
  skip(ticks: number): void { for (let i = 0; i < ticks; i++) this.tick(); }

  /** Keeps the match as it is now. Resolves when it is on the disk. The copy is made at once, before another tick can change it. */
  async save(kind: About['kind']): Promise<void> {
    if (!saves) await shelf;
    if (this.show || this.over || !canSave(this.match)) return;
    const { focus, zoom } = this.renderer;
    await saves!.save(this.match, this.run, this.me, kind, { x: focus.x, z: focus.z, zoom });
  }
  autosave(): void { this.save('auto').catch(e => { report(e, 'saving'); if (!this.warned) { this.warned = true; warn('The game cannot save by itself just now. Your disk may be full.'); } }); }
  private warned = false;
  /** For error reports. */
  facts(): Record<string, unknown> { const { config, tick } = this.world; return { seed: config.seed, map: config.map, tick, players: config.players.length, ...this.renderer.stats(), quality: settings.quality }; }

  private tick(): boolean {
    let events: SimEvent[] | null;
    try { events = this.match.tick(); } catch (e) { this.fail(e); return false; }
    if (!events) return false;
    if (this.world.tick % AUTOSAVE_TICKS === 0) this.autosave();
    // Showing what happened may fail without harm to the match.
    try { this.renderer.events(events, this.view(0, 1)); this.sound.events(events); for (const p of this.panels) p.events?.(events, this); } catch (e) { report(e, 'drawing'); }
    this.ended(events);
    return true;
  }

  /** The simulation threw, so this world can no longer be trusted: stop it, keep it out of the saves, and offer the last good ones. */
  private fail(e: unknown): void {
    this.over = this.paused = true;
    report(e, 'playing');
    if (this.show) return;
    // Every run of this match counts: after going back, the older saves belong to an earlier run.
    void shelf.then(s => s.saves.list()).catch(() => []).then(list => { if (session === this) ui.append(brokenBox(list.filter(a => a.root === this.run.root), a => void resume(a), title)); });
  }

  private view(dt: number, blend: number) {
    return { world: this.world, me: this.me, dt, blend, selected: this.selected, hovered: this.input?.hovered ?? null, cutTown: this.cutTown, burying: this.burying, marks: dt > 0 ? this.input?.marks(dt) ?? [] : [], camera: this.renderer.camera, focus: this.renderer.focus, zoom: this.renderer.zoom, time: 0 };
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    this.renderer.pace((now - this.last) / 1000);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // A match goes on for the others when you are out, so only its end stops the clock.
    if (!this.paused && !this.world.outcome) {
      this.owed += dt * TICKS_PER_SECOND * this.speed;
      // In a network match, turns pile up here after a hiccup or on coming back. Run them quickly, not at the usual pace.
      const late = this.match.turns.behind?.() ?? 0, most = late > 3 ? 30 : 8;
      if (late > 3) this.owed = Math.max(this.owed, Math.min(late - 1, most));
      for (let n = 0; this.owed >= 1 && n < most; n++) { if (!this.tick()) { this.owed = 0; break; } this.owed--; }
      if (this.owed > 3) this.owed = 0;
    }
    // One bad frame must not end the match, so report it and try the next.
    try { this.draw(dt); } catch (e) { report(e, 'drawing'); }
  };

  draw(dt: number): void {
    if (this.show) this.renderer.turnBy(dt * 0.03);
    this.input?.update(dt);
    this.renderer.draw(this.view(dt, Math.min(1, this.owed)));
    const { focus, zoom, spin } = this.renderer;
    this.sound.frame(dt, { x: focus.x, z: focus.z, zoom, spin, cut: this.cutTown !== null }, this.paused);
    this.sinceUi += dt;
    if (this.sinceUi > 0.1 || dt === 0) { this.sinceUi = 0; for (const p of this.panels) p.update?.(this); }
    for (const p of this.panels) p.frame?.(this);
  }

  private ended(events: SimEvent[]): void {
    if (this.show || !(events.some(e => e.type === 'match-over') || events.some(e => e.type === 'player-out' && e.player === this.me))) return;
    if (this.over) return;
    this.over = true;
    void shelf.then(({ saves }) => saves.finish(this.run.match)).catch(e => report(e, 'saving'));
    const won = this.world.outcome?.team === this.world.players[this.me].team;
    const age = Math.max(0, ...this.world.towns.filter(t => t.owner === this.me).map(t => t.age));
    const box = el('div', 'full', el('div', 'card', el('h2', '', won ? 'The land is yours' : 'Your towns are ruins now'),
      el('p', '', won ? `You reached the ${AGES[age].name} and hold every rival capital, after ${Math.round(this.world.tick / 600)} minutes.` : 'Someone else will build on top of them.'),
      el('div', 'row', button('Play again', () => { box.remove(); play(); }), button('Title', () => { box.remove(); title(); }))));
    ui.append(box);
  }

  stop(): void { this.running = false; }
  dispose(): void { this.stop(); this.input?.dispose(); for (const p of this.panels) p.root.remove(); removeEventListener('resize', this.fit); this.sound.dispose(); this.renderer.dispose(); }
}

const freshSeed = (): number => Math.floor(Math.random() * 1e9);

function play(seed = freshSeed()): void {
  session?.dispose(); ui.replaceChildren();
  session = new Session(new Match(quickMatch(seed)));
  const help = el('div', 'card help', el('h3', '', 'Your first minutes'), el('p', '', 'Click your town, then Build. Put up a kiln, a granary and a barracks: you need three buildings to bury. Add a house before you call up soldiers.'), el('p', '', 'With 200 clay and 20 people, choose Turn. Your town rises on what you buried.'), el('div', 'row', button('Got it', () => help.remove())));
  ui.append(help);
}

function warn(text: string): void { const box = el('div', 'card notice', el('p', '', text), button('Got it', () => box.remove())); ui.append(box); }

/** Saves the running match, then goes on to something that ends it. Asks first when it could not be saved. */
async function keepThen(go: () => void): Promise<void> {
  try { await session?.save('auto'); } catch (e) {
    report(e, 'saving');
    const box = el('div', 'full how', el('div', 'card', el('h2', '', 'This match could not be saved'), el('p', '', 'Your disk may be full. If you leave now, you lose what you played since the last save.'),
      el('div', 'row', button('Stay', () => box.remove()), button('Leave anyway', () => { box.remove(); go(); }))));
    ui.append(box);
    return;
  }
  go();
}

let opening = false;
/** Goes on with a saved match, paused, so that nothing happens before you have looked. */
async function resume(about: About): Promise<void> {
  if (opening) return;
  opening = true;
  const failed = (e: unknown): void => {
    report(e, 'opening a save');
    const box = el('div', 'full how', el('div', 'card', el('h2', '', 'This save will not open'), el('p', '', e instanceof Error ? e.message : String(e)),
      // With no match to go back to, the title is the way on.
      el('div', 'row', button('Close', () => { box.remove(); if (!session || session.over) title(); }))));
    ui.append(box);
  };
  try {
    // Read first: keeping the running match may clear away the very save we want.
    const { match, run } = await (await shelf).saves.load(about);
    await keepThen(() => {
      try {
        session?.dispose(); session = null; ui.replaceChildren(); pause = null;
        session = new Session(match, { run, view: about.view });
        togglePause();
      } catch (e) { failed(e); }
    });
  } catch (e) { failed(e); } finally { opening = false; }
}

async function openSavesBox(): Promise<void> {
  if (opening || document.querySelector('.how')) return;
  opening = true;
  try {
    const { saves, lasting } = await shelf, box = await savesBox(saves, lasting, a => void resume(a), () => { if (document.querySelector('.menu')) title(); });
    ui.append(box);
  } catch (e) { report(e, 'opening a save'); warn('Your saves cannot be read just now.'); } finally { opening = false; }
}
const openSettings = (): void => { if (!document.querySelector('.how')) ui.append(settingsBox(settings, () => session?.renderer.setQuality(settings.quality))); };

function title(): void {
  session?.dispose(); ui.replaceChildren();
  const config = quickMatch(7);
  for (const p of config.players) p.controller = 'computer';
  session = new Session(new Match(config), { show: true });
  session.renderer.setZoom(170);
  const row = el('div', 'row', button('Play', () => play()), button('How to play', () => ui.append(howTo())), button('Sound', openSound), button('Settings', openSettings));
  const menu = el('div', 'full menu', el('h1', '', 'Old Ground'), row);
  ui.append(menu);
  // Only when there is something to open.
  void shelf.then(({ saves }) => saves.list()).then(list => {
    const last = list.find(a => !problem(a));
    if (last) row.prepend(button('Go on', () => void resume(last)));
    if (list.length) row.insertBefore(button('Open a save', () => void openSavesBox()), row.lastChild);
  }).catch(e => report(e, 'opening a save'));
}

function openSound(): void { const card = soundCard(() => card.remove()); ui.append(card); }

function howTo(): HTMLElement {
  const rows: [string, string][] = [['Left click or drag', 'Select a town or companies'], ['Right click', 'March, or attack what is there. Drag to choose the facing'], ['Shift', 'Add to the selection, or queue an order'], ['WASD or screen edge', 'Move. Wheel zooms, Q and E turn'], ['Hold Space', 'Cut the ground open'], ['F, H', 'All companies, home'], ['Ctrl + 1 to 9', 'Name a group. 1 to 9 picks it'], ['P, Esc', 'Pause']];
  const table = el('table'); for (const [k, v] of rows) table.append(el('tr', '', el('td', '', k), el('td', '', v)));
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'How to play'), table, el('div', 'row', button('Close', () => box.remove()))));
  return box;
}

let pause: HTMLElement | null = null;
addEventListener('keydown', e => {
  const card = document.querySelector('.how');
  if (card && e.code === 'Escape') { card.remove(); return; }
  if (!session || session.over || e.repeat || card || !(e.code === 'KeyP' || e.code === 'Escape') || document.querySelector('.menu')) return;
  if (session.placing) { session.placing = null; return; }
  togglePause();
});

function togglePause(): void {
  const s = session!;
  s.paused = !s.paused;
  pause?.remove(); pause = null;
  if (!s.paused) return;
  const close = (): void => { s.paused = false; pause?.remove(); pause = null; };
  const save = button('Save', () => { save.disabled = true; s.save('hand').then(() => { save.textContent = 'Saved'; }, e => { report(e, 'saving'); save.textContent = 'Could not save'; save.disabled = false; }); });
  // A network match lives on every player's machine, so it cannot be kept by one.
  save.disabled = !canSave(s.match);
  const leave = button('Leave the match', () => { leave.disabled = true; void keepThen(() => { if (session === s) { close(); title(); } }).finally(() => { leave.disabled = false; }); });
  pause = el('div', 'full', el('div', 'card', el('h2', '', 'Paused'), el('div', 'row', button('Go on', close), save, button('Open a save', () => void openSavesBox())), el('div', 'row', button('Settings', openSettings), button('Sound', openSound), button('How to play', () => ui.append(howTo())), leave)));
  ui.append(pause);
}
// You may be about to close the window or the lid. The desktop window also calls `closing` and waits for it.
document.addEventListener('visibilitychange', () => { if (document.hidden) session?.autosave(); });
addEventListener('blur', () => session?.autosave());
// It stops drawing first, so that a slow picture does not hold up the save.
const closing = async (): Promise<void> => { session?.stop(); await session?.save('auto'); };

title();

// Handle for screenshots and smoke tests.
Object.assign(window, { oldground: { play, title, resume, shelf, closing, get session() { return session; } } });
