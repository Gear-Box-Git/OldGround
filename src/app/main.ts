/** Starts the program: title screen, then a match, then the result. */
import '@fontsource/grenze-gotisch/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '../ui/theme.css';
import { Sound } from '../audio/index.ts';
import { Renderer } from '../render/index.ts';
import { teamColours } from '../render/palette.ts';
import { checkCommand, hashWorld, type Command, type CommandBody, type MatchConfig, type SimEvent } from '../sim/index.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { bookBox } from '../ui/book.ts';
import { DockPanel } from '../ui/dock.ts';
import { button, el } from '../ui/dom.ts';
import { FollowPanel } from '../ui/follow.ts';
import { GroupPanel } from '../ui/groups.ts';
import { GuidePanel, STEPS } from '../ui/guide.ts';
import { actionFor, loadKeys, readLayout } from '../ui/keys.ts';
import { LessonPanel } from '../ui/lessons.ts';
import { LandPanel } from '../ui/land.ts';
import { LabelPanel } from '../ui/labels.ts';
import { MinimapPanel } from '../ui/minimap.ts';
import { NewsPanel } from '../ui/news.ts';
import type { Game, Panel, Tell } from '../ui/panel.ts';
import { RivalsPanel } from '../ui/pacts.ts';
import { endedAs, nextCard, nextStop, passed, type Stop } from '../ui/path.ts';
import { PlanPanel } from '../ui/plans.ts';
import { fitUi, setTextSize } from '../ui/scale.ts';
import { configFor, firstConfig, setupBox, type Choice } from '../ui/setup.ts';
import { soundCard } from '../ui/sound.ts';
import { endBox, Story } from '../ui/story.ts';
import { sitesFor } from '../ui/sites.ts';
import { TipPanel } from '../ui/tips.ts';
import { cardsByKey, inCard } from '../ui/walk.ts';
import { TopPanel } from '../ui/top.ts';
import { goBelow, TunnelPanel } from '../ui/tunnels.ts';
import { TurningPanel } from '../ui/turning.ts';
import { Chronicles } from './chronicle.ts';
import { brokenBox, savesBox, settingsBox } from './boxes.ts';
import { describeWith, keepMatch, report, watchErrors } from './crash.ts';
import { Input } from './input.ts';
import { canSave, Match, quickMatch, saveMatch } from './match.ts';
import { AUTOSAVE_TICKS, newRun, openSaves, problem, type About, type Run, type Saves, type Screen, type View } from './saves.ts';
import { goOnTogether, playTogether, type Company, type Stage } from './together.ts';
import { showcase } from './showcase.ts';
import { readSettings, writeSettings } from './settings.ts';

const ui = document.getElementById('ui')!;
let session: Session | null = null;
const shelf = openSaves();
let saves: Saves | null = null;
void shelf.then(s => { saves = s.saves; });
const settings = readSettings();
loadKeys(settings.keys); void readLayout(); setTextSize(settings.text); fitUi(ui);
const calm = (): void => { document.body.classList.toggle('still', settings.still); };
calm();
watchErrors();
describeWith(() => ({ ...session?.facts() }));

/** The land of the first match: gentle, with a pit and woods close to home. */
const FIRST_SEED = 7;
const SPEEDS = [0.5, 1, 2] as const;

interface SessionOptions {
  /** Runs a match behind the title screen, with nothing to click. */
  show?: boolean;
  /** The player at this machine. */
  me?: number;
  run?: Run;
  view?: View;
  screen?: Screen;
  /** Starts the lessons of the first match. */
  guided?: boolean;
  /** The others, in a network match. */
  company?: Company | null;
}

/** How far through the wait for a tick the work on it begins, 0 to 1. Orders given after that wait for the next one. */
const EARLY = 0.4;

