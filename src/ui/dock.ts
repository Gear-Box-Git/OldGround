/** The bottom of the screen: what is selected and what it can do. */
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BUILDINGS, GIFTS } from '../sim/data/buildings.ts';
import { LANDMARKS } from '../sim/data/landmarks.ts';
import { flies, unitAt } from '../sim/data/units.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { sparePlot } from '../sim/systems/plans.ts';
import { roadCapacity, roadLoad } from '../sim/systems/roads.ts';
import { settleCost } from '../sim/systems/ruins.ts';
import { foundCost, buildCost, turningNeeds } from '../sim/systems/towns.ts';
import { ALL_GIFTS } from '../sim/systems/victory.ts';
import { giftCount, homesIn, peopleOf, turned } from '../sim/town.ts';
import { GOODS, UNIT_KINDS, type BuildingKind, type Company, type Priority, type Road, type Town, type Work } from '../sim/types.ts';
import type { CommandBody } from '../sim/index.ts';
import { act, arrange, deed, isWork, kindDoes, kindName, noPlot, NOT_YET, price, prospect, setShape, SHAPES, shapeOf } from './actions.ts';
import { secondsToChoose } from './decide.ts';
import { capital, count, el, number, setClass, setText, tip } from './dom.ts';
import { buildingHint, isGift, unitHint } from './hints.ts';
import { keyOf, keys, type Action } from './keys.ts';
import { OFFER_KEYS, take } from './press.ts';
import { allied } from '../sim/geometry.ts';
import { landmarkAbout } from './landmarks.ts';
import { isPlacement, offersFor, type Offer, type Picked } from './offers.ts';
import { groundText, trekText } from './trek.ts';
import { aimOf, pitText } from './sites.ts';
import { ruinHolds } from './land.ts';
import { dockText, merchantText, seaRoadText } from './sea.ts';
import { myTowns, stateOf } from './towns.ts';
import type { Game, Panel } from './panel.ts';

/** "granaries", "barracks", "kilns". */
const plural = (s: string): string => (s.endsWith('s') ? s : s.endsWith('y') ? `${s.slice(0, -1)}ies` : `${s}s`);
/** "One buried layer, three gifts". */
const under = (t: Town): string => { const l = t.layers.length, g = giftCount(t); if (t.wagons) return l ? `${capital(count(g))} gift${g === 1 ? '' : 's'} on its wagons` : 'No gifts on its wagons yet'; return `${capital(count(l))} buried layer${l === 1 ? '' : 's'}, ${count(g)} gift${g === 1 ? '' : 's'}`; };
export const BURIALS = 3;
const AT_HOME = 'People at home';

/** How far a town is on its way to the next age, one part for each thing it needs. */
export function turningParts(game: Game, t: Town): { name: string; have: number; need: number }[] {
  const next = AGES[turningNeeds(game.world, t).to], goods = game.world.players[t.owner].goods;
  return [...GOODS.filter(g => next.cost[g]).map(g => ({ name: capital(g), have: goods[g], need: next.cost[g]! })),
    { name: AT_HOME, have: t.people, need: next.people },
    { name: t.wagons ? 'Buildings to load' : 'Buildings to bury', have: t.plots.filter(p => p && p.progress >= 1 && isGift(p.kind)).length, need: BURIALS }];
}

/** What stands in the way, on a line of its own, so that the card still says what it is about. */
function missing(e: HTMLElement, never: string | null, wait: string | null | undefined): void { setText(e, never ?? (wait ? `${/^Needs \d+ more (grain|timber|clay|metal)/.test(wait) ? wait.replace(/^Needs/, 'Lacks').replace(/ more /g, ' ') : wait}. Click to plan` : '')); setClass(e, 'hidden', !never && !wait); }

