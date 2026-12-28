/** Named groups of companies: a chip for each, so an army of forty stays easy to reach. */
import { UNIT_KINDS } from '../sim/types.ts';
import { kindName } from './actions.ts';
import { el, listed, setClass, setText, tip } from './dom.ts';
import { dist } from '../sim/core/dmath.ts';
import type { Game, Panel, Spot } from './panel.ts';

/** The middle of the most companies that stand together. The middle of them all may be empty land. */
export function thickest(all: readonly Spot[]): Spot {
  const near = all.map(a => all.filter(b => dist(a.x, a.z, b.x, b.z) < TOGETHER)).reduce((a, b) => (b.length > a.length ? b : a));
  return { x: near.reduce((n, s) => n + s.x, 0) / near.length, z: near.reduce((n, s) => n + s.z, 0) / near.length };
}
const TOGETHER = 70;

/** Picks a group. Picking the group you already have goes to it. */
export function pickGroup(game: Game, digit: number): void {
  const ids = game.groups.get(digit) ?? [], c = game.world.companies.filter(c => ids.includes(c.id) && c.owner === game.me);
  if (!c.length) return;
  if (game.selected.size === c.length && c.every(x => game.selected.has(x.id))) { const at = thickest(c); if (!game.burying) game.cutTown = null; game.renderer.look(at.x, at.z); }
  else game.select(c.map(x => x.id));
}

export class GroupPanel implements Panel {
  readonly root = el('div', 'groups');
  private readonly chips = new Map<number, { chip: HTMLElement; text: HTMLElement }>();

  update(game: Game): void {
    const { world, me, groups } = game;
    setClass(this.root, 'hidden', game.burying !== null);
    for (let d = 1; d <= 9; d++) {
      const ids = groups.get(d), c = ids ? world.companies.filter(c => c.owner === me && ids.includes(c.id)) : [];
      if (ids && !c.length) groups.delete(d);
      let had = this.chips.get(d);
      if (!c.length) { had?.chip.remove(); this.chips.delete(d); continue; }
      if (!had) {
        const text = el('span'), chip = el('button', 'chip', el('kbd', '', String(d)), text);
        chip.dataset.group = String(d); chip.addEventListener('click', () => { pickGroup(game, d); chip.blur(); });
        tip(chip, () => { const now = world.companies.filter(c => groups.get(d)?.includes(c.id)); return `Group ${d}: ${listed([...new Set([...now].sort((a, b) => UNIT_KINDS.indexOf(a.kind) - UNIT_KINDS.indexOf(b.kind)).map(c => kindName(c)))].map(name => `${now.filter(c => kindName(c) === name).length} ${name.toLowerCase()}`))}. Click again to go there`; });
        had = { chip, text }; this.chips.set(d, had);
        this.root.append(chip); [...this.root.children].sort((a, b) => Number((a as HTMLElement).dataset.group) - Number((b as HTMLElement).dataset.group)).forEach(e => this.root.append(e));
      }
      const fighting = c.some(x => x.state === 'fighting'), trouble = c.some(x => x.state === 'broken' || x.nerve < 35 || x.bread < 40);
      setText(had.text, `${c.length}${fighting ? ', fighting' : trouble ? ', in trouble' : ''}`);
      setClass(had.chip, 'bad', fighting || trouble); setClass(had.chip, 'on', c.every(x => game.selected.has(x.id)));
    }
  }
}
