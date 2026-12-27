/**
 * What a player should know of each building and each kind of company besides what its
 * card says: when to have one, what beats it, and what becomes of it. Shown under the
 * mouse, and in the book.
 */
import { AGES } from '../sim/data/ages.ts';
import { BUILDINGS, GIFTS } from '../sim/data/buildings.ts';
import { FORMS, unitAt, UNITS } from '../sim/data/units.ts';
import { GIFT_KINDS, UNIT_KINDS, type Age, type BuildingKind, type GiftKind, type UnitKind } from '../sim/types.ts';
import { listed } from './dom.ts';

export const isGift = (kind: string): kind is GiftKind => (GIFT_KINDS as readonly string[]).includes(kind);
const low = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** When it pays to build one. */
const WHEN: Record<BuildingKind, string> = {
  house: 'A town stops growing when its homes are full. Build one as soon as the number of people reaches the number of homes',
  granary: 'Good early, and again before a war, because soldiers eat and do not farm',
  barracks: 'Keep one standing in every town that is to give soldiers. A buried one calls nobody up',
  kiln: 'Every new age costs clay, so build it first',
  market: 'Belongs in towns other than the capital, for their goods come by cart',
  well: 'Cheap. Build one in each new town, where people are few',
  shrine: 'Companies raised beside one stand longer before they break',
  stable: 'Riders need metal. The Tamsi need no stable until riders become armoured cars, and neither does a nation whose people work wild horses',
  workshop: 'Without siege crews a wall takes far too long. Miners are the sure answer to a tunnel, so keep one near your oldest town',
  dock: 'Needs open water near the town. A sea road needs a dock at both ends',
  factory: 'Best in the town with the most people. A second one in the same town adds nothing',
  airfield: 'Aircraft without an airfield are lost, so guard it, or build two',
};
export function buildingHint(kind: BuildingKind): string {
  return [`${WHEN[kind]}.`, isGift(kind) && `Buried in a Turning: ${low(GIFTS[kind].gives)}. Each one after that: ${low(GIFTS[kind].again)}.`, !isGift(kind) && 'It cannot be buried in a Turning.', `Takes ${BUILDINGS[kind].time} seconds.`].filter(Boolean).join('\n');
}

/** How to use them well. */
const USE: Record<UnitKind, string> = {
  spears: 'Put them in front, facing the enemy. From the side or behind they break quickly',
  archers: 'Put them behind spears or on a hill. They give ground to anyone slower who comes close',
  riders: 'Send them round to the back of a line, or at carts and fields. Not at spears from the front',
  siege: 'Bring them last, with spears beside them. They are slow, and riders cut them down',
  miners: 'They dig from outside the wall. Leave soldiers with them, for the tunnel falls in when they are driven off',
  ships: 'They need no bread. A few before a port shut it, and only stronger ships or aircraft drive them away',
  planes: 'Right-click any place, and they circle there, come back for fuel and set out again by themselves. They take no ground',
};
/** A multiplier from here on is worth knowing. */
const GOOD = 1.15;
const plural = (kinds: UnitKind[], age: Age): string => listed(kinds.map(k => low(unitAt(k, age).name)));
/** Kinds that a company of this age may meet. `most` is the last age of the match. */
const met = (age: Age): UnitKind[] => UNIT_KINDS.filter(k => UNITS[k].age <= age);
export const strongAgainst = (kind: UnitKind, age: Age): UnitKind[] => met(age).filter(k => (unitAt(kind, age).against[k] ?? 1) >= GOOD);
/** Of aircraft it is enough that somebody can hit them at all, for most cannot. */
export const weakTo = (kind: UnitKind, age: Age): UnitKind[] => met(age).filter(k => (kind === 'planes' ? unitAt(k, age).against.planes !== undefined : (unitAt(k, age).against[kind] ?? 1) >= GOOD) && k !== kind);
export function unitHint(kind: UnitKind, age: Age, most: Age): string {
  const u = unitAt(kind, age), good = strongAgainst(kind, age), bad = weakTo(kind, age), next = FORMS[kind].find(f => f.since > age && f.since <= most && f.name);
  return [`${USE[kind]}.`,
    (good.length || bad.length) && [good.length && `Strong against ${plural(good, age)}.`, bad.length && `Beware of ${plural(bad, age)}.`].filter(Boolean).join(' '),
    `${u.reach ? `They reach ${u.reach} metres.` : 'They fight hand to hand.'} ${u.speed >= 6 ? 'Fast.' : u.speed < 3 ? 'Slow.' : ''}`.trim(),
    next && `They can become ${low(next.name!)} in the ${AGES[next.since].name}.`].filter(Boolean).join('\n');
}