export class DockPanel implements Panel {
  readonly root = el('div', 'foot');
  private readonly title = el('h2');
  private readonly text = el('p');
  private readonly needs = el('p', 'needs');
  private readonly fill = el('i');
  private readonly bar = el('div', 'bar', this.fill);
  private readonly dock = el('div', 'dock', el('div', 'card about', this.title, this.text, this.needs, this.bar));
  private readonly choices = el('div', 'choices');
  /** Everything else that can be done, in small buttons between the cards and the bar. */
  private readonly strip = el('div', 'strip');
  private key = '';
  private live: (() => void)[] = [];

  constructor() { this.root.append(this.choices, this.strip, this.dock); }

  update(game: Game): void {
    const { world, me, selected } = game;
    const companies = world.companies.filter(c => selected.has(c.id) && c.owner === me);
    const town = world.towns.find(t => selected.has(t.id)), mine = town?.owner === me, road = world.roads.find(r => selected.has(r.id) && r.owner === me), landmark = world.landmarks.find(l => selected.has(l.id));
    // The list of towns belongs to the nation, and every other list to the town that is picked.
    if (game.menu === 'towns' ? selected.size > 0 : !mine || town.turning || town.free || town.trek || town.captor !== null) game.menu = 'none';
    // The Turning has the bottom of the screen to itself.
    setClass(this.root, 'hidden', game.burying !== null);
    if (game.burying) return;
    const on: Picked = companies.length ? { type: 'army', companies } : town && mine && !town.free && town.captor === null ? { type: 'town', town } : town ? { type: 'their-town', town } : road ? { type: 'road', road } : landmark ? { type: 'landmark', landmark } : { type: 'nation' };
    const key = [companies.map(c => `${c.id}:${c.gear}`).join(), town?.id, town?.owner, town?.captor, town?.capital, town?.age, road?.id, game.menu, game.standing, game.cutTown, !!town?.turning, !!town?.trek, town?.priority, world.roads.filter(r => r.a === town?.id).length,
      typeof game.placing === 'object' && game.placing && 'body' in game.placing ? game.placing.name : JSON.stringify(game.placing), landmark?.id, this.offers(game, on).map(o => o.id + o.label).join(), companies.length ? world.carts.some(c => c.owner === me) : 0, companies.some(c => c.queue.length), town && world.tick < town.resistsUntil, town?.free, town?.plots.map(p => p?.kind).join(), Object.values(keys()).join()].join('|');
    if (key !== this.key) { this.key = key; this.rebuild(game, companies, town, mine, road, on); }
    for (const f of this.live) f();
  }

  private rebuild(game: Game, companies: Company[], town: Town | undefined, mine: boolean, road: Road | undefined, on: Picked): void {
    this.live = [];
    this.choices.replaceChildren(); this.strip.replaceChildren();
    while (this.dock.children.length > 1) this.dock.lastChild!.remove();
    setClass(this.dock, 'hidden', false); setClass(this.bar, 'hidden', true); setClass(this.needs, 'hidden', true);
    if (game.placing) { this.placing(game); for (const o of this.offers(game, on)) this.offer(game, on, o); return; }
    if (companies.length) this.army(game, companies);
    else if (town && town.captor === game.me) this.captured(game, town);
    else if (town?.free && mine) this.say(`${town.name}, a free town`, 'It looks after itself, takes no orders and sends no goods. You see what it sees');
    else if (town && mine) this.town(game, town);
    else if (town) this.say(`${town.name}, ${allied(game.world, town.owner, game.me) ? 'a friend’s town' : `town of ${game.world.players[town.owner].name}`}`, `${AGES[town.age].name}. ${under(town)}. ${allied(game.world, town.owner, game.me) ? 'Its gates are open to you, and your soldiers eat there' : 'The oldest town is always the best prize'}`);
    else if (road) this.road(game, road);
    else if (on.type === 'landmark') this.landmark(game, on.landmark.id);
    else this.nation(game);
    for (const o of this.offers(game, on)) this.offer(game, on, o);
    // A long list shows only names and prices on a small screen. The rest is in the tips.
    setClass(this.choices, 'many', this.choices.children.length > 5);
    const { choices } = this;
    this.live.push(() => setClass(choices, 'scrolls', choices.scrollHeight > choices.clientHeight + 2));
  }

