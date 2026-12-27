/** What a click on one of the areas' buttons does, and the keys for some of them, so that both always agree. */
import { arrange, isWork, picked, shownTown } from './actions.ts';
import type { Action } from './keys.ts';
import { isPlacement, offersFor, type Offer, type Picked } from './offers.ts';
import { toggleRivals } from './pacts.ts';
import type { Game } from './panel.ts';

/** Actions that press a button, by the id of its offer. */
export const OFFER_KEYS: Readonly<Record<string, Action>> = { study: 'study', landmark: 'landmark', bell: 'bell', refit: 'refit' };

/** Gives the order, asks for a place, or whatever else the offer does. `later` puts work at the end of the list. */
export function take(game: Game, { does, never }: Offer, later = false): void {
  if (typeof does === 'function') does();
  else if (isPlacement(does)) { if (never) game.tell(never, { bad: true }); else game.placing = does; }
  else if (isWork(does)) arrange(game, does, later);
  else { const why = game.why(does); if (why) game.tell(why, { bad: true }); else game.send(does); }
}

const NOTHING: Partial<Record<Action, string>> = { study: 'Nothing under this town can be read now', landmark: 'There is no landmark to raise now', bell: 'Towns have a bell from the Bell Age on', refit: 'Pick companies with old weapons or gaps in their ranks first' };
/** Presses the button of an action from anywhere: a town's for the town that is picked, or else the capital. False when this is no such action. */
export function press(game: Game, action: Action, later = false): boolean {
  if (action === 'rivals') { toggleRivals(); return true; }
  const id = Object.keys(OFFER_KEYS).find(k => OFFER_KEYS[k] === action); if (!id) return false;
  const companies = picked(game), t = shownTown(game), own = t?.owner === game.me && t.captor === null && !t.free && !t.turning ? t : undefined;
  const on: Picked | null = action === 'refit' ? (companies.length ? { type: 'army', companies } : null) : own ? { type: 'town', town: own } : null;
  if (own && action !== 'refit') { if (!game.selected.has(own.id)) { game.menu = 'none'; game.select([own.id]); } if (game.menu === 'build' || game.menu === 'muster' || game.menu === 'clear' || game.menu === 'gifts') game.menu = 'none'; }
  const o = on && offersFor(game, on).find(o => o.id === id);
  if (o) take(game, o, later); else game.tell(NOTHING[action] ?? 'Not now', { bad: true });
  return true;
}
