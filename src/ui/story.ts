/** Remembers how the match went, and tells it at the end. */
import { LAYER_COLOURS, TEAMS } from '../render/palette.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { IDEAS } from '../sim/data/ideas.ts';
import { dist } from '../sim/core/dmath.ts';
import { peopleOf } from '../sim/town.ts';
import type { SimEvent, World } from '../sim/index.ts';
import { keysOf } from '../sim/systems/victory.ts';
import type { Clock, Company, Town } from '../sim/types.ts';
import { landmarkName } from './landmarks.ts';
import { pactName, sideName } from './pacts.ts';
import { button, capital, clock, count, el, listed, number } from './dom.ts';

export interface Line { tick: number; text: string; /** Whose doing it was, for the colour. */ who: number | null; weight: number }
interface Fight { from: number; to: number; x: number; z: number; near: string; lost: number[] }
export interface Tale {
  version: 1;
  lines: Line[];
  fight: Fight | null;
  totals: { people: number; towns: number; companies: number; broken: number; carts: number }[];
}

/** A fight is over when nothing has broken for this many ticks. */
const QUIET = 300;
/** The end card has room for about this many lines. */
const TOLD = 9;

export class Story {
  readonly tale: Tale;
  private readonly was = new Map<number, Pick<Company, 'homeId'>>();
  constructor(players: number, tale?: Tale) { this.tale = tale ?? { version: 1, lines: [], fight: null, totals: Array.from({ length: players }, () => ({ people: 0, towns: 0, companies: 0, broken: 0, carts: 0 })) }; }

  private add(w: World, text: string, who: number | null, weight: number): void { this.tale.lines.push({ tick: w.tick, text, who, weight }); }

  events(events: readonly SimEvent[], w: World): void {
    const { totals } = this.tale, town = (id: number): Town | undefined => w.towns.find(t => t.id === id), name = (p: number): string => w.players[p].name;
    for (const e of events) switch (e.type) {
      case 'town-founded': { const t = town(e.townId); if (t) this.add(w, `${t.name} was founded`, t.owner, w.towns.filter(o => o.owner === t.owner).length === 2 ? 5 : 2); break; }
      case 'turning-finished': { const t = town(e.townId), l = t?.layers.find(l => l.age === e.to - 1); if (t && l) this.add(w, `${t.name} rose to the ${AGES[e.to].name}, on top of ${listed(l.buried.slice(-BALANCE.turning.burials).map(b => `a ${GIFTS[b.kind].name.toLowerCase()}`))}`, t.owner, t.capital ? 7 : 3); break; }
      case 'ruin-settled': { const t = town(e.townId); if (t) this.add(w, `${name(t.owner)} settled the ruin of ${t.name}`, t.owner, 6); break; }
      case 'town-captured': { const t = town(e.townId); if (t) this.add(w, `${name(e.by)} took ${t.name}${t.name === name(e.from) ? '' : ` from ${name(e.from)}`}`, e.by, 9); break; }
      case 'cart-lost': totals[e.owner].carts++; if (totals[e.owner].carts === 1) this.add(w, `${name(e.by)} burned the first cart of ${name(e.owner)}`, e.by, 4); break;
      case 'mustered': { const c = w.companies.find(c => c.id === e.companyId); if (c && ++totals[c.owner].companies === 1) this.add(w, `${name(c.owner)} called up the ${c.name}`, c.owner, 3); break; }
      case 'broke': case 'destroyed': {
        // A company that broke and is then cut down counts once.
        if (e.type === 'destroyed' && this.was.has(e.companyId)) break;
        this.was.set(e.companyId, { homeId: 0 });
        totals[e.owner].broken++;
        let f = this.tale.fight;
        if (!f) { const near = [...w.towns].sort((a, b) => dist(a.x, a.z, e.x, e.z) - dist(b.x, b.z, e.x, e.z))[0]; f = this.tale.fight = { from: w.tick, to: w.tick, x: e.x, z: e.z, near: near?.name ?? '', lost: w.players.map(() => 0) }; }
        f.to = w.tick; f.lost[e.owner]++;
        break;
      }
      case 'gift-lost': { const t = town(e.townId), b = t?.layers[e.layer]?.buried[e.slot]; if (t && b) this.add(w, `${name(e.by)} broke the ${GIFTS[b.kind].name.toLowerCase()} under ${t.name}`, e.by, 6); break; }
      case 'tunnel-lost': { const t = town(e.townId); if (t && e.by !== null) this.add(w, `${name(e.by)} met the miners of ${name(e.owner)} under ${t.name}`, e.by, 5); break; }
      case 'pact': {
        if (e.made) this.add(w, `${name(e.a)} and ${name(e.b)} agreed on ${pactName(e.kind)}`, e.by, e.kind === 'ally' ? 7 : 4);
        else if (e.by !== null) this.add(w, e.early ? `${name(e.by)} broke their word to ${name(e.a === e.by ? e.b : e.a)}` : `${name(e.by)} ended the peace with ${name(e.a === e.by ? e.b : e.a)}`, e.by, e.early ? 8 : 4);
        break;
      }
      case 'victory-clock': {
        const c = w.clocks.find(c => c.how === e.how && c.team === e.team), who = w.players.find(p => p.team === e.team)?.id ?? null;
        // A clock that stops because the match is over is told by the ending itself.
        if (e.running || !w.outcome) this.add(w, e.running ? begun(w, e, c) : `${sideName(w, e.team)} ${STOPPED[e.how]}`, who, e.running ? 8 : 9);
        break;
      }
      case 'idea-chosen': this.add(w, `${name(e.player)} learned ${IDEAS[e.idea].name} from what lay buried`, e.player, 1); break;
      case 'landmark-finished': { const l = w.landmarks.find(l => l.id === e.landmarkId); if (l) this.add(w, `${name(l.owner)} finished ${landmarkName(l.kind)}`, l.owner, 5); break; }
      case 'landmark-lost': if (e.by === null) this.add(w, `${name(e.owner)} lost ${landmarkName(e.kind)}`, e.owner, 6); else if (e.by !== e.owner) this.add(w, `${name(e.owner)} came too late with ${landmarkName(e.kind)}`, e.owner, 4); break;
      case 'player-out': this.add(w, `${name(e.player)} had no town left`, e.player, 10); break;
      case 'match-over': this.closeFight(w); break;
    }
    if (this.tale.fight && w.tick - this.tale.fight.to > QUIET) this.closeFight(w);
    if (w.tick % 50 === 0) for (const p of w.players) {
      const mine = w.towns.filter(t => t.owner === p.id), t = totals[p.id];
      t.people = Math.max(t.people, mine.reduce((n, o) => n + peopleOf(w, o), 0)); t.towns = Math.max(t.towns, mine.length);
    }
  }

