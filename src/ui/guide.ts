/**
 * The first match teaches itself: one thing at a time, each step done by doing
 * it. The steps only read the world, so a test can follow them to the letter.
 */
import { dist } from '../sim/core/dmath.ts';
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BUILDINGS } from '../sim/data/buildings.ts';
import { UNITS } from '../sim/data/units.ts';
import { cellOf, TOWN_SPACING } from '../sim/geometry.ts';
import { groundAt } from '../render/ground.ts';
import { laneCost, roadLoad } from '../sim/systems/roads.ts';
import { keysOf, seatOf } from '../sim/systems/victory.ts';
import { homesIn, peopleOf } from '../sim/town.ts';
import { knowsTown } from '../sim/view.ts';
import { GIFT_KINDS, GOODS, type BuildingKind, type Company, type Goods, type Town, type UnitKind, type Work, type World } from '../sim/types.ts';
import { button, capital, el, number, setClass, setText } from './dom.ts';
import { keyOf } from './keys.ts';
import type { Game, Panel, Spot } from './panel.ts';
import { middle, pinTo } from './pins.ts';
import { scale } from './scale.ts';

const BURIALS = 3;

/** What the player has done on the screen, which the world does not know. */
export interface Seen { moved: boolean; cut: boolean; road: boolean; fed: boolean; abroad: boolean }
export interface Lesson { world: World; me: number; selected: ReadonlySet<number>; seen: Seen }
/** What is open on the screen, for choosing what to point at. */
type Screen = Pick<Game, 'menu' | 'placing' | 'burying' | 'selected' | 'world' | 'me' | 'why'> & Partial<Pick<Game, 'renderer'>>;

export interface Step {
  id: string;
  /** The step that has to come first again, when what this one stands on is gone. */
  first?(l: Lesson): string | null;
  title: string;
  text: string | ((l: Lesson) => string);
  done(l: Lesson): boolean;
  /** What the player is waiting for, as "Clay 120 of 200". */
  wait?(l: Lesson): string;
  /** What keeps the step from being done when there is nothing to wait for. */
  hint?(l: Lesson): string;
  /** Selector of the button to press next. */
  point?(s: Screen): string | null;
  /** Place on the land to click next. */
  spot?(s: Screen): Spot | null;
}

const home = (w: World, me: number): Town | undefined => w.towns.find(t => t.owner === me && t.capital);
const mine = (w: World, me: number): Company[] => w.companies.filter(c => c.owner === me && !c.scouts && c.state !== 'broken');
const abroad = (w: World, me: number, c: Company): boolean => c.state !== 'mustering' && w.land[cellOf(w.map, c.x, c.z)] !== me + 1;
/** A rival's capital that you hold while the last countdown runs. */
const prize = (w: World, me: number): Town | undefined => { const c = w.clocks.find(c => c.how === 'conquest' && c.team === w.players[me].team); return c && keysOf(w, c)[0]; };
const scouts = (w: World, me: number): Company | undefined => w.companies.find(c => c.owner === me && c.scouts && c.state !== 'broken');
const has = (t: Town | undefined, k: BuildingKind): boolean => !!t?.plots.some(p => p?.kind === k);
const buried = (t: Town | undefined, k: BuildingKind): boolean => !!t?.layers.some(l => l.buried.some(b => b.kind === k));
const short = (w: World, me: number, cost: Partial<Goods>): string => GOODS.filter(g => (cost[g] ?? 0) > w.players[me].goods[g]).map(g => `${capital(g)} ${number(w.players[me].goods[g])} of ${cost[g]}`).join(', ');
/** The town that decides the match: the first capital of a rival, or any town of theirs when that is gone or yours. */
const rival = (w: World, me: number): Town | undefined => w.players.filter(p => p.team !== w.players[me].team).map(p => seatOf(w, p.id)).find(t => t && w.players[t.owner].team !== w.players[me].team) ?? w.towns.filter(t => w.players[t.owner].team !== w.players[me].team).sort((a, b) => Number(b.capital) - Number(a.capital))[0];
const atTown = (s: Screen): Spot | null => { const t = home(s.world, s.me); return t && !s.selected.has(t.id) ? t : null; };

