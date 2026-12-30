/** What the Chronicle says: names on the map, the opening, the chapters and the ending. Words only, so that tests can read all of it. */
import { MATCHES, type Chapter, type Chronicle, type ChronicleRuin, type ChronicleTown, type March, type Veteran } from '../campaign/types.ts';
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { unitAt } from '../sim/data/units.ts';
import { TICKS_PER_SECOND } from '../sim/geometry.ts';
import type { Layer, PeopleKind } from '../sim/types.ts';
import { capital, count, listed } from './dom.ts';

export const over = (c: Chronicle): boolean => c.chapters.length >= MATCHES;
/** The match that comes next, or the last one when all are told. */
export const nextMatch = (c: Chronicle): number => Math.min(MATCHES, c.chapters.length + 1);
export const home = (c: Chronicle): ChronicleTown | undefined => c.towns.find(t => t.nation === 0 && t.capital) ?? c.towns.find(t => t.nation === 0);

// ---------------------------------------------------------------- on the map

export type Tone = 'mine' | 'ally' | 'rival' | 'other' | 'ruin' | 'old';
export interface Name { text: string; tone: Tone; /** When there is no room for all, the highest stay. */ weight: number }

export function townName(c: Chronicle, t: ChronicleTown): Name {
  const n = c.nations[t.nation], lost = t.taken?.from === 0 && t.nation !== 0;
  if (t.nation === 0) return { text: t.taken ? `${t.name}, taken in match ${t.taken.match}` : t.name, tone: 'mine', weight: t.capital ? 10 : t.taken ? 8 : 5 };
  if (lost) return { text: `${t.name}, lost in match ${t.taken!.match}`, tone: n.stance === 'ally' ? 'ally' : n.stance === 'rival' ? 'rival' : 'other', weight: 9 };
  const seat = t.capital && n.name !== t.name ? `${t.name}, seat of ${n.name}` : t.name;
  if (n.stance === 'ally') return { text: t.capital ? `${seat}, an ally` : t.name, tone: 'ally', weight: t.capital ? 7 : 3 };
  return { text: seat, tone: n.stance === 'rival' ? 'rival' : 'other', weight: t.capital ? 7 : 4 };
}
export const ruinName = (r: ChronicleRuin): Name => (r.fell ? { text: `Ruin from match ${r.fell}`, tone: 'ruin', weight: r.was === 0 ? 8 : 6 } : { text: r.name, tone: 'old', weight: 1 });

const gifts = (layers: readonly Layer[]): string[] => layers.flatMap(l => l.buried.filter(b => !b.broken).map(b => GIFTS[b.kind].name.toLowerCase()));
/** "two wells, a kiln and a shrine" */
function tally(words: readonly string[]): string {
  const each = new Map<string, number>();
  for (const w of words) each.set(w, (each.get(w) ?? 0) + 1);
  return listed([...each].map(([w, n]) => (n > 1 ? `${count(n)} ${w === 'granary' ? 'granaries' : w === 'barracks' ? w : `${w}s`}` : `a ${w}`)));
}

/** A few sentences about a town, for whoever clicks its name. */
export function aboutTown(c: Chronicle, t: ChronicleTown, /** The towns that take orders in the match that is picked. */ led?: readonly string[]): string[] {
  const n = c.nations[t.nation], who = t.nation === 0 ? 'you' : n.name, built = t.folk ?? n.people, out: string[] = [];
  out.push(`${t.nation === 0 ? (t.capital ? 'Your capital' : 'Your town') : t.capital ? `The seat of ${n.name}` : `A town of ${n.name}`}, in the ${AGES[t.age].name}. ${PEOPLES[built].name} built it.`);
  if (t.taken) out.push(`${capital(who)} took it from ${t.taken.from === 0 ? 'you' : c.nations[t.taken.from]?.name ?? 'someone'} in match ${t.taken.match}.`);
  else if (t.since > c.chapters.length && c.chapters.length) out.push('It was founded after the last match.');
  else if (t.since > 1) out.push(`It has stood here since match ${t.since}.`);
  if (t.nation === 0 && led?.length && !over(c)) out.push(t.free ? 'You set it free. It is a friend with open eyes, and takes no orders.' : led.includes(t.name) ? 'It takes your orders in the next match.' : `It looks after itself in the next match: it is a friend with open eyes, and sends no goods. You can lead only ${count(led.length)} ${led.length === 1 ? 'town' : 'towns'} this time: your seat, and those with the most gifts.`);
  if (n.stance === 'ally' && t.nation !== 0) out.push('They fight beside you.');
  const old = c.veterans.filter(v => v.home === t.id);
  if (t.nation === 0 && old.length) out.push(`${listed(old.map(v => v.name))} ${old.length > 1 ? 'live' : 'lives'} here between the wars.`);
  return out;
}
export function aboutRuin(c: Chronicle, r: ChronicleRuin): string[] {
  const left = gifts(r.layers), whose = r.was === null ? 'Nobody remembers who built it.' : r.was === 0 ? `Your town until it fell in match ${r.fell}.` : `A town of ${c.nations[r.was]?.name ?? 'a lost nation'} until it fell in match ${r.fell}.`;
  return [whose, left.length ? `Still buried here: ${tally(left)}. Whoever settles on it has them.` : 'Nothing whole is left in it.'];
}

