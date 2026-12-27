/**
 * Saved matches, kept on this machine. The desktop game and the browser both use
 * IndexedDB: a write either happens whole or not at all, so a crash in the middle
 * of saving never spoils an older save.
 */
import { CHRONICLE_VERSION, type Chronicle } from '../campaign/types.ts';
import type { Seen } from '../ui/guide.ts';
import type { Tale } from '../ui/story.ts';
import { WORLD_VERSION } from '../sim/index.ts';
import { loadMatch, saveMatch, type Match } from './match.ts';
import { VERSION } from './version.ts';

export interface View { x: number; z: number; zoom: number }
export interface Screen { groups?: [number, number[]][]; guide?: { step: number; seen: Seen }; /** The player stopped the lessons of this match. */ untaught?: boolean; story?: Tale; /** A network match this machine hosted: who played each nation, '' for computers. */ together?: string[] }
/** What the list shows, kept apart from the match so that listing stays quick. */
export interface About {
  id: string;
  kind: 'auto' | 'hand';
  /** The saves of one run of play share this. Going back to an older save starts another run. */
  match: string;
  /** All runs that began as the same match share this. */
  root: string;
  /** Milliseconds since 1970. */
  at: number;
  tick: number;
  /** Age of the player's capital. */
  age: number;
  town: string;
  rivals: string[];
  /** The match of a Chronicle that this is. */
  chronicle?: { id: string; match: number };
  view: View;
  /** What the screen remembers besides the match: groups, lessons and the story so far. */
  screen?: Screen;
  game: string;
  world: number;
}
/** Where saves are put. */
export interface Shelf {
  list(): Promise<About[]>;
  read(id: string): Promise<string | undefined>;
  /** Puts one save in and takes others out, all or nothing. */
  change(put: { about: About; text: string } | null, remove: string[]): Promise<void>;
}

/** Ticks between automatic saves: a crash costs at most this much. */
export const AUTOSAVE_TICKS = 150;
/** Besides the newest, one automatic save is kept in each of these stretches of the past, in ticks, in case the newest is already in trouble. */
const PAST: readonly [from: number, to: number][] = [[1, 600], [600, 3000], [3000, Infinity]];
/** Automatic saves of this many matches are kept, and in each match the end of this many other runs. */
const MATCHES = 3, RUNS = 4;

/** Which match, and which run of it. */
export interface Run { match: string; root: string }
export const newRun = (root?: string): Run => { const match = crypto.randomUUID().slice(0, 8); return { match, root: root ?? match }; };

export class Saves {
  private readonly shelf: Shelf;
  private busy: Promise<unknown> = Promise.resolve();
  private readonly clock: () => number;
  constructor(shelf: Shelf, clock: () => number = Date.now) { this.shelf = shelf; this.clock = clock; }

  /** One at a time, in order, so that clearing up never races with a save. */
  private queue<T>(job: () => Promise<T>): Promise<T> { const run = this.busy.then(job); this.busy = run.catch(() => {}); return run; }

  /** The match is copied before this returns, so it may play on at once. */
  save(match: Match, run: Run, me: number, kind: About['kind'], view: View, screen?: Screen): Promise<void> {
    const w = match.world, home = w.towns.find(t => t.owner === me && t.capital), at = this.clock();
    const about: About = {
      id: `${kind}-${run.match}-${w.tick}`, kind, match: run.match, root: run.root, at, tick: w.tick, age: home?.age ?? 0, town: home?.name ?? '',
      rivals: w.players.filter(p => !p.role && p.team !== w.players[me].team).map(p => p.name), view, screen: screen && structuredClone(screen), game: VERSION, world: WORLD_VERSION,
      ...(w.config.chronicle && { chronicle: { ...w.config.chronicle } }),
    };
    const text = saveMatch(match);
    return this.queue(async () => this.shelf.change({ about, text }, kind === 'auto' ? spare(await this.shelf.list(), about) : []));
  }

