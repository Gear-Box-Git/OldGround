/** New gear for old companies, soldiers for good, and guns that crack a mound. */
import { LATER } from '../sim/data/later.ts';
import { unitAt } from '../sim/data/units.ts';
import { dist } from '../sim/core/dmath.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { outdated, refitBill } from '../sim/systems/refit.ts';
import { canCrack } from '../sim/systems/siege.ts';
import { countBuildings } from '../sim/town.ts';
import { knownTowns } from '../sim/view.ts';
import { UNIT_KINDS } from '../sim/types.ts';
import { price } from './actions.ts';
import { count } from './dom.ts';
import type { Offer, Offers } from './offers.ts';
import type { Placement } from './panel.ts';

/** Shown when something is to be gained: better gear is known at home, or men are missing. */
export const refit: Offers = (game, on) => {
  if (on.type !== 'army') return [];
  const best = Math.max(0, ...game.world.towns.filter(t => t.owner === game.me && !t.free).map(t => t.age)), old = on.companies.filter(c => outdated(c, best));
  if (!old.length && !on.companies.some(c => !c.scouts && c.men < c.maxMen)) return [];
  const { cost, many } = refitBill(game.world, on.companies), companyIds = on.companies.map(c => c.id), to = [...new Set(old.map(c => unitAt(c.kind, best as 0).name.toLowerCase()))];
  const what = to.length ? `Old weapons are changed for new, so they become ${to.join(' and ')}. They keep their name and their rank` : 'People from the town fill the gaps in their ranks';
  return [{ id: 'refit', label: old.length ? 'Refit' : 'Fill ranks', about: `${what}. It takes ${LATER.refit.seconds} seconds at one of your towns${many ? `. ${many < on.companies.length ? `For ${count(many)} of them it costs` : 'Costs'} ${price(cost)}` : ''}`, does: { type: 'refit', companyIds } }];
};

const crackWith = (companyIds: number[]): Placement => ({
  name: 'crack', size: 34, ask: 'Choose an enemy town to shell', ready: 'The guns will break what lies under this town. Click to begin',
  body(at, game) {
    const t = knownTowns(game.world, game.me).filter(t => t.owner !== game.me).sort((a, b) => dist(a.x, a.z, at.x, at.z) - dist(b.x, b.z, at.x, at.z))[0];
    return t && dist(t.x, t.z, at.x, at.z) < 60 ? { type: 'crack', companyIds, townId: t.id, queue: false } : null;
  },
});
export const crack: Offers = (_, on) => {
  const guns = on.type === 'army' ? on.companies.filter(canCrack) : [];
  return guns.length ? [{ id: 'crack', label: 'Crack a mound', about: 'The guns shell the ground under an enemy town instead of its walls. Its gifts break one by one, the newest first. A town you mean to take is worth more whole', does: crackWith(guns.map(c => c.id)) }] : [];
};

/** Beside the farmers who can be called up, those who stay soldiers. */
export const standing: Offers = (game, on) => {
  if (on.type !== 'town' || on.town.age < 3 || game.menu !== 'muster') return [];
  const t = on.town, { pay } = LATER.standing;
  return UNIT_KINDS.flatMap((kind): Offer[] => {
    const u = unitAt(kind, t.age);
    if (u.soon || u.age > t.age || countBuildings(t, u.from) === 0) return [];
    return [{ id: `standing-${kind}`, label: `Standing ${u.name.toLowerCase()}, ${price(musterCost(game.world, t.owner, kind, t.age, true))}`, card: true, about: `Soldiers for good. They start a rank higher and need no home here, but want ${price(pay)} a minute`, does: { type: 'muster', townId: t.id, kind, standing: true } }];
  });
};