/** Which towns take orders in a match, when not all of them do. */
export const whoObeys = ({ led, alone }: { led: readonly string[]; alone: readonly string[] }): string => (alone.length ? `You lead ${listed(led)}. ${listed(alone)} ${alone.length > 1 ? 'look after themselves' : 'looks after itself'}` : '');
/** "Next match: the ruin by the river" */
export const nextTitle = (m: March): string => `Next match: ${/^(The|A|An) /.test(m.title) ? m.title.charAt(0).toLowerCase() + m.title.slice(1) : m.title}`;
export const against = (c: Chronicle, ids: readonly number[]): string => (ids.length ? `Against ${listed(ids.map(i => c.nations[i]?.name ?? 'a stranger'))}` : '');

// ---------------------------------------------------------------- the opening

const CAME: Record<PeopleKind, string> = {
  oru: 'Your people came down the river on rafts, with seed corn under the boards. Where the water split in two they tied up for one night, and nobody ever untied the ropes.',
  keth: 'Your people came over the pass in the last week of snow. They looked down on a wide green land, and agreed that it was far too low. So they cut their first step into the nearest slope.',
  tamsi: 'Your people came across the grass behind their herds. They set the wagons in a ring, as on any other evening. In the morning the grass was still good, so they stayed one more day.',
  veyle: 'Your people came from the sea with full holds and no harbour. They found a bay that no ship had used, and by nightfall the first of them was already asking what the land had to sell.',
};
export function opening(c: Chronicle): string[] {
  return [CAME[c.nations[0].people],
    'They were not the first. There are hills on this land that are too round to be hills, and after rain the children find bits of pots in them.',
    `${capital(count(MATCHES))} times you will fight here, from the days of reeds to the days of radio. Your towns stay standing. What falls lies where it fell, until someone digs it up.`];
}

// ---------------------------------------------------------------- the chapters

/** How each chapter begins. The land grows older from one to the next. */
const BEGINS: readonly string[] = [
  'It began with a few huts, and a good place to put them.',
  'By now the smoke of your fires could be seen from far away, and others had seen it.',
  'People had begun to give directions by your roads.',
  'There were children who thought that the mound under their town had always been a hill.',
  'The oldest wells were so deep now that a dropped stone took its time to land.',
  'The young had never seen a bronze spear, unless somebody ploughed one up.',
  'Nobody alive could remember the first huts. The ground could.',
];
export const beginning = (match: number): string => BEGINS[Math.min(BEGINS.length, Math.max(1, match)) - 1];

const WON: Record<Chapter['how'], string> = { conquest: 'You won it by holding every rival capital', 'deep-roots': 'You won it by keeping all eighteen gifts whole', 'long-view': 'You won it by seeing further than anyone', 'last-standing': 'You won it, for nobody else was left standing' };
const minutes = (ticks: number): string => { const m = Math.max(1, Math.round(ticks / TICKS_PER_SECOND / 60)); return m === 1 ? 'a minute' : `${m} minutes`; };
/** "You won it by holding every rival capital, after 38 minutes, in the Road Age." */
export const result = (ch: Chapter): string => `${ch.won ? WON[ch.how] : 'You lost it'}, after ${minutes(ch.ticks)}, in the ${AGES[ch.age].name}.`;

