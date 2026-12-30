/**
 * Lessons for everything the first match leaves out: study, tunnels, the sea and the
 * later ages. Each comes up when it first matters, once, and goes when the player has
 * done what it says. An area adds a lesson by adding an entry to LESSONS.
 *
 * Lessons only read the world, so a test can follow them. The book (book.ts) keeps
 * every one for reading again.
 */
import { dist } from '../sim/core/dmath.ts';
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BUILDINGS } from '../sim/data/buildings.ts';
import { STUDY } from '../sim/data/ideas.ts';
import { LANDMARKS, openLandmarks } from '../sim/data/landmarks.ts';
import { LATER } from '../sim/data/later.ts';
import { PACTS } from '../sim/data/pacts.ts';
import { SEA } from '../sim/data/sea.ts';
import { STEPS, TREK } from '../sim/data/trek.ts';
import { flies, walks } from '../sim/data/units.ts';
import { atPeace, capitalOf, cellOf, moundFoot, pactOf, plotPosition, stepsOf } from '../sim/geometry.ts';
import type { SimEvent } from '../sim/index.ts';
import { hasMet } from '../sim/systems/pacts.ts';
import { aloft } from '../sim/systems/air.ts';
import { outdated } from '../sim/systems/refit.ts';
import { railCost, roadLoad } from '../sim/systems/roads.ts';
import { settleCost } from '../sim/systems/ruins.ts';
import { canBuyGifts, giftCost, isShut } from '../sim/systems/sea.ts';
import { canCrack } from '../sim/systems/siege.ts';
import { nextFork } from '../sim/systems/study.ts';
import { lacks } from '../sim/systems/system.ts';
import { nothingToDig } from '../sim/systems/tunnels.ts';
import { ALL_GIFTS, landShare, viewOpens, viewShare } from '../sim/systems/victory.ts';
import { stepCost } from '../sim/systems/trek.ts';
import { giftCount, pasture } from '../sim/town.ts';
import { knowsTunnel } from '../sim/tunnel.ts';
import { knowsTown, knownTowns, knowsDeposit, knowsRuin, visibleCompanies } from '../sim/view.ts';
import { dockProblem, isShip, onRaft, piersOf, quaysOf, waysOf } from '../sim/water.ts';
import { RARES, type Age, type Company, type Goods, type Road, type Town, type World } from '../sim/types.ts';
import { groundAt, layersSeen } from '../render/ground.ts';
import { button, el, setClass, setText } from './dom.ts';
import { clear, covered } from './guide.ts';
import { keyOf } from './keys.ts';
import type { Game, Panel, Spot } from './panel.ts';
import { middle, pinTo } from './pins.ts';

/** What a lesson can look at. `did` holds the names of events that were this player's doing, and `rivals` once that card has been open while no lesson or this one was up. */
export interface Look { world: World; me: number; selected: ReadonlySet<number>; did: ReadonlySet<string>; /** How many groups the player has named. */ groups?: number }
/** What is open on the screen, for choosing what to point at. */
type Screen = Look & Pick<Game, 'menu' | 'placing' | 'cutTown' | 'standing'> & { /** The card of the rivals is open now. */ rivals: boolean };

export interface Lesson {
  id: string;
  /** Something is happening to the player now. It comes at once, before every other lesson, and stays for as long as `when` holds. */
  urgent?: boolean;
  title: string;
  /** Read by the book too, so it speaks of the matter and not of this match. */
  text: string | (() => string);
  /** The town it is about now, for the card. */
  named?(l: Look): string | null;
  /** When it first matters. Asked once a second. */
  when(l: Look): boolean;
  /** The player knows. Without this it is a thing to read, and goes after a while. */
  done?(l: Look): boolean;
  /** Selector of the button to press next. */
  point?(s: Screen): string | null;
  /** What to click on the land first. With `what` it is only a place to know of, named so, and the button can be pressed all the same. */
  spot?(s: Screen): (Spot & { what?: string }) | null;
  /** The work it asks for is under way or planned, so there is nothing to do but wait. */
  waits?(l: Look): boolean;
}

/** Towns that can be given work. One on the road can not. */
const mine = ({ world, me }: Look): Town[] => world.towns.filter(t => t.owner === me && !t.free && t.captor === null && !t.trek);
const home = ({ world, me }: Look): Town | undefined => capitalOf(world, me);
const ageOf = (l: Look): number => home(l)?.age ?? 0;
const troops = ({ world, me }: Look): Company[] => world.companies.filter(c => c.owner === me && !c.scouts && c.state !== 'broken' && c.state !== 'mustering');
const pays = ({ world, me }: Look, cost: Partial<Goods>, times = 1): boolean => lacks(world.players[me].goods, Object.fromEntries(Object.entries(cost).map(([g, n]) => [g, n * times]))) === null;
const has = (t: Town, kind: string): boolean => t.plots.some(p => p?.kind === kind);
/** Up and working. */
const works = (t: Town, kind: string): boolean => t.plots.some(p => p?.kind === kind && p.progress >= 1);
/** A building or a company of this kind is planned or on its way. */
const coming = (l: Look, kind: string): boolean => l.world.players[l.me].plans.some(({ work }) => (work.type === 'build' || work.type === 'muster') && work.kind === kind) || mine(l).some(t => has(t, kind) && !works(t, kind)) || l.world.companies.some(c => c.owner === l.me && c.kind === kind && c.state === 'mustering');
const planned = ({ world, me }: Look, type: string): boolean => world.players[me].plans.some(p => p.work.type === type);
/** Enemy soldiers in sight within so many metres of a town. */
export const near = ({ world, me }: Pick<Look, 'world' | 'me'>, t: Town, reach: number): boolean => visibleCompanies(world, me).some(c => !c.scouts && walks(c) && c.state !== 'broken' && !atPeace(world, c.owner, me) && dist(c.x, c.z, t.x, t.z) < reach);
/** Enemy towns this player has found. */
const foes = ({ world, me }: Look): Town[] => knownTowns(world, me).filter(t => !atPeace(world, t.owner, me));
const roads = ({ world, me }: Look): Road[] => world.roads.filter(r => r.owner === me);

