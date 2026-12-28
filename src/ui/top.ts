/** Goods, the age, the clock and the soil column. */
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { MAX_LAYERS } from '../sim/geometry.ts';
import { homesIn, peopleOf } from '../sim/town.ts';
import { GOODS, type Good } from '../sim/types.ts';
import { LAYER_COLOURS } from '../render/palette.ts';
import { myCapital, shownTown } from './actions.ts';
import { capital, clock, count, el, listed, number, setClass, setText, tip } from './dom.ts';
import { keyOf } from './keys.ts';
import { toggleRivals } from './pacts.ts';
import type { Game, Panel } from './panel.ts';
import { threats } from './tunnels.ts';

const FOR: Record<Good, string> = { grain: 'Everyone eats it, and bread carts carry it to the army', timber: 'For buildings, roads and soldiers', clay: 'For buildings, lanes and every new age', metal: 'For riders, siege crews and the later ages' };
/** Ticks between two readings of the store, and how many are kept. */
const EVERY = 50, KEPT = 13;

export interface Pace { speed(): number; next(): void; /** Why the match stands still, or null. */ stopped(): string | null }

export class TopPanel implements Panel {
  readonly root = el('div');
  private readonly values: Record<string, HTMLElement> = {};
  private readonly age = el('div', 'card age');
  private readonly clock = el('button', 'card clock');
  private readonly soil = el('button', 'soil');
  private readonly past: { tick: number; goods: Record<Good, number> }[] = [];

  private readonly rivalsKey = el('kbd');
  private readonly pace: Pace;

  constructor(game: Game, pace: Pace) {
    this.pace = pace;
    const bar = el('div', 'card goods');
    for (const g of GOODS) bar.append(tip(el('span', '', el('em', '', capital(g)), this.values[g] = el('b')), () => {
      const n = this.trend(g);
      return `${FOR[g]}. ${n === null ? '' : `Over the last minute it ${Math.abs(n) < 1 ? 'stayed level' : `${n > 0 ? 'grew by' : 'fell by'} ${number(Math.abs(n))}`}`}`;
    }));
    bar.append(tip(el('span', '', el('em', '', 'People'), this.values.people = el('b')), () => 'Your people, soldiers too, and how many you have homes for. New people come while there is food and room'));
    for (let i = 0; i < MAX_LAYERS; i++) this.soil.append(el('i'));
    this.soil.dataset.act = 'cut';
    tip(this.soil, () => {
      const t = shownTown(game); if (!t) return '';
      const gifts = t.layers.flatMap(l => l.buried.filter(b => !b.broken).map(b => GIFTS[b.kind].name.toLowerCase()));
      return `${gifts.length ? `Under ${t.name}: ${listed(gifts)}` : `Nothing lies under ${t.name} yet`}${t.layers.some(l => l.buried.some(b => b.broken)) ? '. The ! marks a gift that is broken' : ''}. Click, or hold ${keyOf('cut')}, to cut the ground open`;
    });
    this.soil.addEventListener('click', () => { if (!game.burying) game.cutTown = game.cutTown === null ? shownTown(game)?.id ?? null : null; this.soil.blur(); });
    this.clock.addEventListener('click', () => { pace.next(); this.clock.blur(); });
    tip(this.clock, () => pace.stopped() ?? `How long the match has run. Click to change its speed, or press ${keyOf('slower')} and ${keyOf('faster')}. ${keyOf('pause')} stops it`);
    const rivals = tip(el('button', 'card', 'Rivals', this.rivalsKey), () => 'Who you are up against, what you can agree on with them, and how near anyone is to winning');
    rivals.dataset.act = 'rivals';
    rivals.addEventListener('click', () => { toggleRivals(); rivals.blur(); });
    this.root.append(this.soil, bar, this.age, el('div', 'corner', rivals, this.clock));
  }

  private trend(g: Good): number | null { const a = this.past[0], b = this.past.at(-1); return a && b && b.tick - a.tick >= 200 ? ((b.goods[g] - a.goods[g]) / (b.tick - a.tick)) * 600 : null; }

  update(game: Game): void {
    setText(this.rivalsKey, keyOf('rivals'));
    const { world, me } = game, goods = world.players[me].goods, mine = world.towns.filter(t => t.owner === me && !t.free);
    if (world.tick - (this.past.at(-1)?.tick ?? -EVERY) >= EVERY) { this.past.push({ tick: world.tick, goods: { ...goods } }); if (this.past.length > KEPT) this.past.shift(); }
    for (const g of GOODS) setText(this.values[g], number(goods[g]));
    setClass(this.values.grain, 'low', goods.grain < 20);
    const people = mine.reduce((n, t) => n + peopleOf(world, t), 0), homes = mine.reduce((n, t) => n + homesIn(t), 0);
    setText(this.values.people, `${people} / ${homes}`); setClass(this.values.people, 'low', people >= homes);
    const home = myCapital(game);
    setText(this.age, game.burying || home?.turning ? 'The Turning' : AGES[home?.age ?? 0].name);
    const speed = this.pace.speed();
    setText(this.clock, this.pace.stopped() ? 'Waiting' : `${clock(world.tick)}${speed !== 1 ? `, ${speed < 1 ? 'slow' : 'fast'}` : ''}`);
    const t = shownTown(game), cells = this.soil.children, dug = threats(game).filter(tn => tn.townId === t?.id);
    this.soil.setAttribute('aria-label', `${count(t?.layers.length ?? 0)} buried layer${t?.layers.length === 1 ? '' : 's'}`);
    for (let i = 0; i < cells.length; i++) {
      const layer = t?.layers[i], c = cells[i] as HTMLElement, colour = layer ? '#' + LAYER_COLOURS[layer.age].toString(16).padStart(6, '0') : '';
      if (c.dataset.colour !== colour) { c.dataset.colour = colour; c.style.background = colour; }
      setText(c, layer?.buried.some(b => b.broken) || dug.some(tn => tn.layer === i) ? '!' : '');
    }
  }
}