class Session implements Game {
  readonly me: number;
  readonly selected = new Set<number>();
  readonly groups = new Map<number, number[]>();
  hovered: number | null = null;
  cutTown: number | null = null;
  menu: Game['menu'] = 'none';
  placing: Game['placing'] = null;
  burying: Game['burying'] = null;
  siteProblem: string | null = null;
  siteWaits: string | null = null;
  standing = false;
  paused = false;
  speed = 1;
  readonly renderer: Renderer;
  readonly match: Match;
  readonly story: Story;
  readonly input: Input | null = null;
  private readonly sound: Sound;
  private readonly panels: Panel[] = [];
  private readonly news = new NewsPanel();
  private readonly guide: GuidePanel | null = null;
  private readonly lessons: LessonPanel | null = null;
  private readonly stopped: boolean = false;
  private last = performance.now();
  private owed = 0;
  private sinceUi = 1;
  private readonly canvas: HTMLCanvasElement;
  private running = true;
  over = false;
  private readonly show: boolean;
  readonly run: Run;
  readonly company: Company | null;
  private warned = false;

  constructor(match: Match, { show = false, me = 0, run = newRun(), view, screen, guided = false, company = null }: SessionOptions = {}) {
    this.show = show; this.me = me; this.match = match; this.run = run; this.company = company;
    this.story = new Story(match.world.players.length, screen?.story);
    // A canvas keeps its graphics context for life, so each match gets a new one.
    const old = document.getElementById('land')!;
    this.canvas = el('canvas'); this.canvas.id = 'land'; old.replaceWith(this.canvas);
    this.renderer = new Renderer(this.canvas, this.world, this.me);
    this.sound = new Sound(this.world, this.me, show);
    if (!show) {
      for (const [digit, ids] of screen?.groups ?? []) this.groups.set(digit, ids);
      const pace = { speed: () => this.speed, next: () => this.setSpeed(SPEEDS[(SPEEDS.indexOf(this.speed as 1) + 1) % SPEEDS.length]), stopped: () => match.turns.waiting?.() ?? null };
      if (guided || screen?.guide) this.guide = new GuidePanel(() => { settings.taught = true; writeSettings(settings); }, screen?.guide, at => this.news.ring(at));
      this.stopped = screen?.untaught === true;
      this.lessons = new LessonPanel({
        on: () => settings.lessons && !this.untaught, learned: () => settings.learned,
        keep: learned => { settings.learned = [...new Set([...settings.learned, ...learned])]; writeSettings(settings); }, off: () => { settings.lessons = false; writeSettings(settings); },
        // The last two steps leave long waits.
        guide: () => { const step = this.guide?.doing ?? null; return step === null ? null : step === 'army' || step === 'win' ? 'waits' : 'busy'; },
      }, this);
      this.panels = [new LabelPanel(), new LandPanel(), new TurningPanel(this), new TunnelPanel(this), new TopPanel(this, pace), new PlanPanel(), new MinimapPanel(this, this.news), new DockPanel(), new GroupPanel(), this.news, new RivalsPanel(), this.lessons, ...(this.guide ? [this.guide] : []), new FollowPanel(), new TipPanel()];
      for (const p of this.panels) ui.append(p.root);
      this.input = new Input(this, this.canvas, ui, { edge: () => settings.edge, goToAlarm: () => goBelow(this) || this.news.goToLast(this), faster: by => this.setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(this.speed as 1) + by))]) });
    }
    this.renderer.setQuality(settings.quality); this.renderer.glides = !settings.still;
    if (view) { this.renderer.jump(view.x, view.z); this.renderer.setZoom(view.zoom); }
    this.fit();
    addEventListener('resize', this.fit);
    requestAnimationFrame(this.frame);
  }

  private get untaught(): boolean { return this.stopped || this.guide?.stopped === true; }
  get world() { return this.match.world; }
  get ctx() { return this.match.ctx; }
  private readonly fit = (): void => { fitUi(ui); this.renderer.resize(innerWidth, innerHeight, devicePixelRatio); };
  send(body: CommandBody): void { this.sound.ordered(body); this.match.turns.submit(this.me, body); }
  why(body: CommandBody): string | null { return checkCommand(this.world, { ...body, player: this.me } as Command, this.match.ctx); }
  select(ids: Iterable<number>): void { const next = [...ids]; this.selected.clear(); for (const id of next) this.selected.add(id); }
  tell(text: string, more?: Tell): void { this.news.say(this, text, more); }
  /** Everyone in a network match shares one clock, so there it stays at the usual pace. */
  private setSpeed(speed: number): void {
    if (this.match.turns.pause) { this.tell('Everyone shares the clock in this match'); return; }
    this.speed = speed; this.tell(speed < 1 ? 'Half speed' : speed > 1 ? 'Double speed' : 'Usual speed');
  }
  /** Stops this machine's own clock. A network match goes on for everyone. */
  pause(on: boolean): void { if (!this.match.turns.pause) this.paused = on; }

  /** Runs ticks at once, without drawing. Tests and screenshots use it. */
  skip(ticks: number): void { for (let i = 0; i < ticks; i++) this.tick(); }

  /** Keeps the match as it is now. Resolves when it is on the disk. The copy is made at once, before another tick can change it. */
  async save(kind: About['kind']): Promise<void> {
    if (!saves) await shelf;
    // A tick that is under way ends first, and is told and shown, because a save holds nothing of what is still to be told. It may be the last.
    if (this.match.midway && !this.over && this.tick()) this.owed--;
    // A host who is out still runs the match for the others.
    if (this.show || (this.over && !(this.company?.hosting && !this.world.outcome)) || !canSave(this.match)) return;
    const { focus, zoom } = this.renderer, screen: Screen = { groups: [...this.groups], guide: this.guide && this.guide.state.step < STEPS.length ? this.guide.state : undefined, untaught: this.untaught || undefined, story: this.story.tale, together: this.company?.hosting ? this.company.names() : undefined };
    await saves!.save(this.match, this.run, this.me, kind, { x: focus.x, z: focus.z, zoom }, screen);
  }
  autosave(): void { this.save('auto').catch(e => { report(e, 'saving'); if (!this.warned) { this.warned = true; warn('The game cannot save by itself just now. Your disk may be full.'); } }); }
  /** For error reports. */
  facts(): Record<string, unknown> { const { config, tick } = this.world; return { seed: config.seed, map: config.map, tick, players: config.players.length, ...this.renderer.stats(), quality: settings.quality }; }

  private tick(): boolean {
    let events: SimEvent[] | null;
    try { events = this.match.tick(); } catch (e) { this.fail(e); return false; }
    if (!events) return false;
    // Telling and showing what happened may fail without harm to the match.
    try { this.story.events(events, this.world); } catch (e) { report(e, 'telling the story'); }
    if (this.world.tick % AUTOSAVE_TICKS === 0) this.autosave();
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
    void shelf.then(s => s.saves.list()).catch(() => []).then(async list => {
      const ours = list.filter(a => a.root === this.run.root), last = ours.find(a => !problem(a));
      if (session === this) ui.append(brokenBox(ours, a => void resume(a), title));
      if (last) keepMatch(saveMatch((await saves!.load(last)).match));
    }).catch(e => report(e, 'keeping the match that broke'));
  }

  private view(dt: number, blend: number) {
    return { world: this.world, tick: this.match.shown, me: this.me, dt, blend, selected: this.selected, hovered: this.hovered, cutTown: this.cutTown, burying: this.burying, area: this.placing ? sitesFor(this)?.area : null, marks: dt > 0 ? this.input?.marks(dt) ?? [] : [], camera: this.renderer.camera, focus: this.renderer.focus, zoom: this.renderer.zoom, time: 0 };
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    this.renderer.pace((now - this.last) / 1000);
    const passed = (now - this.last) / 1000, dt = Math.min(0.1, passed), shared = !!this.match.turns.pause;
    this.last = now;
    // A match goes on for the others when you are out, so only its end stops the clock.
    if (!this.paused && (!this.world.outcome || this.match.midway)) {
      // Others wait for this machine in a network match, so a slow picture must not slow the match.
      this.owed += (shared ? Math.min(1, passed) : dt) * TICKS_PER_SECOND * this.speed;
      // In a network match, turns pile up here after a hiccup or on coming back. Run them quickly, not at the usual pace.
      const late = this.match.turns.behind?.() ?? 0, most = late > 3 ? 30 : shared ? 12 : 8;
      if (late > 3) this.owed = Math.max(this.owed, Math.min(late - 1, most));
      for (let n = 0; this.owed >= 1 && n < most; n++) { if (!this.tick()) { this.owed = 0; break; } this.owed--; }
      if (this.owed > 3) this.owed = 0;
    }
    // One bad frame must not end the match, so report it and try the next.
    try { this.draw(dt); } catch (e) { report(e, 'drawing'); }
    // Alone, the next tick is worked out over the last part of the wait for it, after the picture has shown where the last one left everybody.
    // In a network match another machine may ask for the whole world at any time.
    if (!shared && !this.paused && this.owed >= EARLY && (!this.world.outcome || this.match.midway)) try { this.match.ahead((dt * TICKS_PER_SECOND * this.speed) / (1 - EARLY)); } catch (e) { this.fail(e); }
  };

  draw(dt: number): void {
    // A stripped town takes its cut ground with it.
    if (this.cutTown !== null && !this.world.towns.some(t => t.id === this.cutTown)) this.cutTown = null;
    if (this.show && !settings.still) this.renderer.turnBy(dt * 0.03);
    this.input?.update(dt);
    this.renderer.draw(this.view(dt, Math.min(1, this.owed)));
    const { focus, zoom, spin } = this.renderer;
    this.sound.frame(dt, { x: focus.x, z: focus.z, zoom, spin, cut: this.cutTown !== null }, this.paused);
    this.sinceUi += dt;
    if (this.sinceUi > 0.1 || dt === 0) { this.sinceUi = 0; for (const p of this.panels) { if (p === this.guide) this.guide.quiet = this.lessons!.open; p.update?.(this); } }
    for (const p of this.panels) p.frame?.(this);
  }

  private ended(events: SimEvent[]): void {
    const final = events.some(e => e.type === 'match-over');
    // Someone who is out of a network match may watch on, and is told how it ended.
    if (this.show || (this.over && !(final && this.company)) || !(final || events.some(e => e.type === 'player-out' && e.player === this.me))) return;
    this.finish();
  }
  finish(): void {
    for (const e of ui.querySelectorAll('.end, .storyback')) e.remove();
    this.over = true; this.burying = this.placing = this.cutTown = null; this.menu = 'none';
    // A host who is out still needs them for the others. A Chronicle first writes down what happened. If it cannot, the saves of the match stay.
    if (this.world.outcome || !this.company?.hosting) void chronicles.told(this.world).then(async kept => { if (kept) await (await shelf).saves.finish(this.run.match); }).catch(e => report(e, 'saving'));
    // The first match counts when it is over, however it went. The others have to be won.
    const guided = this.guide !== null, done = this.world.outcome || guided ? passed(settings.done, endedAs(this.world, this.me, guided)) : [];
    if (guided) settings.taught = true;
    if (guided || done.length) { settings.done.push(...done); writeSettings(settings); }
    const back = button('Back to the story', () => { back.remove(); this.showStory(back); }, 'storyback');
    this.showStory(back);
  }
  /** Shows how it went. The player may close it to look at the land, and open it again. */
  private showStory(back: HTMLElement): void {
    // Somebody who just lost is better served by another try than by something harder.
    const won = this.world.outcome?.team === this.world.players[this.me].team, next = this.company || this.world.config.chronicle || !(won || this.guide) ? null : nextStop(settings.done);
    ui.append(endBox(this.world, this.me, this.story, { next: next && nextCard(next, follow), again: this.company || this.world.config.chronicle ? null : () => (this.guide ? learn() : again()), leaving: this.company?.hosting && !this.world.outcome ? 'End the match for everyone' : this.world.config.chronicle ? 'Back to the map' : 'Title', look: () => ui.append(back), leave: () => (this.world.config.chronicle ? void chronicles.back(this.world) : title()) }));
  }

  stop(): void { this.running = false; }
  dispose(): void { this.stop(); this.input?.dispose(); for (const p of this.panels) p.root.remove(); removeEventListener('resize', this.fit); this.sound.dispose(); this.renderer.dispose(); this.match.turns.close?.(); }
}

