/** Everyone else in the match: what they are to you, what you can agree on, and how near each side is to winning. */
import { characterOf } from '../ai/characters.ts';
import { TEAMS } from '../render/palette.ts';
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { PACT_REASONS, PACTS } from '../sim/data/pacts.ts';
import { capitalOf, pactOf, TICKS_PER_SECOND } from '../sim/geometry.ts';
import type { CommandBody, SimEvent, World } from '../sim/index.ts';
import { hasMet, isEarly, PACT_KINDS, promisedUntil, tradeLost, type PactKind } from '../sim/systems/pacts.ts';
import { ALL_GIFTS, keysOf, landShare, viewKeeps, viewOpens, viewShare, waysOf, type Ways } from '../sim/systems/victory.ts';
import { giftCount } from '../sim/town.ts';
import type { Clock, Player, Why } from '../sim/types.ts';
import { button, clock, el, listed, setClass, setText, tip } from './dom.ts';
import type { Offers } from './offers.ts';
import type { Game, Panel } from './panel.ts';

const KINDS: Record<PactKind, { ask: string; name: string; about: string }> = {
  trade: { ask: 'Offer trade', name: 'trade', about: `Every ${PACTS.every} seconds a cart from each capital brings the other ${PACTS.load} of what it is shortest of. Neither side can attack` },
  sight: { ask: 'Offer shared sight', name: 'shared sight', about: 'Peace, and each of you sees what the other sees' },
  ally: { ask: 'Offer an alliance', name: 'an alliance', about: 'Peace and shared sight. Your armies walk through each other’s gates and eat in each other’s land. Only one side can win the match' },
};
/** "trade", "shared sight" or "an alliance". */
export const pactName = (kind: PactKind): string => KINDS[kind].name;
export const pactAbout = (kind: PactKind): string => KINDS[kind].about;
/** Whom a computer plays, so that its plans can be seen coming. */
const characterLine = (world: World, player: number): string => { const { name, about } = characterOf(world, player); return `. ${name.replace(/^t/, 'T')}: ${about}`; };
/** What a computer says about it, or null when a person decided. */
export const reasonIn = (world: World, why: Why | null): string | null => why && PACT_REASONS[why.reason].replace('{them}', why.third === null ? 'Someone else' : world.players[why.third]?.name ?? 'Someone else');
/** The names of everyone on a side. */
export const sideName = (world: World, team: number): string => listed(world.players.filter(p => p.team === team).map(p => p.name));
/** Whose fault it is that two nations never trade again. */
export const blame = (world: World, me: number, other: number): string => { const by = world.pacts.find(k => k.brokenBy !== null && ((k.a === me && k.b === other) || (k.a === other && k.b === me)))?.brokenBy; return `No pact. ${by === me ? 'You broke your' : `${world.players[other].name} broke their`} word, so there is no more trade between you`; };
const secondsTo = (world: World, tick: number): number => Math.max(0, Math.ceil((tick - world.tick) / TICKS_PER_SECOND));
const hex = (h: number): string => '#' + h.toString(16).padStart(6, '0');

let open = false;
/** Shows the card, or puts it away. */
export const toggleRivals = (): void => { open = !open; };

/** On anyone else's town: the way to talk to its owner. */
export const talk: Offers = (game, on) => {
  if (on.type !== 'their-town' || on.town.owner === game.me || game.world.players[on.town.owner].team === game.world.players[game.me].team) return [];
  const name = game.world.players[on.town.owner].name;
  return [{ id: 'talk', label: `Talk to ${name}`, about: `Offer ${name} trade, shared sight or an alliance`, does: () => { open = true; } }];
};

interface Row { root: HTMLElement; update(game: Game, ways: Ways): void }

