/** Remembers how the match went, and tells it at the end. */
import { LAYER_COLOURS, TEAMS } from '../render/palette.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { IDEAS } from '../sim/data/ideas.ts';
import { dist } from '../sim/core/dmath.ts';
import { peopleOf } from '../sim/town.ts';
import { atPeace } from '../sim/geometry.ts';
import type { SimEvent, World } from '../sim/index.ts';
import { keysOf } from '../sim/systems/victory.ts';
import type { Clock, Company, Town, Victory } from '../sim/types.ts';
import { landmarkName } from './landmarks.ts';
import { pactName, sideName } from './pacts.ts';
import { button, capital, clock, count, el, listed, number } from './dom.ts';

export interface Line { tick: number; text: string; /** Whose doing it was, for the colour. */ who: number | null; weight: number; /** Whom it was done to. */ to?: number; /** The countdown that began here. */ clock?: string }
interface Fight { from: number; to: number; x: number; z: number; near: string; lost: number[]; /** Everyone who had soldiers there. */ there?: number[] }
export interface Tale {
  version: 1;
  lines: Line[];
  fight: Fight | null;
  totals: { people: number; towns: number; companies: number; broken: number; carts: number }[];
}

/** A fight is over when nothing has broken for this many ticks. */
const QUIET = 300;
/** The end card has room for about this many lines, and scrolls for the longer story of a match of seven ages. */
const TOLD = 9, TOLD_WHOLE = 13;
/** Lines that heavy tell how it ended, and are never left out. */
const ENDING = 20;
/** Soldiers this near to where a company breaks are in the same fight. */
const IN_FIGHT = 110;
/** A nation inside a sentence: "you", or its name. */
const them = (w: World, p: number): string => (w.players[p].name === 'You' ? 'you' : w.players[p].name);
const whose = (w: World, p: number): string => (w.players[p].name === 'You' ? 'your' : `${w.players[p].name}’s`);

export class Story {
  readonly tale: Tale;
  private readonly was = new Map<number, Pick<Company, 'homeId'>>();
  constructor(players: number, tale?: Tale) { this.tale = tale ?? { version: 1, lines: [], fight: null, totals: Array.from({ length: players }, () => ({ people: 0, towns: 0, companies: 0, broken: 0, carts: 0 })) }; }

  private add(w: World, text: string, who: number | null, weight: number, to?: number): void { this.tale.lines.push({ tick: w.tick, text, who, weight, ...(to !== undefined && { to }) }); }