  /** What the areas offer for what is picked, without whatever has no rules yet. */
  private offers(game: Game, on: Picked): Offer[] {
    // An alarm cannot wait until your hands are free.
    const only = game.placing || (on.type === 'town' && (on.town.turning || game.world.tick < on.town.resistsUntil));
    const spot = game.world.towns[0] ?? { x: 0, z: 0 };
    return offersFor(game, on).filter(({ does, alarm }) => { if (only && !alarm) return false; const body = typeof does === 'function' ? null : isPlacement(does) ? does.body(spot, game) : does; return !body || game.why(body) !== NOT_YET; });
  }

  private offer(game: Game, on: Picked, { id, label, about, does, card, part, cost }: Offer): void {
    // What it says and costs can change while the button stands there.
    const now = (): Offer | undefined => offersFor(game, on).find(o => o.id === id), order = typeof does === 'function' || isPlacement(does) ? null : does;
    const prevents = (o = now()): string | null => (!order ? o?.never ?? null : isWork(order) ? prospect(game, order).never : game.why(order));
    const small = el('span'), lack = el('i', 'lack hidden'), fill = el('i'), b = card ? el('button', 'choice', el('b', '', label), cost && el('em', '', cost), small, lack, part !== undefined && el('div', 'bar', fill)) : el('button', 'act', label, OFFER_KEYS[id] && el('kbd', '', keyOf(OFFER_KEYS[id])));
    b.dataset.act = id;
    b.addEventListener('click', e => { const o = now(); if (o) take(game, o, e.shiftKey); b.blur(); });
    const say = (): string => { const o = now(), why = prevents(o); return [o?.about ?? about, o?.more, why ?? (order && isWork(order) ? prospect(game, order).wait : null)].filter(Boolean).join('. '); };
    tip(b, say);
    (card ? this.choices : this.strip).append(b);
    this.live.push(() => {
      const o = now(), why = prevents(o), wait = why ? undefined : o?.wait;
      setClass(b, 'off', why !== null); setClass(b, 'wait', wait !== undefined);
      if (card) { setText(small, o?.about ?? about); missing(lack, why ?? o?.alert ?? o?.note ?? null, wait); setClass(lack, 'calm', !why && !o?.alert && o?.note !== undefined); setClass(b, 'bad', o?.alert !== undefined); }
      if (part !== undefined) fill.style.width = `${((o?.part ?? part) * 100).toFixed(1)}%`;
    });
  }

  private say(title: string, text: string): void { setText(this.title, title); setText(this.text, text); }
  private progress(part: number): void { const w = `${(Math.min(1, Math.max(0, part)) * 100).toFixed(1)}%`; if (this.fill.style.width !== w) this.fill.style.width = w; }
  private count(n: () => number, label: string, about: string, click?: () => void, one = label): void {
    const b = el('b'), name = el('span', '', label), card = click ? el('button', 'card count', b, name) : el('div', 'card count', b, name);
    if (click) card.addEventListener('click', () => { click(); card.blur(); });
    tip(card, () => about); this.dock.append(card); this.live.push(() => { const k = n(); setText(b, number(k)); setText(name, k === 1 ? one : label); });
  }

  /** A button for an action, with its key. Greyed out it still answers, and says what is missing. */
  private act(game: Game, action: Action, to = this.dock): void {
    const d = deed(game, action);
    if (!d || d.why === NOT_YET) return;
    const b = el('button', 'act', d.label, el('kbd', '', keyOf(action)));
    b.dataset.act = action;
    b.addEventListener('click', e => { act(game, action, e.shiftKey); b.blur(); });
    tip(b, () => { const now = deed(game, action); return now ? (now.why ? `${now.about}. ${now.why}` : now.about) : ''; });
    to.append(b);
    this.live.push(() => { const now = deed(game, action); setClass(b, 'off', !now || now.why !== null); setClass(b, 'on', action === game.menu); });
  }