/** How far one rival is, as one line. The gifts are those of this rival's own capital. Capitals and land count for a whole side, and it says so. */
export const progress = (world: World, p: Player, w: Ways, seen: boolean): string => {
  if (world.outcome) return '';
  const many = world.players.filter(o => o.team === p.team && !o.role).length > 1, capitals = `${w.conquest.have} of ${w.conquest.need} rival ${w.conquest.need > 1 ? 'capitals' : 'capital'}`, land = `${Math.floor(w.view.have * 100)}% of the land`;
  const home = capitalOf(world, p.id), gifts = !w.roots ? null : !home ? 'no capital' : !seen ? 'gifts unknown' : `${Math.min(ALL_GIFTS, giftCount(home))} of ${ALL_GIFTS} gifts${giftCount(home) >= ALL_GIFTS && home.age < 6 ? `, and counts from the ${AGES[6].name}` : ''}`;
  return many ? `${gifts ? `${gifts}. ` : ''}Their side holds ${capitals} and owns ${land}` : [`holds ${capitals}`, gifts, `owns ${land}`].filter(Boolean).join(', ');
};
/** One name or several in front of a verb: "owns", "own". */
const does = (world: World, team: number, one: string, more: string): string => (world.players.filter(p => p.team === team).length > 1 ? more : one);

export class RivalsPanel implements Panel {
  readonly root = el('div', 'card rivals hidden');
  private readonly rows = new Map<number, Row>();
  private readonly mine = el('div', 'ways');
  private readonly friends = el('div');
  private readonly list = el('div', 'list');
  /** Whom we are about to break our word to, once we have been told what it costs. */
  private sure: number | null = null;
  /** Rivals who have been warned about, by side and way. */
  private readonly near = new Set<string>();
  private at = 0;
  private was = false;
  private first = true;

  constructor() {
    open = false;
    const close = button('×', () => { open = false; }, 'shut'); close.setAttribute('aria-label', 'Close');
    this.root.append(el('div', 'guidehead', el('h3', '', 'Ways to win'), close), this.mine, this.friends, el('h3', 'second', 'Your rivals'), this.list);
  }

  update(game: Game): void {
    const { world, me } = game;
    if (this.at++ % 10 === 0) this.watch(game);
    // The card and the lists of a town want the same place, so opening one closes the other.
    if (open && game.menu !== 'none') { if (this.was) open = false; else game.menu = 'none'; }
    this.was = open;
    const show = open && !world.outcome && !game.burying && world.players[me].alive;
    setClass(this.root, 'hidden', !show);
    if (!show) { this.sure = null; return; }
    this.ways(game);
    // Those on your side come first. There is nothing to agree on with them.
    const friends = world.players.filter(p => p.id !== me && p.team === world.players[me].team);
    if (friends.length && !this.friends.children.length) this.friends.append(el('h3', 'second', 'Your side'), ...friends.map(p => { const e = el('div', 'rival', el('b', '', p.name), el('p')); e.style.borderColor = hex(TEAMS[p.id].cloth); return e; }));
    friends.forEach((p, i) => { const home = world.towns.find(t => t.owner === p.id && t.capital); setText(this.friends.children[i + 1].lastElementChild as HTMLElement, !p.alive ? 'Out of the match' : home ? `${AGES[home.age].name}. You share gates, land, sight and bread` : 'Has lost the capital'); });
    for (const p of world.players) if (p.id !== me && p.team !== world.players[me].team && !p.role) {
      let row = this.rows.get(p.id);
      if (!row) { row = this.row(game, p); this.rows.set(p.id, row); this.list.append(row.root); }
      row.update(game, waysOf(world, p.team));
    }
  }