/** What to say while too few people are at home. */
const hands = (w: World, t: Town | undefined, need: number): string => (t && t.people < need ? `People at home ${Math.floor(t.people)} of ${need}${peopleOf(w, t) >= homesIn(t) ? `, and every home is full, so ${t.plots.includes(null) ? 'build a house' : 'pull something down for a house'}` : ''}` : '');
let site: { tick: number; at: Spot | null } = { tick: -1e9, at: null };
/** A good place for the second town, near the first and in the open middle of the screen when there is one there. Looked for once a second, because it asks about many places. */
function goodSite(s: Screen): Spot | null {
  const t = home(s.world, s.me), { tick } = s.world;
  if (!t || (tick >= site.tick && tick - site.tick < 10 && site.at)) return site.at;
  site = { tick, at: null };
  for (let d = TOWN_SPACING + 4; d < TOWN_SPACING + 70; d += 8) for (let i = 0; i < 24; i++) {
    // From the far side round to the near one, which the panels cover.
    const a = Math.PI + ((i % 2 ? i + 1 : -i) / 48) * Math.PI * 2, x = Math.round(t.x + Math.sin(a) * d), z = Math.round(t.z + Math.cos(a) * d);
    const work = { type: 'found-town', fromId: t.id, x, z } as const, open = !s.renderer || clear({ renderer: s.renderer, world: s.world }, { x, z });
    if ((site.at && !open) || (s.why(work) && s.why({ type: 'plan', work, now: false }))) continue;
    // The nearest will do until one is found that no panel covers.
    site.at = { x, z };
    if (open) return site.at;
  }
  return site.at;
}
const nearestFind = (w: World, c: Spot): Spot | null => [...w.map.finds ?? []].sort((a, b) => dist(a.x, a.z, c.x, c.z) - dist(b.x, b.z, c.x, c.z))[0] ?? null;
/** The buttons that lead to a house, while a full town holds up the lesson. Null when it does not, or when a house is on its way. */
const houseFirst = (s: Screen, need: number): string | null => {
  const t = home(s.world, s.me);
  if (!t || t.people >= need || peopleOf(s.world, t) < homesIn(t) || t.plots.some(p => p?.kind === 'house' && p.progress < 1) || listed(s, w => w.type === 'build' && w.kind === 'house')) return null;
  return s.burying ? '[data-act=back]' : s.menu !== 'build' ? '[data-act=build]' : s.placing ? null : '[data-build=house]';
};
/** What the lessons bury. The barracks stays, because the army comes from it. */
const TO_BURY = GIFT_KINDS.filter(k => k !== 'barracks');
/** Finished buildings that may go under. */
const ripe = (t: Town): number => t.plots.filter(p => p && p.progress >= 1 && (TO_BURY as readonly string[]).includes(p.kind)).length;
const turnWait = ({ world, me }: Lesson, to: 1 | 2): string => {
  const t = home(world, me), n = t ? ripe(t) : 0; if (!t) return '';
  return [short(world, me, AGES[to].cost), hands(world, t, AGES[to].people), n < BURIALS ? `Finished buildings to bury ${n} of ${BURIALS}, for the barracks should stay` : ''].filter(Boolean).join(', ');
};

/** Already on the list of planned work, so there is nothing more to do but wait. */
const listed = ({ world, me }: { world: World; me: number }, of: (w: Work) => boolean): boolean => world.players[me].plans.some(p => of(p.work));
const ON_LIST = 'It is planned';

