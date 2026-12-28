/** The screens of the Chronicle: beginning one, the names and cards over the map, and the pages of its story. The land itself is drawn in render/slab.ts, and app/chronicle.ts joins the two. */
import { MATCHES, type Chapter, type Chronicle, type ChronicleRuin, type ChronicleTown, type March } from '../campaign/types.ts';
import { LAYER_COLOURS, TEAMS } from '../render/palette.ts';
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { IDEAS } from '../sim/data/ideas.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { mapWidth } from '../sim/geometry.ts';
import { DIFFICULTIES, type Age, type Difficulty, type Layer, type MapState, type PeopleKind } from '../sim/types.ts';
import { aboutRuin, aboutTown, aboutVeteran, against, beginning, bestFirst, ending, home, nextMatch, nextTitle, opening, over, result, ruinName, townName, VISIT, whoObeys, type Name } from './chronicle-words.ts';
import { button, el, listed, setClass } from './dom.ts';
import { paintLand } from './minimap.ts';
import { scale } from './scale.ts';
import { OPEN_PEOPLES, SKILLS } from './setup.ts';

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const cloth = (nation: number): string => hex(TEAMS[nation % TEAMS.length].cloth);

// ---------------------------------------------------------------- the map

/** What the map can ask of the picture under it. Places are in metres on the true land. */
export interface Eye {
  /** Where a place is in the window, in 0..1. `up` is metres above the ground. */
  project(x: number, z: number, up: number): { x: number; y: number };
  march(to: March | null, from: { x: number; z: number } | null): void;
  zoomBy(factor: number, nx: number, ny: number): void;
  drag(dx: number, dy: number): void;
  goTo(x: number, z: number): void;
  whole(): void;
  readonly close: boolean;
}
/** A match of this story that waits to be gone on with. */
export interface Waiting { against: string[]; minutes: number; age: number }
export interface MapDoes {
  march(id: string): void;
  goOn(): void;
  stories(): void;
  settings(): void;
  sound(): void;
  title(): void;
  again(): void;
  /** The last age of the match that a march leads to. */
  until(id: string): Age | null;
  /** Your towns that take orders in it, and those that look after themselves. */
  leads(id: string): { led: string[]; alone: string[] };
  taught(): boolean;
  learned(): void;
}

interface Box { l: number; r: number; t: number; b: number }
interface Pin { name: Name; /** Always to be read: a town of yours, or where a march leads. */ must: boolean; x: number; z: number; up: number; of: string; tag: HTMLButtonElement; wide: number; high: number; about: () => HTMLElement }
/** Where a name may hang, the best place first. */
export function spots(must: boolean, x: number, over: number, under: number, wide: number, high: number): { x: number; y: number }[] {
  const row = high + 15, side = wide / 2 + 30, near = [{ x, y: over }, { x, y: under }];
  return must ? [...near, { x, y: over - row }, { x: x + side, y: over + row * 0.8 }, { x: x - side, y: over + row * 0.8 }, { x: x + side, y: over - row * 0.4 }, { x: x - side, y: over - row * 0.4 }, { x, y: under + row }, { x, y: over - row * 2 }] : near;
}
/** How high above its mound the name of a town hangs, by age. */
const HANG = [10, 15, 16, 27, 20, 34, 38];

export class ChronicleMap {
  readonly root = el('div', 'chron');
  private readonly c: Chronicle;
  private readonly eye: Eye;
  private readonly does: MapDoes;
  private readonly tags = el('div', 'tags');
  private readonly bottom = el('div', 'next');
  private readonly back = button('The whole land', () => this.eye.whole(), 'whole quiet hidden');
  private readonly pins: Pin[];
  private place: HTMLElement | null = null;
  private open: Pin | null = null;
  private picked: string | null = null;
  private lesson: HTMLElement | null = null;
  private step = 0;
  private readonly off = new AbortController();

