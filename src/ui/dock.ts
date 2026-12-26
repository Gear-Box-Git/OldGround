/** The bottom of the screen: what is selected and what it can do. */
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BUILDINGS, GIFTS } from '../sim/data/buildings.ts';
import { UNITS } from '../sim/data/units.ts';
import { roadCapacity, roadLoad } from '../sim/systems/roads.ts';
import { turningNeeds } from '../sim/systems/towns.ts';
import { giftCount, homesIn, peopleOf } from '../sim/town.ts';
import { GIFT_KINDS, GOODS, UNIT_KINDS, type BuildingKind, type Company, type GiftKind, type Goods, type Priority, type Town } from '../sim/types.ts';
import { button, el, number, setClass, setText } from './dom.ts';
import type { Game, Panel } from './panel.ts';
import type { CommandBody } from '../sim/index.ts';

const price = (c: Partial<Goods>): string => GOODS.filter(g => c[g]).map(g => `${c[g]} ${g}`).join(', ');

const isGift = (kind: string): boolean => (GIFT_KINDS as readonly string[]).includes(kind);

export class DockPanel implements Panel {
  readonly root = el('div', 'foot');
  private readonly title = el('h2');
  private readonly text = el('p');
  private readonly fill = el('i');
  private readonly bar = el('div', 'bar', this.fill);
  private readonly dock = el('div', 'dock', el('div', 'card about', this.title, this.text, this.bar));
  private readonly choices = el('div', 'choices');
  private menu: 'none' | 'build' | 'muster' | 'turn' = 'none';
  private bury: number[] = [];
  private key = '';
  private live: (() => void)[] = [];

  constructor() { this.root.append(this.choices, this.dock); }

  update(game: Game): void {
    const { world, me, selected } = game;
    const companies = world.companies.filter(c => selected.has(c.id) && c.owner === me);
    const town = world.towns.find(t => selected.has(t.id)), mine = town?.owner === me && town.captor === null;
    if (!mine || town.turning) { this.menu = 'none'; this.bury = []; }
    this.bury = this.bury.filter(p => town?.plots[p]);
    const key = [companies.map(c => c.kind + c.id).join(), town?.id, mine, this.menu, this.bury.join(), town?.plots.map(p => (p ? p.kind + (p.progress >= 1) : '')).join(), !!town?.turning, town?.priority, world.roads.filter(r => r.a === town?.id).length, game.placing].join('|');
    if (key !== this.key) { this.key = key; this.rebuild(game, companies, town, mine); }
    for (const f of this.live) f();
  }

  private rebuild(game: Game, companies: Company[], town: Town | undefined, mine: boolean): void {
    this.live = [];
    this.choices.replaceChildren();
    while (this.dock.children.length > 1) this.dock.lastChild!.remove();
    this.dock.classList.remove('hidden');
    setClass(this.bar, 'hidden', true);
    if (game.placing) { this.live.push(() => this.say('Choose a site', `${game.siteProblem ?? 'This is a good place. Click to found the town'}. Right-click to stop`)); return; }
    if (companies.length) this.army(game, companies);
    else if (town && mine) this.town(game, town);
    else if (town) this.say(town.name, `${AGES[town.age].name}. ${town.layers.length} buried layers, ${giftCount(town)} gifts. The oldest town is always the best prize`);
    else this.nation(game);
  }

  private say(title: string, text: string): void { setText(this.title, title); setText(this.text, text); }
  private count(n: () => number, label: string): void { const b = el('b'); this.dock.append(el('div', 'card count', b, label)); this.live.push(() => setText(b, number(n()))); }
  private act(label: string, click: () => void): HTMLButtonElement { const b = button(label, () => { click(); b.blur(); }); this.dock.append(b); return b; }

  /** A card that gives an order, greyed out with the reason when it cannot. */
  private choice(game: Game, name: string, about: string, body: CommandBody, after?: () => void): void {
    const small = el('span'), b = el('button', 'choice', el('b', '', name), small);
    b.addEventListener('click', () => { game.send(body); after?.(); b.blur(); });
    this.choices.append(b);
    this.live.push(() => { const why = game.why(body); b.disabled = why !== null; setText(small, why ?? about); });
  }