const build = (kind: BuildingKind, title: string, text: string): Step => ({
  id: `build-${kind}`, title, text,
  done: ({ world, me }) => { const t = home(world, me); return has(t, kind) || (kind !== 'barracks' && kind !== 'house' && kind !== 'workshop' && (buried(t, kind) || (t?.age ?? 0) > 0)); },
  wait: l => [short(l.world, l.me, BUILDINGS[kind].cost), listed(l, w => w.type === 'build' && w.kind === kind) ? ON_LIST : ''].filter(Boolean).join('. '),
  spot: atTown,
  point: s => listed(s, w => w.type === 'build' && w.kind === kind) ? null : (s.menu !== 'build' ? '[data-act=build]' : s.placing ? null : `[data-build=${kind}]`),
});
const callUp = (id: string, title: string, text: string, kindFor: (w: World, me: number) => UnitKind, done: Step['done']): Step => ({
  id, title, text, done,
  first: ({ world, me }) => { const t = home(world, me), from = UNITS[kindFor(world, me)].from; return t && !has(t, from) ? `build-${from}` : null; },
  wait: ({ world, me }) => {
    const u = UNITS[kindFor(world, me)];
    return [[hands(world, home(world, me), u.men + 4), short(world, me, u.cost)].filter(Boolean).join(', '), listed({ world, me }, w => w.type === 'muster' && w.kind === kindFor(world, me)) ? ON_LIST : ''].filter(Boolean).join('. ');
  },
  spot: atTown,
  point: s => houseFirst(s, UNITS[kindFor(s.world, s.me)].men + 4) ?? (listed(s, w => w.type === 'muster' && w.kind === kindFor(s.world, s.me)) ? null : s.menu !== 'muster' ? '[data-act=muster]' : `[data-muster=${kindFor(s.world, s.me)}]`),
});

const joined = ({ world, me }: Lesson): string | null => (world.towns.filter(t => t.owner === me && !t.free).length < 2 ? 'found' : world.roads.some(r => r.owner === me) ? null : 'rejoin');
const soldiers = ({ world, me }: Lesson): string | null => (mine(world, me).length ? null : 'spears');
/** Which way to the other side of the map, in words. North is up on the small map. */
const towards = (w: World, me: number, to: Spot): string => {
  const t = home(w, me) ?? to, a = Math.atan2(to.x - t.x, t.z - to.z);
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][(Math.round(a / (Math.PI / 4)) + 8) % 8];
};

