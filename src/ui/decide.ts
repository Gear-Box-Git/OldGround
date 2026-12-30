/** What cannot wait: a captured town or an offer that needs an answer, and every countdown to a victory. It stands above the news, whatever is selected. */
import { STAGES } from '../campaign/stages.ts';
import { dist } from '../sim/core/dmath.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { BATTLE } from '../sim/data/battle.ts';
import { seconds } from '../sim/geometry.ts';
import { choiceEnds } from '../sim/systems/siege.ts';
import { seatless } from '../sim/systems/towns.ts';
import { sitesOf } from './sites.ts';
import { clocksOf, emptySeat, keysOf, landShare, seatOf, viewFallsFrom, viewKeeps } from '../sim/systems/victory.ts';
import { giftCount } from '../sim/town.ts';
import type { Clock, Offer, Pact, Ruin, Town, World } from '../sim/types.ts';
import { button, clock, count, el, setClass, setText, tip } from './dom.ts';
import { pactAbout, pactName, reasonIn, sideName } from './pacts.ts';
import type { Game } from './panel.ts';

/** Seconds left to choose what becomes of a captured town. */
export const secondsToChoose = (world: World, t: Town): number => Math.max(0, Math.ceil((choiceEnds(t) - world.tick) / seconds(1)));

const CHOICES = [
  { choice: 'keep', name: 'Keep it', about: (t: Town) => `${giftCount(t) ? `You get its ${gifts(t)}` : 'The town is yours'}, but the people resist for ${BALANCE.town.resists / 60} minutes` },
  { choice: 'strip', name: 'Strip it', about: (t: Town) => { const n = Math.min(BATTLE.capture.strip, giftCount(t)); return n ? `Send ${n === 1 ? 'one of its gifts' : `${count(n)} of its gifts`} home now, and ${left(t)}` : `It has no gifts to send home. You only ${t.wagons ? 'burn the wagons' : 'leave a ruin'}`; } },
  { choice: 'free', name: 'Free it', about: () => 'It becomes a friend that shares its sight and asks for nothing' },
] as const;
/** Wagons leave no mound behind. */
const left = (t: Town): string => (t.wagons ? 'burn the wagons' : 'leave a ruin');
const gifts = (t: Town): string => { const n = giftCount(t); return n === 1 ? 'one gift' : `${count(n)} gifts`; };

export class DecidePanel {
  readonly root = el('div', 'decide');
  /** One line for each countdown, by way and side. */
  private readonly races = new Map<string, HTMLElement>();
  /** One line for each pact that runs out, by the other nation. */
  private readonly ending = new Map<number, HTMLElement>();
  /** One card for each offer that waits for an answer. */
  private readonly offers = new Map<string, { card: HTMLElement; left: HTMLElement }>();
  private readonly game: () => Game | null;
  private card: HTMLElement | null = null;
  private left: HTMLElement | null = null;
  private town = -1;

  constructor(game: () => Game | null) { this.game = game; }

  update(game: Game): void {
    const { world, me } = game, t = world.outcome ? undefined : world.towns.find(t => t.captor === me);
    this.count(game);
    this.ends(game);
    this.pacts(game);
    if ((t?.id ?? -1) !== this.town) this.ask(game, t);
    if (t) setText(this.left!, `${secondsToChoose(world, t)} seconds to decide, or you keep it`);
  }

  private count({ world, me }: Game): void {
    const now = world.outcome ? [] : clocksOf(world), key = (c: Clock): string => `${c.how} ${c.team} ${c.townId ?? ''}`;
    for (const [k, e] of this.races) if (!now.some(c => key(c) === k)) { e.remove(); this.races.delete(k); }
    for (const c of now) {
      let e = this.races.get(key(c));
      if (!e) {
        const b = e = el('button', 'card race'), find = { how: c.how, team: c.team, townId: c.townId };
        b.dataset.race = c.how;
        b.addEventListener('click', () => { const g = this.game(), at = g && prize(g, find); if (at) g.renderer.look(at.x, at.z); b.blur(); });
        this.races.set(key(c), b); this.root.prepend(b);
      }
      const ours = c.team === world.players[me].team;
      setText(e, raceText(world, me, c)); setClass(e, 'bad', !ours);
    }
  }

