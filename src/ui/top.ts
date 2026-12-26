/** Goods, the age, the clock and the soil column. */
import { AGES } from '../sim/data/ages.ts';
import { MAX_LAYERS } from '../sim/geometry.ts';
import { homesIn, peopleOf } from '../sim/town.ts';
import { GOODS } from '../sim/types.ts';
import { LAYER_COLOURS } from '../render/palette.ts';
import { el, number, setClass, setText } from './dom.ts';
import type { Game, Panel } from './panel.ts';

export class TopPanel implements Panel {
  readonly root = el('div');
  private readonly values: Record<string, HTMLElement> = {};
  private readonly age = el('div', 'card age');
  private readonly clock = el('div', 'card clock');
  private readonly soil = el('button', 'soil');

  constructor(game: Game) {
    const bar = el('div', 'card goods');
    for (const k of [...GOODS, 'people']) bar.append(el('span', '', el('em', '', k[0].toUpperCase() + k.slice(1)), this.values[k] = el('b')));
    for (let i = 0; i < MAX_LAYERS; i++) this.soil.append(el('i'));
    this.soil.title = 'What lies under this town. Click, or hold Space, to cut the ground open';
    this.soil.addEventListener('click', () => { game.cutTown = game.cutTown === null ? shownTown(game)?.id ?? null : null; this.soil.blur(); });
    this.root.append(this.soil, bar, this.age, this.clock);
  }

  update(game: Game): void {
    const { world, me } = game, goods = world.players[me].goods, mine = world.towns.filter(t => t.owner === me);
    for (const g of GOODS) setText(this.values[g], number(goods[g]));
    setClass(this.values.grain, 'low', goods.grain < 20);
    setText(this.values.people, `${mine.reduce((n, t) => n + peopleOf(world, t), 0)} / ${mine.reduce((n, t) => n + homesIn(t), 0)}`);
    const capital = mine.find(t => t.capital);
    setText(this.age, capital?.turning ? 'The Turning' : AGES[capital?.age ?? 0].name);
    const s = Math.floor(world.tick / 10);
    setText(this.clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    const t = shownTown(game), cells = this.soil.children;
    for (let i = 0; i < cells.length; i++) {
      const layer = t?.layers[i], c = cells[i] as HTMLElement;
      c.style.background = layer ? '#' + LAYER_COLOURS[layer.age].toString(16).padStart(6, '0') : '';
      setText(c, layer?.buried.some(b => b.broken) ? '!' : '');
    }
  }
}

/** The selected town, or the capital. */
export const shownTown = (game: Game) => game.world.towns.find(t => game.selected.has(t.id)) ?? game.world.towns.find(t => t.owner === game.me && t.capital);