  /** Newest first. */
  list(): Promise<About[]> { return this.queue(async () => (await this.shelf.list()).sort((a, b) => b.at - a.at || b.tick - a.tick)); }
  /** The match to go on with, if there is one. */
  async last(): Promise<About | undefined> { return (await this.list()).find(a => !problem(a)); }
  /** Going on from the newest save is the same run. Going back to an older one starts another, so that nothing played since is overwritten. */
  async load(about: About): Promise<{ match: Match; run: Run }> {
    const text = await this.queue(() => this.shelf.read(about.id));
    if (text === undefined) throw new Error('This save is gone');
    const newest = (await this.list()).find(a => a.match === about.match);
    return { match: loadMatch(text), run: newest?.id === about.id ? { match: about.match, root: about.root } : newRun(about.root) };
  }
  remove(id: string): Promise<void> { return this.queue(() => this.shelf.change(null, [id])); }
  /** Takes away every automatic save of a Chronicle, once it is over or thrown away. */
  forgetChronicle(id: string): Promise<void> {
    return this.queue(async () => this.shelf.change(null, (await this.shelf.list()).filter(a => a.kind === 'auto' && a.chronicle?.id === id).map(a => a.id)));
  }
  /** A finished run needs no automatic saves. Saves made by hand stay. */
  finish(match: string): Promise<void> {
    return this.queue(async () => this.shelf.change(null, (await this.shelf.list()).filter(a => a.kind === 'auto' && a.match === match).map(a => a.id)));
  }
}

/** Why a save cannot be opened, or null. */
export const problem = (a: About): string | null => (a.world === WORLD_VERSION ? null : `Made by version ${a.game}, which this one cannot read`);

/** Automatic saves that are no longer needed once `now` is in. */
export function spare(all: About[], now: About): string[] {
  // What another version saved is not ours to remove: someone may go back to that version to finish.
  const autos = all.filter(a => a.kind === 'auto' && a.id !== now.id && a.world === now.world), mine = autos.filter(a => a.match === now.match);
  const past = mine.filter(a => a.tick < now.tick).sort((a, b) => a.tick - b.tick), keep = new Set<string>();
  for (const [from, to] of PAST) {
    const here = past.filter(a => now.tick - a.tick >= from && now.tick - a.tick < to);
    // The oldest waits to grow into the next stretch. The last stretch has no next, so there the newest stays.
    const one = to === Infinity ? here.at(-1) : here[0];
    if (one) keep.add(one.id);
  }
  // Of the same match's other runs, only the end of each: the latest few, and always the one that got furthest.
  const ends = new Map<string, About>();
  for (const a of autos) if (a.root === now.root && a.match !== now.match && a.tick > (ends.get(a.match)?.tick ?? -1)) ends.set(a.match, a);
  const runs = [...ends.values()].sort((a, b) => b.at - a.at), furthest = [...runs].sort((a, b) => b.tick - a.tick)[0];
  for (const a of [...runs.slice(0, RUNS - 1), ...(furthest ? [furthest] : [])]) keep.add(a.id);
  const others = new Map<string, number>();
  for (const a of autos) if (a.root !== now.root) others.set(a.root, Math.max(a.at, others.get(a.root) ?? 0));
  const live = new Set([...others].sort((a, b) => b[1] - a[1]).slice(0, MATCHES - 1).map(([m]) => m));
  // A match of a Chronicle waits for as long as the story does, however many others are played meanwhile.
  const tales = new Map<string, About>();
  for (const a of autos) if (a.chronicle && a.chronicle.id !== now.chronicle?.id && a.at > (tales.get(a.chronicle.id)?.at ?? -1)) tales.set(a.chronicle.id, a);
  const kept = new Set([...tales.values()].map(a => a.id));
  // Something further on in this same run can only come from a second window. It is not ours to remove.
  return autos.filter(a => !kept.has(a.id) && (a.root === now.root ? !keep.has(a.id) && !(a.match === now.match && a.tick > now.tick) : !live.has(a.root))).map(a => a.id);
}