  /** A card that gives an order, greyed out with the reason when it cannot. */
  private choice(game: Game, name: string, about: string, body: CommandBody, run: () => void, mark: [string, string]): void {
    const small = el('span'), b = el('button', 'choice', el('b', '', name), small);
    b.dataset[mark[0]] = mark[1];
    b.addEventListener('click', () => { const why = game.why(body); if (why) game.tell(why, { bad: true }); else run(); b.blur(); });
    tip(b, () => about);
    this.choices.append(b);
    this.live.push(() => { const why = game.why(body); setClass(b, 'off', why !== null); setText(small, why ?? about); });
  }

  /** A card for work that a store pays for. What cannot start yet can still be planned. */
  private work(game: Game, name: string, about: string, hint: string, body: () => Work, run: (later: boolean) => void, mark: [string, string], stop: () => string | null = () => null): void {
    const small = el('span', '', about), lack = el('i', 'lack hidden'), b = el('button', 'choice', el('b', '', name), small, lack);
    b.dataset[mark[0]] = mark[1];
    b.addEventListener('click', e => { const why = stop() ?? prospect(game, body()).never; if (why) game.tell(why, { bad: true }); else run(e.shiftKey); b.blur(); });
    // Where the card has no room for what it does, that stands here.
    tip(b, () => `${!small.getClientRects().length ? `${about}\n` : ''}${hint}`);
    this.choices.append(b);
    this.live.push(() => { const full = stop(), { never: no, wait } = full ? { never: full, wait: null } : prospect(game, body()); setClass(b, 'off', no !== null); setClass(b, 'wait', wait !== null); missing(lack, no, wait); });
  }

  private placing(game: Game): void {
    const p = game.placing!;
    if (p === 'town') this.live.push(() => {
      const { world, me, siteProblem: no, siteWaits: wait } = game, at = aimOf(world), ruin = at?.type === 'settle-ruin' ? world.ruins.find(r => r.id === at.ruinId) : undefined;
      if (ruin) { this.say(`Settle ${ruin.name}, an old mound`, `${no ?? `${ruinHolds(game, ruin)}. ${wait ? `${wait}. Click to plan it` : 'Click to move in'}`}. Costs ${price(settleCost(world, me))}. Right-click to stop`); return; }
      this.say('Choose where the new town will stand', `${no ? `${no}. The bright ground will do` : `${at?.type === 'found-town' ? `${pitText(world, me, at)}. ` : ''}${wait ? `${wait}. Click to plan the town here` : 'Click to found the town'}`}. Costs ${price(foundCost(world, me))}. Right-click to stop`);
    });
    else if ('body' in p) this.live.push(() => this.say(p.ask, `${game.siteProblem ?? (game.siteWaits ? `You can plan it here. ${game.siteWaits}. Click to do so` : typeof p.ready === 'string' ? p.ready : p.ready())}.${p.name === 'ruin' ? ` Costs ${price(settleCost(game.world, game.me))}.` : ''} Right-click to stop`));
    else this.live.push(() => this.say(`Choose a plot for the ${BUILDINGS[p.build].name.toLowerCase()}`, 'Click a plot marked +, or press Enter for the nearest one. Hold Shift to plan several. Right-click to stop'));
  }