export const STEPS: readonly Step[] = [
  { id: 'look', title: 'Look around', text: () => `This is your land. Move the view with ${keyOf('up')}, ${keyOf('left')}, ${keyOf('down')} and ${keyOf('right')}, the arrow keys or the edge of the screen. The mouse wheel goes closer and further. No mouse? Press ${keyOf('buttons')}.`, done: l => l.seen.moved },
  { id: 'town', title: 'Click your town', text: 'It is small now. Everything you build from here on will stand on top of it.', done: l => { const t = home(l.world, l.me); return !!t && (l.selected.has(t.id) || t.plots.some(p => p)); }, spot: atTown },
  { id: 'scouts', title: 'Send out your scouts', text: 'Under each smoke is a family or something to find. Click your scouts, then right-click a smoke. Be quick, because your rival sees it too. But keep them away from soldiers.',
    done: ({ world, me }) => { const c = scouts(world, me); return !world.map.finds?.length || !c || c.order.type !== 'hold'; },
    spot: s => { const c = scouts(s.world, s.me); return !c ? null : s.selected.has(c.id) ? nearestFind(s.world, c) : c; } },
  build('kiln', 'Build a kiln', 'Choose Build, then the kiln, then a glowing plot. A kiln brings in more clay, and clay pays for the next age.'),
  build('granary', 'Build a granary', 'Your fields give more grain with one. Your people see to the work themselves, so you only choose what to build.'),
  build('well', 'Build a well', 'People arrive sooner. This is your third building, and you will soon need three.'),
  build('house', 'Make room while you wait', 'The next age needs a good store of clay, and that takes a few minutes. A house brings ten more people to dig it, because new people come only while there are homes for them. If the timber is not there yet, choose it all the same: it goes on your list of planned work, and starts by itself.'),
  { id: 'cut', title: 'Look under your town', text: () => `Hold ${keyOf('cut')} to cut the ground open. There is nothing down there yet. Or click the column on the left, and click it again to close the ground.`, done: l => l.seen.cut || (home(l.world, l.me)?.age ?? 0) > 0, point: () => '[data-act=cut]' },
  { id: 'bury', title: 'Bury three buildings', text: `Choose Turn. Pick the kiln, the granary and the well, and bury all three. Each leaves a gift for the rest of the match, and the ${AGES[1].name} is built on top.`,
    done: ({ world, me }) => { const t = home(world, me); return !!t && (t.turning !== null || t.age > 0); },
    wait: l => turnWait(l, 1),
    spot: s => (s.burying ? null : atTown(s)),
    point: s => houseFirst(s, AGES[1].people) ?? (!s.burying ? '[data-act=turn]' : s.burying.plots.length < 3 ? '.turning .choice:not(.on):not([data-bury=barracks])' : '[data-act=bury]') },
  { id: 'rise', first: ({ world, me }) => (home(world, me)?.turning ? null : 'bury'), title: 'Your gates stand open', text: 'The Turning takes 40 seconds. Nobody guards a town while it turns, so choose a quiet moment for the next one. When it ends you have walls, and a hill to see from.', done: ({ world, me }) => (home(world, me)?.age ?? 0) > 0 },
  { id: 'found', title: 'Found a second town', text: 'Choose Found a town, then a place inside your glowing border. Eight people move there, and more will come. Near woods or a pit is best.',
    done: ({ world, me }) => world.towns.filter(t => t.owner === me).length > 1, wait: ({ world, me }) => [[short(world, me, BALANCE.town.found), hands(world, home(world, me), BALANCE.town.settlers + 6)].filter(Boolean).join(', '), listed({ world, me }, w => w.type === 'found-town') ? ON_LIST : ''].filter(Boolean).join('. '),
    spot: s => (s.placing === 'town' ? goodSite(s) : atTown(s)), point: s => (s.placing || listed(s, w => w.type === 'found-town') ? null : '[data-act=found]') },
  { id: 'road', first: joined, title: 'Follow the road', text: 'Goods from your new town count only when a cart brings them to the capital. Click the road between your towns to see how full it is.', done: ({ world, me, seen }) => seen.road || world.roads.some(r => r.owner === me && (r.lanes > 1 || r.laneProgress >= 0)),
    spot: s => { const r = s.world.roads.find(r => r.owner === s.me); if (!r) return null; return middle(r.line); } },
  { id: 'lane', first: joined, title: 'Widen the road', text: l => (l.world.roads.some(r => r.owner === l.me && roadLoad(l.world, r) >= 0.95) ? 'The road is full, so goods pile up at the far end. Add a lane.' : 'As the town grows, the road fills up and goods pile up at the far end. Select the road and add a lane before that happens.'),
    done: ({ world, me }) => world.roads.some(r => r.owner === me && (r.lanes > 1 || r.laneProgress >= 0)), wait: ({ world, me }) => { const r = world.roads.find(r => r.owner === me); return r ? [short(world, me, laneCost(world, r)), listed({ world, me }, w => w.type === 'add-lane') ? ON_LIST : ''].filter(Boolean).join('. ') : ''; },
    spot: s => { const r = s.world.roads.find(r => r.owner === s.me); if (!r || s.selected.has(r.id) || s.selected.has(r.a)) return null; return middle(r.line); }, point: s => (listed(s, w => w.type === 'add-lane') ? null : '[data-act=lane]') },
  build('barracks', 'Build a barracks', 'You need one to call up spears and archers.'),
  callUp('spears', 'Call up spears', 'Soldiers are your own farmers. A company takes 20 people from the fields, and you can send them home again at any time.', () => 'spears', ({ world, me }) => mine(world, me).length > 0),
  { id: 'march', first: soldiers, title: 'March out', text: 'Click your spears, then right-click the land beyond your border. Hold the button and drag to choose which way they face.', done: l => l.seen.abroad,
    hint: ({ world, me }) => { const c = mine(world, me); return c.every(x => x.state === 'mustering') ? 'They are getting ready. It takes a few seconds' : c.every(x => x.order.type === 'hold') && !c.some(x => abroad(world, me, x)) ? 'They are still inside your border. Send them past the glowing line' : ''; },
    spot: s => { const c = mine(s.world, s.me).filter(x => x.state !== 'mustering'); return c.length && !c.some(x => s.selected.has(x.id)) ? c[0] : null; } },
  { id: 'feed', first: soldiers, title: 'An army marches on bread', text: 'Outside your land they eat what they carry, which lasts three minutes. Stay out there. Soon a cart sets out with more, by itself. If raiders burn it, your soldiers go hungry and turn for home.', done: l => l.seen.fed,
    hint: ({ world, me }) => (mine(world, me).some(c => abroad(world, me, c)) ? '' : 'Nobody is outside your border now. Send them past the glowing line again') },
  build('workshop', 'Build a workshop', 'Your rival has walls. A workshop lets you call up siege crews, who can break them.'),
  { id: 'again', first: ({ world, me }) => ((home(world, me)?.age ?? 0) > 0 || home(world, me)?.turning ? null : 'bury'), title: 'Turn again', text: l => { const t = home(l.world, l.me), n = t ? ripe(t) : 0; return `Raise the ${AGES[2].name} before you march. Its walls are higher and its people work faster. ${n < BURIALS ? 'Build something new to bury for each gift you want: a kiln, a granary, a well, a market or a shrine.' : 'Choose Turn, and bury three more buildings. Keep the barracks, because you need it for the army.'}`; },
    done: ({ world, me }) => { const t = home(world, me); return !!t && (t.age >= 2 || (t.turning?.to ?? 0) >= 2); },
    wait: l => turnWait(l, 2),
    spot: s => (s.burying ? null : atTown(s)),
    point: s => { const t = home(s.world, s.me), house = houseFirst(s, AGES[2].people); if (house) return house; if (t && ripe(t) < BURIALS) return s.menu !== 'build' ? '[data-act=build]' : s.placing ? null : (TO_BURY.filter(k => !has(t, k)).map(k => `[data-build=${k}]`)[0] ?? null); return !s.burying ? '[data-act=turn]' : s.burying.plots.length < BURIALS ? '.turning .choice:not(.on):not([data-bury=barracks])' : '[data-act=bury]'; } },
  callUp('army', 'Raise an army', `Get eight companies together, two of them siege crews and the rest spears or archers, and keep them at home until all are there. Build a house whenever your homes are full, and a barracks in your second town to call up its people too.`, (w, me) => (mine(w, me).filter(c => c.kind === 'siege').length >= 2 ? 'spears' : 'siege'), ({ world, me }) => { const c = mine(world, me).filter(x => x.state !== 'mustering'); const rams = c.filter(x => x.kind === 'siege').length; return rams >= 2 && c.length - rams >= 6; }),
  { id: 'win', first: ({ world, me }) => (mine(world, me).length ? null : 'army'), title: 'Take the rival capital',
    text: ({ world, me }) => { const held = prize(world, me), t = rival(world, me); if (held) return `${held.name} is yours. Hold it until the count at the top runs out, and you win. Keep every company there, and close to the square. Other towns of your rival do not matter now.`; return `Go all together. Press ${keyOf('army')} to pick every company, then ${t && !knowsTown(world, me, t) ? `march ${towards(world, me, t)}. Your rival lives there, where the small map flashes. Once you see the town, right-click it` : 'right-click the rival capital'}. Beat whoever comes out to meet you, let the siege crews break a wall, then stay in the square. If it goes badly, bring them home, fill the ranks and go again. The match is yours once you have held the capital for two minutes, or when no rival town is left.`; },
    done: ({ world }) => world.outcome !== null,
    spot: s => { const t = prize(s.world, s.me) ?? rival(s.world, s.me); return t && knowsTown(s.world, s.me, t) ? t : null; } },
];

