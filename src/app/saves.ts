/**
 * Saved matches, kept on this machine. The desktop game and the browser both use
 * IndexedDB: a write either happens whole or not at all, so a crash in the middle
 * of saving never spoils an older save.
 */
import { WORLD_VERSION } from '../sim/index.ts';
import { loadMatch, saveMatch, type Match } from './match.ts';
import { VERSION } from './version.ts';

export interface View { x: number; z: number; zoom: number }
/** What the list shows, kept apart from the match so that listing stays quick. */
export interface About {
  id: string;
  kind: 'auto' | 'hand';
  /** All saves of one match share this. */
  match: string;
  /** Milliseconds since 1970. */
  at: number;
  tick: number;
  /** Age of the player's capital. */
  age: number;
  town: string;
  rivals: string[];
  view: View;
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
/** Automatic saves of this many matches are kept. */
const MATCHES = 3;

export class Saves {
  private readonly shelf: Shelf;
  private busy: Promise<unknown> = Promise.resolve();
  private readonly clock: () => number;
  constructor(shelf: Shelf, clock: () => number = Date.now) { this.shelf = shelf; this.clock = clock; }

  /** One at a time, in order, so that clearing up never races with a save. */
  private queue<T>(job: () => Promise<T>): Promise<T> { const run = this.busy.then(job); this.busy = run.catch(() => {}); return run; }

  /** The match is copied before this returns, so it may play on at once. */
  save(match: Match, id: string, me: number, kind: About['kind'], view: View): Promise<void> {
    const w = match.world, home = w.towns.find(t => t.owner === me && t.capital), at = this.clock();
    const about: About = {
      id: `${kind}-${id}-${w.tick}`, kind, match: id, at, tick: w.tick, age: home?.age ?? 0, town: home?.name ?? '',
      rivals: w.players.filter(p => p.team !== w.players[me].team).map(p => p.name), view, game: VERSION, world: WORLD_VERSION,
    };
    const text = saveMatch(match);
    return this.queue(async () => this.shelf.change({ about, text }, kind === 'auto' ? spare(await this.shelf.list(), about) : []));
  }

  /** Newest first. */
  list(): Promise<About[]> { return this.queue(async () => (await this.shelf.list()).sort((a, b) => b.at - a.at || b.tick - a.tick)); }
  /** The match to go on with, if there is one. */
  async last(): Promise<About | undefined> { return (await this.list()).find(a => !problem(a)); }
  /** Going on from the newest save is the same match. Going back to an older one starts another, so that nothing played since is overwritten. */
  async load(about: About): Promise<{ match: Match; id: string }> {
    const text = await this.queue(() => this.shelf.read(about.id));
    if (text === undefined) throw new Error('This save is gone');
    const newest = (await this.list()).find(a => a.match === about.match);
    return { match: loadMatch(text), id: newest?.id === about.id ? about.match : newMatchId() };
  }
  remove(id: string): Promise<void> { return this.queue(() => this.shelf.change(null, [id])); }
  /** A finished match needs no automatic saves. Saves made by hand stay. */
  finish(match: string): Promise<void> {
    return this.queue(async () => this.shelf.change(null, (await this.shelf.list()).filter(a => a.kind === 'auto' && a.match === match).map(a => a.id)));
  }
}

export const newMatchId = (): string => crypto.randomUUID().slice(0, 8);

/** Why a save cannot be opened, or null. */
export const problem = (a: About): string | null => (a.world === WORLD_VERSION ? null : `Made by version ${a.game}, which this one cannot read`);

/** Automatic saves that are no longer needed once `now` is in. */
export function spare(all: About[], now: About): string[] {
  const autos = all.filter(a => a.kind === 'auto' && a.id !== now.id), mine = autos.filter(a => a.match === now.match);
  const past = mine.filter(a => a.tick < now.tick).sort((a, b) => a.tick - b.tick), keep = new Set<string>();
  for (const [from, to] of PAST) {
    const here = past.filter(a => now.tick - a.tick >= from && now.tick - a.tick < to);
    // The oldest waits to grow into the next stretch. The last stretch has no next, so there the newest stays.
    const one = to === Infinity ? here.at(-1) : here[0];
    if (one) keep.add(one.id);
  }
  const others = new Map<string, number>();
  for (const a of autos) if (a.match !== now.match) others.set(a.match, Math.max(a.at, others.get(a.match) ?? 0));
  const live = new Set([...others].sort((a, b) => b[1] - a[1]).slice(0, MATCHES - 1).map(([m]) => m));
  return [...mine.filter(a => !keep.has(a.id)), ...autos.filter(a => a.match !== now.match && !live.has(a.match))].map(a => a.id);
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

/** The best shelf this machine offers. */
export async function openSaves(): Promise<{ saves: Saves; lasting: boolean }> {
  try { return { saves: new Saves(await DatabaseShelf.open()), lasting: true }; } catch (e) { console.warn('Saves will not outlast this window', e); return { saves: new Saves(new MemoryShelf()), lasting: false }; }
}