  private nation(game: Game): void {
    const { world, me } = game, towns = () => world.towns.filter(t => t.owner === me && !t.free), home = towns().find(t => t.capital);
    if (!home) { this.dock.classList.add('hidden'); return; }
    this.live.push(() => {
      const need = turningNeeds(world, home);
      this.say(home.name, `${under(home)}. ${home.age < world.config.maxAge ? `Next: ${AGES[need.to].name}` : 'The last age'}`);
    });
    this.towns(game);
    const sites = (good: string) => () => towns().reduce((n, t) => n + t.worksites.filter(s => s.good === good && s.workers > 0).length, 0);
    this.count(() => towns().reduce((n, t) => n + t.people, 0), 'Workers', 'People at home, at work in the fields, woods and pits');
    this.count(sites('grain'), 'Farms', 'Fields with someone at work', undefined, 'Farm');
    this.count(() => sites('clay')() + sites('metal')(), 'Pits', 'Clay and metal pits with someone at work', undefined, 'Pit');
    this.count(() => world.carts.filter(c => c.owner === me).length, 'Carts', 'Carts on the road. Goods count only when they reach the capital', undefined, 'Cart');
    this.count(() => world.companies.filter(c => c.owner === me).length, 'Companies', 'Click to pick all of them', () => game.select(world.companies.filter(c => c.owner === me && c.state !== 'broken').map(c => c.id)), 'Company');
  }

  /** How many towns there are. It turns red when one of them needs the player, and a click lists them all. */
  private towns(game: Game): void {
    const { world } = game, all = () => myTowns(game), lost = () => all().filter(t => stateOf(world, t).bad).length;
    const b = el('b'), name = el('span'), card = el('button', 'card count', b, name);
    card.dataset.act = 'towns';
    card.addEventListener('click', () => { act(game, 'towns'); card.blur(); });
    tip(card, () => `Click to see how each of your towns is doing. The key is ${keyOf('towns')}`);
    this.dock.append(card);
    this.live.push(() => { const n = all().length, bad = lost(); setText(b, number(n)); setText(name, bad ? `${bad === n ? '' : `${bad} `}${bad === 1 ? 'needs' : 'need'} you` : n === 1 ? 'Town' : 'Towns'); setClass(card, 'bad', bad > 0); });
  }