/** Steps that come up only when something was lost. */
const MENDS: readonly Step[] = [
  { id: 'rejoin', title: 'Join your towns again', text: 'Your second town has no road, so none of its goods arrive. Click that town, then Build a road.', done: ({ world, me }) => world.roads.some(r => r.owner === me),
    wait: l => [short(l.world, l.me, BALANCE.roads.newRoadCost), listed(l, w => w.type === 'build-road') ? ON_LIST : ''].filter(Boolean).join('. '),
    spot: s => s.world.towns.find(t => t.owner === s.me && !t.capital && !t.free && !s.selected.has(t.id)) ?? null, point: s => (listed(s, w => w.type === 'build-road') ? null : '[data-act=build-road]') },
];
/** The step to show: the next one, or an earlier one that has to be done again first. */
export function current(l: Lesson, step: number): Step | undefined {
  let s: Step | undefined = STEPS[step];
  for (let n = 0; s && n < STEPS.length; n++) { const id: string | null = s.first?.(l) ?? null; if (id === null) break; s = [...STEPS, ...MENDS].find(x => x.id === id); }
  return s;
}

export const newSeen = (): Seen => ({ moved: false, cut: false, road: false, fed: false, abroad: false });
/** Notes what only happens for a moment. */
export function watch(l: Lesson): void {
  const { world, me, seen } = l;
  for (const c of world.companies) if (c.owner === me && !c.scouts && abroad(world, me, c)) seen.abroad = true;
  if (world.carts.some(c => c.owner === me && c.cargo === 'bread')) seen.fed = true;
  if (world.roads.some(r => r.owner === me && l.selected.has(r.id))) seen.road = true;
}