/** For tests, and for browsers that refuse to store anything. */
export class MemoryShelf implements Shelf {
  private readonly rows = new Map<string, { about: About; text: string }>();
  async list(): Promise<About[]> { return [...this.rows.values()].map(r => r.about); }
  async read(id: string): Promise<string | undefined> { return this.rows.get(id)?.text; }
  async change(put: { about: About; text: string } | null, remove: string[]): Promise<void> {
    for (const id of remove) this.rows.delete(id);
    if (put) this.rows.set(put.about.id, put);
  }
}

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export class DatabaseShelf implements Shelf {
  private readonly db: IDBDatabase;
  private constructor(db: IDBDatabase) { this.db = db; }

  static async open(name = 'oldground'): Promise<DatabaseShelf> {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('about', { keyPath: 'id' }); r.result.createObjectStore('text'); };
    return new DatabaseShelf(await done(r));
  }
  list(): Promise<About[]> { return done(this.db.transaction('about').objectStore('about').getAll() as IDBRequest<About[]>); }
  read(id: string): Promise<string | undefined> { return done(this.db.transaction('text').objectStore('text').get(id) as IDBRequest<string | undefined>); }
  change(put: { about: About; text: string } | null, remove: string[]): Promise<void> {
    return new Promise((ok, no) => {
      // Strict: it is on the disk, not just on its way there, when this ends.
      const t = this.db.transaction(['about', 'text'], 'readwrite', { durability: 'strict' }), about = t.objectStore('about'), text = t.objectStore('text');
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Error('The save was not written'));
      for (const id of remove) { about.delete(id); text.delete(id); }
      if (put) { about.put(put.about); text.put(put.text, put.about.id); }
    });
  }
}

/**
 * Chronicles, each whole and in one piece. They live apart from the saves, in a
 * database of their own: clearing up after a match never touches a story of many
 * evenings, and an older version of the game can still open its own saves.
 */
export interface ChronicleShelf {
  list(): Promise<Chronicle[]>;
  put(chronicle: Chronicle): Promise<void>;
  remove(id: string): Promise<void>;
}
export class MemoryChronicles implements ChronicleShelf {
  private readonly rows = new Map<string, Chronicle>();
  async list(): Promise<Chronicle[]> { return readable(structuredClone([...this.rows.values()])); }
  async put(c: Chronicle): Promise<void> { this.rows.set(c.id, structuredClone(c)); }
  async remove(id: string): Promise<void> { this.rows.delete(id); }
}
export class DatabaseChronicles implements ChronicleShelf {
  private readonly db: IDBDatabase;
  private constructor(db: IDBDatabase) { this.db = db; }

  static async open(name = 'oldground-chronicles'): Promise<DatabaseChronicles> {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('chronicles', { keyPath: 'id' }); };
    return new DatabaseChronicles(await done(r));
  }
  async list(): Promise<Chronicle[]> { return readable(await done(this.db.transaction('chronicles').objectStore('chronicles').getAll() as IDBRequest<Chronicle[]>)); }
  put(c: Chronicle): Promise<void> { return this.change(s => s.put(c)); }
  remove(id: string): Promise<void> { return this.change(s => s.delete(id)); }
  private change(job: (s: IDBObjectStore) => void): Promise<void> {
    return new Promise((ok, no) => {
      const t = this.db.transaction('chronicles', 'readwrite', { durability: 'strict' });
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Error('The Chronicle was not written'));
      job(t.objectStore('chronicles'));
    });
  }
}

/** What turns a story of one version into one of the next, by the version it starts from. */
const UPDATES: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};
/** A story as this version of the game knows it, or null when a later version wrote it. That one stays on the shelf untouched. */
export function upToDate(raw: { version: number }): Chronicle | null {
  let c = raw as unknown as Record<string, unknown> & { version: number };
  while (c.version < CHRONICLE_VERSION) {
    const update = UPDATES[c.version];
    if (!update) return null;
    c = { ...update(c), version: c.version + 1 };
  }
  return c.version === CHRONICLE_VERSION ? (c as unknown as Chronicle) : null;
}
/** Only stories that this version can read, brought up to date. */
const readable = (rows: readonly Chronicle[]): Chronicle[] => rows.map(upToDate).filter(c => c !== null);

/** Where Chronicles are kept. `lasting` is false when they will be gone with this window. */
export async function openChronicles(): Promise<{ shelf: ChronicleShelf; lasting: boolean }> {
  try { return { shelf: await DatabaseChronicles.open(), lasting: true }; } catch (e) { console.warn('Chronicles will not outlast this window', e); return { shelf: new MemoryChronicles(), lasting: false }; }
}

/** The best shelf this machine offers. */
export async function openSaves(): Promise<{ saves: Saves; lasting: boolean }> {
  try { return { saves: new Saves(await DatabaseShelf.open()), lasting: true }; } catch (e) { console.warn('Saves will not outlast this window', e); return { saves: new Saves(new MemoryShelf()), lasting: false }; }
}