/** A town on wagons whose grass is no better than the fields of anybody else. */
const grazed = (l: Look): Town | undefined => mine(l).find(t => t.wagons && !t.turning && pasture(l.world, t) <= 1);
const climbing = (l: Look): Town | undefined => mine(l).find(t => t.steps && t.steps < STEPS.most && !t.turning);
const rolling = (l: Look): Town | undefined => nearest(l, foes(l).filter(t => t.trek));
/** Towns whose gifts guns can break where they lie. */
const crackable = (l: Look): Town[] => foes(l).filter(t => !t.wagons && giftCount(t) > 0);
const RAFT = 'A raft';
/** The town to click, unless it is picked already. */
const go = (s: Screen, t: Spot & { id?: number } | undefined): Spot | null => (t && !(t.id !== undefined && s.selected.has(t.id)) ? t : null);
/** The way to a building: the list, then its card. */
const building = (kind: string) => (s: Screen): string | null => (s.placing ? null : s.menu !== 'build' ? '[data-act=build]' : `[data-build=${kind}]`);
const calling = (kind: string) => (s: Screen): string => (s.menu !== 'muster' ? '[data-act=muster]' : `[data-muster=${kind}]`);
/** The land it takes to win by it. The more sides a match began with, the less. */
export const viewShares = (): string => { const [, , two, three, four] = BALANCE.victory.longViewShare.map(n => `${Math.round(n * 100)}%`); return `${two} of the land in a match of two sides, ${three} with three, ${four} with four, and less with more,`; };
const minutes = (s: number): string => `${s / 60} minutes`;

const readable = ({ world, me }: Look, t: Town): boolean => t.people >= STUDY.least + STUDY.scholars && t.layers.some(l => l.buried.some(b => !b.broken && !b.studied && nextFork(world, me, b.kind)));
/** Landmarks this nation may build and nobody has finished. */
const free = (l: Look) => openLandmarks().filter(k => LANDMARKS[k].age <= ageOf(l) && !l.world.landmarks.some(m => m.kind === k && m.progress >= 1));
const rare = (l: Look) => { const h = home(l); return h && l.world.map.deposits.filter(d => (RARES as readonly string[]).includes(d.good) && knowsDeposit(l.world, l.me, d) && !l.world.towns.some(t => t.worksites.some(s => s.x === d.x && s.z === d.z))).sort((a, b) => dist(a.x, a.z, h.x, h.z) - dist(b.x, b.z, h.x, h.z))[0]; };
const mound = (l: Look) => { const h = home(l); return h && l.world.ruins.filter(r => knowsRuin(l.world, l.me, r)).sort((a, b) => dist(a.x, a.z, h.x, h.z) - dist(b.x, b.z, h.x, h.z))[0]; };
/** A town whose goods could go home by water. */
const sailing = (l: Look): Town | undefined => { const h = home(l), [b] = h ? quaysOf(l.world.map, h) : []; return b && mine(l).find(t => t !== h && quaysOf(l.world.map, t)[0]?.body === b.body && !l.world.roads.some(r => r.way === 'sea' && r.a === t.id)); };
const stale = (l: Look): Company | undefined => { const best = Math.max(0, ...mine(l).map(t => t.age)); return best < 3 ? undefined : troops(l).find(c => c.state === 'ready' && outdated(c, best) && mine(l).some(t => t.age === best && dist(t.x, t.z, c.x, c.z) < 130)); };
const railway = (l: Look): Road | undefined => (ageOf(l) < 4 ? undefined : roads(l).filter(r => r.way === 'road' && r.rails === undefined && roadLoad(l.world, r) > 0.7 && pays(l, railCost(l.world, r))).sort((a, b) => roadLoad(l.world, b) - roadLoad(l.world, a))[0]);
const guns = (l: Look): Company | undefined => troops(l).find(canCrack);
const buried = (l: Look): Town | undefined => foes(l).find(t => nothingToDig(t) === null && t.layers.slice(0, layersSeen(l.world.map, t)).some(y => y.buried.some(b => !b.broken)));
/** The nearest of these to home. */
const nearest = <T extends Spot>(l: Look, list: T[]): T | undefined => { const h = home(l); return h && [...list].sort((a, b) => dist(a.x, a.z, h.x, h.z) - dist(b.x, b.z, h.x, h.z))[0]; };
/** Where the next click with the right button should go, with somebody picked. */
const right = (at: Spot | undefined): (Spot & { what: string }) | null => (at ? { x: at.x, z: at.z, what: 'Right-click here' } : null);
const chosen = (s: Screen, of: (c: Company) => boolean): boolean => troops(s).some(c => s.selected.has(c.id) && of(c));
/** Scouts can look at a mound as well as soldiers. */
const walkers = ({ world, me }: Look): Company[] => world.companies.filter(c => c.owner === me && walks(c) && c.state !== 'broken' && c.state !== 'mustering');
const reached = (l: Look): boolean => { const r = mound(l); return !!r && (l.world.land[cellOf(l.world.map, r.x, r.z)] === l.me + 1 || walkers(l).some(c => dist(c.x, c.z, r.x, r.z) < BALANCE.ruin.reach)); };
const intruders = ({ world, me }: Look): Company[] => visibleCompanies(world, me).filter(c => isShip(c) && c.state !== 'broken' && !atPeace(world, c.owner, me));
const ports = (l: Look): Town[] => foes(l).filter(t => piersOf(l.world.map, t).length > 0);
const aims = (s: Screen, name: string): boolean => typeof s.placing === 'object' && s.placing !== null && 'name' in s.placing && s.placing.name === name;
/** Soldiers who can drive miners off. */
const guards = (l: Look): Company[] => troops(l).filter(c => walks(c) && c.kind !== 'siege' && c.kind !== 'miners');
const digger = (l: Look): boolean => troops(l).some(c => c.kind === 'miners') || mine(l).some(t => works(t, 'workshop'));
const under = ({ world, me }: Look) => world.tunnels.find(n => !n.counter && world.towns.some(t => t.id === n.townId && t.owner === me) && knowsTunnel(world, me, n));

/** What an age brings, told when the capital reaches it. */
const age = (n: Age, text: string | (() => string)): Lesson => ({ id: `age-${n}`, title: `The ${AGES[n].name}`, text, when: l => ageOf(l) === n });