  private ways({ world, me }: Game): void {
    const w = waysOf(world, world.players[me].team), V = BALANCE.victory;
    const lines: [string, string, string, number][] = [
      ['Conquest', `${w.conquest.have} of ${w.conquest.need} rival ${w.conquest.need > 1 ? 'capitals' : 'capital'}`, `Hold every rival’s first capital for ${V.conquestSeconds / 60} minutes`, w.conquest.have / Math.max(1, w.conquest.need)],
      ...(w.roots ? [['Deep roots', `${w.roots.have} of ${w.roots.need} gifts${w.roots.lastAge ? '' : `. Opens in the ${AGES[6].name}`}`, `Reach the ${AGES[6].name} and keep all eighteen gifts under your capital whole for ${V.deepRootsSeconds / 60} minutes`, w.roots.have / w.roots.need] as [string, string, string, number]] : []),
      ['Long view', `${Math.floor(w.view.have * 100)}% of the land, needs ${Math.round(w.view.need * 100)}%${w.view.waits === null ? '' : `. Opens in the ${AGES[w.view.waits].name}`}`, `${viewOpens(world) > 0 ? `Reach the ${AGES[viewOpens(world)].name} and own` : 'Own'} ${world.config.chronicle ? 'enough' : `${Math.round(w.view.need * 100)}%`} of the land for ${V.longViewSeconds / 60} minutes${world.config.chronicle ? `, and more than your rivals. The longer the war lasts, the less it takes: ${Math.round(V.longViewWar.perMinute * 100)}% less with each minute, down to ${Math.round(V.longViewWar.least * 100)}%, and after ${V.longViewWar.anyAge} minutes it falls twice as fast and is open in any age` : ''}${viewKeeps(world) < w.view.need ? `. Once that runs, ${Math.round(viewKeeps(world) * 100)}% keeps it going` : ''}. You own what your towns and lookouts see, unless a rival’s town sees it better`, w.view.have / w.view.need],
    ];
    if (this.mine.children.length !== lines.length) this.mine.replaceChildren(...lines.map(([name, , about]) => tip(el('div', 'way', el('b', '', name), el('span'), el('div', 'bar', el('i'))), () => about)));
    lines.forEach(([, have, , part], i) => { const e = this.mine.children[i]; setText(e.children[1] as HTMLElement, have); (e.querySelector('i') as HTMLElement).style.width = `${Math.min(100, part * 100).toFixed(0)}%`; });
  }