  events(events: readonly SimEvent[], w: World): void {
    const { totals } = this.tale, town = (id: number): Town | undefined => w.towns.find(t => t.id === id), name = (p: number): string => w.players[p].name;
    for (const e of events) switch (e.type) {
      case 'town-founded': { const t = town(e.townId); if (t) this.add(w, `${name(t.owner)} founded ${t.name}`, t.owner, w.towns.filter(o => o.owner === t.owner).length === 2 ? 5 : 2); break; }
      case 'turning-finished': { const t = town(e.townId), l = t?.layers.find(l => l.age === e.to - 1); if (t && l) this.add(w, `${t.name} rose to the ${AGES[e.to].name}, on top of ${listed(l.buried.slice(-BALANCE.turning.burials).map(b => `a ${GIFTS[b.kind].name.toLowerCase()}`))}`, t.owner, t.capital ? 7 : 3); break; }
      case 'ruin-settled': { const t = town(e.townId); if (t) this.add(w, `${name(t.owner)} settled the ruin of ${t.name}`, t.owner, 6); break; }
      case 'town-captured': { const t = town(e.townId); if (t) this.add(w, `${name(e.by)} took ${t.name}${t.name === name(e.from) ? '' : ` from ${them(w, e.from)}`}`, e.by, 9, e.from); break; }
      case 'breach': { const t = town(e.townId), last = [...this.tale.lines].reverse().find(l => l.to === t?.owner && l.text.startsWith('The wall of')); if (t?.capital && (!last || w.tick - last.tick > 3000)) this.add(w, `The wall of ${t.name} was broken`, null, 5, t.owner); break; }
      case 'cart-lost': totals[e.owner].carts++; if (totals[e.owner].carts === 1) this.add(w, `${name(e.by)} burned ${whose(w, e.owner)} first cart`, e.by, 4, e.owner); break;
      case 'mustered': { const c = w.companies.find(c => c.id === e.companyId); if (c && ++totals[c.owner].companies === 1) this.add(w, `${name(c.owner)} called up the ${c.name}`, c.owner, 3); break; }
      case 'broke': case 'destroyed': {
        // A company that broke and is then cut down counts once.
        if (e.type === 'destroyed' && this.was.has(e.companyId)) break;
        this.was.set(e.companyId, { homeId: 0 });
        totals[e.owner].broken++;
        // What breaks at the other end of the land is another fight.
        if (this.tale.fight && dist(this.tale.fight.x, this.tale.fight.z, e.x, e.z) > IN_FIGHT * 2) this.closeFight(w);
        let f = this.tale.fight;
        if (!f) { const near = [...w.towns].sort((a, b) => dist(a.x, a.z, e.x, e.z) - dist(b.x, b.z, e.x, e.z))[0]; f = this.tale.fight = { from: w.tick, to: w.tick, x: e.x, z: e.z, near: near?.name ?? '', lost: w.players.map(() => 0), there: [] }; }
        f.to = w.tick; f.lost[e.owner]++;
        if (f.there) for (const c of w.companies) if (!c.scouts && c.state !== 'mustering' && c.owner !== e.owner && !f.there.includes(c.owner) && !atPeace(w, c.owner, e.owner) && dist(c.x, c.z, e.x, e.z) < IN_FIGHT) f.there.push(c.owner);
        break;
      }
      case 'gift-lost': { const t = town(e.townId), b = t?.layers[e.layer]?.buried[e.slot]; if (t && b) this.add(w, `${name(e.by)} broke the ${GIFTS[b.kind].name.toLowerCase()} under ${t.name}`, e.by, 6, t.owner); break; }
      case 'tunnel-lost': { const t = town(e.townId); if (t && e.by !== null) this.add(w, `${name(e.by)} met ${whose(w, e.owner)} miners under ${t.name}`, e.by, 5, e.owner); break; }
      case 'pact': {
        if (e.made) this.add(w, `${name(e.a)} and ${them(w, e.b)} agreed on ${pactName(e.kind)}`, e.by, e.kind === 'ally' ? 7 : 4);
        else if (e.by !== null) this.add(w, e.early ? `${name(e.by)} broke ${name(e.by) === 'You' ? 'your' : 'their'} word to ${them(w, e.a === e.by ? e.b : e.a)}` : `${name(e.by)} ended the peace with ${them(w, e.a === e.by ? e.b : e.a)}`, e.by, e.early ? 8 : 4);
        break;
      }
      case 'victory-clock': {
        const c = w.clocks.find(c => c.how === e.how && c.team === e.team), who = w.players.find(p => p.team === e.team)?.id ?? null;
        // A clock that stops because the match is over is told by the ending itself.
        if (e.running || !w.outcome) this.add(w, e.running ? begun(w, e, c) : `${sideName(w, e.team)} ${STOPPED[e.how]}`, who, e.running ? 8 : 9);
        if (e.running) this.tale.lines.at(-1)!.clock = `${e.how} ${e.team}`;
        break;
      }
      case 'idea-chosen': this.add(w, `${name(e.player)} learned ${IDEAS[e.idea].name} from what lay buried`, e.player, 1); break;
      case 'landmark-finished': { const l = w.landmarks.find(l => l.id === e.landmarkId); if (l) this.add(w, `${name(l.owner)} finished ${landmarkName(l.kind)}`, l.owner, 5); break; }
      case 'landmark-lost': if (e.by === null) this.add(w, `${name(e.owner)} lost ${landmarkName(e.kind)}`, e.owner, 6); else if (e.by !== e.owner) this.add(w, `${name(e.owner)} came too late with ${landmarkName(e.kind)}`, e.owner, 4); break;
      case 'player-out': this.add(w, w.towns.some(t => t.owner === e.player) ? `${name(e.player)} had no town left that took orders` : `${name(e.player)} had no town left`, e.player, 10); break;
      case 'match-over': this.closeFight(w); this.close(w); break;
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
    // Whoever lost fewer had the better of it. Those who lost nobody were there too.
    // Friends fight as one side. It goes by the player, or else by the one of them who gave most.
    const there = f.lost.map((n, i) => ({ n, i })).filter(s => s.n > 0 || w.players.length === 2 || f.there?.includes(s.i)), team = (i: number): number => w.players[i].team;
    const sides = [...new Set(there.map(s => team(s.i)))].map(t => { const of = there.filter(s => team(s.i) === t).sort((a, b) => Number(w.players[b.i].name === 'You') - Number(w.players[a.i].name === 'You') || b.n - a.n); return { n: of.reduce((n, s) => n + s.n, 0), i: of[0].i }; }).sort((a, b) => a.n - b.n), best = sides[0], worst = sides.at(-1)!, even = best.n === worst.n;
    const text = sides.length < 2 ? `${capital(count(all))} of ${whose(w, best.i)} companies broke near ${f.near}` : even ? `${capital(count(all))} companies broke near ${f.near}, as many on one side as on the other` : `${w.players[best.i].name} won a fight near ${f.near}. ${capital(count(worst.n))} of ${whose(w, worst.i)} companies broke, and ${best.n ? count(best.n) : 'none'} of ${w.players[best.i].name === 'You' ? 'yours' : whose(w, best.i)}`;
    this.tale.lines.push({ tick: f.from, text, who: even ? null : best.i, weight: Math.min(8, 2 + all), ...(!even && { to: worst.i }) });
  }

  /** How it ended is part of the story: the countdown that was not stopped, and what it was won by. */
  private close(w: World): void {
    const o = w.outcome;
    if (!o || o.team === null) return;
    const who = w.players.find(p => p.team === o.team)?.id ?? null;
    for (const l of [...this.tale.lines].reverse()) if (l.clock === `${o.how} ${o.team}`) { l.weight = ENDING; break; }
    this.add(w, `${sideName(w, o.team)} won: ${WON[o.how]}`, who, ENDING);
  }

  /** The lines that matter most, in the order they happened. Of lines that weigh much the same it takes those that lie apart, so that no part of the match goes untold. */
  told(most = TOLD, me = -1): Line[] {
    const all = this.tale.lines, long = Math.max(1, (all.at(-1)?.tick ?? 0) - (all[0]?.tick ?? 0)), taken = new Set<number>();
    // Your own ages are the spine of the story, so none of them is left out. What was done by you or to you matters more than what others did to each other.
    const weight = (l: Line): number => (l.who === me && l.weight === 7 ? 12 : l.weight + (l.who === me || l.to === me ? 1 : 0));
    while (taken.size < Math.min(most, all.length)) {
      let best = -1, bw = -Infinity;
      all.forEach((l, i) => {
        if (taken.has(i)) return;
        let near = 0;
        for (const t of taken) near += Math.max(0, 1 - (Math.abs(all[t].tick - l.tick) / long) * most);
        const v = weight(l) - (l.weight >= ENDING ? 0 : near * 2);
        if (v > bw) { bw = v; best = i; }
      });
      taken.add(best);
    }
    return [...taken].sort((a, b) => all[a].tick - all[b].tick || a - b).map(i => all[i]);
  }
}

const begun = (w: World, e: { how: Clock['how']; team: number }, c: Clock | undefined): string => {
  const who = sideName(w, e.team), town = c && keysOf(w, c)[0]?.name;
  return e.how === 'conquest' ? `${who} held every rival capital` : e.how === 'deep-roots' ? `${who} had all eighteen gifts whole${town ? ` under ${town}` : ''}` : `${who} held the land it takes for the Long view`;
};
const WON: Record<Victory, string> = { conquest: 'nobody was left to take a capital back', 'deep-roots': 'the eighteen gifts stayed whole to the end', 'long-view': 'nobody took enough of the land away', 'last-standing': 'nobody else was left' };
const STOPPED: Record<Clock['how'], string> = { conquest: 'lost hold of a rival capital', 'deep-roots': 'lost what Deep roots stood on', 'long-view': 'lost sight of too much of the land' };

/** How the match ended: the title and a sentence, for whoever won and for everyone else. */
export function ending(w: World, me: number): { title: string; text: string } {
  const o = w.outcome, at = clock(w.tick);
  if (!o) return { title: 'Your towns are ruins now', text: 'You have no town left, and someone else will build on top of yours. This is how it went.' };
  if (o.team === null) return { title: 'Nobody is left', text: `The land is empty after ${at}. This is how it went.` };
  const won = o.team === w.players[me].team, who = sideName(w, o.team), standing = w.towns.some(t => t.owner === me);
  const clockOf = w.clocks.find(c => c.how === 'deep-roots' && c.team === o.team), root = clockOf && keysOf(w, clockOf)[0], mine = !root || root.owner === me, under = root ? ` under ${root.name}` : '';
  if (o.how === 'deep-roots') return won ? { title: 'Your roots hold', text: `Eighteen gifts lay whole${mine ? ' under your capital' : `${under}, the capital of your friend ${w.players[root!.owner].name}`}, and nobody could break one. You won after ${at}. This is how it went.` }
    : { title: 'Their roots went deeper', text: `${root ? w.players[root.owner].name : who} kept all eighteen gifts whole${under} to the end, and ${root && who !== w.players[root.owner].name ? `${who} ` : ''}won after ${at}. This is how it went.` };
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
  // Your own deepest town is always among them.
  const deep = [...w.towns].sort((a, b) => b.layers.length - a.layers.length || Number(b.owner === me) - Number(a.owner === me)).filter(t => t.layers.length), own = deep.find(t => t.owner === me);
  const tallest = own && deep.indexOf(own) > 3 ? [own, ...deep.slice(0, 3)] : deep.slice(0, 4);
  const lines = el('ol', 'tale', ...story.told(w.config.maxAge > 2 ? TOLD_WHOLE : TOLD, me).map(l => { const li = el('li', '', el('em', '', clock(l.tick)), l.text); if (l.who !== null) li.style.borderColor = hex(TEAMS[l.who].cloth); return li; }));
  const rows: [string, (t: Tale['totals'][number]) => number][] = [['Most people', t => t.people], ['Most towns', t => t.towns], ['Companies called up', t => t.companies], ['Own companies broken', t => t.broken], ['Carts lost', t => t.carts]];
  const table = el('table', `totals${w.players.filter(p => !p.role).length > 4 ? ' many' : ''}`, el('tr', '', el('th'), ...w.players.filter(p => !p.role).map(p => { const th = el('th', '', p.name); th.style.borderBottom = `4px solid ${hex(TEAMS[p.id].cloth)}`; return th; })),
    ...rows.map(([label, of]) => el('tr', '', el('td', '', label), ...story.tale.totals.filter((_, i) => !w.players[i].role).map(t => el('td', '', number(of(t)))))));
  const box = el('div', 'full end', el('div', 'card', el('h2', '', title), el('p', '', text),
    el('div', 'endgrid', lines, el('div', '', tallest.length ? el('div', 'columns', ...tallest.map(t => column(t, w))) : null, table)),
    buttons.next,
    el('div', 'row', buttons.again && button(over ? 'The same again' : 'Try again', () => { box.remove(); buttons.again!(); }, buttons.next ? 'quiet' : ''), button(over ? 'Look at the land' : 'Watch the others', () => { box.remove(); buttons.look(); }, 'quiet'), button(buttons.leaving ?? 'Title', () => { box.remove(); buttons.leave(); }, 'quiet'))));
  return box;
}