/** In the open middle of the screen, between the panels. */
export function clear(game: Pick<Game, 'renderer' | 'world'>, t: Spot): boolean { const p = game.renderer.project(t.x, groundAt(game.world.map, t.x, t.z), t.z); return !!p && p.x > 0.1 && p.x < 0.75 && p.y > 0.24 && p.y < 0.72 && !covered(p); }
/** Whether a card or a button of the interface lies over this place on the screen, given in 0..1. */
export const covered = (p: { x: number; y: number }): boolean => typeof document === 'undefined' ? false : document.elementFromPoint(p.x * innerWidth, p.y * innerHeight)?.closest('.card, #ui button:not(.tag)') != null;
/** Metres above the ground at which the sign over a town hangs. */
const TALL = 18;
/** Whether the sign that says where to click has room there. Under a card nobody would see it. */
const signFits = (p: { x: number; y: number }, tall: boolean): boolean => !covered(p) && !covered({ x: p.x, y: p.y - (tall ? 62 : 28) * scale() / innerHeight });

export class GuidePanel implements Panel {
  readonly root = el('div');
  /** Kept in the save, so that a first match can be left and come back to. */
  readonly state: { step: number; seen: Seen };
  private readonly title = el('h3');
  private readonly text = el('p');
  private readonly wait = el('p', 'wait');
  private readonly at = el('span', 'at');
  /** How to do without a mouse. Only seen by those who do. */
  private readonly keys = el('p', 'keys', `${keyOf('buttons')}, arrows and Enter reach every button. ${keyOf('sight')} looks at the next smoke or enemy. ${keyOf('point')} clicks the middle of the view, and ${keyOf('send')} right-clicks it.`);
  private readonly card = el('div', 'card guide', el('div', 'guidehead', this.title, this.at), this.text, this.wait, this.keys);
  private readonly pins = new Map<string, HTMLElement>();
  private pointed: Element | null = null;
  private start: { x: number; z: number; zoom: number } | null = null;
  private shown: string | null = '';
  /** The last lesson whose place on the land was cleared for a click. */
  private led: string | null = null;
  private rang = -1e9;
  private open = false;
  private readonly ring: (at: Spot) => void;
  private readonly finished: () => void;
  /** Another lesson has the card for now (ui/lessons.ts). */
  quiet = false;
  /** The player has had enough of lessons for this match. */
  stopped = false;

  constructor(finished: () => void, state?: { step: number; seen: Seen }, ring: (at: Spot) => void = () => {}) {
    this.finished = finished; this.ring = ring;
    this.state = state ? { step: state.step, seen: { ...newSeen(), ...state.seen } } : { step: 0, seen: newSeen() };
    this.card.append(el('div', 'row', button('Skip this', () => { this.state.step++; }, 'quiet'), button('Stop the lessons', () => { this.state.step = STEPS.length; this.stopped = true; }, 'quiet')));
    this.root.append(this.card);
  }

  /** The step to do now. It is null when the first match has nothing more to teach. */
  get doing(): string | null { return this.shown; }

