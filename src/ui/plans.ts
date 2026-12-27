/** The list of planned work, under the goods that will pay for it. */
import { BUILDINGS } from '../sim/data/buildings.ts';
import { LANDMARKS } from '../sim/data/landmarks.ts';
import { unitAt } from '../sim/data/units.ts';
import { findRoad, findTown } from '../sim/geometry.ts';
import { outlook, workCost } from '../sim/systems/plans.ts';
import { findRuin } from '../sim/systems/ruins.ts';
import type { Work, World } from '../sim/types.ts';
import { price } from './actions.ts';
import { button, el, setClass, setText, tip } from './dom.ts';
import type { Game, Panel, Spot } from './panel.ts';
import { middle } from './pins.ts';
import { scale } from './scale.ts';

/** Rows shown while the list is folded, fewer in a low window. The rest are counted. */
const rowsFor = (height: number): number => Math.max(1, Math.min(5, Math.floor((height - 520) / 45)));

/** "Kiln", "Spears", "New town". */
export function workName(world: World, w: Work): string {
  switch (w.type) {
    case 'build': return BUILDINGS[w.kind].name;
    case 'muster': return unitAt(w.kind, findTown(world, w.townId)?.age ?? 0).name;
    case 'add-lane': return 'New lane';
    case 'lay-rails': return 'Railway';
    case 'build-road': return 'New road';
    case 'found-town': return 'New town';
    case 'settle-ruin': return `Settle ${findRuin(world, w.ruinId)?.name ?? 'an old mound'}`;
    case 'build-lookout': return 'Lookout';
    case 'build-landmark': return LANDMARKS[w.kind].name;
  }
}
/** The town it is for, and where to look for it. */
function whereIs(world: World, w: Work): { town: string; at: Spot | null } {
  if (w.type === 'found-town' || w.type === 'build-lookout' || w.type === 'build-landmark') return { town: '', at: { x: w.x, z: w.z } };
  if (w.type === 'settle-ruin') return { town: '', at: findRuin(world, w.ruinId) ?? null };
  const onRoad = w.type === 'add-lane' || w.type === 'lay-rails', road = onRoad ? findRoad(world, w.roadId) : undefined, t = findTown(world, onRoad ? road?.a ?? -1 : w.type === 'build-road' ? w.fromId : w.townId);
  return { town: t?.name ?? '', at: road ? middle(road.line) : t ?? null };
}

export class PlanPanel implements Panel {
  readonly root = el('div', 'plans card hidden');
  private readonly rows = el('div', 'rows');
  private open = false;
  private readonly more = button('', () => { this.open = !this.open; this.more.blur(); }, 'more');
  private key = '';
  private live: ((why: string | null) => void)[] = [];

  constructor() { this.root.append(tip(el('h3', '', 'Planned work'), () => 'Each starts by itself when the goods and people are there, and is paid for then. The first in the list gets the goods first'), this.rows, this.more); }

  update(game: Game): void {
    const { world, me } = game, list = world.players[me].plans;
    setClass(this.root, 'hidden', !list.length || game.burying !== null);
    const rows = rowsFor(innerHeight / scale()), shown = this.open ? list.length : rows, key = `${shown}|${list.map(p => p.id).join()}`;
    if (key !== this.key) { this.key = key; this.rebuild(game, shown); }
    setClass(this.more, 'hidden', list.length <= rows);
    setText(this.more, this.open ? 'Show fewer' : `Show ${list.length - rows} more`);
    if (!list.length) return;
    outlook(world, me, game.ctx).forEach((o, i) => this.live[i]?.(o.why));
  }

  private rebuild(game: Game, shown: number): void {
    const { world, me } = game, list = world.players[me].plans;
    this.live = [];
    this.rows.replaceChildren(...list.slice(0, shown).map((p, i) => {
      const { town, at } = whereIs(world, p.work), why = el('span'), name = el('button', 'what', el('b', '', `${workName(world, p.work)}${town ? `, ${town}` : ''}`), why);
      name.addEventListener('click', () => { if (at) game.renderer.look(at.x, at.z); name.blur(); });
      tip(name, () => `Costs ${price(workCost(world, p.work, me))} when it starts. Click to look there`);
      const up = i > 0 && tip(el('button', 'small', '↑'), () => 'Do this before all the others'), off = tip(el('button', 'small', '×'), () => 'Take it off the list. Nothing has been paid yet');
      off.setAttribute('aria-label', 'Take it off the list'); off.dataset.unplan = String(i); off.dataset.plan = String(p.id);
      off.addEventListener('click', () => { game.send({ type: 'unplan', planId: p.id }); off.blur(); });
      if (up) { up.setAttribute('aria-label', 'Do this before all the others'); up.dataset.first = String(i); up.dataset.plan = String(p.id); up.addEventListener('click', () => { game.send({ type: 'plan-first', planId: p.id }); up.blur(); }); }
      this.live.push(reason => setText(why, reason ?? 'Starts now'));
      return el('div', 'plan', name, up, off);
    }));
  }
}
