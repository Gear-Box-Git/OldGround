/** What cannot wait: a captured town that needs an answer, and the countdown to a conquest. It stands above the news, whatever is selected. */
import { BALANCE } from '../sim/data/balance.ts';
import { BATTLE } from '../sim/data/battle.ts';
import { seconds } from '../sim/geometry.ts';
import { choiceEnds } from '../sim/systems/siege.ts';
import { conquestClock, seatOf } from '../sim/systems/victory.ts';
import { giftCount } from '../sim/town.ts';
import type { Town, World } from '../sim/types.ts';
import { clock, count, el, listed, setClass, setText, tip } from './dom.ts';
import type { Game } from './panel.ts';

/** Seconds left to choose what becomes of a captured town. */
export const secondsToChoose = (world: World, t: Town): number => Math.max(0, Math.ceil((choiceEnds(world, t) - world.tick) / seconds(1)));

const CHOICES = [
  { choice: 'keep', name: 'Keep it', about: (t: Town) => `${giftCount(t) ? `You get its ${gifts(t)}` : 'The town is yours'}, but the people resist for ${BALANCE.town.resists / 60} minutes` },
  { choice: 'strip', name: 'Strip it', about: (t: Town) => { const n = Math.min(BATTLE.capture.strip, giftCount(t)); return n ? `Send ${n === 1 ? 'one of its gifts' : `${count(n)} of its gifts`} home now, and leave a ruin` : 'It has no gifts to take. Leave a ruin'; } },
  { choice: 'free', name: 'Free it', about: () => 'It becomes a friend that shares its sight and asks for nothing' },
] as const;
const gifts = (t: Town): string => { const n = giftCount(t); return n === 1 ? 'one gift' : `${count(n)} gifts`; };

export class DecidePanel {
  readonly root = el('div', 'decide');
  private readonly race = el('button', 'card race hidden');
  private card: HTMLElement | null = null;
  private left: HTMLElement | null = null;
  private town = -1;

  constructor(game: () => Game | null) {
    this.root.append(this.race);
    this.race.addEventListener('click', () => { const g = game(), t = g && prize(g); if (t) g.renderer.look(t.x, t.z); this.race.blur(); });
  }

  update(game: Game): void {
    const { world, me } = game, race = conquestClock(world), t = world.towns.find(t => t.captor === me);
    setClass(this.race, 'hidden', !race || world.outcome !== null);
    if (race) {
      const ours = race.team === world.players[me].team, left = clock(race.ticksLeft), prizeName = prize(game)?.name ?? 'the capital';
      setText(this.race, ours ? `Hold ${prizeName} for ${left} more and you win` : `${listed(world.players.filter(p => p.team === race.team).map(p => p.name))} will win in ${left}. Take ${prizeName} back`);
      setClass(this.race, 'bad', !ours);
    }
    if ((t?.id ?? -1) !== this.town) this.ask(game, t);
    if (t) setText(this.left!, `${secondsToChoose(world, t)} seconds to decide, or you keep it`);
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
    this.card = el('div', 'card ask', el('h3', '', `${t.name} is yours. What becomes of it?`), this.left, row);
    this.root.append(this.card);
  }
}

/** The capital that decides the conquest: a rival's that we hold, or ours that they hold. */
function prize(game: Game): Town | undefined {
  const { world, me } = game, team = conquestClock(world)?.team;
  if (team === undefined) return undefined;
  if (team !== world.players[me].team) return seatOf(world, me);
  return world.players.filter(p => p.team !== team).map(p => seatOf(world, p.id)).find(t => t && world.players[t.owner].team === team);
}