  private nation(game: Game): void {
    const { world, me } = game, towns = () => world.towns.filter(t => t.owner === me), capital = towns().find(t => t.capital);
    if (!capital) { this.dock.classList.add('hidden'); return; }
    this.live.push(() => {
      const need = turningNeeds(world, capital);
      this.say(capital.name, `${capital.layers.length} buried layers, ${giftCount(capital)} gifts. ${capital.age < world.config.maxAge ? `Next: ${AGES[need.to].name}` : 'The last age'}`);
    });
    this.count(() => towns().reduce((n, t) => n + t.people, 0), 'Workers');
    this.count(() => towns().length, 'Towns');
    this.count(() => world.carts.filter(c => c.owner === me).length, 'Carts');
    this.count(() => world.companies.filter(c => c.owner === me).length, 'Companies');
  }

  private town(game: Game, t: Town): void {
    const { world } = game, road = world.roads.find(r => r.a === t.id);
    setClass(this.bar, 'hidden', false);
    this.live.push(() => {
      const need = turningNeeds(world, t), next = AGES[need.to];
      if (t.turning) { this.say(`${t.name} turns to the ${AGES[t.turning.to].name}`, `The gates stand open for ${Math.ceil(t.turning.ticksLeft / 10)} seconds`); this.fill.style.width = `${100 - t.turning.ticksLeft / 4}%`; return; }
      const live = world.roads.find(r => r.a === t.id);
      if (!t.capital) {
        const wait = GOODS.reduce((n, g) => n + t.waiting[g], 0), load = live ? roadLoad(world, live) : 1;
        this.say(`${t.name}, ${AGES[t.age].name}`, live ? `${peopleOf(world, t)} of ${homesIn(t)} people. ${number(wait)} goods waiting. The road carries ${number(roadCapacity(live))} a minute${load >= 0.95 ? ' and is full' : ''}` : 'No road to the capital, so nothing arrives');
        this.fill.style.width = `${load * 100}%`; return;
      }
      if (t.age >= world.config.maxAge) { this.say(`${t.name}, ${AGES[t.age].name}`, `${peopleOf(world, t)} of ${homesIn(t)} people. ${giftCount(t)} gifts below. Take every rival capital to win`); this.fill.style.width = '100%'; return; }
      if (this.menu !== 'turn' || this.bury.length === 0) this.say(next.name, need.reason ? `Needs ${price(next.cost)}, ${next.people} people at home and three buildings to bury. ${need.reason}` : 'Everything is ready. Choose Turn');
      const g = world.players[t.owner].goods, part = GOODS.filter(k => next.cost[k]).map(k => Math.min(1, g[k] / next.cost[k]!));
      part.push(Math.min(1, t.people / next.people), Math.min(1, t.plots.filter(p => p && p.progress >= 1 && isGift(p.kind)).length / 3));
      this.fill.style.width = `${(part.reduce((a, b) => a + b, 0) / part.length) * 100}%`;
    });
    if (t.turning) return;
    const open = (m: DockPanel['menu']) => () => { this.menu = this.menu === m ? 'none' : m; this.bury = []; };
    const build = this.act('Build', open('build'));
    this.act('Call up', open('muster'));
    if (t.age < world.config.maxAge) { const b = this.act('Turn', open('turn')); this.live.push(() => { b.title = turningNeeds(world, t).reason ?? ''; }); }
    if (road) { const b = this.act('Add a lane', () => game.send({ type: 'add-lane', roadId: road.id })); this.live.push(() => { const why = game.why({ type: 'add-lane', roadId: road.id }); b.disabled = why !== null; b.title = why ?? ''; }); }
    if (t.capital) { const b = this.act('Found a town', () => { game.placing = 'town'; game.renderer.zoomTo(300); }), c = BALANCE.town.found; b.title = `Costs ${price(c)} and ${BALANCE.town.settlers} people`; this.live.push(() => { b.disabled = GOODS.some(g => world.players[t.owner].goods[g] < ((c as Partial<Goods>)[g] ?? 0)) || t.people < BALANCE.town.settlers + 6; }); }
    if (!t.capital && !road) { const home = world.towns.find(o => o.owner === t.owner && o.capital); if (home) { const body: CommandBody = { type: 'build-road', fromId: t.id, toId: home.id }, b = this.act('Build a road', () => game.send(body)); this.live.push(() => { const why = game.why(body); b.disabled = why !== null; b.title = why ?? ''; }); } }
    build.title = `${t.plots.filter(p => p === null).length} of 12 plots free`;

    if (this.menu === 'none') for (const [p, name] of [['food', 'Food first'], ['building', 'Building first'], ['war', 'War first']] as [Priority, string][]) {
      const b = el('button', `choice${t.priority === p ? ' on' : ''}`, el('b', '', name)); b.addEventListener('click', () => { game.send({ type: 'set-priority', townId: t.id, priority: p }); b.blur(); }); this.choices.append(b);
    }
    if (this.menu === 'build') {
      const plot = t.plots.indexOf(null);
      for (const [kind, b] of Object.entries(BUILDINGS) as [BuildingKind, (typeof BUILDINGS)[BuildingKind]][]) {
        // Docks and airfields arrive with ships and aircraft.
        if (kind === 'dock' || kind === 'airfield' || b.age > t.age + 1) continue;
        const gift = isGift(kind) ? ` Buried: ${GIFTS[kind as GiftKind].gives.toLowerCase()}` : '';
        this.choice(game, `${b.name} (${price(b.cost)})`, `${b.does}.${gift}`, { type: 'build', townId: t.id, plot: plot < 0 ? 0 : plot, kind });
      }
    }
    if (this.menu === 'muster') for (const kind of UNIT_KINDS) {
      if (kind === 'miners' || UNITS[kind].age > world.config.maxAge) continue;
      const u = UNITS[kind]; this.choice(game, `${u.name} (${price(u.cost)})`, `${u.men} people. ${u.does}`, { type: 'muster', townId: t.id, kind, standing: false });
    }
    if (this.menu === 'turn') {
      t.plots.forEach((p, i) => {
        if (!p || p.progress < 1 || !isGift(p.kind)) return;
        const on = this.bury.includes(i), g = GIFTS[p.kind as GiftKind];
        const b = el('button', `choice${on ? ' on' : ''}`, el('b', '', `Bury the ${g.name.toLowerCase()}`), g.gives);
        b.addEventListener('click', () => { this.bury = on ? this.bury.filter(x => x !== i) : [...this.bury, i].slice(-3); b.blur(); });
        this.choices.append(b);
      });
      const body: CommandBody = { type: 'turn', townId: t.id, bury: this.bury }, go = button(this.bury.length === 3 ? 'Bury all three' : `Choose ${3 - this.bury.length} to bury`, () => { game.send(body); this.menu = 'none'; });
      this.choices.append(go);
      this.live.push(() => { const why = game.why(body); go.disabled = why !== null; go.title = why ?? ''; if (why && this.bury.length !== 0) setText(this.text, why); });
    }
  }

  private army(game: Game, companies: Company[]): void {
    const ids = companies.map(c => c.id), now = () => game.world.companies.filter(c => ids.includes(c.id));
    this.live.push(() => {
      const c = now(), nerve = Math.min(...c.map(x => x.nerve)), bread = Math.min(...c.map(x => x.bread));
      const s = Math.floor(bread);
      this.say(c.length === 1 ? c[0].name : `${c.length} companies selected`, `Nerve is ${nerve > 70 ? 'high' : nerve > 35 ? 'shaken' : 'breaking'}. Bread for ${s >= 60 ? `${Math.floor(s / 60)} min ` : ''}${s % 60} s${c.length > 1 ? ' at least' : ''}`);
    });
    for (const k of UNIT_KINDS) if (companies.some(c => c.kind === k)) this.count(() => now().filter(c => c.kind === k).reduce((n, c) => n + c.men, 0), UNITS[k].name);
    this.act('Charge', () => game.send({ type: 'charge', companyIds: ids }));
    this.act('Halt', () => game.send({ type: 'halt', companyIds: ids }));
    this.act('Send home', () => game.send({ type: 'send-home', companyIds: ids }));
  }
}