  private town(game: Game, t: Town): void {
    const { world } = game;
    setClass(this.bar, 'hidden', false);
    const parts = new Map<string, HTMLElement>();
    this.live.push(() => {
      setClass(this.needs, 'hidden', true);
      const held = world.tick < t.resistsUntil ? Math.ceil((t.resistsUntil - world.tick) / 10) : 0, extra = [merchantText(world, t), groundText(world, t)].filter(Boolean), away = Math.floor(peopleOf(world, t)) - Math.floor(t.people), people = [`${peopleOf(world, t)} of ${homesIn(t)} people${away > 0 ? `, ${number(t.people)} of them at home` : ''}`, ...extra].join('. '), trek = trekText(t);
      if (trek) { this.say(trek.title, trek.text); this.progress(trek.part); return; }
      if (t.turning) { this.say(`${t.name} turns to the ${AGES[t.turning.to].name}`, `The gates stand open for ${Math.ceil(t.turning.ticksLeft / 10)} seconds`); this.progress(turned(t)); return; }
      if (held) { this.say(t.name, `Its people resist you for ${held} more seconds. No work, no building and no soldiers until then`); this.progress(1 - held / BALANCE.town.resists); return; }
      if (!t.capital) {
        const live = world.roads.filter(r => r.a === t.id), wait = GOODS.reduce((n, g) => n + t.waiting[g], 0), load = Math.min(1, ...live.map(r => roadLoad(world, r)));
        this.say(`${t.name}, ${AGES[t.age].name}`, live.length ? `${people}. Goods waiting for a cart: ${number(wait)}. ${live.length > 1 ? 'Its roads carry' : 'The road carries'} ${number(live.reduce((n, r) => n + roadCapacity(world, r), 0))} a minute${load >= 0.95 ? (live.length > 1 ? ' and are full' : ' and is full') : ''}` : `${people}. No road to the capital, so nothing arrives`);
        this.progress(load); return;
      }
      if (t.age >= world.config.maxAge) { this.say(`${t.name}, ${AGES[t.age].name}`, `${people}. ${capital(count(giftCount(t)))} gifts ${t.wagons ? 'on the wagons' : 'below'}. ${game.world.config.maxAge === 6 && giftCount(t) >= ALL_GIFTS ? 'Keep them whole, and you win by Deep roots' : 'The button Rivals shows every way to win'}`); this.progress(1); return; }
      const need = turningNeeds(world, t), all = turningParts(game, t);
      const crowded = t.people < AGES[need.to].people && peopleOf(world, t) >= homesIn(t);
      this.say(`${t.name}, ${AGES[t.age].name}`, need.reason ? `${people}. ${crowded ? `Every home is full, so ${t.plots.includes(null) ? 'build a house' : 'pull something down for a house'} or send soldiers home. ` : ''}The ${AGES[need.to].name} needs:` : `${people}. Everything is ready for the ${AGES[need.to].name}. Choose Turn`);
      setClass(this.needs, 'hidden', need.reason === null);
      for (const p of all) {
        let e = parts.get(p.name);
        if (!e) { e = el('span'); if (p.name === AT_HOME) tip(e, () => 'Everyone who lives in this town and is not a soldier, at work or not. Send companies home, or wait for newcomers'); parts.set(p.name, e); }
        if (e.parentElement !== this.needs) { if (!all.some(o => parts.get(o.name)?.parentElement === this.needs)) this.needs.replaceChildren(); this.needs.append(e); }
        setText(e, `${p.name} ${number(Math.min(p.have, p.need))}/${p.need}`); setClass(e, 'done', p.have >= p.need);
      }
      this.progress(all.reduce((n, p) => n + Math.min(1, p.have / p.need), 0) / all.length);
    });
    if (t.turning || t.trek || world.tick < t.resistsUntil) return;
    for (const a of ['build', 'muster', 'turn', 'lane'] as const) this.act(game, a);
    if (t.capital) this.act(game, 'found');
    const home = world.towns.find(o => o.owner === t.owner && o.capital);
    if (home && !home.trek && !t.capital && !world.roads.some(r => r.a === t.id && r.way !== 'sea')) this.lay(game, 'Build a road', 'Joins this town to the capital, so that its goods arrive', { type: 'build-road', fromId: t.id, toId: home.id });

    // With the ground open, the cards are about what lies in it.
    if (game.menu === 'none' && game.cutTown !== t.id) for (const [p, name, about] of [['food', 'Food first', 'More people farm'], ['building', 'Building first', 'More people cut timber and dig clay'], ['war', 'War first', 'More people dig metal']] as [Priority, string, string][]) {
      const b = el('button', `choice small${t.priority === p ? ' on' : ''}`, el('b', '', name)); b.dataset.first = p; tip(b, () => about);
      b.addEventListener('click', () => { game.send({ type: 'set-priority', townId: t.id, priority: p }); b.blur(); }); this.strip.append(b);
    }
    // With every plot taken it is the first card, because the others all ask for it.
    const pull = (): void => {
      if (!t.plots.some(p => p)) return;
      const b = el('button', 'choice', el('b', '', 'Pull down'), el('span', '', 'Clears a plot for something else. You get nothing back'));
      b.dataset.build = 'clear'; b.addEventListener('click', () => { game.menu = 'clear'; }); this.choices.append(b);
    };
    if (game.menu === 'build' && sparePlot(world, t) < 0) pull();
    if (game.menu === 'build') for (const [kind, b] of Object.entries(BUILDINGS) as [BuildingKind, (typeof BUILDINGS)[BuildingKind]][]) {
      if (b.soon || b.age > t.age + 1 || b.age > world.config.maxAge) continue;
      const gift = isGift(kind) ? ` ${t.wagons ? 'On a wagon' : 'Buried'}: ${GIFTS[kind].gives.toLowerCase()}` : '';
      this.work(game, `${b.name}, ${price(buildCost(world, t.owner, kind))}`, `${b.does}.${kind === 'dock' ? dockText(world, t) : gift}`, buildingHint(kind), () => ({ type: 'build', townId: t.id, plot: sparePlot(world, t), kind }),
        () => { game.placing = { build: kind, townId: t.id }; game.renderer.look(t.x, t.z); }, ['build', kind], () => noPlot(game, t));
    }
    if (game.menu === 'build' && sparePlot(world, t) >= 0) pull();
    if (game.menu === 'clear') for (const [kind, b] of Object.entries(BUILDINGS) as [BuildingKind, (typeof BUILDINGS)[BuildingKind]][]) {
      // The newest goes first.
      const plot = t.plots.findLastIndex(p => p?.kind === kind), many = t.plots.filter(p => p?.kind === kind).length, body: CommandBody = { type: 'clear-plot', townId: t.id, plot };
      if (plot >= 0) this.choice(game, `Pull down ${many > 1 ? `one of ${count(many)} ` : 'the '}${many > 1 ? plural(b.name.toLowerCase()) : b.name.toLowerCase()}`, kind === 'dock' ? `${b.does}.${dockText(world, t)}` : b.does, body, () => { game.send(body); game.menu = 'build'; }, ['clear', kind]);
    }
    const standing = game.standing && t.age >= 3;
    if (game.menu === 'muster') for (const kind of UNIT_KINDS) {
      const u = unitAt(kind, t.age), body: Work = { type: 'muster', townId: t.id, kind, standing };
      if (u.soon || u.age > world.config.maxAge) continue;
      this.work(game, `${standing ? `Standing ${u.name.toLowerCase()}` : u.name}, ${price(musterCost(world, t.owner, kind, t.age, standing))}`, `${u.men} people. ${u.does}`, unitHint(kind, t.age, world.config.maxAge), () => body, later => { arrange(game, body, later); }, ['muster', kind]);
    }
  }

