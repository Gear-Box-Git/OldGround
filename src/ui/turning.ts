/** The Turning: choose three buildings to bury, with the ground cut open to show where they will lie. */
import { roomPosition } from '../render/layers/cutaway.ts';
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { plotPosition } from '../sim/geometry.ts';
import { groundAt } from '../render/ground.ts';
import { giftLevel } from '../sim/town.ts';
import { turningNeeds } from '../sim/systems/towns.ts';
import { GIFT_KINDS, type GiftKind, type Town } from '../sim/types.ts';
import { stopTurning } from './actions.ts';
import { count, el, number, setClass, setText, tip } from './dom.ts';
import { BURIALS, turningParts } from './dock.ts';
import type { Game, Panel } from './panel.ts';
import { pinTo } from './pins.ts';

const ready = (t: Town, kind: GiftKind): number[] => t.plots.flatMap((p, i) => (p?.kind === kind && p.progress >= 1 ? [i] : []));

/** The burials after a click on this kind of building: one more of it, or none once all of it is chosen or the places are full. */
export function toggleBurial(t: Town, plots: readonly number[], kind: GiftKind): number[] {
  const have = ready(t, kind), free = have.find(i => !plots.includes(i));
  return free === undefined || plots.length >= BURIALS ? plots.filter(i => !have.includes(i)) : [...plots, free];
}

export class TurningPanel implements Panel {
  readonly root = el('div', 'turning hidden');
  private readonly title = el('h2');
  private readonly text = el('p');
  private readonly needs = el('p', 'needs');
  private readonly cards = el('div', 'cards');
  private readonly pins = el('div');
  private readonly go = el('button', 'act go');
  private readonly shown = new Map<string, HTMLElement>();
  private key = '';
  private live: (() => void)[] = [];

  constructor(game: Game) {
    const back = el('button', 'act back', 'Not yet');
    back.dataset.act = 'back';
    back.addEventListener('click', () => stopTurning(game));
    this.go.dataset.act = 'bury';
    this.go.addEventListener('click', () => {
      const b = game.burying; if (!b) return;
      const body = { type: 'turn' as const, townId: b.townId, bury: [...b.plots] }, why = game.why(body);
      if (why) { game.tell(why, { bad: true }); return; }
      game.send(body); stopTurning(game);
    });
    this.root.append(this.pins, el('div', 'turnfoot', el('div', 'card head', this.title, this.text, this.needs), el('div', 'turnrow', this.cards, this.go, back)));
  }

  update(game: Game): void {
    const b = game.burying, t = b && game.world.towns.find(t => t.id === b.townId);
    if (b && (!t || t.owner !== game.me || t.turning || t.age >= game.world.config.maxAge)) stopTurning(game);
    const on = game.burying !== null && !!t;
    setClass(this.root, 'hidden', !on);
    // The picture is the point here, so the small map and the rest step aside.
    if (this.root.parentElement) setClass(this.root.parentElement, 'burying', on);
    if (!on || !t || !b) { this.key = ''; return; }
    // A building may be lost while you choose.
    if (b.plots.some(i => !t.plots[i])) game.burying = { ...b, plots: b.plots.filter(i => t.plots[i]) };
    const key = `${t.id}|${t.age}|${GIFT_KINDS.map(k => ready(t, k).length).join()}`;
    if (key !== this.key) { this.key = key; this.rebuild(game, t); }
    const plots = game.burying!.plots, left = BURIALS - plots.length, need = turningNeeds(game.world, t), why = game.why({ type: 'turn', townId: t.id, bury: [...plots] });
    setText(this.title, `${t.name} turns to the ${AGES[need.to].name}`);
    setText(this.text, need.reason ? 'You can choose now, and turn when you have everything:' : left > 0 ? `Choose ${count(left)} more to ${t.wagons ? 'load onto the wagons' : 'bury'}. Each one leaves a gift that lasts for the rest of the match` : 'The Turning takes 40 seconds, and your gates stand open while it runs');
    setClass(this.needs, 'hidden', need.reason === null);
    if (need.reason) this.needs.replaceChildren(...turningParts(game, t).map(p => el('span', p.have >= p.need ? 'done' : '', `${p.name} ${number(Math.min(p.have, p.need))}/${p.need}`)));
    setText(this.go, left > 0 ? `Choose ${count(left)} more` : t.wagons ? 'Load all three' : 'Bury all three');
    setClass(this.go, 'off', why !== null);
    for (const f of this.live) f();
  }

  private rebuild(game: Game, t: Town): void {
    this.live = []; this.cards.replaceChildren();
    for (const kind of GIFT_KINDS) {
      const have = ready(t, kind); if (!have.length) continue;
      const g = GIFTS[kind], name = el('b'), gives = el('span'), b = el('button', 'choice', name, gives);
      b.dataset.bury = kind;
      b.addEventListener('click', () => { this.toggle(game, t, kind); b.blur(); });
      tip(b, () => `First burial: ${g.gives.toLowerCase()}. Each one after that: ${g.again.toLowerCase()}`);
      this.cards.append(b);
      this.live.push(() => {
        const n = have.filter(i => game.burying?.plots.includes(i)).length, level = giftLevel(t, kind);
        setText(name, `${t.wagons ? 'Load' : 'Bury'} the ${g.name.toLowerCase()}${n > 1 ? `, ${count(n)} of them` : ''}`);
        setText(gives, level > 0 || n > 1 ? g.again : g.gives); setClass(b, 'on', n > 0);
      });
    }
    if (!this.cards.children.length) this.cards.append(el('div', 'card', 'Nothing here can be buried yet. Build a granary, barracks, kiln, market, well or shrine first.'));
  }

  private toggle(game: Game, t: Town, kind: GiftKind): void {
    const now = game.burying; if (!now) return;
    const plots = toggleBurial(t, now.plots, kind);
    if (plots.length === BURIALS && plots.length === now.plots.length) game.tell('Three is all you can bury. Click one of them again to leave it out');
    game.burying = { ...now, plots };
  }

  frame(game: Game): void {
    const used = new Set<string>(), b = game.burying, t = b && game.world.towns.find(t => t.id === b.townId);
    if (b && t) {
      for (const kind of GIFT_KINDS) for (const i of ready(t, kind)) {
        const p = plotPosition(t, i), on = b.plots.includes(i);
        const e = pinTo(this.pins, this.shown, used, game, `plot${i}`, GIFTS[kind].name, p.x, groundAt(game.world.map, p.x, p.z) + 6, p.z, on ? 'dark' : '');
        if (e && !e.onclick) { e.classList.add('live'); e.onclick = () => this.toggle(game, t, kind); }
      }
      for (let s = 0; s < BURIALS; s++) {
        const p = roomPosition(t, t.layers.length, s), plot = t.plots[b.plots[s] ?? -1];
        pinTo(this.pins, this.shown, used, game, `slot${s}`, plot ? GIFTS[plot.kind as GiftKind].name : 'Empty', p.x, p.y + 1.2, p.z, `slot${plot ? ' lit' : ''}`);
      }
    }
    for (const [k, e] of this.shown) if (!used.has(k)) { e.remove(); this.shown.delete(k); }
  }
}