  private closeFight(w: World): void {
    const f = this.tale.fight; this.tale.fight = null;
    const all = f?.lost.reduce((a, b) => a + b, 0) ?? 0;
    if (!f || all < 2) return;
    // Whoever lost fewer had the better of it.
    const sides = f.lost.map((n, i) => ({ n, i })).filter(s => s.n > 0 || w.players.length === 2).sort((a, b) => a.n - b.n), best = sides[0], worst = sides.at(-1)!;
    const text = best.n === worst.n ? `${capital(count(all))} companies broke near ${f.near}, and nobody won` : `${w.players[best.i].name} won a fight near ${f.near}, ${count(worst.n)} companies to ${count(best.n)}`;
    this.tale.lines.push({ tick: f.from, text, who: best.n === worst.n ? null : best.i, weight: Math.min(8, 2 + all) });
  }

  /** The lines that matter most, in the order they happened. */
  told(most = TOLD, me = -1): Line[] {
    // Your own ages are the spine of the story, so none of them is left out.
    const weight = (l: Line): number => (l.who === me && l.weight === 7 ? 9 : l.weight);
    return this.tale.lines.map((l, i) => ({ l, i })).sort((a, b) => weight(b.l) - weight(a.l) || a.i - b.i).slice(0, most).sort((a, b) => a.l.tick - b.l.tick || a.i - b.i).map(x => x.l);
  }
}

const begun = (w: World, e: { how: Clock['how']; team: number }, c: Clock | undefined): string => {
  const who = sideName(w, e.team), town = c && keysOf(w, c)[0]?.name;
  return e.how === 'conquest' ? `${who} held every rival capital` : e.how === 'deep-roots' ? `${who} had all eighteen gifts whole${town ? ` under ${town}` : ''}` : `${who} held the land it takes for the Long view`;
};
const STOPPED: Record<Clock['how'], string> = { conquest: 'lost hold of a rival capital', 'deep-roots': 'lost what Deep roots stood on', 'long-view': 'lost sight of too much of the land' };

