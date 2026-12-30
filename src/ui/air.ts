/** What aircraft are doing, and how to call them back. */
import { flies } from '../sim/data/units.ts';
import { airRange } from '../sim/systems/air.ts';
import type { Offers } from './offers.ts';

export const air: Offers = (game, on) => {
  const wings = on.type === 'army' ? on.companies.filter(flies) : [];
  // With nothing but aircraft picked, Send home is that button.
  if (on.type !== 'army' || on.companies.every(flies) || !wings.length || !wings.some(c => c.order.type !== 'hold')) return [];
  return [{ id: 'land', label: 'Back to the airfield', about: `They land and wait for orders. Sent somewhere, they circle there, come back for fuel and set out again by themselves. They reach ${Math.round(airRange(game.world, game.me))} metres from their airfield`, does: { type: 'halt', companyIds: wings.map(c => c.id) } }];
};
