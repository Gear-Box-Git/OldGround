/** The Chronicle on the screen: which story is open, the map between two matches, and the way into a match and back. The rules are in src/campaign, the words and cards in ui/chronicle.ts, the picture in render/slab.ts. */
import '../ui/chronicle.css';
import { playScreen, Sound } from '../audio/index.ts';
import { pictureOf } from '../campaign/picture.ts';
import { chronicleRules as rules } from '../campaign/rules.ts';
import type { Chronicle } from '../campaign/types.ts';
import { Slab } from '../render/slab.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import { landFor, type MatchConfig, type World } from '../sim/index.ts';
import type { Difficulty, PeopleKind } from '../sim/types.ts';
import { beginBox, chapterBox, ChronicleMap, endingBox, openingBox, storiesBox, type Beginning, type MapDoes } from '../ui/chronicle.ts';
import { nextMatch, over } from '../ui/chronicle-words.ts';
import { button, el } from '../ui/dom.ts';
import { fitUi } from '../ui/scale.ts';
import { report } from './crash.ts';
import { openChronicles, problem, type About, type Saves } from './saves.ts';
import { writeSettings, type Settings } from './settings.ts';

/** What this needs from the rest of the program. */
export interface Table {
  readonly ui: HTMLElement;
  readonly settings: Settings;
  /** Ends whatever is on the screen, without keeping it. */
  clear(): void;
  play(config: MatchConfig): void;
  resume(about: About): void;
  title(): void;
  saves(): Promise<Saves>;
  openSettings(): void;
  openSound(): void;
  warn(text: string): void;
}
/** The names under which the player's settings remember this screen. */
const TAUGHT = 'chronicle';
/** Room for the names along the top edge, and for the cards at the bottom, which may lie over the soil of the slab. */
const FRAME = { top: 0.085, bottom: 0.075, side: 0.012 };

/** The map on the screen, with what draws and sounds behind it. */
class Desk {
  readonly slab: Slab;
  readonly map: ChronicleMap;
  private readonly table: Table;
  private readonly sound: Sound;
  private running = true;
  private last = performance.now();

  constructor(table: Table, c: Chronicle, waiting: About | null, does: MapDoes) {
    this.table = table;
    // A canvas keeps its graphics context for life, so each map gets a new one.
    const canvas = el('canvas'); canvas.id = 'land'; document.getElementById('land')!.replaceWith(canvas);
    const { world, place } = pictureOf(c), slab = this.slab = new Slab(canvas, world);
    this.sound = new Sound(world, 0, true);
    // As many instruments remember as the story has reached ages.
    playScreen('chronicle', 1 + Math.max(0, ...world.towns.map(t => t.age)));
    slab.setQuality(table.settings.quality); slab.glides = !table.settings.still;
    const eye = {
      project: (x: number, z: number, up: number) => { const p = place(x, z); return slab.project(p.x, p.z, up); },
      march: (to: { x: number; z: number } | null, from: { x: number; z: number } | null) => slab.march(to && place(to.x, to.z), from && place(from.x, from.z)),
      zoomBy: (f: number, x: number, y: number) => slab.zoomBy(f, x, y), drag: (x: number, y: number) => slab.drag(x, y), whole: () => slab.whole(),
      goTo: (x: number, z: number) => { const p = place(x, z); slab.goTo(p.x, p.z); },
      get close() { return slab.close; },
    };
    this.map = new ChronicleMap(c, eye, canvas, waiting && { against: waiting.rivals, minutes: Math.floor(waiting.tick / TICKS_PER_SECOND / 60), age: waiting.age }, does);
    table.ui.append(this.map.root);
    this.fit(); addEventListener('resize', this.fit);
    requestAnimationFrame(this.frame);
  }
  readonly fit = (): void => { fitUi(this.table.ui); this.slab.resize(innerWidth, innerHeight, devicePixelRatio, FRAME); this.map.fit(); };
  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const passed = (now - this.last) / 1000; this.last = now;
    this.slab.pace(passed);
    try { this.draw(Math.min(0.1, passed)); } catch (e) { report(e, 'drawing the map'); }
  };
  draw(dt: number): void { this.slab.draw(dt); this.map.frame(); this.sound.frame(dt, { x: 0, z: 0, zoom: 520, spin: 0, cut: false }, false); }
  /** Stops drawing by itself. Tests draw by hand. */
  stop(): void { this.running = false; }
  dispose(): void { this.stop(); removeEventListener('resize', this.fit); this.map.dispose(); playScreen('title'); this.sound.dispose(); this.slab.dispose(); }
}