const freshSeed = (): number => Math.floor(Math.random() * 1e9);
/** Sets up the same kind of match again, on new land. */
let again: () => void = () => play(settings.choice);

/** Ends whatever is on the screen. */
function clear(company: Company | null = null): void {
  // Going on to anything else means leaving the others.
  if (session?.company && session.company !== company) session.company.leave();
  session?.dispose(); session = null; chronicles.close(); ui.replaceChildren(); pauseCard = null;
}
function start(match: Match, options: SessionOptions): Session {
  clear(options.company);
  teamColours(settings.colours);
  return session = new Session(match, options);
}
function begin(config: MatchConfig, options: SessionOptions = {}): void { start(new Match(config), options); }

/** The way in for network matches. */
const stage: Stage = {
  ui, title: () => title(),
  play(config, { me, turns, world, bots, company, kept }) {
    // After a break the same match goes on in a new session, so the player finds everything as it was.
    const old = company && session?.company === company ? session : null, { focus, zoom } = old?.renderer ?? {};
    const next = start(new Match(config, { turns, world, bots }), { me, company, run: old?.run ?? kept?.run, view: focus ? { x: focus.x, z: focus.z, zoom: zoom! } : kept?.view, screen: old ? { groups: [...old.groups], story: old.story.tale } : kept?.screen });
    if (old) { next.over = old.over; next.select([...old.selected].filter(id => next.world.companies.some(c => c.id === id) || next.world.towns.some(t => t.id === id))); }
    company?.dress();
    if (next.world.outcome) next.finish();
    return next.world;
  },
  world: () => (session?.input ? session.world : null),
};