  update(game: Game): void {
    const l: Lesson = { world: game.world, me: game.me, selected: game.selected, seen: this.state.seen }, r = game.renderer;
    this.start ??= { x: r.focus.x, z: r.focus.z, zoom: r.zoom };
    if (dist(r.focus.x, r.focus.z, this.start.x, this.start.z) > 20 || Math.abs(r.zoom / this.start.zoom - 1) > 0.12) l.seen.moved = true;
    // Seen once it is closed again, because an open cut hides the next thing to click.
    const open = game.cutTown !== null && !game.burying;
    if (this.open && !open) l.seen.cut = true;
    this.open = open;
    watch(l);
    while (this.state.step < STEPS.length && STEPS[this.state.step].done(l)) this.state.step++;
    const s = current(l, this.state.step);
    if (this.shown !== (s?.id ?? null)) {
      const t = home(l.world, l.me);
      // Back from the scouts: the next lessons are all in the town.
      if (this.shown === 'scouts' && t) r.look(t.x, t.z);
      this.shown = s?.id ?? null;
      this.card.classList.remove('fresh'); void this.card.offsetWidth; this.card.classList.add('fresh');
      if (!s) { this.point(null); this.finished(); }
      // The nearest smoke may lie off the screen.
      const c = s?.id === 'scouts' ? scouts(l.world, l.me) : undefined, f = c && nearestFind(l.world, c);
      if (c && f) { r.look((c.x + f.x) / 2, (c.z + f.z) / 2); r.zoomTo(170 + dist(c.x, c.z, f.x, f.z)); }
    }
    // The next click is on the land, so nothing may lie over it: an open list closes, and soldiers behind a panel come into view.
    // They may still be on their way when the lesson begins.
    const next = this.led === this.shown ? null : s?.spot?.(game);
    if (next) { this.led = this.shown; game.menu = 'none'; if (l.world.companies.includes(next as Company) && !clear(game, next)) r.look(next.x, next.z); }
    setClass(this.card, 'hidden', !s || this.quiet);
    if (!s) return;
    if (this.quiet) { this.point(null); return; }
    setText(this.title, s.title); setText(this.text, typeof s.text === 'string' ? s.text : s.text(l)); setText(this.at, `${this.state.step + 1} of ${STEPS.length}`);
    const foe = s.id === 'win' ? rival(l.world, l.me) : undefined, now = performance.now();
    if (foe && !knowsTown(l.world, l.me, foe) && now - this.rang > 6000) { this.rang = now; this.ring({ x: foe.x, z: foe.z }); }
    const wait = s.wait?.(l) ?? '', hint = s.hint?.(l) ?? '';
    // The next click is on the capital, but the player is looking elsewhere, or a panel lies over it.
    const t = home(game.world, game.me), away = t && s.spot?.(game) === t && game.cutTown === null && !clear(game, t), at = away && r.project(t.x, groundAt(game.world.map, t.x, t.z) + TALL, t.z), gone = away && !(at && at.x > 0.03 && at.x < 0.97 && at.y > 0.08 && at.y < 0.92 && signFits(at, true));
    const p = t && r.project(t.x, groundAt(game.world.map, t.x, t.z), t.z), under = away && game.menu !== 'none' && !!p && p.x > 0.1 && p.x < 0.75 && p.y > 0.1 && p.y < 0.8;
    setText(this.wait, under ? 'Your capital lies behind this list. Press Esc to close it' : gone ? `Your capital is out of view. Press ${keyOf('home')} to go back to it` : wait ? `Waiting for more. ${wait}. Press ${keyOf('faster')} to let time run faster` : hint); setClass(this.wait, 'hidden', !wait && !gone && !under && !hint);
    const sel = s.spot?.(game) ? null : s.point?.(game);
    this.point(sel ? [...document.querySelectorAll(sel)].find(e => e.getClientRects().length > 0) ?? null : null);
  }

  private point(e: Element | null): void { if (e === this.pointed) return; this.pointed?.classList.remove('point'); e?.classList.add('point'); this.pointed = e; }

  frame(game: Game): void {
    const used = new Set<string>(), s = current({ world: game.world, me: game.me, selected: game.selected, seen: this.state.seen }, this.state.step), spot = game.cutTown === null && !this.quiet ? s?.spot?.(game) : null;
    const tall = spot && game.world.towns.includes(spot as Town), y = spot ? groundAt(game.world.map, spot.x, spot.z) + (tall ? TALL : 6) : 0, p = spot && game.renderer.project(spot.x, y, spot.z);
    // The sign must not lie over a card, least of all over a choice that has to be made in time.
    if (s && spot && p && signFits(p, !!tall)) pinTo(this.root, this.pins, used, game, 'here', s.id === 'win' ? (prize(game.world, game.me) ? 'Hold this' : 'Take this') : s.id === 'found' && game.placing ? 'A good place' : s.id === 'scouts' && !game.world.companies.includes(spot as Company) ? 'Right-click here' : 'Click here', spot.x, y, spot.z, tall ? 'here high' : 'here');
    for (const [k, e] of this.pins) if (!used.has(k)) { e.remove(); this.pins.delete(k); }
  }
}
