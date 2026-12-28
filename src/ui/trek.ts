/** Everything on the screen that has to do with towns on wagons and with the climb of Keth: the button, the news, the tags and a line for the bar. */
import { GIFTS } from '../sim/data/buildings.ts';
import { STEPS, TREK } from '../sim/data/trek.ts';
import { dist } from '../sim/core/dmath.ts';
import { allied, atPeace } from '../sim/geometry.ts';
import type { SimEvent, Town, World } from '../sim/index.ts';
import { packsFor, stepCost, trekSeconds } from '../sim/systems/trek.ts';
import { grainShare, pasture } from '../sim/town.ts';
import { canSee } from '../sim/view.ts';
import { groundAt } from '../render/ground.ts';
import type { NewsPanel } from './news.ts';
import type { Offers } from './offers.ts';
import type { Game, Spot } from './panel.ts';
import { pitText, sitesOf } from './sites.ts';
import { price } from './actions.ts';

const share = (n: number): string => `${Math.round(n * 100)}%`;
/** Grass that gives less than this is worth a word. */
const TIRED = 0.95;

/** The spot under the mouse, in words. The way there is not known before they set out, so the time is a guess from the straight line. */
function describe(world: World, t: Town, at: Spot): string {
  const road = Math.round((dist(t.x, t.z, at.x, at.z) * 1.1) / TREK.speed / 5) * 5;
  return `About ${road} seconds on the road. ${pitText(world, t.owner, at, t)}. Click to send them`;
}

const raise: Offers = ({ world }, on) => {
  if (on.type !== 'town' || !on.town.steps || on.town.steps >= STEPS.most || on.town.turning) return [];
  const { town } = on, up = { ...town, steps: town.steps! + 1 };
  return [{ id: 'raise-town', label: 'Cut a step', about: `The whole town stands higher, for good. It sees further, and enemies have a steeper climb to it. The grain has a longer way up: ${share(grainShare(world, up))} of it arrives instead of ${share(grainShare(world, town))}. Costs ${price(stepCost(town))}`, does: { type: 'raise-town', townId: town.id } }];
};

export const trekOffers: Offers = (game, on) => {
  if (on.type !== 'town' || !on.town.wagons || on.town.turning) return raise(game, on);
  const { world } = game, { town } = on, rolls = (town.trek?.at ?? -1) >= 0;
  let under: Spot | null = null;
  return [{
    id: 'move-town', label: town.trek ? 'Go elsewhere' : 'Move the town',
    about: town.trek ? 'Send the wagons to another place. They can turn on the road' : `The whole town packs up and rolls to new ground, with its people, buildings and gifts. Fresh grass feeds more, but nobody works on the way, and one enemy company that reaches the wagons can rob them`,
    does: {
      name: `move-${town.id}`, size: 34, town: town.id, ask: rolls ? 'Choose where the wagons should go instead' : 'Choose where the town should go', get spots() { return sitesOf(game, town.id)?.best ?? []; }, over: at => { under = at; }, ready: () => (under ? describe(world, town, under) : 'There is room for the wagons. Click to send them'), none: 'Point at open ground',
      body: at => ({ type: 'move-town', townId: town.id, x: Math.round(at.x), z: Math.round(at.z) }),
    },
  }];
};

/** How a town on wagons is doing on its way: what to call it, a sentence, and how far it has come. */
export function trekText(t: Town): { title: string; text: string; part: number } | null {
  if (!t.trek) return null;
  const packs = packsFor(t), left = Math.ceil(trekSeconds(t));
  if (packs > 0) return { title: `${t.name} is packing`, text: `The wagons roll in ${packs} seconds, and are on the road for ${left}. The ring is open`, part: 1 - packs / TREK.pack };
  const long = left + t.trek.at / TREK.speed;
  return { title: `${t.name} is on the road`, text: t.trek.robbed ? 'Enemies are at the wagons and take a gift every few seconds. Drive them off' : `${left} seconds to go. Nobody works until the wagons make camp, so keep soldiers beside them`, part: long ? 1 - left / long : 1 };
}
/** What the ground gives a town of Keth or Tamsi, or null for anyone else's. */
export function groundText(world: World, t: Town): string | null {
  if (t.wagons) { const p = pasture(world, t); return `${p > 1.05 ? 'Fresh' : p > TIRED ? 'Trodden' : 'Eaten'} grass, fields give ${share(p)}`; }
  return t.steps && t.worksites.some(s => s.good === 'grain') ? `${share(grainShare(world, t))} of the grain survives the climb` : null;
}