/** A match against the computer. A bare number is a seed, for tests and pictures. */
function play(choice: Choice | number = settings.choice, seed = freshSeed(), map: Choice['map'] = 'two-rivers'): void {
  if (typeof choice === 'number') { begin(quickMatch(choice, { map })); return; }
  again = () => play(choice);
  settings.choice = choice; writeSettings(settings);
  begin(configFor(choice, seed));
}
/** The first match, which teaches the game as it goes. */
function learn(): void { begin(firstConfig(FIRST_SEED), { guided: true }); }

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
        const { together: names } = about.screen ?? {};
        // The others have to come first, so this one opens in the lobby.
        if (names) { title(); goOnTogether(stage, { world: match.world, pending: match.turns.pending ?? [], names, run, view: about.view, screen: about.screen }); return; }
        start(match, { run, view: about.view, screen: about.screen });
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
cardsByKey(ui);
const openSettings = (): void => { if (!document.querySelector('.how')) ui.append(settingsBox(settings, () => { setTextSize(settings.text); fitUi(ui); calm(); chronicles.setQuality(); if (session) { session.renderer.setQuality(settings.quality); session.renderer.glides = !settings.still; } })); };
const openSound = (): void => { const card = soundCard(() => card.remove()); ui.append(card); };
const openSetup = (choice = settings.choice): void => ui.append(setupBox(choice, (c, seed) => play(c, seed)));
/** Goes to the next stop of the way through the game: with the match set up, so that one click starts it and anything can still be changed. */
const follow = (stop: Stop): void => { if (stop.choice) openSetup(stop.choice); else if (stop.id === 'chronicle') void chronicles.enter(); else learn(); };