/** In the order they come when several matter at once. */
export const LESSONS: readonly Lesson[] = [
  // Something is happening to you.
  { id: 'tunnel', urgent: true, title: 'Miners under your town', text: () => `Someone digs for a gift you buried, and breaks it if they get there. Choose Dig to meet them. The ground opens, and miners of yours dig towards theirs and fight them below. If you have none, they are called up at a workshop. Without one, send soldiers to drive off the men at the mouth outside your walls. With neither, this gift is as good as lost, so build a workshop for the next time. ${keyOf('alarm')} takes you there.`,
    when: ({ world, me }) => world.tunnels.some(n => !n.counter && world.towns.some(t => t.id === n.townId && t.owner === me) && knowsTunnel(world, me, n)), done: l => troops(l).some(c => c.order.type === 'counter-dig'), point: s => (!digger(s) ? guards(s).length ? null : mine(s).some(t => works(t, 'barracks')) ? calling('spears')(s) : coming(s, 'workshop') || coming(s, 'barracks') ? null : building(ageOf(s) > 0 ? 'workshop' : 'barracks')(s) : s.cutTown === null ? '[data-act^=meet]' : '[data-act=meet]'),
    // Nobody to send below, so someone has to go to the mouth.
    spot: s => { const n = under(s); return !n || digger(s) ? null : chosen(s, c => guards(s).includes(c)) ? right({ x: n.mouthX, z: n.mouthZ }) : go(s, guards(s)[0] ?? home(s)); }, waits: l => !digger(l) && !guards(l).length && ['spears', 'workshop', 'barracks'].some(k => coming(l, k)) },
  { id: 'port-shut', urgent: true, title: 'Your port is shut', text: 'Enemy warships lie before it. No trade ship, merchant or gift gets in or out while they are there. Build war boats at a dock, more than the enemy has, and send them at the enemy ships. When those are gone, trade starts again by itself.', when: l => mine(l).some(t => piersOf(l.world.map, t).length > 0 && isShut(t)), waits: l => !troops(l).some(isShip) && coming(l, 'ships'),
    spot: s => (troops(s).some(isShip) ? chosen(s, isShip) ? right(nearest(s, intruders(s))) : go(s, troops(s).find(isShip)) : go(s, mine(s).find(isShut))), point: s => (troops(s).some(isShip) ? null : calling('ships')(s)) },
  { id: 'shelled', urgent: true, title: 'Guns shell your mound', named: l => mine(l).find(t => (t.crack ?? 0) > 0)?.name ?? null, text: 'Heavy guns break what lies buried under a town, the newest gift first. What is only cracked heals when they stop, but a gift that broke is gone for good. So make them stop. Guns are weak when anyone comes close. Riders and aircraft reach them soonest.', spot: s => { const t = mine(s).find(t => (t.crack ?? 0) > 0); return t ? { x: t.x, z: t.z, what: 'This town' } : null; }, when: l => mine(l).some(t => (t.crack ?? 0) > 0) },
  { id: 'clock', urgent: true, title: 'A rival is about to win', text: 'A countdown at the top of the screen says who, how, and what would stop it. Click it to go there. A lost capital can be taken back. All eighteen gifts whole is broken by breaking one of them, with miners or guns, but the Tamsi carry theirs on wagons, so there you must take the town. Too much land is cut down by taking a town or burning lookouts. Others want to stop it too, so ask them for a pact.', when: ({ world, me }) => world.clocks.some(c => c.team !== world.players[me].team) },
  { id: 'bell', urgent: true, title: 'Ring the bell', text: () => `A town that has reached the ${AGES[3].name} has a bell. Ring it when enemies come close. Everyone runs behind the walls, throws stones from them and holds the square twice as well, but nobody works. It stops by itself when the enemy has gone. The key is ${keyOf('bell')}.`,
    when: l => mine(l).some(t => t.age >= 3 && !t.turning && !t.sheltering && near(l, t, 110)), done: l => mine(l).some(t => t.sheltering), spot: s => go(s, mine(s).find(t => t.age >= 3 && !t.sheltering && near(s, t, 110))), point: () => '[data-act=bell]' },

  { id: 'robbed', urgent: true, title: 'Your wagons are robbed', text: () => `Wagons stand still while an enemy is beside them, and every ${TREK.robs} seconds he takes a gift, the newest first. Send any soldiers at him, for he takes nothing while he fights. A robbed gift goes home with him in a cart. Stop that cart on the way and the gift is yours again.`, when: ({ world, me }) => world.towns.some(t => t.owner === me && t.trek?.robbed),
    spot: s => { const t = s.world.towns.find(t => t.owner === s.me && t.trek?.robbed); return !t ? null : chosen(s, c => guards(s).includes(c)) ? right(visibleCompanies(s.world, s.me).filter(c => !atPeace(s.world, c.owner, s.me) && c.state !== 'broken').sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z))[0]) : go(s, guards(s)[0]); } },

  // What a new age brings.
  age(3, () => `Walls are much higher now, and the first guns break them from further off than stones fly. Each town that gets this far has a bell to call its people in. Old companies can take up new weapons without losing their name or rank. And you can pay soldiers who stay soldiers. Guns and pay need much metal, so look for a second pit.`),
  age(4, 'Factories make everyone in a town work harder, and rails can take the place of a full road. Heavy guns reach further than anything before, and they can crack a mound and break the gifts in it. Yours too, so meet them in the open.'),
  age(5, 'Build an airfield, for aircraft see over every hill and strike from above. They take no ground. Machine guns shoot them down, and so do aircraft of your own. Hills hide much less from here on.'),
  age(6, 'The last age. Riders become tanks and spears drive in trucks. Rocket teams stop both tanks and aircraft. A town of this age has radar and sees everything near it, whatever stands between. Now the two quiet victories open: Deep roots and the Long view. Open Rivals to see who is nearest.'),

  // Who you are, soon after the start.
  { id: 'allies', title: 'You are not alone', text: 'Players on your side win and lose with you. You see what they see, walk through their gates and eat in their land. Rivals at the top right shows how they are doing. When one of you is attacked, the other should come.', when: ({ world, me }) => world.players.some(p => p.id !== me && p.team === world.players[me].team), point: () => '[data-act=rivals]', done: l => l.did.has('rivals') },
  { id: 'rafts', title: 'Build on the water', text: 'The Oru have four plots more than anyone else, on rafts beside the town. Any building can stand there, and be buried in a Turning like the rest. No soldier on foot can reach a raft, but warships burn it.', when: l => { const h = home(l); return !!h?.rafts?.length && !h.plots.some((p, i) => p && onRaft(i)); }, done: l => mine(l).some(t => t.plots.some((p, i) => p && onRaft(i))), spot: s => { const h = home(s), i = h?.plots.findIndex((p, i) => !p && onRaft(i)) ?? -1; return !h ? null : s.placing ? i < 0 ? null : { ...plotPosition(h, i), what: RAFT } : go(s, h); }, point: building('house'), waits: l => coming(l, 'house') },
  { id: 'port', title: 'Your port feeds you', text: () => `The Veyle are poor workers and good traders. Every ${SEA.merchant.every} seconds a merchant from over the sea calls at each of your docks and leaves goods there. In the capital they are yours at once. More docks bring more, up to ${SEA.quays} in a town. If enemy warships lie before the port, nobody comes, so keep war boats of your own.`, when: l => mine(l).some(t => waysOf(l.world, t)?.merchants && piersOf(l.world.map, t).length > 0) },

  { id: 'wagons', title: 'Move to fresh grass', text: () => `A town of the Tamsi stands on wagons. Fields on fresh grass give ${Math.round((TREK.grass.fresh - 1) * 100)}% more, and after ${TREK.grass.seconds / 60} minutes on one spot they give less than anyone else's. So pick the town, choose Move the town, and click good ground. Everything comes along, gifts too. Nobody works on the road, and one enemy company can rob the wagons there, so keep soldiers beside them and go when no enemy is near.`, when: l => !!grazed(l), done: l => l.world.towns.some(t => t.owner === l.me && t.trek),
    spot: s => { const t = grazed(s), p = s.placing; return !t ? null : aims(s, `move-${t.id}`) ? typeof p === 'object' && p && 'spots' in p && p.spots ? nearest(s, [...p.spots]) ?? null : null : s.placing ? null : go(s, t); }, point: s => (s.placing ? null : '[data-act=move-town]') },
  { id: 'steps', title: 'Cut a step', text: () => `The Keth build up a mountainside. From up there a town sees far, and enemies climb to it, but part of the grain is lost on the way up, more with each step and each Turning. For clay and timber you can cut a step more, ${STEPS.most - 2 === 2 ? 'twice' : `${STEPS.most - 2} times`} for each town. It is for good, so do it where enemies come and not where you live on your fields.`, when: l => ageOf(l) >= 1 && !!climbing(l) && pays(l, stepCost(climbing(l)!), 2), done: l => l.world.towns.some(t => t.owner === l.me && (t.steps ?? 0) > 2) || planned(l, 'raise-town'), spot: s => go(s, mine(s).find(t => s.selected.has(t.id) && t.steps && t.steps < STEPS.most) ?? climbing(s)), point: () => '[data-act=raise-town]' },
  { id: 'convoy', title: 'A town on the road', text: 'The Tamsi have packed up a town and roll to new ground with every gift they have. In camp nobody can dig for those, so this is the time. Send a company or two to the wagons. They stand still while you are there, and you take a gift every few seconds until somebody fights you off. Then guard the cart that carries it home.', when: l => !!rolling(l) && guards(l).length > 0, done: l => guards(l).some(({ order: o }) => o.type === 'attack' && o.targetId === rolling(l)?.id), spot: s => { const t = rolling(s); return !t ? null : chosen(s, c => guards(s).includes(c)) ? right(t) : go(s, nearest(s, guards(s))); } },

  // Below the ground.
  { id: 'study', title: 'Read an old building', text: () => `A building you buried, or loaded on a wagon, can teach you something. Pick the town, choose Study, then the building. ${STUDY.scholars === 2 ? 'Two' : STUDY.scholars} people work on it for a minute and a half and come back with two ideas, and you keep one of them for the rest of the match. A barracks teaches war, a granary bread, a kiln craft and walls, a market trade, a well building, and a shrine sight and spirit. The key is ${keyOf('study')}.`,
    when: l => mine(l).some(t => !t.turning && !t.studies.length && readable(l, t)), done: l => l.did.has('study-started') || mine(l).some(t => t.studies.length > 0), spot: s => (mine(s).some(t => s.selected.has(t.id) && readable(s, t)) ? null : go(s, mine(s).find(t => readable(s, t)))), point: s => (s.cutTown === null ? '[data-act=study]' : '[data-act^=study-]') },
  { id: 'idea', title: 'Choose an idea', text: 'Your scholars are back with two ideas. One is yours for the rest of the match, and the other is lost. Take the one that helps with what you mean to do next. The next building of the same kind you read brings a new pair. With nothing picked, the button Ideas lists all you know.', when: ({ world, me }) => world.players[me].pendingIdeas.length > 0, done: l => l.did.has('idea-chosen'), spot: s => (s.selected.size === 0 ? null : go(s, home(s))), point: () => '[data-act^=idea-]' },
  { id: 'digging', title: 'Dig under a rival', text: () => `Every rival stands on gifts, and miners can break them. A workshop calls up miners from the ${AGES[2].name} on. Pick them, choose Dig, and say what to break. They dig from outside the wall, and the town hears them only near the end. Leave soldiers at the mouth, for the tunnel falls in when the miners are driven off.`,
    when: l => ageOf(l) >= 2 && !!buried(l) && mine(l).some(t => t.age >= 2 && has(t, 'workshop')), done: l => troops(l).some(c => c.order.type === 'dig'), waits: l => !troops(l).some(c => c.kind === 'miners') && coming(l, 'miners'),
    spot: s => { const m = troops(s).find(c => c.kind === 'miners'), t = mine(s).find(t => t.age >= 2 && has(t, 'workshop')); return m ? go(s, m) : go(s, t); }, point: s => (s.cutTown !== null ? null : troops(s).some(c => c.kind === 'miners') ? '[data-act=dig]' : calling('miners')(s)) },

  // The land.
  { id: 'landmark', title: 'Raise a landmark', text: () => `A landmark changes a rule for your nation for as long as it stands. Each age has its own, and only one nation can finish each. Pick a town and choose Landmark. It stands on open ground outside the town, so guard it while it rises. The key is ${keyOf('landmark')}.`,
    when: l => !l.world.landmarks.some(m => m.owner === l.me) && free(l).some(k => pays(l, LANDMARKS[k].cost, 1.2)), done: l => l.did.has('landmark-started') || planned(l, 'build-landmark'), spot: s => (s.placing ? null : go(s, mine(s).find(t => s.selected.has(t.id)) ? undefined : home(s))), point: s => (s.placing ? null : s.menu === 'landmark' ? '[data-act^=landmark-]' : '[data-act=landmark]') },
  { id: 'race', title: 'A race for a landmark', text: 'A rival has begun one, and everyone can watch it rise. Build the same one faster and theirs is pulled down. Or send a few companies to stand beside it. Work stops while they are there, and it burns. If you lose a race, you get half of what you paid back.', when: ({ world, me }) => world.landmarks.some(m => m.progress < 1 && m.progress > 0.02 && !atPeace(world, m.owner, me)), spot: s => { const m = s.world.landmarks.find(m => m.progress < 1 && !atPeace(s.world, m.owner, s.me)); return m ? { x: m.x, z: m.z, what: `${s.world.players[m.owner].name} builds it` } : null; } },
  { id: 'ruin', title: 'Settle an old mound', text: 'Someone lived on the old mounds long ago, and what they buried still lies there. A town on one stands high from the first day and has every gift below it. Send scouts or a company to the top. You see what is buried, and the button Settle sends your people there.',
    when: l => ageOf(l) >= 1 && !!mound(l) && pays(l, settleCost(l.world, l.me)) && (home(l)?.people ?? 0) >= BALANCE.town.settlers + 6 && mine(l).length < BALANCE.town.max, done: l => l.did.has('ruin-settled'), waits: l => { const r = mound(l); return !!r && (reached(l) ? planned(l, 'settle-ruin') : walkers(l).some(({ order: o }) => o.type === 'move' && dist(o.x, o.z, r.x, r.z) < BALANCE.ruin.reach)); },
    spot: s => { const r = mound(s); return !r ? null : reached(s) ? { x: r.x, z: r.z, what: 'This one' } : walkers(s).some(c => s.selected.has(c.id)) ? right(r) : go(s, walkers(s).find(c => c.scouts) ?? walkers(s)[0]); }, point: s => (reached(s) && !s.placing ? '[data-act=settle-here], [data-act=settle-ruin]' : null) },
  { id: 'rare', title: 'Something rare in the ground', text: () => `Salt, amber, wild horses, dye and oil each give your whole nation something. Found a town near one, but not on top of it. Once ${BALANCE.rares.least} people live there, some go to work it. It is yours while they work and the road home is open. Point at its name to see what it does.`,
    when: l => ageOf(l) >= 1 && !l.world.players[l.me].rares.length && !!rare(l) && mine(l).length < BALANCE.town.max, done: l => l.world.players[l.me].rares.length > 0, spot: s => { const d = rare(s); return d && !s.placing ? { x: d.x, z: d.z, what: 'Near here' } : null; } },
  { id: 'lookout', title: 'Hold land with a lookout', text: () => `What your towns see best is your land. A lookout is a tower that sees far, so it wins you more, until somebody burns it. High ground is best. You can keep ${BALANCE.lookout.perTown} for each town. Click open ground so that nothing is picked, then choose Lookout.`,
    when: l => ageOf(l) >= 1 && mine(l).length > 1 && !l.world.lookouts.some(o => o.owner === l.me) && pays(l, BALANCE.lookout.cost, 3), done: l => l.world.lookouts.some(o => o.owner === l.me) || planned(l, 'build-lookout'), point: () => '[data-act=build-lookout]' },
  { id: 'sea-road', title: 'Send goods by water', text: () => `Two towns on the same water need no cart between them. Build a dock in each, pick the one that is not your capital, and choose Open a sea road. Ships carry more than carts, and nobody on foot can stop them. Only warships can.`,
    when: l => { const t = sailing(l), h = home(l); return !!t && !!h && t.age >= 1 && h.age >= 1 && [t, h].every(o => has(o, 'dock') || dockProblem(l.world.map, o) === null) && pays(l, BUILDINGS.dock.cost); }, done: l => roads(l).some(r => r.way === 'sea'), waits: l => coming(l, 'dock'),
    spot: s => { const t = sailing(s), h = home(s); return t && h ? go(s, !has(t, 'dock') ? t : !has(h, 'dock') ? h : t) : null; }, point: s => { const t = sailing(s), h = home(s); return t && h && has(t, 'dock') && has(h, 'dock') ? '[data-act=open-sea-road]' : building('dock')(s); } },
  { id: 'blockade', title: 'Shut a port', text: () => `War boats eat no bread and can stay out for as long as you like. Pick them, choose Shut a port, then the enemy town. After ${SEA.blockade.after} seconds no ship goes in or out, and the town lives without its trade until somebody drives you away.`, when: l => troops(l).some(isShip) && foes(l).some(t => piersOf(l.world.map, t).length > 0), done: l => l.did.has('blockade') || troops(l).some(({ order: o, ...c }) => isShip(c) && o.type === 'move' && ports(l).some(t => quaysOf(l.world.map, t).some(q => dist(q.x, q.z, o.x, o.z) < SEA.blockade.reach))), spot: s => { const t = nearest(s, ports(s)); return aims(s, 'blockade') ? t ? { x: t.x, z: t.z, what: 'This port' } : null : chosen(s, isShip) ? null : go(s, troops(s).find(isShip)); }, point: s => (s.placing ? null : '[data-act=blockade]') },
  { id: 'buy-gift', title: 'Buy what others buried', text: 'Only the Veyle can do this. Pick your capital and choose Buy a gift. Diggers take a building out of an old ruin and ship it home, and it lies under your town as if you had buried it yourself. The next one costs more. A gift on its way can be robbed.', when: l => canBuyGifts(l.world, l.me) && !!home(l)?.layers.length && l.world.ruins.some(r => knowsRuin(l.world, l.me, r) && r.layers.some(y => y.buried.some(b => !b.broken))) && pays(l, giftCost(l.world, l.me)), done: l => l.did.has('gift-bought'), spot: s => go(s, home(s)), point: s => (s.menu === 'gifts' ? '[data-act^=gift-]' : '[data-act=gifts]') },

  // Many of everything.
  { id: 'groups', title: 'Give an army a number', text: 'Pick a few companies, hold Ctrl and press a number from 1 to 9. From then on that number picks them all, and pressing it twice takes you there. Each group has a small sign above the map, which turns red when it is in trouble.', when: l => troops(l).filter(c => !flies(c) && !isShip(c)).length >= 4 && l.groups === 0, done: l => (l.groups ?? 0) > 0, spot: s => (troops(s).some(c => s.selected.has(c.id)) ? null : go(s, troops(s)[0])) },
  { id: 'towns', title: 'Keep an eye on your towns', text: () => `With nothing picked, the bar shows how many towns you have. Click it for a list of them all, and what each is busy with. It turns red when one of them needs you. The key is ${keyOf('towns')}.`, when: l => mine(l).length >= 3, done: l => l.did.has('towns'), point: () => '.dock [data-act=towns]' },

  // A match of a Chronicle.
  { id: 'chapter', title: 'One match of seven', text: 'This land is kept. What stands when the match ends still stands in the next one: towns, roads, what lies buried, and your best companies. Landmarks are raised anew. Losing does not end the story, but what has fallen stays fallen.', when: ({ world }) => world.config.chronicle !== undefined },
  { id: 'aside', title: 'They stay out of it', text: 'Some nations on this land have no part in this war. They do not attack, and nobody can attack them. Rivals at the top right shows who you are up against.', when: ({ world, me }) => world.towns.some(t => world.players[t.owner].role === 'aside' && knowsTown(world, me, t)) },

  // The others.
  { id: 'pacts', title: 'Talk to your rivals', text: () => `With more than one rival, you need not fight them all. Open Rivals at the top right. Trade brings a cart of what you lack every ${PACTS.every} seconds. Shared sight shows you what they see. An alliance opens gates. All three are peace. You promise to keep it for ${minutes(PACTS.promise)}. Break it sooner and they never trade with you again. The key is ${keyOf('rivals')}.`,
    when: ({ world, me }) => new Set(world.players.filter(p => p.alive).map(p => p.team)).size > 2 && world.players.some(p => p.alive && p.team !== world.players[me].team && hasMet(world, me, p.id) && !pactOf(world, me, p.id)), done: l => l.did.has('pact') || l.world.offers.some(o => o.from === l.me), point: s => (s.rivals ? '.rivals [data-pact=trade]' : '[data-act=rivals]') },
  { id: 'ways', title: 'Ways to win', text: () => `Taking every rival capital is one way. In a match of seven ages there are two more. Deep roots: reach the ${AGES[6].name} with all eighteen gifts whole under your capital, and keep them whole for ${minutes(BALANCE.victory.deepRootsSeconds)}. Long view: in the ${AGES[BALANCE.victory.longViewAge].name}, own ${viewShares()} for ${minutes(BALANCE.victory.longViewSeconds)}. In a match of the Chronicle it takes a good deal more at first, and less with every minute. In any long match it falls late on. Rivals at the top right shows what it takes now, and how far everyone is.`, when: l => l.world.config.maxAge === 6 && ageOf(l) >= 2, done: l => l.did.has('rivals'), point: () => '[data-act=rivals]' },

  // The later ages.
  { id: 'refit', title: 'Give them new weapons', text: () => `A company called up in an older age still has its old weapons. Bring it home, pick it, and choose Refit. It costs half as much as a new one, takes ${LATER.refit.seconds} seconds, fills the gaps in its ranks, and it keeps its name and rank. The key is ${keyOf('refit')}.`, when: l => !!stale(l) && l.world.players[l.me].goods.metal >= 60, done: l => l.did.has('refitted') || l.world.companies.some(c => c.owner === l.me && c.refit !== undefined), spot: s => (troops(s).some(c => s.selected.has(c.id) && outdated(c, ageOf(s))) ? null : go(s, stale(s))), point: () => '[data-act=refit]' },
  { id: 'factory', title: 'Build a factory', text: 'Everyone at work in the same town makes a quarter more. Put the first where most of your people live. A second in the same town adds nothing.', when: l => mine(l).some(t => t.age >= 4 && t.plots.includes(null)) && !mine(l).some(t => has(t, 'factory')) && pays(l, BUILDINGS.factory.cost), done: l => mine(l).some(t => has(t, 'factory')), waits: l => coming(l, 'factory'), spot: s => go(s, mine(s).filter(t => t.age >= 4).sort((a, b) => b.people - a.people)[0]), point: building('factory') },
  { id: 'rails', title: 'Lay rails', text: `A full road holds a town back. In the ${AGES[4].name} it can become a railway. One train takes as much as four carts, and your armies travel faster on rails too. But a train that raiders catch is four carts lost, so guard the line.`, when: l => !!railway(l), done: l => roads(l).some(r => r.way === 'rail' || r.rails !== undefined) || planned(l, 'lay-rails'), spot: s => { const r = railway(s); return r && !s.selected.has(r.id) && !s.selected.has(r.a) ? middle(r.line) : null; }, point: () => '[data-act=lay-rails]' },
  { id: 'standing', title: 'Soldiers for good', text: () => `When you call people up, the button Standing troops changes farmers for soldiers who stay soldiers. They cost one and a half times as much, and start a rank higher. They need no home, so new people soon fill their places in the fields. But each company wants ${LATER.standing.pay.grain} grain and ${LATER.standing.pay.metal} metal a minute, and goes home when you cannot pay.`, when: l => mine(l).some(t => t.age >= 3 && has(t, 'barracks')) && l.world.players[l.me].goods.metal >= 400, done: l => l.world.companies.some(c => c.owner === l.me && c.standing && !c.scouts), spot: s => go(s, mine(s).find(t => t.age >= 3 && has(t, 'barracks'))), point: s => (s.menu !== 'muster' ? '[data-act=muster]' : s.standing ? '[data-muster=spears]' : '[data-act=standing]') },
  { id: 'crack', title: 'Crack a mound', text: 'Heavy guns can shell the ground under a town instead of its walls. Pick them, choose Crack a mound, then the town. The gifts below break one by one, the newest first. This stops a rival who is near Deep roots. If you mean to take the town, leave its gifts whole.', when: l => !!guns(l) && crackable(l).length > 0, done: l => troops(l).some(c => c.order.type === 'attack' && c.order.mound), spot: s => { const t = nearest(s, crackable(s)); return aims(s, 'crack') ? t ? { x: t.x, z: t.z, what: 'This town' } : null : chosen(s, canCrack) ? null : go(s, guns(s)); }, point: s => (s.placing ? null : '[data-act=crack]') },
  { id: 'airfield', title: 'Build an airfield', text: () => `It is home to ${LATER.air.wings === 2 ? 'two' : LATER.air.wings} companies of aircraft, and they reach ${LATER.air.range} metres from it. Build it, then call them up in the same town. If the last airfield falls, your aircraft are lost with it.`, when: l => mine(l).some(t => t.age >= 5) && !l.world.companies.some(c => c.owner === l.me && flies(c)) && pays(l, BUILDINGS.airfield.cost), done: l => l.world.companies.some(c => c.owner === l.me && flies(c)), spot: s => go(s, mine(s).find(t => works(t, 'airfield')) ?? mine(s).find(t => t.age >= 5)), waits: l => coming(l, 'airfield') || coming(l, 'planes'), point: s => (mine(s).some(t => works(t, 'airfield')) ? calling('planes')(s) : building('airfield')(s)) },
  { id: 'fly', title: 'Send them up', text: 'Pick your aircraft and right-click any place, or an enemy. They circle there, come back for fuel, and set out again by themselves until you give another order. Send them ahead of an army to see what waits, or at guns and ships.', when: l => troops(l).some(flies), done: l => troops(l).some(c => flies(c) && c.order.type !== 'hold'), spot: s => { const h = home(s), at = nearest(s, foes(s)) ?? h; return chosen(s, flies) ? h && at ? right({ x: h.x + (at === h ? 70 : (at.x - h.x) * 0.4), z: h.z + (at === h ? 0 : (at.z - h.z) * 0.4) }) : null : go(s, troops(s).find(flies)); } },
  { id: 'overhead', title: 'Aircraft overhead', text: 'Most soldiers cannot hit what flies. Machine guns, rocket teams, warships and aircraft of your own can. Take the last airfield they have, and all their aircraft are lost.', when: ({ world, me }) => visibleCompanies(world, me).some(c => aloft(c) && !atPeace(world, c.owner, me)) },
  { id: 'roots', title: 'Your roots are deep', text: () => `Nearly every gift of your capital is whole. Turn once more with three buildings, and keep all eighteen whole for ${minutes(BALANCE.victory.deepRootsSeconds)}, and you win. Everyone will be told, and they will come with miners and guns. Keep miners at home, and enough soldiers to meet the guns in the open. A town on wagons has neither to fear while it stays in camp, but it can be taken.`, when: l => { const h = home(l); return l.world.config.maxAge === 6 && !!h && h.age === 5 && giftCount(h) >= ALL_GIFTS - 3; } },
  { id: 'view', title: 'Most of the land is yours', text: () => `You are near the Long view. Rivals at the top right shows how much land you need. Own it for ${minutes(BALANCE.victory.longViewSeconds)} and you win. Lookouts at your border and new towns bring the rest. Guard them, for one burnt lookout can stop the count.`, when: l => ageOf(l) >= viewOpens(l.world) && landShare(l.world, l.world.players[l.me].team) >= viewShare(l.world) * 0.8 },
];
export const lessonText = (l: Lesson): string => (typeof l.text === 'string' ? l.text : l.text());