  /** A pact that is about to end stays in sight until it has, because then they may attack. */
  private ends({ world, me }: Game): void {
    const now = world.outcome ? [] : world.pacts.filter(p => p.ending && (p.a === me || p.b === me)), other = (p: Pact): number => (p.a === me ? p.b : p.a);
    for (const [k, e] of this.ending) if (!now.some(p => other(p) === k)) { e.remove(); this.ending.delete(k); }
    for (const p of now) {
      let e = this.ending.get(other(p));
      if (!e) { const b = e = el('button', 'card race bad'); b.dataset.race = 'pact'; b.addEventListener('click', () => { const g = this.game(), t = g && (g.world.towns.find(t => t.owner === g.me && t.capital)); if (g && t) g.renderer.look(t.x, t.z); b.blur(); }); this.ending.set(other(p), b); this.root.append(b); }
      setText(e, `Your pact with ${world.players[other(p)].name} ends in ${Math.max(0, Math.ceil((p.ending!.at - world.tick) / seconds(1)))} seconds. After that ${p.ending!.by === me ? 'you are at war' : 'they can attack you'}`);
    }
  }

  private pacts(game: Game): void {
    const { world, me } = game, now = world.outcome ? [] : world.offers.filter(o => o.to === me && !o.refused), key = (o: Offer): string => `${o.from} ${o.kind}`;
    for (const [k, { card }] of this.offers) if (!now.some(o => key(o) === k)) { card.remove(); this.offers.delete(k); }
    for (const o of now) {
      let e = this.offers.get(key(o));
      if (!e) {
        const { from, kind } = o, reason = reasonIn(world, o.why), left = el('span'), answer = (accept: boolean) => () => game.send({ type: 'answer-pact', from, kind, accept, why: null });
        const yes = button('Agree', answer(true)), no = button('Refuse', answer(false), 'quiet');
        yes.dataset.answer = 'yes'; no.dataset.answer = 'no';
        const card = el('div', 'card ask offer', el('h3', '', `${world.players[from].name} offers ${pactName(kind)}`), el('p', '', reason ? `“${reason}”` : 'You both keep the peace for as long as it holds'), el('div', 'row', yes, no, left));
        tip(yes, () => pactAbout(kind)); this.offers.set(key(o), e = { card, left }); this.root.append(card);
      }
      setText(e.left, `${Math.max(0, Math.ceil((o.until - world.tick) / seconds(1)))} seconds to answer`);
    }
  }

  private ask(game: Game, t: Town | undefined): void {
    this.card?.remove(); this.card = null; this.town = t?.id ?? -1;
    if (!t) return;
    this.left = el('p');
    const row = el('div', 'picks three');
    for (const { choice, name, about } of CHOICES) {
      const body = { type: 'capture-choice', townId: t.id, choice } as const, b = el('button', 'choice', el('b', '', name), about(t));
      b.dataset.capture = choice; tip(b, () => about(t));
      b.addEventListener('click', () => { const why = game.why(body); if (why) game.tell(why, { bad: true }); else game.send(body); b.blur(); });
      row.append(b);
    }
    // In a Chronicle a kept town may stand by itself next time, and nobody would guess that.
    const { chronicle } = game.world.config, next = chronicle && STAGES[chronicle.match];
    this.card = el('div', 'card ask', el('h3', '', `${t.name} is yours. What becomes of it?`), this.left, row, next ? el('p', '', `In the next match you lead ${count(next.towns)} ${next.towns === 1 ? 'town' : 'towns'} at most. Any others you keep look after themselves.`) : null);
    if (game.world.players.some(p => p.id !== game.me && p.alive && seatOf(game.world, p.id) === t)) this.card.append(el('p', '', 'Whatever you choose, it goes on counting as a capital you hold.'));
    this.root.append(this.card);
  }
}