const chronicles = new Chronicles({ ui, settings, clear, play: config => begin(config), resume: about => void resume(about), title: () => title(), saves: async () => (await shelf).saves, openSettings, openSound, warn });

function title(): void {
  const { match, townId } = showcase(quickMatch(7)), behind = start(match, { show: true });
  behind.cutTown = townId; behind.renderer.pose({ distance: 190, pitch: 0.4, low: 22, aside: 0 });
  const first = [button('Your first match', learn), button('New match', () => openSetup())];
  // Whoever has played it is offered a new match first.
  if (settings.taught) first.reverse();
  first[1].classList.add('quiet');
  first.push(button('The Chronicle', () => void chronicles.enter(), 'quiet'), button('Play together', () => playTogether(stage), 'quiet'));
  const row = el('div', 'row', ...first), more = el('div', 'row', button('How to play', () => ui.append(bookBox()), 'quiet'), button('Settings', openSettings, 'quiet'), button('Sound', openSound, 'quiet'));
  ui.append(el('div', 'full menu', el('h1', '', 'Old Ground'), el('p', '', 'Build a town, bury it, and build a better one on top.'), row, more));
  // The first match has its own button until it is played.
  const next = settings.taught ? nextStop(settings.done) : null;
  if (next) more.before(nextCard(next, follow));
  // Only when there is something to open.
  void Promise.all([shelf.then(({ saves }) => saves.list()), chronicles.current().catch(() => null), chronicles.past().catch(() => () => false)]).then(([list, story, past]) => {
    const last = list.find(a => !problem(a) && !past(a)), tale = story && (!last || story.played > last.at) ? story : null;
    if (last || tale) { for (const b of first) b.classList.add('quiet'); row.prepend(button('Go on', () => void (tale ? chronicles.show(tale) : resume(last!)))); }
    if (list.length) more.prepend(button('Open a save', () => void openSavesBox(), 'quiet'));
  }).catch(e => report(e, 'opening a save'));
}