  constructor(c: Chronicle, eye: Eye, canvas: HTMLCanvasElement, waiting: Waiting | null, does: MapDoes) {
    this.c = c; this.eye = eye; this.does = does;
    const aims = (at: { x: number; z: number }): boolean => c.marches.some(m => Math.hypot(m.x - at.x, m.z - at.z) < 5);
    this.pins = [...c.towns.map(t => this.pin(townName(c, t), t, HANG[t.age], cloth(t.nation), () => this.town(t))), ...c.ruins.map(r => this.pin(ruinName(r), r, 7, 'var(--ink)', () => this.ruin(r)))].sort((a, b) => b.name.weight - a.name.weight);
    for (const p of this.pins) p.must = p.name.tone === 'mine' || aims(p);
    this.pins.sort((a, b) => Number(b.must) - Number(a.must));
    const done = over(c), sofar = button(done ? 'Your story' : 'Your story so far', () => this.root.parentElement!.append(storyBox(c)), 'sofar');
    this.root.append(this.tags,
      el('div', 'card where', el('em', '', 'The Chronicle'), done ? `All ${MATCHES} matches told` : `Match ${nextMatch(c)} of ${MATCHES}`),
      el('div', 'corner', button('Title', does.title, 'quiet'), button('Stories', does.stories, 'quiet'), button('Settings', does.settings, 'quiet'), button('Sound', does.sound, 'quiet')),
      sofar, this.back, this.bottom);
    if (done) this.told(); else if (waiting) this.wait(waiting); else this.choose();
    this.listen(canvas);
    if (!done && !waiting && !does.taught()) this.teach();
  }

  private pin(name: Name, at: { x: number; z: number }, up: number, of: string, about: () => HTMLElement): Pin {
    const tag = button(name.text, () => this.show(this.open === p ? null : p), `tag ${name.tone === 'rival' ? 'foe' : name.tone}`), p: Pin = { name, must: false, x: at.x, z: at.z, up, of, tag, wide: 0, high: 0, about };
    tag.style.setProperty('--of', of); this.tags.append(tag);
    return p;
  }

  // ---- what can be done next

