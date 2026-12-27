/**
 * Buttons the areas add to the bottom of the screen. An area writes one function in a
 * file of its own and puts it in OFFERS, so that nobody has to edit the dock.
 */
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import type { CommandBody, Company, Road, Town } from '../sim/index.ts';
import { walks } from '../sim/data/units.ts';
import type { Landmark } from '../sim/types.ts';
import { price } from './actions.ts';
import { air } from './air.ts';
import { landOffers } from './land.ts';
import { landmarks } from './landmarks.ts';
import { talk } from './pacts.ts';
import { crack, refit, standing } from './refit.ts';
import { bell, rails } from './works.ts';
import type { Game, Placement } from './panel.ts';
import { belowOffers } from './tunnels.ts';
import { seaOffers } from './sea.ts';
import { trekOffers } from './trek.ts';
import { study } from './study.ts';
import { townList } from './towns.ts';

/** What the player has picked: their own companies, a town, a road, or nothing at all, which means the nation. */
export type Picked =
  | { type: 'army'; companies: readonly Company[] }
  /** Your own town, one that takes orders. */
  | { type: 'town'; town: Town }
  /** Anyone else's town. */
  | { type: 'their-town'; town: Town }
  | { type: 'road'; road: Road }
  /** Anyone's landmark. */
  | { type: 'landmark'; landmark: Landmark }
  | { type: 'nation' };

export interface Offer {
  /** Marks the button for tests and lessons, as `data-act`. No two offers on screen share one. */
  id: string;
  label: string;
  /** What it does and what it costs, for the tip. */
  about: string;
  /** What a click does: gives an order, waits for a place on the land, or anything else. An order that has no rules yet hides the button. */
  does: CommandBody | Placement | (() => void);
  /** Stands above the bar as a card, with `about` in full view. */
  card?: boolean;
  /** Stands there whatever else goes on: while something is being placed, and in a town that takes no orders. */
  alarm?: boolean;
  /** Said by the tip after `about`, when the card has no room for it. */
  more?: string;
  /** What it costs, on a line of its own. For cards. */
  cost?: string;
  /** Why it cannot be done now, which greys the card, for an offer whose click is not an order. It still answers a click. */
  never?: string;
  /** What it waits for. It can be planned until then. */
  wait?: string;
  /** How things stand, on a line of its own: in passing, or as a call for help. For cards. */
  note?: string;
  alert?: string;
  /** Draws a bar across the foot of the card, this full. From 0 to 1. */
  part?: number;
}

/** Asked about ten times a second, so it must be quick. It changes nothing. */
export type Offers = (game: Game, on: Picked) => Offer[];

const walls: Offers = (_, on) => (on.type === 'town' && on.town.walls.some(h => h < AGES[on.town.age].wall * 0.95)
  ? [{ id: 'repair-walls', label: on.town.wagons ? 'Mend wagons' : 'Mend walls', about: `Pays for repairs to every damaged ${on.town.wagons ? 'part of the ring' : 'section'}`, does: { type: 'repair-walls', townId: on.town.id } }] : []);

const CAMP: Placement = {
  name: 'camp', size: 8, ask: 'Choose where to pitch the camp', ready: 'This is a good place. Click to pitch it',
  body: at => ({ type: 'build-depot', x: Math.round(at.x), z: Math.round(at.z) }),
};
const camp: Offers = (_, on) => (on.type === 'army' && on.companies.some(walks)
  ? [{ id: 'build-depot', label: 'Pitch a camp', about: `A camp near the front keeps bread for every company close to it. Costs ${price(BALANCE.depot.cost)}`, does: CAMP }] : []);

/** In the order they stand on the screen. */
const OFFERS: readonly Offers[] = [townList, belowOffers, study, landmarks, walls, talk, camp, bell, rails, refit, crack, air, standing, landOffers, trekOffers, seaOffers];

/** A town on the road can do nothing but go somewhere else. */
export const offersFor = (game: Game, on: Picked): Offer[] => (on.type === 'town' && on.town.trek ? trekOffers(game, on) : OFFERS.flatMap(o => o(game, on)));
export const isPlacement = (does: Offer['does']): does is Placement => typeof does === 'object' && 'body' in does;