export class Chronicles {
  private readonly table: Table;
  private readonly shelf = openChronicles();
  /** Writing what happened. The map waits for it, or it would show the land as it was. */
  private writing: Promise<unknown> = Promise.resolve();
  desk: Desk | null = null;
  private opening = false;

  constructor(table: Table) { this.table = table; }

  /** Newest first. */
  async list(): Promise<Chronicle[]> { await this.writing; return (await (await this.shelf).shelf.list()).sort((a, b) => b.played - a.played); }
  /** The story to go on with, if one is under way. */
  async current(): Promise<Chronicle | null> { return (await this.list()).find(c => !over(c)) ?? null; }

  /** The way in from the title: the story under way, else all of them, else a new one. */
  async enter(): Promise<void> {
    try {
      const all = await this.list(), now = all.find(c => !over(c));
      if (now) await this.show(now); else if (all.length) await this.stories(); else this.begin();
    } catch (e) { this.failed(e); }
  }
  private failed(e: unknown): void { report(e, 'opening a Chronicle'); this.table.warn('Your Chronicles cannot be read just now.'); }

  begin(): void {
    if (document.querySelector('.begin')) return;
    const { table } = this, last = table.settings.choice, people: PeopleKind = last.people === 'alike' ? 'oru' : last.people, difficulty: Difficulty = last.rivals[0]?.difficulty ?? 'easy';
    const draft = (b: Beginning): Chronicle => rules.begin(b, crypto.randomUUID(), Date.now());
    table.ui.append(beginBox({ people, difficulty }, b => {
      const c = draft(b), seat = c.towns.find(t => t.nation === 0), config = rules.matchFor(c, c.marches[0].id);
      let id = 1;
      const { map } = landFor(config, () => id++);
      return { map, at: seat ?? map.starts[0] };
    }, b => {
      const c = draft(b);
      void this.keep(c).then(() => this.show(c), e => { report(e, 'saving'); table.warn('This Chronicle could not be kept. Your disk may be full.'); return this.show(c); }).then(() => { table.ui.append(openingBox(c, () => {})); });
    }, () => {}));
  }
  private async keep(c: Chronicle): Promise<void> { const job = this.shelf.then(({ shelf }) => shelf.put(c)); this.writing = job.catch(() => {}); await job; }

  async stories(): Promise<void> {
    const { shelf, lasting } = await this.shelf, all = await this.list();
    if (!all.length) { this.begin(); return; }
    if (document.querySelector('.how')) return;
    let gone = false;
    // A story that was thrown away must not stay on the screen.
    this.table.ui.append(storiesBox(all, lasting, { open: c => void this.show(c), begin: () => this.begin(), remove: async c => { await shelf.remove(c.id); gone ||= c.id === this.shown; await this.table.saves().then(s => s.forgetChronicle(c.id)).catch(e => report(e, 'saving')); }, close: () => { if (gone) this.table.title(); } }));
  }
  private shown: string | null = null;

  /** The newest save of the match that this story is in the middle of. */
  private async waiting(c: Chronicle): Promise<About | null> {
    if (over(c)) return null;
    try { return (await (await this.table.saves()).list()).find(a => a.chronicle?.id === c.id && a.chronicle.match === nextMatch(c) && !problem(a)) ?? null; } catch (e) { report(e, 'opening a save'); return null; }
  }

  /** Whether a save is of a match that its story has already told, or of a story that is gone. It can be looked at, but nobody goes on with it. */
  async past(): Promise<(a: About) => boolean> { const all = await this.list(); return a => a.chronicle !== undefined && !all.some(c => c.id === a.chronicle!.id && c.chapters.length < a.chronicle!.match); }