/** Escape does what the way out of a card does, so that nothing it still has to do is skipped. */
function closeBox(box: Element): void { const b = [...box.querySelectorAll('button')].find(b => ['Close', 'Back', 'Stay', 'See the land', 'How it all ended', 'Look at the land'].includes(b.textContent ?? '')); if (b) b.click(); else box.remove(); }

let pauseCard: HTMLElement | null = null;
addEventListener('keydown', e => {
  if (e.repeat) return;
  if (inCard(e)) return;
  const escape = e.code === 'Escape', cards = document.querySelectorAll('.how');
  if (cards.length) { if (escape) closeBox(cards[cards.length - 1]); return; }
  if (!session?.input || (session.over && !session.company) || (!pauseCard && document.querySelector('.full')) || !(escape || actionFor(e.code) === 'pause')) return;
  // One step out at a time: whatever is open, then what is picked, and only then the pause.
  if (escape && !pauseCard) { if (session.input.back()) return; if (session.selected.size) { session.select([]); return; } }
  togglePause();
});

function togglePause(): void {
  const s = session!, open = pauseCard === null;
  s.pause(open);
  pauseCard?.remove(); pauseCard = null;
  if (!open) return;
  const close = (): void => { s.pause(false); pauseCard?.remove(); pauseCard = null; };
  const save = button('Save', () => { save.disabled = true; s.save('hand').then(() => { save.textContent = 'Saved'; }, e => { report(e, 'saving'); save.textContent = 'Could not save'; save.disabled = false; }); });
  // A network match is kept by its host.
  save.disabled = !canSave(s.match);
  const { company } = s, leave = button(company?.hosting && !s.world.outcome ? 'End the match for everyone' : 'Leave the match', () => { leave.disabled = true; void keepThen(() => { if (session === s) { close(); if (s.world.config.chronicle) void chronicles.back(s.world); else title(); } }).finally(() => { leave.disabled = false; }); }, 'quiet');
  pauseCard = el('div', 'full', el('div', 'card', el('h2', '', company ? 'The match goes on' : 'Paused'), el('div', 'row', button('Go on', close), ...(company ? [...company.menu(close), ...(company.hosting ? [save] : [])] : [save, button('Open a save', () => void openSavesBox())])), el('div', 'row', button('Settings', openSettings, 'quiet'), button('Sound', openSound, 'quiet'), button('How to play', () => ui.append(bookBox()), 'quiet'), s.world.config.chronicle && !s.over && chronicles.giveUp(() => { s.match.settle(); return s.world; }, () => { s.over = true; void shelf.then(({ saves }) => saves.finish(s.run.match)).catch(e => report(e, 'saving')); }), leave)));
  ui.append(pauseCard);
}
// You may be about to close the window or the lid. The desktop window also calls `closing` and waits for it.
document.addEventListener('visibilitychange', () => { if (document.hidden) session?.autosave(); });
addEventListener('blur', () => session?.autosave());
// It stops drawing first, so that a slow picture does not hold up the save.
// The others in a network match hear of it at once.
const closing = async (): Promise<void> => { session?.stop(); session?.company?.leave(); await session?.save('auto'); };

title();

// Handle for screenshots and smoke tests.
Object.assign(window, { oldground: { play, learn, title, chronicles, resume, shelf, closing, hash: () => { session!.match.settle(); return hashWorld(session!.world); }, get session() { return session; } } });