  private row(game: Game, p: Player): Row {
    const state = el('p'), about = el('p', 'far'), said = el('p', 'said'), acts = el('div', 'row'), root = el('div', 'rival', el('b', '', p.name), state, about, said, acts);
    root.style.borderColor = hex(TEAMS[p.id].cloth);
    root.dataset.rival = String(p.id);
    let key = '', live: (() => void)[] = [];
    const order = (label: string, tells: string, body: () => CommandBody, mark: string): HTMLElement => {
      const b = button(label, () => { const why = game.why(body()); if (why) game.tell(why, { bad: true }); else game.send(body()); this.sure = null; b.blur(); });
      b.dataset.pact = mark; tip(b, () => { const why = game.why(body()); return why ? `${tells}. ${why}` : tells; });
      live.push(() => setClass(b, 'off', game.why(body()) !== null));
      return b;
    };
    return {
      root,
      update: (now, ways) => {
        const { world, me } = now, pact = pactOf(world, me, p.id), met = pact !== undefined || hasMet(world, me, p.id), banned = tradeLost(world, me, p.id);
        const home = world.towns.find(t => t.owner === p.id && t.capital), known = home !== undefined && world.players[me].known.includes(home.id);
        setText(state, !p.alive ? 'Out of the match' : pact?.ending ? `Your pact ends in ${secondsTo(world, pact.ending.at)} seconds${pact.ending.by === me ? '' : `. ${p.name} gave notice`}`
          : pact ? `${KINDS[pact.kind].name.replace(/^an? /, '').replace(/^./, c => c.toUpperCase())}${isEarly(world, pact) ? `, promised for ${clock(promisedUntil(pact) - world.tick)} more` : ', and either side may end it'}` : met ? banned ? blame(world, me, p.id) : 'No pact' : 'You have not found them yet');
        setText(about, p.alive ? `${known ? `${AGES[home!.age].name}, ` : ''}${progress(world, p, ways, known)}${met && p.controller === 'computer' ? characterLine(world, p.id) : ''}` : '');
        const asked = world.offers.filter(o => o.from === me && o.to === p.id), no = asked.find(o => !o.refused) ?? asked[asked.length - 1], words = no?.refused ? reasonIn(world, no.why) ?? 'They did not take your offer' : no ? 'They are thinking about your offer' : pact?.ending ? reasonIn(world, pact.ending.why) : null;
        setText(said, words ? (no?.refused || pact?.ending ? `“${words}”` : words) : ''); setClass(said, 'hidden', !words);
        // Without trade to lose, breaking a word costs nothing more.
        const early = !!pact && !pact.ending && !banned && isEarly(world, pact);
        if (!early && this.sure === p.id) this.sure = null;
        // A computer never agrees to anything once two sides are left, so there is nothing to offer.
        const last = !pact && p.controller === 'computer' && new Set(world.players.filter(o => o.alive).map(o => o.team)).size < 3;
        const next = !p.alive || !met ? '' : last ? 'last' : pact?.ending ? 'ending' : `${pact?.kind} ${banned} ${early} ${this.sure === p.id}`;
        if (next !== key) {
          key = next; live = []; acts.replaceChildren();
          if (last && next) acts.append(el('p', 'far', 'Only two sides are left, so one of you must win. There are no more pacts'));
          else if (next && !pact?.ending) {
            if (this.sure === p.id) acts.append(el('p', 'cost', `You gave your word for ${PACTS.promise / 60} minutes. Break it now and you and ${p.name} never trade again. The pact ends ${PACTS.notice} seconds later.`),
              order('Break it', 'Ends the pact and your trade with them for good', () => ({ type: 'break-pact', to: p.id, why: null }), 'break'), button('Keep it', () => { this.sure = null; }, 'quiet'));
            else {
              for (const kind of PACT_KINDS) if (PACT_KINDS.indexOf(kind) > (pact ? PACT_KINDS.indexOf(pact.kind) : -1) && !(kind === 'trade' && banned)) acts.append(order(KINDS[kind].ask, KINDS[kind].about, () => ({ type: 'offer-pact', to: p.id, kind, why: null }), kind));
              if (pact && early) { const b = button('End the pact', () => { this.sure = p.id; b.blur(); }, 'quiet'); b.dataset.pact = 'end'; tip(b, () => 'You promised to keep it for longer. Click to see what it costs to break your word'); acts.append(b); }
              else if (pact) { const b = order('End the pact', `${banned ? 'Your trade is lost already, so this costs nothing more' : 'Costs nothing now'}. It ends ${PACTS.notice} seconds later`, () => ({ type: 'break-pact', to: p.id, why: null }), 'end'); b.classList.add('quiet'); acts.append(b); }
            }
          }
        }
        for (const f of live) f();
      },
    };
  }