  /** Puts the map of a story on the screen in place of anything else. */
  async show(c: Chronicle): Promise<void> {
    if (this.opening) return;
    this.opening = true;
    try {
      const { table } = this, waiting = await this.waiting(c);
      table.clear(); this.shown = c.id;
      const does: MapDoes = {
        march: id => { this.desk?.map.busy(true); setTimeout(() => this.march(c, id), 40); },
        goOn: () => { if (waiting) table.resume(waiting); },
        stories: () => void this.stories().catch(e => this.failed(e)), settings: table.openSettings, sound: table.openSound, title: table.title, again: () => this.begin(),
        until: id => { try { return rules.matchFor(c, id).maxAge; } catch { return null; } },
        leads: id => rules.leads(c, id),
        taught: () => table.settings.learned.includes(TAUGHT),
        learned: () => { table.settings.learned = [...new Set([...table.settings.learned, TAUGHT])]; writeSettings(table.settings); },
      };
      this.desk = new Desk(table, c, waiting, does);
      this.does = does;
    } finally { this.opening = false; }
  }
  private does: MapDoes | null = null;

  private march(c: Chronicle, id: string): void {
    if (this.shown !== c.id) return;
    try { const config = rules.matchFor(c, id); this.table.play(config); } catch (e) { report(e, 'starting a match'); this.desk?.map.busy(false); this.table.warn('This match could not be started. A report was written on this machine.'); }
  }

  /** A match of a Chronicle is over, or was given up: writes its chapter. Resolves to whether it is safely kept, so that the saves of the match may go. */
  told(world: World): Promise<boolean> {
    const at = world.config.chronicle;
    if (!at) return Promise.resolve(true);
    // A copy, because the match may play on without this player while the shelf is still being opened.
    const then = structuredClone(world), job = (async () => {
      const { shelf } = await this.shelf, c = (await shelf.list()).find(c => c.id === at.id);
      // An old save can be played to its end after its story went on or was thrown away.
      if (!c) { this.table.warn('The Chronicle of this match is gone, so nothing was written down.'); return true; }
      if (c.chapters.some(ch => ch.match === at.match)) { this.table.warn('This match is already part of your story, so nothing was written down.'); return true; }
      await shelf.put(rules.after(c, then, Date.now()));
      // Runs of this match that were put aside for another start belong to the past now.
      await this.table.saves().then(s => s.forgetChronicle(at.id)).catch(e => report(e, 'saving'));
      return true;
    })().catch(e => { report(e, 'writing the Chronicle'); this.table.warn('This match could not be written into your Chronicle. Your disk may be full. Its last save is kept, so you can play its end again.'); return false; });
    this.writing = job;
    return job;
  }
  /** From the end of a match to the map, with the new chapter on top. */
  async back(world: World): Promise<void> {
    const at = world.config.chronicle;
    try {
      const c = (await this.list()).find(c => c.id === at?.id);
      if (!c) { this.table.title(); return; }
      await this.show(c);
      const ch = c.chapters.at(-1);
      if (ch && ch.match === at!.match) this.table.ui.append(chapterBox(ch, () => { if (over(c)) this.table.ui.append(endingBox(c, this.does!)); }));
    } catch (e) { this.table.title(); this.failed(e); }
  }

  /** What the pause menu has for a match of a Chronicle. `whole` finishes the tick under way and gives the world, and `end` stops the match and forgets its saves. */
  giveUp(whole: () => World, end: () => void): HTMLElement {
    return button('Give up this match', () => {
      const words = el('p', '', 'It is written down as lost. Everything stays as it stands now, and the story goes on with the next match.');
      const { chronicle } = whole().config;
      void this.list().then(all => { if (!all.some(c => c.id === chronicle?.id && c.chapters.length < chronicle.match)) words.textContent = 'This match is already part of your story, or its story is gone, so nothing is written down.'; }).catch(() => {});
      const box = el('div', 'full how', el('div', 'card', el('h2', '', 'Give up this match?'), words,
        el('div', 'row', button('Stay', () => box.remove()), button('Give it up', () => { box.remove(); const world = whole(); void this.told(world).then(kept => { if (kept) end(); return this.back(world); }); }, 'quiet'))));
      this.table.ui.append(box);
    }, 'quiet');
  }

  setQuality(): void { if (this.desk) this.desk.slab.glides = !this.table.settings.still; this.desk?.slab.setQuality(this.table.settings.quality); this.desk?.fit(); }
  /** Something else takes the screen. */
  close(): void { this.desk?.dispose(); this.desk = null; this.shown = null; }
}