/** News of wagons, your own and those of others. */
export function trekNews(news: NewsPanel, game: Game, e: SimEvent): boolean {
  const { world, me } = game, town = (id: number): Town | undefined => world.towns.find(t => t.id === id), who = (p: number): string => world.players[p].name;
  switch (e.type) {
    case 'town-moving': {
      const t = town(e.townId);
      if (t && t.owner !== me && e.knew.includes(me)) news.say(game, `${t.name} packs its wagons and leaves${atPeace(world, t.owner, me) ? '' : '. On the road it can be robbed'}`, { at: { x: e.x, z: e.z } });
      return true;
    }
    case 'town-settled': { const t = town(e.townId); if (t?.owner === me) news.say(game, `${t.name} has made camp. ${groundText(world, t)}${e.lost ? `. ${e.lost === 1 ? 'One road' : `${e.lost} roads`} could not be laid again` : ''}`, { at: { x: t.x, z: t.z } }); return true; }
    case 'town-raised': { const t = town(e.townId); if (t?.owner === me) news.say(game, `${t.name} stands a step higher. ${groundText(world, t)}`, { at: { x: t.x, z: t.z } }); return true; }
    case 'wagon-robbed': {
      const t = town(e.townId), what = GIFTS[e.kind].name.toLowerCase(), at = { x: e.x, z: e.z };
      if (t?.owner === me) news.say(game, `${who(e.by)} robbed the ${what} from the wagons of ${t.name}. Stop the cart before it is home, and it is yours again`, { bad: true, at });
      else if (e.by === me) news.say(game, `You took the ${what} of ${t?.name ?? 'the wagons'}. A cart carries it home. Guard it`, { at });
      return true;
    }
    case 'gift-homed': if (e.by === me) news.say(game, `The ${GIFTS[e.kind].name.toLowerCase()} from the wagons has reached ${town(e.townId)?.name ?? 'your capital'}`, { at: town(e.townId) }); return true;
    default: return false;
  }
}

/** Tags on robbed gifts, once they are clear of the wagons and of the tag that stands there. */
export function trekTags(game: Game, pin: (key: string, text: string, x: number, y: number, z: number, cls?: string) => void): void {
  const { world, me } = game;
  for (const c of world.carts) if (c.cargo === 'home' && c.gift && !world.towns.some(t => t.trek && Math.hypot(t.x - c.x, t.z - c.z) < 22) && canSee(world, me, c)) pin(`k${c.id}`, c.owner === me ? `${GIFTS[c.gift.kind].name}, robbed for you` : `A robbed gift, for ${who(world, me, c.owner)}`, c.x, groundAt(world.map, c.x, c.z) + 6, c.z, atPeace(world, c.owner, me) ? '' : 'red');
}
const who = (world: World, me: number, p: number): string => (allied(world, p, me) || atPeace(world, p, me) ? world.players[p].name : 'a rival');
/** What the tag of a town says while it packs or rolls, or null. */
export function trekTag(world: World, me: number, t: Town): { text: string; bad: boolean } | null {
  if (!t.trek) return null;
  const ours = allied(world, t.owner, me), packs = packsFor(t);
  if (t.trek.robbed) return { text: `${t.name}, being robbed`, bad: ours };
  return { text: packs ? `${t.name}, packing, ${packs} s` : ours ? `${t.name}, on the road, ${Math.ceil(trekSeconds(t))} s` : `${t.name}, on the road`, bad: false };
}