/** The name of an event if it was this player's doing. */
export function deedOf(e: SimEvent, world: World, me: number): string | null {
  const town = (id: number): boolean => world.towns.some(t => t.id === id && t.owner === me), company = (id: number): boolean => world.companies.some(c => c.id === id && c.owner === me);
  switch (e.type) {
    case 'study-started': case 'ruin-settled': return town(e.townId) ? e.type : null;
    case 'idea-chosen': return e.player === me ? e.type : null;
    case 'landmark-started': return e.owner === me ? e.type : null;
    case 'gift-bought': return e.by === me ? e.type : null;
    case 'blockade': return e.by === me && e.shut ? e.type : null;
    case 'pact': return e.made && (e.a === me || e.b === me) ? e.type : null;
    case 'refitted': return company(e.companyId) ? e.type : null;
    default: return null;
  }
}

/** Ticks before the first lesson, between two, and for which one stays when nobody does what it says. */
export const PACE = { first: 300, gap: 200, stays: 1100, asks: 10 } as const;
/** Lessons that may stand in for the card of the first match while it waits for an army: what lies below matters by then, and so do numbers for the companies. */
const WITH_GUIDE = new Set(['study', 'idea', 'groups', 'view']);

/** Which lesson is on the screen. Apart from the screen, so that tests can play whole matches through it. */
export class Teacher {
  /** What this player knows, in this match and those before. */
  readonly learned: Set<string>;
  readonly did = new Set<string>();
  /** Shown in this match and passed over. They come again in another. */
  private readonly passed = new Set<string>();
  now: Lesson | null = null;
  private since = 0;
  private began = 0;
  private next: number = PACE.first;
  private asked = -1e9;
  constructor(learned: Iterable<string> = []) { this.learned = new Set(learned); }

