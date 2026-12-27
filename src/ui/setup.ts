/** Choosing the next match. */
import { MAPS } from '../sim/mapgen/index.ts';
import type { MapKind, MatchConfig, PeopleKind } from '../sim/types.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { button, el, setClass } from './dom.ts';

export interface Choice { map: MapKind; difficulty: MatchConfig['players'][number]['difficulty']; rivals: number; /** Who you are. 'alike': all four peoples play by the same rules. */ people: PeopleKind | 'alike'; /** Three ages, or all seven. */ length: 'short' | 'whole' }
export const OPEN_MAPS: readonly MapKind[] = ['two-rivers', 'broken-ridge', 'seven-ruins'];
/** Peoples with a way of their own that a player can choose. */
export const OPEN_PEOPLES: readonly PeopleKind[] = ['oru', 'veyle', 'keth', 'tamsi'];
export const FIRST_CHOICE: Choice = { map: 'two-rivers', difficulty: 'easy', rivals: 1, people: 'alike', length: 'short' };

const NAMES = [['Orlan', 'oru'], ['Vess', 'veyle'], ['Kethra', 'keth'], ['Tamsin', 'tamsi']] as const;
export const configFor = (c: Choice, seed: number): MatchConfig => ({
  seed, map: c.map, maxAge: c.length === 'whole' ? 6 : 2, scouts: true, ...(c.people === 'alike' ? {} : { peoples: true }),
  players: [{ name: 'You', people: c.people === 'alike' ? 'oru' : c.people, team: 0, controller: 'human', difficulty: 'fair' },
    ...NAMES.filter(([, people]) => people !== (c.people === 'alike' ? 'oru' : c.people)).slice(0, c.rivals).map(([name, people], i) => ({ name, people, team: i + 1, controller: 'computer' as const, difficulty: c.difficulty }))],
});

/** The first match: a store that skips the slowest minutes, so that there is always something to do next. */
export function firstConfig(seed: number): MatchConfig {
  const c = configFor(FIRST_CHOICE, seed);
  c.players[0].setup = { goods: { timber: 160, clay: 120 } };
  return c;
}

/** Reads a saved choice, and mends whatever is wrong with it. */
export function readChoice(raw: unknown): Choice {
  const c = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Choice>;
  return {
    map: OPEN_MAPS.includes(c.map as MapKind) ? c.map! : FIRST_CHOICE.map,
    difficulty: (['easy', 'fair', 'hard'] as const).find(d => d === c.difficulty) ?? FIRST_CHOICE.difficulty,
    rivals: [1, 2, 3].find(n => n === c.rivals) ?? FIRST_CHOICE.rivals,
    people: OPEN_PEOPLES.find(p => p === c.people) ?? 'alike',
    length: c.length === 'whole' ? 'whole' : 'short',
  };
}

export function setupBox(last: Choice, play: (c: Choice) => void): HTMLElement {
  const choice = { ...last };
  const pick = <K extends keyof Choice>(key: K, title: string, options: readonly [Choice[K], string, string][]): HTMLElement => {
    const all = options.map(([value, name, about]) => {
      const b = el('button', 'choice', el('b', '', name), about);
      b.setAttribute('aria-pressed', String(choice[key] === value)); setClass(b, 'on', choice[key] === value);
      b.addEventListener('click', () => { choice[key] = value; all.forEach((o, i) => { const on = options[i][0] === value; setClass(o, 'on', on); o.setAttribute('aria-pressed', String(on)); }); });
      return b;
    });
    return el('section', '', el('h3', '', title), el('div', `picks three${options.length === 2 ? ' two' : ''}`, ...all));
  };
  const box = el('div', 'full how setup', el('div', 'card', el('h2', '', 'A new match'),
    pick('map', 'The land', OPEN_MAPS.map(m => [m, MAPS[m].name, MAPS[m].about] as [MapKind, string, string])),
    pick('length', 'How long', [['short', 'Three ages', 'From reeds to roads, in about 20 minutes'], ['whole', 'All seven ages', 'On to rifles, aircraft and rockets. Unfinished, and much longer']]),
    pick('people', 'Your people', [['alike', 'All alike', 'Every nation plays by the same rules. Good for learning'], ...OPEN_PEOPLES.map(p => [p, `${PEOPLES[p].name}, of ${PEOPLES[p].of}`, PEOPLES[p].way] as [PeopleKind, string, string])]),
    pick('difficulty', 'Your rivals are', [['easy', 'Easy', 'Stays small and is in no hurry to attack'], ['fair', 'Fair', 'A steady rival that raids your roads'], ['hard', 'Hard', 'Quick, and waits for your Turnings']]),
    pick('rivals', 'How many', [[1, 'One rival', 'The shortest match'], [2, 'Two rivals', 'Everyone against everyone'], [3, 'Three rivals', 'A bigger land, and a longer match']]),
    el('div', 'row', button('Start', () => { box.remove(); play(choice); }), button('Back', () => box.remove(), 'quiet'))));
  return box;
}