  /** A button for a road, which can be planned like any other work. */
  private lay(game: Game, label: string, about: string, body: Work): void {
    const b = el('button', 'act', label);
    b.dataset.act = body.type;
    b.addEventListener('click', e => { arrange(game, body, e.shiftKey); b.blur(); });
    tip(b, () => { const { never: no, wait } = prospect(game, body); return no ? `${about}. ${no}` : wait ? `${about}. ${wait}. Click to plan it` : about; });
    this.dock.append(b); this.live.push(() => setClass(b, 'off', prospect(game, body).never !== null));
  }

  private road(game: Game, road: Road): void {
    const { world } = game, sea = road.way === 'sea';
    setClass(this.bar, 'hidden', false);
    this.live.push(() => {
      const from = world.towns.find(t => t.id === road.a), to = world.towns.find(t => t.id === road.b), load = roadLoad(world, road), shut = Math.ceil((road.cutUntil - world.tick) / 10), waits = from ? GOODS.reduce((n, g) => n + from.waiting[g], 0) : 0;
      this.say(`The ${from?.name ?? ''} ${sea ? 'sea road' : 'road'}`, sea ? seaRoadText(world, road) : shut > 0 ? `Raiders were here. It opens again in ${shut} seconds` : road.rails !== undefined ? `Rails are ${Math.round(road.rails * 100)}% laid` : road.laneProgress >= 0 ? `A new lane is ${Math.round(road.laneProgress * 100)}% done` : `It carries ${number(roadCapacity(world, road))} goods a minute to ${to?.name ?? 'the capital'}. ${load >= 0.95 ? `It is full, and ${number(waits)} goods wait` : load > 0.4 ? 'It is filling up' : 'It is clear'}`);
      this.progress(road.rails ?? (road.laneProgress >= 0 ? road.laneProgress : load));
      setClass(this.bar, 'bad', road.rails === undefined && road.laneProgress < 0 && load >= 0.95);
    });
    this.act(game, 'lane');
    if (!sea) this.lay(game, 'Second road', `Finds another way between the same towns, so that raiders cannot stop both. Costs ${price(BALANCE.roads.newRoadCost)}`, { type: 'build-road', fromId: road.a, toId: road.b });
    this.act(game, 'found');
  }