  /** `calm`: nothing else wants the player's eyes. `guided`: the first match is teaching: 'busy' when it needs its card, 'waits' while it can spare it. Returns whether something new was learned. */
  update(l: Omit<Look, 'did'>, calm: boolean, guided: 'busy' | 'waits' | null = null): boolean {
    const look = { ...l, did: this.did }, { tick } = l.world, before = this.learned.size;
    if (tick - this.asked < PACE.asks && tick >= this.asked) return false;
    this.asked = tick;
    const s = this.now;
    // Waiting for what it asked for does not count against anybody.
    if (s?.waits?.(look) && tick - this.began < PACE.stays * 3) this.since = tick;
    if (s) {
      const over = s.urgent && !s.when(look);
      if (s.done?.(look) || (over && !s.done)) this.close(tick, true);
      else if (over) this.close(tick, false);
      else if (tick - this.since > PACE.stays) this.close(tick, !s.done);
      else if (s.urgent) return false;
    }
    if (l.world.outcome || !l.world.players[l.me].alive) { this.now = null; return this.learned.size > before; }
    // Having looked at the rivals before is not the same as having been told why.
    if (!this.now) this.did.delete('rivals');
    for (const s of LESSONS) {
      if (this.learned.has(s.id) || this.passed.has(s.id) || s === this.now) continue;
      if (!s.urgent && (this.now || !calm || tick < this.next || guided === 'busy' || (guided && !WITH_GUIDE.has(s.id)))) continue;
      if (!s.when(look)) continue;
      // Whoever does it already needs no lesson.
      if (s.done?.(look)) { this.learned.add(s.id); continue; }
      this.now = s; this.since = this.began = tick;
      break;
    }
    return this.learned.size > before;
  }
  /** Puts the lesson away. */
  close(tick: number, learned: boolean): void {
    if (!this.now) return;
    (learned ? this.learned : this.passed).add(this.now.id);
    this.now = null; this.next = tick + PACE.gap;
  }
}