/** What a countdown says: how long is left, and what keeps or stops it. */
export function raceText(world: World, me: number, c: Clock & { ticksLeft: number }): string {
  const ours = c.team === world.players[me].team, left = clock(c.ticksLeft), keeps = viewKeeps(world), share = `${Math.round(keeps * 100)}%`, name = prizeOf(world, me, c)?.name ?? 'the capital', them = sideName(world, c.team);
  switch (c.how) {
    case 'conquest': {
      const mound = keysOf(world, c).length ? undefined : moundOf(world, me, c), burned = world.players.filter(p => p.alive && p.team !== c.team && p.burned && !seatOf(world, p.id)), mine = burned.find(p => p.id === me);
      if (keysOf(world, c).length) return ours ? `Hold ${name} for ${left} more and you win` : `${them} will win in ${left}. Take ${name} back`;
      // Every capital was emptied. Only a town in the place of one stops it now.
      if (ours) return `Every rival capital is empty. Let nobody settle ${mound ? `the mound of ${mound.name}` : 'in their place'} for ${left} more and you win`;
      return `${them} will win in ${left}. ${mine ? `Found a new town anywhere to replace ${mine.burned!.name}${mound ? `, or settle the mound of ${mound.name}` : ''}` : mound ? `Get a company to the mound of ${mound.name} and settle it` : `Only a new town of ${burned[0]?.name ?? 'your friends'} can stop it`}`;
    }
    case 'deep-roots': return ours ? `Keep all eighteen gifts ${prizeOf(world, me, c)?.wagons ? 'on the wagons of' : 'under'} ${name} whole for ${left} more and you win` : `${them} will win in ${left}. Take ${name}, or ${prizeOf(world, me, c)?.wagons ? 'rob its wagons on the road' : 'break one gift below it'}`;
    case 'long-view': {
      if (ours) return `Keep ${share} of the land for ${left} more and you win`;
      // Late in a match it also stops when somebody else owns more, which may come sooner than cutting them down to the share.
      const have = landShare(world, c.team), next = Math.max(...world.players.filter(p => p.alive && p.team !== c.team).map(p => landShare(world, p.team)), 0) - BALANCE.victory.longViewSlack, late = world.config.chronicle !== undefined || world.tick >= seconds(viewFallsFrom(world) * 60), below = late ? Math.max(keeps, next) : keeps;
      return `${them} will win in ${left} with ${Math.floor(have * 100)}% of the land. Bring them below ${Math.round(below * 100)}%: ${have - below > 0.12 ? 'it takes several of their towns' : 'take a town or burn their lookouts'}`;
    }
  }
}

/** The mound of an emptied capital whose settling stops the countdown: ours before a friend's. */
const moundOf = (world: World, me: number, c: Pick<Clock, 'team'>): Ruin | undefined => [...world.players].sort((a, b) => Number(b.id === me) - Number(a.id === me)).filter(p => p.alive && p.team !== c.team).map(p => emptySeat(world, p.id)).find(r => r);
/** Where to look for it: a capital that decides it, or the nearest town of theirs. */
function prizeOf(world: World, me: number, c: Pick<Clock, 'how' | 'team' | 'townId'>): Town | undefined {
  const seat = seatOf(world, me), keys = keysOf(world, c);
  // Our own lost capital comes before anyone else's.
  if (c.how === 'conquest' && seat && keys.includes(seat)) return seat;
  const home = seat ?? world.towns.find(t => t.owner === me);
  return home ? [...keys].sort((a, b) => dist(a.x, a.z, home.x, home.z) - dist(b.x, b.z, home.x, home.z))[0] : keys[0];
}
const prize = (game: Game, c: Pick<Clock, 'how' | 'team' | 'townId'>): { x: number; z: number } | undefined => prizeOf(game.world, game.me, c) ?? (c.how === 'conquest' ? moundOf(game.world, game.me, c) ?? (seatless(game.world, game.me) ? sitesOf(game)?.best[0] ?? game.world.players[game.me].burned : undefined) : undefined);
