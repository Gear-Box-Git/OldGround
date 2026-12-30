/** Choosing the next match: the land, the ages, your people, and who else plays on which side. */
import { landFor } from '../sim/index.ts';
import { MAPS } from '../sim/mapgen/index.ts';
import { makeRng, rand } from '../sim/core/rng.ts';
import { mapWidth } from '../sim/geometry.ts';
import { DIFFICULTIES, type MapKind, type MatchConfig, type PeopleKind } from '../sim/types.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { TEAMS } from '../render/palette.ts';
import { button, count, el, setClass, setText } from './dom.ts';
import { paintLand } from './minimap.ts';

type Skill = MatchConfig['players'][number]['difficulty'];
/** 'any': the match draws one by lot. */
export interface RivalChoice { people: PeopleKind | 'any'; difficulty: Skill; /** From 0. Those with the same number are on one side. */ team: number }
export interface Choice {
  map: MapKind;
  /** Three ages, or all seven. */
  length: 'short' | 'whole';
  /** Who you are. 'alike': all four peoples play by the same rules. */
  people: PeopleKind | 'alike';
  team: number;
  /** One to seven others, friends included. */
  rivals: RivalChoice[];
}
export const OPEN_MAPS: readonly MapKind[] = ['two-rivers', 'broken-ridge', 'seven-ruins'];
/** Peoples with a way of their own that a player can choose. */
export const OPEN_PEOPLES: readonly PeopleKind[] = ['oru', 'veyle', 'keth', 'tamsi'];
export const MOST_RIVALS = 7;
export const FIRST_CHOICE: Choice = { map: 'two-rivers', length: 'short', people: 'alike', team: 0, rivals: [{ people: 'any', difficulty: 'easy', team: 1 }] };

/** Who leads each people when a computer does. None is called like a town (data/peoples.ts), or news of the two would sound the same. The first names come up first. */
const LEADERS: Record<PeopleKind, readonly [string, string]> = { veyle: ['Corin', 'Mirel'], keth: ['Brannoc', 'Sigrun'], tamsi: ['Ulric', 'Yesha'], oru: ['Orlan', 'Ilse'] };
const ORDER = Object.keys(LEADERS) as PeopleKind[];
export const SKILLS: Record<Skill, [string, string]> = {
  easy: ['Easy', 'stays small, but comes with a few companies after a while'], calm: ['Calm', 'grows slowly, and comes late with a small army'], steady: ['Steady', 'grows a little faster, and comes sooner'],
  fair: ['Fair', 'builds a real army, and digs under your walls'], hard: ['Hard', 'grows as fast as it can, and raids your roads'], fierce: ['Fierce', 'is quick, and waits for your Turnings'],
};

export function configFor(c: Choice, seed: number): MatchConfig {
  const alike = c.people === 'alike', mine: PeopleKind = c.people === 'alike' ? 'oru' : c.people, taken: PeopleKind[] = [mine], named = new Set<string>(), lot = makeRng(seed ^ 0x5e7a1e);
  const least = (from: readonly PeopleKind[]): PeopleKind[] => { const n = (p: PeopleKind): number => taken.filter(t => t === p).length, few = Math.min(...from.map(n)); return from.filter(p => n(p) === few); };
  const rivals = c.rivals.map(r => {
    // Those drawn by lot are as mixed as they can be. With everyone alike only the look differs, so the usual order will do.
    const open = least(alike ? ORDER : OPEN_PEOPLES), people = !alike && r.people !== 'any' ? r.people : alike ? open[0] : open[Math.floor(rand(lot) * open.length)];
    taken.push(people);
    const name = [...LEADERS[people], ...ORDER.flatMap(p => LEADERS[p])].find(n => !named.has(n))!;
    named.add(name);
    return { name, people, team: r.team, controller: 'computer' as const, difficulty: r.difficulty };
  });
  return { seed, map: c.map, maxAge: c.length === 'whole' ? 6 : 2, scouts: true, ...(alike ? {} : { peoples: true }), players: [{ name: 'You', people: mine, team: c.team, controller: 'human', difficulty: 'fair' }, ...rivals] };
}

/** The first match: a store that skips the slowest minutes, so that there is always something to do next. */
export function firstConfig(seed: number): MatchConfig {
  const c = configFor(FIRST_CHOICE, seed);
  c.players[0].setup = { goods: { timber: 160, clay: 120 } };
  return c;
}

/** Why a match cannot start like this, or null. */
export const setupProblem = (c: Choice): string | null => (c.rivals.some(r => r.team !== c.team) ? null : 'Everyone is on your side. Put somebody on another');