export interface LessonsKept {
  on(): boolean;
  learned(): readonly string[];
  keep(learned: string[]): void;
  off(): void;
  /** What the first match is doing: null when there is none, or when it is over. */
  guide(): 'busy' | 'waits' | null;
}

export class LessonPanel implements Panel {
  readonly root = el('div');
  readonly teacher: Teacher;
  private readonly title = el('h3');
  private readonly text = el('p');
  private readonly wait = el('p', 'wait hidden', 'It is on its way. There is nothing to do but wait.');
  private readonly show = button('Show me', () => {}, 'show');
  private readonly card = el('div', 'card guide lesson hidden', el('div', 'guidehead', this.title), this.text, this.wait);
  private readonly pins = new Map<string, HTMLElement>();
  private readonly kept: LessonsKept;
  private readonly saved: Set<string>;
  private pointed: Element | null = null;
  private shown: Lesson | null = null;
  private at: (Spot & { what?: string }) | null = null;

  constructor(kept: LessonsKept, game: Game) {
    this.kept = kept; this.teacher = new Teacher(kept.learned()); this.saved = new Set(this.teacher.learned);
    this.show.addEventListener('click', () => { const { at } = this; if (at) { if (!at.what) game.menu = 'none'; game.cutTown = null; game.renderer.look(at.x, at.z); /* A little low, because the news stands at the top. */ game.renderer.pan(0, game.renderer.zoom * 0.12); } this.show.blur(); });
    this.card.append(el('div', 'row', this.show, button('Got it', () => { this.teacher.close(game.world.tick, true); this.save(); this.update(game); }, 'quiet'),
      button('No more lessons', () => { kept.off(); game.tell('You can turn the lessons on again in the settings. All of them stand in the book, under How to play'); this.update(game); }, 'quiet')));
    this.root.append(this.card);
  }
  /** Whether a lesson has the card, so that the first match hides its own. */
  get open(): boolean { return this.shown !== null; }
  /** Hands on only what is new, so that a player who wants everything taught again is not overruled. */
  private save(): void { this.kept.keep([...this.teacher.learned].filter(id => !this.saved.has(id))); for (const id of this.teacher.learned) this.saved.add(id); }