const RANKS = ['New', 'Trained', 'Veterans', 'Famous'], DRILLED = ['New', 'Well drilled', 'Very well drilled', 'Drilled to perfection'];
export function aboutVeteran(v: Veteran): string {
  const { fights, felled } = v.record, rank = (fights ? RANKS : DRILLED)[Math.min(RANKS.length - 1, v.rank)], form = unitAt(v.kind, v.gear).name;
  // Their name says what they are, unless they have changed their weapons since.
  return `${v.name.endsWith(form) ? '' : `${form}. `}${rank}, with you since match ${v.since}. ${fights ? `${capital(count(fights))} ${fights === 1 ? 'fight' : 'fights'}, ${felled} felled.` : 'No fight yet.'}`;
}
/** The best first: whoever has fought, then the highest rank, then the most fights. */
export const bestFirst = (all: readonly Veteran[]): Veteran[] => [...all].sort((a, b) => Number(b.record.fights > 0) - Number(a.record.fights > 0) || b.rank - a.rank || b.record.fights - a.record.fights || b.record.felled - a.record.felled);

// ---------------------------------------------------------------- the ending

const ENDS: readonly { from: number; title: string; text: string }[] = [
  { from: 7, title: 'The whole land is your story', text: 'Seven times someone came to take this land from you, and seven times they went home, or stayed under it.' },
  { from: 5, title: 'The land remembers you', text: 'You did not win every time. But when people here say "we", they mean the towns that you built.' },
  { from: 3, title: 'A land with two memories', text: 'Half of the old songs are about your victories. The other half are about the same battles, and are sung on the other side of the river.' },
  { from: 1, title: 'You are in the ground here', text: 'Others won most of the wars. They live well, and whenever they dig a cellar they find something of yours.' },
  { from: 0, title: 'Nobody could make you leave', text: 'You lost every war that was fought here. And still there are lamps in your windows, which is more than most of the round hills can say.' },
];
export interface Ending { title: string; text: string[]; facts: [string, string][] }
/** The last page. Every sentence after the first tells of something that is there on this very map. */
export function ending(c: Chronicle): Ending {
  const won = c.chapters.filter(ch => ch.won).length, mine = c.towns.filter(t => t.nation === 0), fallen = c.ruins.filter(r => r.was === 0 && r.fell !== null), taken = mine.filter(t => t.taken), lost = c.towns.filter(t => t.nation !== 0 && t.taken?.from === 0);
  const { title, text } = ENDS.find(e => won >= e.from)!, out = [text], old = [...mine].sort((a, b) => b.layers.length - a.layers.length || a.since - b.since)[0], best = bestFirst(c.veterans)[0];
  if (!mine.length && ENDS.at(-1)!.text === text) out[0] = 'You lost every war that was fought here, and the last of your towns with them. The grass is already growing over it. It will make a good round hill.';
  if (old?.layers.length) {
    const first = gifts(old.layers.slice(0, 1))[0];
    out.push(`${old.name} stands on ${old.layers.length === 1 ? 'an older town' : `${count(old.layers.length)} older towns`}.${first ? ` At the very bottom there is still the first ${first}, and it still does its work.` : ''}`);
  }
  if (fallen.length) out.push(`${listed(fallen.map(r => r.name))} ${fallen.length > 1 ? 'lie' : 'lies'} under the grass. One day somebody will want to know why the hill there is so round.`);
  if (lost.length) out.push(`${listed(lost.map(t => t.name))} ${lost.length > 1 ? 'were' : 'was'} yours once. The street names there still are.`);
  if (taken.length) out.push(`${listed(taken.map(t => t.name))} once had other masters. The grandchildren of both sides share the wells there.`);
  if (best && best.record.fights > 0) out.push(`The ${best.name.replace(/^The /, '')} marched with you from match ${best.since}. ${best.record.fights === 1 ? 'They fought once' : `They fought ${count(best.record.fights)} times`}, and went home after it.`);
  return { title, text: out, facts: [['Matches won', `${won} of ${c.chapters.length}`], ['Towns of yours', String(mine.length)], ['Towns you took and kept', String(taken.length)], ['Ruins on the land', String(c.ruins.length)], ['Buried towns under yours', String(mine.reduce((n, t) => n + t.layers.length, 0))]] };
}

// ---------------------------------------------------------------- the first visit

export interface Step { title: string; text: string; /** What it points at. */ at: string | null }
export const VISIT: readonly Step[] = [
  { title: 'One land, seven matches', text: 'This is the land you will fight on, all seven times. Your towns, and what lies under them, are still there in the next match. Landmarks are raised anew each time. Drag the land to look round, and turn the wheel to come closer.', at: null },
  { title: 'Names tell what happened', text: 'Land inside a turquoise border is yours. Rivals have their names in their own colour. Click any name to see what lies buried there, and whether a town of yours takes orders in the next match.', at: '.tag.mine' },
  { title: 'Choose where to march', text: 'Each march is one match. The arrow on the land shows where it leads. Pick one, then press March. Win or lose, the story goes on.', at: '.marches' },
];
