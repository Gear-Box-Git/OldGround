/** The bell of a town and the rails of a road. */
import { LATER } from '../sim/data/later.ts';
import { WAYS } from '../sim/data/ways.ts';
import { capitalOf } from '../sim/geometry.ts';
import { cartLoad, railCost, tracksFor } from '../sim/systems/roads.ts';
import { price } from './actions.ts';
import type { Offers } from './offers.ts';

export const bell: Offers = (_, on) => (on.type === 'town' && on.town.age >= 3
  ? [on.town.sheltering
    ? { id: 'bell', label: 'Back to work', about: 'Everyone goes back to the fields, woods and pits', does: { type: 'ring-bell', townId: on.town.id } }
    : { id: 'bell', label: 'Ring the bell', about: `Everyone runs behind the walls. Up to ${LATER.bell.throwers} people throw stones, and they hold the square twice as well, but nobody works. It stops by itself when the enemy has gone, or after ${LATER.bell.holds / 60} minutes with an enemy in the square`, does: { type: 'ring-bell', townId: on.town.id } }] : []);

export const rails: Offers = (game, on) => {
  const { world, me } = game, road = on.type === 'road' ? on.road : on.type === 'town' && !on.town.capital ? world.roads.find(r => r.a === on.town.id && r.owner === me && r.way === 'road' && r.rails === undefined) : undefined;
  if (!road || road.way !== 'road' || road.rails !== undefined || (capitalOf(world, me)?.age ?? 0) < 4) return [];
  const tracks = tracksFor(road), carries = Math.round((tracks * 60 * cartLoad(world, { ...road, way: 'rail' })) / WAYS.rail.headway);
  return [{ id: 'lay-rails', label: 'Lay rails', about: `Trains carry ${carries} goods a minute here, and your armies travel faster on rails too. Carts go on until they are laid. But one train lost is four carts lost. Costs ${price(railCost(world, road))}`, does: { type: 'lay-rails', roadId: road.id } }];
};