  private screen({ world, me, selected, menu, placing, cutTown, standing }: Game): Screen { return { world, me, selected, menu, placing, cutTown, standing, did: this.teacher.did, rivals: document.querySelector('.rivals:not(.hidden)') !== null }; }
  private where(game: Game): (Spot & { what?: string }) | null { const s = this.shown; return s?.spot && !game.burying && !s.waits?.(this.screen(game)) ? s.spot(this.screen(game)) : null; }

  events(events: readonly SimEvent[], { world, me }: Game): void { for (const e of events) { const d = deedOf(e, world, me); if (d) this.teacher.did.add(d); } }

  update(game: Game): void {
    const { teacher } = this, { world, me } = game;
    const rivals = document.querySelector('.rivals:not(.hidden)') !== null;
    if (rivals) teacher.did.add('rivals');
    if (game.menu === 'towns') teacher.did.add('towns');
    if (this.kept.on()) {
      const look = { world, me, selected: game.selected, did: teacher.did, groups: game.groups.size };
      // Two ideas to choose from lie where the card would. The lesson about them is the one that may come.
      const choice = world.players[me].pendingIdeas.length > 0 && teacher.learned.has('idea'), fight = world.companies.some(c => c.owner === me && c.state === 'fighting') || world.towns.some(t => t.owner === me && t.storm);
      const calm = !rivals && game.menu === 'none' && !game.burying && !game.placing && !choice && (game.cutTown === null || !teacher.learned.has('idea')) && !fight && !world.towns.some(t => t.captor === me || (t.owner === me && t.trek)) && !mine(look).some(t => near(look, t, moundFoot(stepsOf(t)) + 90));
      if (teacher.update(look, calm, this.kept.guide())) this.save();
    }
    const s = this.kept.on() ? teacher.now : null, named = s?.named?.(this.screen(game)), titleNow = s ? `${s.title}${named ? `: ${named}` : ''}` : '';
    if (s !== this.shown) {
      this.shown = s;
      // Danger does not wait behind another card.
      if (s?.urgent) document.querySelector<HTMLElement>('.rivals:not(.hidden) .shut')?.click();
      setClass(this.card, 'hidden', !s); setClass(this.card, 'urgent', !!s?.urgent);
      if (s) { this.card.dataset.lesson = s.id; setText(this.title, titleNow); setText(this.text, lessonText(s)); this.card.classList.remove('fresh'); void this.card.offsetWidth; this.card.classList.add('fresh'); }
    }
    // While a list is open, the lesson keeps out of its way.
    setClass(this.card, 'small', game.menu !== 'none' && !s?.urgent);
    // The ideas to choose from need the room more than any lesson but their own.
    if (s && s.id !== 'idea') setClass(this.card, 'hidden', !s.urgent && world.players[me].pendingIdeas.length > 0 && document.querySelector('[data-act^=idea-]') !== null);
    const screen = this.screen(game), waits = !!s?.waits?.(screen), spot = this.at = this.where(game);
    const small = game.menu !== 'none' && !s?.urgent;
    setClass(this.wait, 'hidden', !waits && !small); setText(this.wait, small ? 'Close the list to read this' : 'It is on its way. There is nothing to do but wait.');
    // What to click is off the screen, or behind a list.
    setClass(this.show, 'hidden', !spot || (clear(game, spot) && game.cutTown === null && (game.menu === 'none' || spot.what !== undefined)));
    // The place on the land comes first when the button depends on it.
    const sel = s && !waits && (!spot || spot.what) && s.point?.(screen), e = sel ? [...document.querySelectorAll(sel)].find(e => e.getClientRects().length > 0 && !e.classList.contains('off')) ?? null : null;
    if (e !== this.pointed) { this.pointed?.classList.remove('point'); e?.classList.add('point'); this.pointed = e; }
  }

  frame(game: Game): void {
    const used = new Set<string>(), { world } = game, spot = game.cutTown === null && (game.menu === 'none' || this.at?.what) ? this.at : null;
    const p = spot && game.renderer.project(spot.x, groundAt(world.map, spot.x, spot.z), spot.z);
    // A sign on top of a card would point at the card.
    if (spot && p && !covered(p)) pinTo(this.root, this.pins, used, game, 'here', spot.what ?? 'Click here', spot.x, Math.max(world.map.waterLevel, groundAt(world.map, spot.x, spot.z)) + (spot.what?.startsWith('Right') || spot.what === RAFT ? 4 : spot.what ? 24 : world.towns.includes(spot as Town) ? 18 : 4), spot.z, world.towns.includes(spot as Town) ? 'here high' : 'here');
    for (const [k, e] of this.pins) if (!used.has(k)) { e.remove(); this.pins.delete(k); }
  }
}
