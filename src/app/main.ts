/** Starts the program: title screen, then a match, then the result. */
import '@fontsource/grenze-gotisch/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '../ui/theme.css';
import { Sound } from '../audio/index.ts';
import { Renderer } from '../render/index.ts';
import { AGES } from '../sim/data/ages.ts';
import { checkCommand, hashWorld, type Command, type CommandBody, type MatchConfig, type SimEvent } from '../sim/index.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { DockPanel } from '../ui/dock.ts';
import { button, el } from '../ui/dom.ts';
import { LabelPanel } from '../ui/labels.ts';
import { MinimapPanel } from '../ui/minimap.ts';
import type { Game, Panel } from '../ui/panel.ts';
import { soundCard } from '../ui/sound.ts';
import { TopPanel } from '../ui/top.ts';
import { Input } from './input.ts';
import { Match, quickMatch, type MatchOptions } from './match.ts';
import { playTogether, type Company, type Stage } from './together.ts';

const ui = document.getElementById('ui')!;
let session: Session | null = null;

/** `show` runs a match behind the title screen, with nothing to click. `me` is the player at this machine. */
interface SessionOptions extends MatchOptions { show?: boolean; me?: number; /** The others, in a network match. */ company?: Company | null }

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
  readonly company: Company | null;

  constructor(config: MatchConfig, options: SessionOptions = {}) {
    const show = this.show = options.show ?? false;
    this.me = options.me ?? 0;
    this.company = options.company ?? null;
    this.match = new Match(config, options);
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

  private tick(): boolean {
    const events = this.match.tick();
    if (!events) return false;
    this.renderer.events(events, this.view(0, 1));
    this.sound.events(events);
    for (const p of this.panels) p.events?.(events, this);
    this.ended(events);
    return true;
  }

  private view(dt: number, blend: number) {
    return { world: this.world, me: this.me, dt, blend, selected: this.selected, hovered: this.input?.hovered ?? null, cutTown: this.cutTown, burying: this.burying, marks: dt > 0 ? this.input?.marks(dt) ?? [] : [], camera: this.renderer.camera, focus: this.renderer.focus, zoom: this.renderer.zoom, time: 0 };
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const passed = (now - this.last) / 1000, dt = Math.min(0.1, passed);
    this.last = now;
    // A match goes on for the others when you are out, so only its end stops the clock.
    if (!this.paused && !this.world.outcome) {
      // Others wait for this machine, so a slow picture must not slow the match.
      this.owed += (this.match.turns.pause ? Math.min(1, passed) : dt) * TICKS_PER_SECOND * this.speed;
      // In a network match, turns pile up here after a hiccup or on coming back. Run them quickly, not at the usual pace.
      const late = this.match.turns.behind?.() ?? 0, most = late > 3 ? 30 : this.match.turns.pause ? 12 : 8;
      if (late > 3) this.owed = Math.max(this.owed, Math.min(late - 1, most));
      for (let n = 0; this.owed >= 1 && n < most; n++) { if (!this.tick()) { this.owed = 0; break; } this.owed--; }
      if (this.owed > 3) this.owed = 0;
    }
    this.draw(dt);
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
    const won = this.world.outcome?.team === this.world.players[this.me].team;
    const age = Math.max(0, ...this.world.towns.filter(t => t.owner === this.me).map(t => t.age));
    const box = el('div', 'full', el('div', 'card', el('h2', '', won ? 'The land is yours' : 'Your towns are ruins now'),
      el('p', '', won ? `You reached the ${AGES[age].name} and hold every rival capital, after ${Math.round(this.world.tick / 600)} minutes.` : 'Someone else will build on top of them.'),
      el('div', 'row', button('Play again', () => { box.remove(); play(); }), button('Title', () => { box.remove(); title(); }))));
    ui.append(box);
  }

  dispose(): void { this.running = false; this.input?.dispose(); for (const p of this.panels) p.root.remove(); removeEventListener('resize', this.fit); this.sound.dispose(); this.renderer.dispose(); }
}

const freshSeed = (): number => Math.floor(Math.random() * 1e9);

function play(seed = freshSeed()): void {
  session?.dispose(); ui.replaceChildren();
  session = new Session(quickMatch(seed));
  const help = el('div', 'card help', el('h3', '', 'Your first minutes'), el('p', '', 'Click your town, then Build. Put up a kiln, a granary and a barracks: you need three buildings to bury. Add a house before you call up soldiers.'), el('p', '', 'With 200 clay and 20 people, choose Turn. Your town rises on what you buried.'), el('div', 'row', button('Got it', () => help.remove())));
  ui.append(help);
}

/** The way in for network matches. */
const stage: Stage = {
  ui, title,
  play(config, options) {
    session?.dispose(); ui.replaceChildren();
    session = new Session(config, options);
    options.company?.dress();
    return session.world;
  },
  world: () => (session && !document.querySelector('.menu') ? session.world : null),
  over: () => !!session?.over,
};

function title(): void {
  session?.company?.leave();
  session?.dispose(); ui.replaceChildren();
  const config = quickMatch(7);
  for (const p of config.players) p.controller = 'computer';
  session = new Session(config, { show: true });
  session.renderer.setZoom(170);
  const menu = el('div', 'full menu', el('h1', '', 'Old Ground'), el('div', 'row', button('Play', () => play()), button('Play together', () => playTogether(stage)), button('How to play', () => ui.append(howTo())), button('Sound', openSound)));
  ui.append(menu);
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
  const s = session, { company } = s, close = (): void => { s.paused = false; pause?.remove(); pause = null; };
  if (pause) { close(); return; }
  // In a network match the others play on while one of us reads the menu.
  s.paused = !company;
  pause = el('div', 'full', el('div', 'card', el('h2', '', company ? 'The match goes on' : 'Paused'), el('div', 'row', button('Go on', close), ...company?.menu(close) ?? [], button('How to play', () => ui.append(howTo())), button('Sound', openSound), button(company?.hosting ? 'End the match for everyone' : 'Leave the match', () => { close(); title(); }))));
  ui.append(pause);
});

title();

// Handle for screenshots and smoke tests.
Object.assign(window, { oldground: { play, title, hash: () => hashWorld(session!.world), get session() { return session; } } });