  private choose(): void {
    const { marches } = this.c, one = marches.length === 1, row = el('div', `marches${one ? ' one' : ''}`), go = button('March', () => { if (this.picked) this.does.march(this.picked); }, 'go');
    const pick = (m: March): void => {
      this.picked = m.id;
      row.replaceChildren(...marches.map(o => {
        const on = o.id === m.id, until = this.does.until(o.id), facts = [against(this.c, o.against), until !== null && `up to the ${AGES[until].name}`].filter(Boolean).join(', '), obey = whoObeys(this.does.leads(o.id));
        const inside = [el('b', '', on ? nextTitle(o) : o.title), o.text, facts ? el('small', '', facts) : null, on && obey ? el('small', 'obey', obey) : null];
        if (one) return el('div', 'card choice', ...inside);
        const b = el('button', `choice${on ? ' on' : ''}`, ...inside);
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => { pick(o); (row.children[marches.indexOf(o)] as HTMLElement).focus(); });
        return b;
      }));
      this.eye.march(m, this.from(m));
    };
    this.cards = null; this.bottom.replaceChildren(row, go);
    if (marches.length) pick(marches.find(m => m.id === this.picked) ?? marches[0]);
  }
  /** Shows that the click was heard while the land of the match is made. */
  busy(on: boolean): void { for (const b of this.bottom.querySelectorAll('button')) b.disabled = on; const go = this.bottom.querySelector('.go'); if (go) go.textContent = on ? 'Marching' : 'March'; }

  /** Your town that is nearest to the place, for the arrow on the land. */
  private from(m: March): ChronicleTown | null {
    const far = (t: ChronicleTown): number => Math.hypot(t.x - m.x, t.z - m.z);
    return this.c.towns.filter(t => t.nation === 0).sort((a, b) => far(a) - far(b))[0] ?? null;
  }

  private wait(w: Waiting): void {
    const again = button('Begin it again', () => this.choose(), 'also');
    this.bottom.replaceChildren(el('div', 'marches one', el('div', 'card choice', el('b', '', `Match ${nextMatch(this.c)} has begun`), `You are ${w.minutes < 1 ? 'less than a minute' : w.minutes === 1 ? 'a minute' : `${w.minutes} minutes`} into it, in the ${AGES[w.age]?.name ?? 'Reed Age'}${w.against.length ? `, against ${listed(w.against)}` : ''}.`)), button('Go on', this.does.goOn, 'go'), again);
  }
  private told(): void {
    this.bottom.replaceChildren(el('div', 'marches one', el('div', 'card choice', el('b', '', 'Your story is told'), 'The land stays as you left it. You can come back and look at it whenever you like.')), button('The ending', () => this.root.parentElement!.append(endingBox(this.c, this.does)), 'go'), button('Begin another', this.does.again, 'also'));
  }

  // ---- what lies where

  private show(p: Pin | null): void {
    this.cards = null; this.place?.remove(); this.place = null; this.open?.tag.classList.remove('open'); this.open = p;
    if (!p) return;
    p.tag.classList.add('open'); this.place = p.about(); this.place.style.setProperty('--of', p.of);
    this.root.append(this.place);
  }
  private card(title: string, about: readonly string[], layers: readonly Layer[], under: string): HTMLElement {
    const shut = button('×', () => this.show(null), 'shut'); shut.setAttribute('aria-label', 'Close');
    return el('div', 'card place', el('header', '', el('h2', '', title), shut), ...about.map(t => el('p', '', t)), el('p', 'under', layers.length ? under : 'Nothing is buried here yet.'),
      // The youngest lies on top, as in the ground.
      layers.length ? el('ol', '', ...[...layers].reverse().map(l => {
        const li = el('li', '', el('em', '', AGES[l.age].name)); li.style.background = hex(LAYER_COLOURS[l.age]);
        l.buried.forEach((b, i) => li.append(i ? ', ' : '', b.broken ? el('s', '', GIFTS[b.kind].name) : GIFTS[b.kind].name));
        return li;
      })) : null);
  }
  private town(t: ChronicleTown): HTMLElement { return this.card(t.name, aboutTown(this.c, t, this.picked ? this.does.leads(this.picked).led : undefined), t.layers, t.layers.length === 1 ? 'Under its streets' : 'Under its streets, the oldest at the bottom'); }
  private ruin(r: ChronicleRuin): HTMLElement { return this.card(r.name, aboutRuin(this.c, r), r.layers, 'Under the grass'); }

  // ---- the first visit

  private teach(): void {
    this.cards = null; this.lesson?.remove(); this.point(null);
    const s = VISIT[this.step], end = (): void => { this.cards = null; this.lesson?.remove(); this.lesson = null; this.point(null); this.does.learned(); };
    if (!s) { end(); return; }
    const last = this.step === VISIT.length - 1;
    this.lesson = el('div', 'card guide lesson fresh', el('div', 'guidehead', el('h3', '', s.title), el('span', 'at', `${this.step + 1} of ${VISIT.length}`)), el('p', '', s.text),
      el('div', 'row', button(last ? 'Got it' : 'Next', () => { this.step++; this.teach(); }), last ? null : button('I know this', end, 'quiet')));
    // Not over the place that the march leads to.
    const to = this.c.marches.find(m => m.id === this.picked), p = to && this.eye.project(to.x, to.z, 0);
    this.lesson.classList.toggle('left', !!p && p.x > 0.5);
    this.root.append(this.lesson); this.point(s.at);
  }
  private point(at: string | null): void { for (const e of this.root.querySelectorAll('.point')) e.classList.remove('point'); if (at) this.root.querySelector(at)?.classList.add('point'); }

  // ---- mouse and keys

  private listen(canvas: HTMLCanvasElement): void {
    const signal = this.off.signal;
    let last: { x: number; y: number } | null = null, moved = 0;
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY }; moved = 0; }, { signal });
    canvas.addEventListener('pointermove', e => {
      if (last) { const dx = e.clientX - last.x, dy = e.clientY - last.y; moved += Math.abs(dx) + Math.abs(dy); if (moved > 5) this.eye.drag(dx / innerWidth, dy / innerHeight); last = { x: e.clientX, y: e.clientY }; return; }
      const p = this.near(e); for (const o of this.pins) setClass(o.tag, 'near', o === p); canvas.style.cursor = p ? 'pointer' : 'grab';
    }, { signal });
    const up = (e: PointerEvent): void => { if (last && moved <= 5 && e.type === 'pointerup') this.show(this.near(e)); last = null; };
    canvas.addEventListener('pointerup', up, { signal }); canvas.addEventListener('pointercancel', up, { signal });
    // Over a name as well as over the land. The cards scroll by themselves.
    addEventListener('wheel', e => { if (e.target instanceof Element && (e.target === canvas || e.target.closest('.chron .tag'))) this.eye.zoomBy(Math.exp(Math.sign(e.deltaY) * Math.min(0.3, Math.abs(e.deltaY) * 0.0016)), (e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }, { signal, passive: true });
    addEventListener('keydown', e => {
      if (document.querySelector('.full')) return;
      const step = { ArrowLeft: [0.06, 0], ArrowRight: [-0.06, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.code];
      if (step) this.eye.drag(step[0], step[1]);
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.eye.zoomBy(0.85, 0, 0); else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.eye.zoomBy(1.18, 0, 0);
      else if (e.code === 'Escape' && !e.repeat) { if (this.open) this.show(null); else if (this.eye.close) this.eye.whole(); }
    }, { signal });
  }
  /** The town or ruin under the mouse. */
  private near(e: { clientX: number; clientY: number }): Pin | null {
    let best: Pin | null = null, least = 0.05 * innerHeight / (this.eye.close ? 0.6 : 1);
    for (const p of this.pins) { const at = this.eye.project(p.x, p.z, 4), d = Math.hypot(at.x * innerWidth - e.clientX, at.y * innerHeight - e.clientY); if (d < least) { least = d; best = p; } }
    return best;
  }

  /** Once a frame: hangs the names over their places. Where two would cover each other the lesser one waits until the mouse comes near. */
  frame(): void {
    const k = scale(), wide = innerWidth / k, high = innerHeight / k;
    if (this.eye.close === this.back.classList.contains('hidden')) { setClass(this.back, 'hidden', !this.eye.close); this.cards = null; }
    // No name hangs behind a card, where only half of it could be read.
    this.cards ??= [...this.root.querySelectorAll('.where, .corner, .sofar, .whole:not(.hidden), .next, .place, .lesson')].map(e => { const r = e.getBoundingClientRect(); return { l: r.left / k, r: r.right / k, t: r.top / k, b: r.bottom / k }; });
    const taken = [...this.cards], free = (b: Box): boolean => taken.every(o => b.r < o.l || b.l > o.r || b.b < o.t || b.t > o.b);
    for (const p of this.pins) {
      if (!p.wide) { p.wide = p.tag.offsetWidth; p.high = p.tag.offsetHeight; }
      const at = this.eye.project(p.x, p.z, p.up), x = at.x * wide, over = at.y * high, under = this.eye.project(p.x, p.z + 48, 0).y * high + p.high + 12, box = (x: number, y: number): Box => ({ l: x - p.wide / 2 - 3, r: x + p.wide / 2 + 3, t: y - p.high - 12, b: y + 2 });
      // Over the town if there is room, else at its foot. What must be read may also hang higher or beside it.
      const out = x < -40 || x > wide + 40 || over < 0 || over > high + 40; setClass(p.tag, 'hidden', out);
      if (out) continue;
      const spot = spots(p.must, x, over, under, p.wide, p.high).find(s => free(box(s.x, s.y))), at2 = spot ?? { x, y: over };
      setClass(p.tag, 'low', at2.y !== over || at2.x !== x);
      p.tag.style.left = `${at2.x.toFixed(1)}px`; p.tag.style.top = `${at2.y.toFixed(1)}px`;
      setClass(p.tag, 'bare', !spot); if (spot) taken.push(box(at2.x, at2.y));
    }
  }
  /** The names change their size with the window. */
  fit(): void { for (const p of this.pins) p.wide = 0; this.cards = null; }
  /** Where the cards are, until one comes or goes. */
  private cards: Box[] | null = null;
  dispose(): void { this.off.abort(); this.root.remove(); }
}

// ---------------------------------------------------------------- the pages

const page = (cls: string, ...inside: Parameters<typeof el>[2][]): HTMLElement => el('div', `full how page-of ${cls}`, el('div', 'card', ...inside));

export function openingBox(c: Chronicle, go: () => void): HTMLElement {
  const box = page('', el('p', 'num', 'The Chronicle'), el('h2', '', home(c)?.name ?? c.nations[0].name), ...opening(c).map(t => el('p', '', t)), el('div', 'row', button('See the land', () => { box.remove(); go(); })));
  return box;
}

const chapterParts = (ch: Chapter): HTMLElement[] => [el('p', '', beginning(ch.match)), el('p', 'result', result(ch))];
/** The chapter that has just been written. */
export function chapterBox(ch: Chapter, closed: () => void): HTMLElement {
  const last = ch.match >= MATCHES, box = page(ch.won ? '' : 'lost', el('p', 'num', `Match ${ch.match} of ${MATCHES}`), el('h2', '', ch.title), ...chapterParts(ch), ch.lines.length ? el('ul', '', ...ch.lines.map(l => el('li', '', l))) : null,
    !ch.won && !last ? el('p', '', 'The story goes on all the same. What still stands is yours, and what fell can be dug up.') : null,
    el('div', 'row', button(last ? 'How it all ended' : 'See the land', () => { box.remove(); closed(); })));
  return box;
}

export function endingBox(c: Chronicle, does: Pick<MapDoes, 'again' | 'title'>): HTMLElement {
  const { title, text, facts } = ending(c), box = page('', el('p', 'num', 'The end of the Chronicle'), el('h2', '', title), ...text.map(t => el('p', '', t)), el('div', 'facts', ...facts.map(([what, n]) => el('div', '', el('b', '', n), what))),
    el('div', 'row', button('Look at the land', () => box.remove()), button('Begin another', () => { box.remove(); does.again(); }, 'quiet'), button('Title', () => { box.remove(); does.title(); }, 'quiet')));
  return box;
}

/** Everything told so far, and who and what goes with you into the next match. */
export function storyBox(c: Chronicle): HTMLElement {
  const { ideas } = c.nations[0], vets = bestFirst(c.veterans);
  const told = c.chapters.map(ch => el('div', `chapter${ch.won ? '' : ' lost'}`, el('p', 'num', `Match ${ch.match}`), el('h3', '', ch.title), ...chapterParts(ch), ...ch.lines.map(l => el('p', '', l))));
  const left = el('div', '', el('div', 'chapter', el('h3', '', 'Before the first match'), ...opening(c).map(t => el('p', '', t))), ...told);
  const box = el('div', 'full how sofar-box', el('div', 'card', el('h2', '', over(c) ? 'Your story' : 'Your story so far'), el('div', 'halfs', left,
    el('div', 'side', el('h3', '', 'Who marches with you'), ...(vets.length ? vets.map(v => el('div', 'vet', el('b', '', v.name), aboutVeteran(v))) : [el('p', '', 'Nobody yet. The best companies that still stand when a match ends go with you to the next.')]),
      el('h3', '', 'What your scholars know'), ...(ideas.length ? ideas.map(i => el('div', 'vet', el('b', '', IDEAS[i].name), IDEAS[i].does)) : [el('p', '', 'Nothing yet. They learn by reading what lies buried.')])))
  , el('div', 'row', button('Close', () => box.remove()))));
  // The newest chapter is the one that people come for.
  if (told.length) requestAnimationFrame(() => { left.scrollTop = left.scrollHeight; });
  return box;
}

// ---------------------------------------------------------------- beginning, and going on

export interface Beginning { people: PeopleKind; difficulty: Difficulty; seed: number }
/** `landOf` makes the land of a story that would begin like this, to show it. */
export function beginBox(last: { people: PeopleKind; difficulty: Difficulty }, landOf: (b: Beginning) => { map: MapState; at: { x: number; z: number } }, start: (b: Beginning) => void, back: () => void): HTMLElement {
  const fresh = (): number => Math.floor(Math.random() * 1e9), now: Beginning = { ...last, seed: fresh() }, marks: (() => void)[] = [], SIZE = 300;
  const pick = <K extends 'people' | 'difficulty'>(key: K, cls: string, options: readonly (readonly [Beginning[K], string, string])[]): HTMLElement => el('div', cls, ...options.map(([v, name, about]) => {
    const b = el('button', 'choice', el('b', '', name), about);
    marks.push(() => { const on = now[key] === v; setClass(b, 'on', on); b.setAttribute('aria-pressed', String(on)); });
    b.addEventListener('click', () => { now[key] = v; draw(); });
    return b;
  }));
  const canvas = el('canvas'), picture = button('', () => { now.seed = fresh(); draw(); }, 'landview'); canvas.width = canvas.height = SIZE; picture.append(canvas, el('span', '', 'Another land')); picture.title = 'Shows you another land. You begin at the square';
  let due = 0, shown = '';
  const draw = (): void => {
    for (const m of marks) m();
    const key = `${now.people} ${now.seed}`;
    if (key === shown) return;
    shown = key; clearTimeout(due);
    // Making the land takes a moment, so the cards change first.
    due = window.setTimeout(() => {
      if (!box.isConnected) return;
      const { map, at } = landOf(now), g = canvas.getContext('2d')!, k = SIZE / mapWidth(map);
      g.drawImage(paintLand(map), 0, 0, SIZE, SIZE);
      for (const [r, paint] of [[10, '#f7edd6'], [7, cloth(0)]] as const) { g.fillStyle = paint; g.fillRect(at.x * k - r, at.z * k - r, r * 2, r * 2); }
    }, 30);
  };
  const box = el('div', 'full how begin', el('div', 'card', el('h2', '', 'A new Chronicle'), el('p', 'note', 'Seven matches on one land, from reeds to radio. Towns you build stay standing, towns that fall become ruins, and your best companies come with you. Landmarks are raised anew in each match. It keeps itself, so take as many evenings as you like.'),
    el('div', 'cols', el('div', '', el('h3', '', 'The land'), picture),
      el('div', '', el('h3', '', 'Your people'), pick('people', 'picks two', OPEN_PEOPLES.map(p => [p, `${PEOPLES[p].name}, of ${PEOPLES[p].of}`, PEOPLES[p].way] as const)),
        el('h3', '', 'Your rivals'), pick('difficulty', 'picks three', DIFFICULTIES.map(d => [d, SKILLS[d][0], `A rival ${SKILLS[d][1]}`] as const)))),
    el('div', 'row', button('Begin', () => { box.remove(); start(now); }), button('Back', () => { box.remove(); back(); }, 'quiet'))));
  draw();
  return box;
}

const day = (at: number): string => new Date(at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** All stories on this machine. Seven evenings are not thrown away by one click, so removing asks. */
export function storiesBox(all: readonly Chronicle[], lasting: boolean, does: { open(c: Chronicle): void; begin(): void; remove(c: Chronicle): Promise<void>; close(): void }): HTMLElement {
  const list = el('div', 'saves'), row = (c: Chronicle): HTMLElement => {
    const won = c.chapters.filter(ch => ch.won).length, n = c.chapters.length, b = button('', () => { box.remove(); does.open(c); }, 'choice');
    b.append(el('b', '', `${home(c)?.name ?? 'A story without a town'}, ${PEOPLES[c.nations[0].people].name}`), `${over(c) ? 'Told to the end' : `Match ${nextMatch(c)} of ${MATCHES}`}. ${n ? `${won} won, ${n - won} lost. ` : ''}${SKILLS[c.difficulty][0]} rivals. ${day(c.played)}`);
    const out = button('Remove', () => {
      const sure = button('Remove for good', () => { sure.disabled = true; void does.remove(c).then(() => line.remove(), () => { sure.textContent = 'Could not remove'; }); }), keep = button('Keep', () => line.replaceWith(row(c)));
      line.replaceChildren(b, sure, keep); keep.focus();
    }), line = el('div', 'save', b, out);
    return line;
  };
  list.append(...all.map(row));
  const box = el('div', 'full how', el('div', 'card', el('h2', '', 'Your Chronicles'), !lasting && el('p', '', 'This browser does not let the game keep anything, so these are lost when the window closes.'), list,
    el('div', 'row', button('Begin a new one', () => { box.remove(); does.begin(); }), button('Close', () => { box.remove(); does.close(); }, 'quiet'))));
  return box;
}