  /** Says once when a rival comes near to winning, well before a clock starts. */
  private watch(game: Game): void {
    const { world, me } = game, mine = world.players[me].team;
    for (const team of new Set(world.players.filter(p => p.alive && p.team !== mine).map(p => p.team))) {
      const w = waysOf(world, team), name = sideName(world, team), tell = (way: string, is: boolean, text: string): void => {
        const key = `${way} ${team}`;
        if (!is) { this.near.delete(key); return; }
        if (this.near.has(key)) return;
        this.near.add(key);
        // A match just opened has said this before.
        if (!this.first) game.tell(text, { then: () => { open = true; } });
      };
      // The next age starts the countdown at once, so there has to be word of it before.
      const waits = w.view.waits, soon = waits !== null && w.view.have >= w.view.need && world.towns.some(t => t.capital && t.age === waits - 1 && world.players[t.owner].team === team && world.players[me].known.includes(t.id));
      tell('land', soon, `${name} ${does(world, team, 'owns', 'own')} ${Math.floor(w.view.have * 100)}% of the land. When they reach the ${AGES[waits ?? 6].name}, that starts a countdown to victory`);
      // Nothing is about to start once it runs, and with more than enough they only have to lead.
      const runs = world.clocks.some(c => c.how === 'long-view' && c.team === team), enough = w.view.have >= w.view.need;
      tell('view', w.view.waits === null && !runs && w.view.have >= w.view.need * 0.85, `${name} ${does(world, team, 'owns', 'own')} ${Math.floor(w.view.have * 100)}% of the land. ${enough ? 'That is enough to start a countdown to victory' : `At ${Math.round(w.view.need * 100)}% a countdown to victory starts`}`);
      const nearly = world.towns.some(t => t.capital && t.age === 5 && world.players[t.owner].team === team && world.players[me].known.includes(t.id) && giftCount(t) >= ALL_GIFTS - 3);
      if (w.roots) tell('roots', nearly, `${name} ${does(world, team, 'needs', 'need')} only one more Turning with every gift whole to begin the last countdown`);
    }
    this.first = false;
  }

  events(events: readonly SimEvent[], game: Game): void {
    const { world, me } = game, name = (id: number): string => world.players[id].name, then = (): void => { open = true; }, quote = (why: Why | null): string => { const r = reasonIn(world, why); return r ? `: “${r}”` : ''; };
    for (const e of events) switch (e.type) {
      case 'pact': {
        const mine = e.a === me || e.b === me, other = e.a === me ? e.b : e.a;
        if (e.made) game.tell(!mine ? `${name(e.a)} and ${name(e.b)} have agreed on ${pactName(e.kind)}` : e.by === me ? `You and ${name(other)} have agreed on ${pactName(e.kind)}` : `${name(other)} agrees to ${pactName(e.kind)}${quote(e.why)}`, { then });
        else if (mine && e.by !== null) game.tell(`Your pact with ${name(other)} is over. ${e.early ? `${e.by === me ? 'You broke your' : 'They broke their'} word, so you never trade again` : 'They can attack you now'}`, { bad: true, then, stays: 25 });
        else if (!mine && e.by !== null) game.tell(`${name(e.a)} and ${name(e.b)} are at peace no longer`, { then });
        break;
      }
      case 'pact-refused': if (e.from === me) game.tell(e.why ? `${name(e.to)} says no${quote(e.why)}` : `${name(e.to)} did not take your offer`, { then }); break;
      case 'pact-ending': if (e.to === me) { const at = world.towns.find(t => t.owner === me && t.capital); game.tell(`${name(e.by)} ends your pact in ${PACTS.notice} seconds${quote(e.why)}`, { bad: true, at, then }); } break;
      case 'victory-clock': this.countdown(game, e); break;
    }
  }

  private countdown(game: Game, e: { how: Clock['how']; team: number; running: boolean }): void {
    const { world, me } = game, ours = e.team === world.players[me].team, c = world.clocks.find(k => k.how === e.how && k.team === e.team), at = c && keysOf(world, c)[0];
    if (e.running) game.tell(ours ? 'Your countdown to victory has begun. Everyone has been told' : `${sideName(world, e.team)} will win soon unless someone stops them`, { bad: !ours, at });
    else if (!world.outcome) game.tell(ours ? `Your countdown to victory has stopped${e.how === 'long-view' ? `. You hold ${Math.floor(landShare(world, e.team) * 100)}% of the land and it takes ${Math.ceil(viewShare(world) * 100)}%` : e.how === 'conquest' ? '. A rival capital stands again without you' : '. It takes all eighteen gifts whole'}` : `The countdown of ${sideName(world, e.team)} has stopped`, { bad: ours, at: ours ? world.towns.find(t => t.owner === me && t.capital) : undefined });
  }
}