/** Reads a saved choice, and mends whatever is wrong with it. Before 0.3 it held a number of rivals, all of one skill. */
export function readChoice(raw: unknown): Choice {
  const bag = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? v as Record<string, unknown> : {}), c = bag(raw);
  const skill = (v: unknown): Skill => DIFFICULTIES.find(d => d === v) ?? 'easy', team = (v: unknown, usual: number): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MOST_RIVALS ? v as number : usual);
  const list: unknown[] = Array.isArray(c.rivals) ? c.rivals : Array.from({ length: [1, 2, 3].find(n => n === c.rivals) ?? 1 }, () => ({ difficulty: c.difficulty }));
  const out: Choice = {
    map: OPEN_MAPS.includes(c.map as MapKind) ? c.map as MapKind : FIRST_CHOICE.map,
    length: c.length === 'whole' ? 'whole' : 'short',
    people: OPEN_PEOPLES.find(p => p === c.people) ?? 'alike',
    team: team(c.team, 0),
    rivals: list.slice(0, MOST_RIVALS).map((v, i) => { const r = bag(v); return { people: OPEN_PEOPLES.find(p => p === r.people) ?? 'any', difficulty: skill(r.difficulty), team: team(r.team, i + 1) }; }),
  };
  if (!out.rivals.length) out.rivals = structuredClone(FIRST_CHOICE.rivals);
  if (setupProblem(out)) { out.team = 0; out.rivals.forEach((r, i) => { r.team = i + 1; }); }
  return out;
}