  private landmark(game: Game, id: number): void {
    setClass(this.bar, 'hidden', false);
    this.live.push(() => { const l = game.world.landmarks.find(l => l.id === id); if (l) { this.say(LANDMARKS[l.kind].name, landmarkAbout(game, l)); this.progress(l.progress < 1 ? l.progress : l.health / LANDMARKS[l.kind].health); } });
  }

  /** A town has fallen to you, and waits to hear what becomes of it. The choice stands at the top of the screen. */
  private captured(game: Game, t: Town): void {
    this.live.push(() => this.say(`${t.name} is yours`, `It has ${count(giftCount(t))} gifts below. You have ${secondsToChoose(game.world, t)} seconds to choose above what becomes of it`));
  }

  private army(game: Game, companies: Company[]): void {
    const ids = new Set(companies.map(c => c.id)), now = () => game.world.companies.filter(c => ids.has(c.id));
    this.live.push(() => {
      const c = now(); if (!c.length) return;
      if (c.every(x => x.scouts)) { this.say(c[0].name, game.world.ruins.length ? 'Right-click a smoke or an old mound to send them there. Once they stand on a mound, you can settle it. They live off the land, but cannot capture towns' : game.world.map.finds?.length ? 'Right-click a smoke to send them there. Hold Shift to line up more than one. They live off the land, but cannot capture towns' : 'Every smoke has gone out. Send them home, and they join the workers'); return; }
      const nerve = Math.min(...c.map(x => x.nerve)), s = Math.floor(Math.min(...(c.every(flies) ? c : c.filter(x => !flies(x))).map(x => x.bread))), least = c.length > 1 ? ' at least' : '';
      const then = Math.max(...c.map(x => x.queue.length));
      const same = c.every(x => shapeOf(x) === shapeOf(c[0]));
      this.say(c.length === 1 ? c[0].name : `${c.length} companies selected`, `${c.every(flies) ? '' : `${c.every(x => x.state === 'digging') ? 'Digging' : same ? SHAPES[shapeOf(c[0])].name : 'Mixed formation'}. `}Nerve is ${nerve > 70 ? 'high' : nerve > 35 ? 'shaken' : 'breaking'}. ${c.every(flies) ? 'Fuel' : 'Bread'} for ${s >= 60 ? `${Math.floor(s / 60)} min ` : ''}${s % 60} s${least}${then ? `. ${capital(count(then))} more order${then === 1 ? '' : 's'} after this one` : ''}`);
    });
    // A company with old gear counts apart from one with new.
    for (const name of new Set([...companies].sort((a, b) => UNIT_KINDS.indexOf(a.kind) - UNIT_KINDS.indexOf(b.kind) || a.gear - b.gear).map(c => kindName(c)))) {
      const first = companies.find(c => kindName(c) === name)!, these = (): Company[] => now().filter(c => kindName(c) === name);
      this.count(() => these().reduce((n, c) => n + c.men, 0), name, `${kindDoes(first)}${first.scouts ? '' : `\n${unitHint(first.kind, first.gear, game.world.config.maxAge)}`}\nClick to pick only these`, () => game.select(these().map(c => c.id)));
    }
    for (const a of ['charge', 'guard'] as const) this.act(game, a);
    // Aircraft have no ranks to form.
    if (!companies.every(flies)) SHAPES.forEach((s, i) => {
      const b = el('button', 'choice small', el('b', '', s.name)); b.dataset.shape = String(i); tip(b, () => s.about);
      b.addEventListener('click', () => { setShape(game, now(), i); b.blur(); }); this.strip.append(b);
      this.live.push(() => { const c = now(); setClass(b, 'on', c.length > 0 && c.every(x => shapeOf(x) === i)); });
    });
    this.act(game, 'halt', this.strip); this.act(game, 'dismiss', this.strip); this.act(game, 'drop', this.strip);
  }
}