/** How the match ended: the title and a sentence, for whoever won and for everyone else. */
export function ending(w: World, me: number): { title: string; text: string } {
  const o = w.outcome, at = clock(w.tick);
  if (!o) return { title: 'Your towns are ruins now', text: 'You have no town left, and someone else will build on top of yours. This is how it went.' };
  if (o.team === null) return { title: 'Nobody is left', text: `The land is empty after ${at}. This is how it went.` };
  const won = o.team === w.players[me].team, who = sideName(w, o.team), standing = w.towns.some(t => t.owner === me);
  if (o.how === 'deep-roots') return won ? { title: 'Your roots hold', text: `Eighteen gifts lay whole under your capital, and nobody could break one. You won after ${at}. This is how it went.` }
    : { title: 'Their roots went deeper', text: `${who} kept all eighteen gifts whole to the end, and won after ${at}. This is how it went.` };
  if (o.how === 'long-view') return won ? { title: 'The land lies open to you', text: `You held enough of the land for long enough, and won after ${at}. This is how it went.` }
    : { title: 'They saw further', text: `${who} held enough of the land for long enough, and won after ${at}. This is how it went.` };
  return won ? { title: 'The land is yours', text: `You hold every rival capital after ${at}. This is how it went.` }
    : { title: standing ? 'The land is theirs' : 'Your towns are ruins now', text: `The land belongs to ${who} after ${at}. This is how it went.` };
}

const hex = (h: number): string => '#' + h.toString(16).padStart(6, '0');

/** A town as a column of what lies under it. */
function column(t: Town, w: World): HTMLElement {
  const soil = el('div', 'soilcol', ...t.layers.map(l => { const e = el('i', '', l.buried.map(b => GIFTS[b.kind].name).join(', ')); e.style.background = hex(LAYER_COLOURS[l.age]); return e; }), el('b', '', t.name));
  soil.style.borderTopColor = hex(TEAMS[t.owner].cloth);
  soil.title = `${t.name}, ${w.players[t.owner].name}`;
  return soil;
}

export function endBox(w: World, me: number, story: Story, buttons: { /** Null when there is no such match to start again. */ again: (() => void) | null; look(): void; leave(): void; /** What leaving is called. */ leaving?: string; /** A match to try next. */ next?: HTMLElement | null }): HTMLElement {
  const over = w.outcome !== null, { title, text } = ending(w, me);
  const tallest = [...w.towns].sort((a, b) => b.layers.length - a.layers.length || Number(b.owner === me) - Number(a.owner === me)).filter(t => t.layers.length).slice(0, 4);
  const lines = el('ol', 'tale', ...story.told(TOLD, me).map(l => { const li = el('li', '', el('em', '', clock(l.tick)), l.text); if (l.who !== null) li.style.borderColor = hex(TEAMS[l.who].cloth); return li; }));
  const rows: [string, (t: Tale['totals'][number]) => number][] = [['Most people', t => t.people], ['Most towns', t => t.towns], ['Companies called up', t => t.companies], ['Own companies broken', t => t.broken], ['Carts lost', t => t.carts]];
  const table = el('table', `totals${w.players.filter(p => !p.role).length > 4 ? ' many' : ''}`, el('tr', '', el('th'), ...w.players.filter(p => !p.role).map(p => { const th = el('th', '', p.name); th.style.borderBottom = `4px solid ${hex(TEAMS[p.id].cloth)}`; return th; })),
    ...rows.map(([label, of]) => el('tr', '', el('td', '', label), ...story.tale.totals.filter((_, i) => !w.players[i].role).map(t => el('td', '', number(of(t)))))));
  const box = el('div', 'full end', el('div', 'card', el('h2', '', title), el('p', '', text),
    el('div', 'endgrid', lines, el('div', '', tallest.length ? el('div', 'columns', ...tallest.map(t => column(t, w))) : null, table)),
    buttons.next,
    el('div', 'row', buttons.again && button(over ? 'The same again' : 'Try again', () => { box.remove(); buttons.again!(); }, buttons.next ? 'quiet' : ''), button(over ? 'Look at the land' : 'Watch the others', () => { box.remove(); buttons.look(); }, 'quiet'), button(buttons.leaving ?? 'Title', () => { box.remove(); buttons.leave(); }, 'quiet'))));
  return box;
}