/** Everyone for themselves, or two sides as equal as can be, with you on the smaller. */
export function sides(c: Choice, two: boolean): void {
  c.team = 0;
  const friends = Math.floor((c.rivals.length + 1) / 2) - 1;
  c.rivals.forEach((r, i) => { r.team = two ? (i < friends ? 0 : 1) : i + 1; });
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const seedNow = (): number => Math.floor(Math.random() * 1e9);
/** Pixels along a side of the picture of the land. */
const PICTURE = 256;

export function setupBox(last: Choice, play: (c: Choice, seed: number) => void): HTMLElement {
  const choice = structuredClone(last), marks: (() => void)[] = [];
  let seed = seedNow();
  /** One row of cards where exactly one is on. */
  const pick = <K extends 'map' | 'length' | 'people'>(key: K, cls: string, options: readonly [Choice[K], string, string][]): HTMLElement => el('div', cls, ...options.map(([value, name, about]) => {
    const b = el('button', 'choice', el('b', '', name), about);
    marks.push(() => { const on = choice[key] === value; setClass(b, 'on', on); b.setAttribute('aria-pressed', String(on)); });
    b.addEventListener('click', () => { choice[key] = value; draw(); });
    return b;
  }));
  const select = <T extends string | number>(label: string, options: readonly (readonly [T, string])[], value: T, change: (v: T) => void): HTMLSelectElement => {
    const s = el('select'); s.setAttribute('aria-label', label);
    options.forEach(([v, name], i) => { const o = el('option', '', name); o.value = String(i); o.selected = v === value; s.append(o); });
    s.addEventListener('change', () => { change(options[s.selectedIndex][0]); draw(); });
    return s;
  };

  const canvas = el('canvas'), picture = el('button', 'landview', canvas, el('span', '', 'Another land'));
  canvas.width = canvas.height = PICTURE;
  picture.title = 'Shows you another land of this kind. You start at the square';
  picture.addEventListener('click', () => { seed = seedNow(); draw(); });
  let drawn = '', due = 0;
  /** The land you will play on. A large one takes a moment to make, so the cards change first. */
  const show = (): void => {
    const config = configFor(choice, seed), key = JSON.stringify([config.map, config.seed, config.maxAge, config.peoples, config.players.map(p => [p.people, p.team])]);
    if (key === drawn) return;
    drawn = key; clearTimeout(due);
    due = window.setTimeout(() => {
      let id = 1;
      const { map } = landFor(config, () => id++), g = canvas.getContext('2d')!, k = PICTURE / mapWidth(map), [me] = map.starts;
      g.drawImage(paintLand(map), 0, 0, PICTURE, PICTURE);
      for (const [r, paint] of [[9, '#f7edd6'], [6, hex(TEAMS[0].cloth)]] as const) { g.fillStyle = paint; g.fillRect(me.x * k - r, me.z * k - r, r * 2, r * 2); }
    }, 30);
  };

  const table = el('table'), more = button('Add a rival', () => { const used = [choice.team, ...choice.rivals.map(r => r.team)]; choice.rivals.push({ ...choice.rivals.at(-1)!, people: 'any', team: [...Array(MOST_RIVALS + 1).keys()].find(t => !used.includes(t)) ?? 1 }); draw(); }, 'quiet'), alone = button('Each alone', () => { sides(choice, false); draw(); }, 'quiet'), two = button('Two sides', () => { sides(choice, true); draw(); }, 'quiet');
  const all = (Object.keys(SKILLS) as Skill[]).map(d => button(`All ${SKILLS[d][0].toLowerCase()}`, () => { for (const r of choice.rivals) r.difficulty = d; draw(); }, 'quiet')), note = el('p', 'note'), start = button('Start', () => { box.remove(); play(choice, seed); });
  const TEAM = Array.from({ length: MOST_RIVALS + 1 }, (_, t) => [t, `Side ${t + 1}`] as const);
  const seats = (): void => {
    const config = configFor(choice, seed), alike = choice.people === 'alike';
    const row = (i: number, name: string, ...cells: (Node | string | false)[]): HTMLElement => { const dot = el('i', 'dot'); dot.style.background = hex(TEAMS[i].cloth); return el('tr', '', el('td', '', dot), el('td', '', el('b', '', name)), ...cells.map(c => el('td', '', c))); };
    // Drawn again after every choice, so the keyboard has to be put back where it was.
    const focus = document.activeElement instanceof HTMLElement && table.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
    table.replaceChildren(row(0, 'You', alike ? '' : PEOPLES[config.players[0].people].name, '', select('Your side', TEAM, choice.team, t => { choice.team = t; }), ''), ...choice.rivals.map((r, i) => {
      const { name } = config.players[i + 1], out = button('×', () => { choice.rivals.splice(i, 1); draw(); }, 'quiet'); out.setAttribute('aria-label', `Leave ${name} out`); out.disabled = choice.rivals.length < 2; if (out.disabled) out.title = 'A match needs at least one rival';
      return row(i + 1, name, !alike && select(`People of ${name}`, [['any', 'Any people'], ...OPEN_PEOPLES.map(p => [p, PEOPLES[p].name] as const)] as const, r.people, p => { r.people = p; }),
        select(`Skill of ${name}`, (Object.keys(SKILLS) as Skill[]).map(d => [d, SKILLS[d][0]] as const), r.difficulty, d => { r.difficulty = d; }),
        select(`Side of ${name}`, TEAM, r.team, t => { r.team = t; }), out);
    }));
    if (focus) [...table.querySelectorAll<HTMLElement>('[aria-label]')].find(e => e.getAttribute('aria-label') === focus)?.focus({ preventScroll: true });
    more.disabled = choice.rivals.length >= MOST_RIVALS;
    for (const b of [alone, two, ...all]) setClass(b, 'hidden', choice.rivals.length < 2);
    const no = setupProblem(choice), friends = choice.rivals.filter(r => r.team === choice.team).length;
    start.disabled = no !== null; setClass(note, 'bad', no !== null);
    setText(note, no ?? `${friends ? `You have ${count(friends)} ${friends > 1 ? 'friends' : 'friend'}, and win or lose together. ` : choice.rivals.length > 1 ? 'Players on the same side win or lose together. ' : ''}${(Object.keys(SKILLS) as Skill[]).filter(d => choice.rivals.some(r => r.difficulty === d)).map(d => `${SKILLS[d][0]} ${SKILLS[d][1]}.`).join(' ')}${choice.rivals.length > 1 ? ' More players make a larger land and a longer match.' : ''}`);
  };
  const draw = (): void => { for (const m of marks) m(); seats(); show(); };

  const box = el('div', 'full how setup', el('div', 'card', el('h2', '', 'A new match'), el('div', 'cols',
    el('div', '', el('h3', '', 'The land'), el('div', 'land', picture, pick('map', 'stack', OPEN_MAPS.map(m => [m, MAPS[m].name, MAPS[m].about]))),
      el('h3', '', 'How long'), pick('length', 'picks two', [['short', 'Three ages', 'From reeds to roads, in about 20 minutes'], ['whole', 'All seven ages', 'On to rifles, aircraft and rockets, in about 45 minutes']]),
      el('h3', '', 'Your people'), pick('people', OPEN_PEOPLES.length > 2 ? 'picks two' : 'picks three', [['alike', 'All alike', 'Every nation plays by the same rules. Good for learning'], ...OPEN_PEOPLES.map(p => [p, `${PEOPLES[p].name}, of ${PEOPLES[p].of}`, PEOPLES[p].way] as [PeopleKind, string, string])])),
    el('div', '', el('h3', '', 'Who plays'), table, el('div', 'sets', more, alone, two), el('div', 'sets', ...all), note)),
  el('div', 'row', start, button('Back', () => box.remove(), 'quiet'))));
  draw();
  return box;
}
