/** The land beyond your towns: old mounds to settle, lookouts to build, and the rare goods your people work. */
import { BALANCE } from '../sim/data/balance.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { RARES_DATA } from '../sim/data/rares.ts';
import { dist } from '../sim/core/dmath.ts';
import { lookoutsAllowed } from '../sim/systems/lookouts.ts';
import { atPeace } from '../sim/geometry.ts';
import { settleCost } from '../sim/systems/ruins.ts';
import { RARES, type Rare, type Ruin, type Town } from '../sim/types.ts';
import { canSee, knownLookouts, knowsDeposit, knowsRuin, readsRuin } from '../sim/view.ts';
import { groundAt } from '../render/ground.ts';
import { myCapital, price } from './actions.ts';
import type { CommandBody } from '../sim/index.ts';
import { signOf, sitesFor } from './sites.ts';
import { count, el, listed, tip } from './dom.ts';
import type { Offers } from './offers.ts';
import type { Game, Panel, Placement, Spot } from './panel.ts';
import { pinTo } from './pins.ts';

/** Settlers come from the town with the most people at home, so that a capital which has sent its people to war holds nothing up. */
const sender = (game: Game): Town | undefined => {
  const home = myCapital(game), need = BALANCE.town.settlers + 6;
  if (!home || home.people >= need) return home;
  return game.world.towns.filter(t => t.owner === game.me && !t.free && t.people >= need && t.captor === null && game.world.tick >= t.resistsUntil).sort((a, b) => b.people - a.people)[0] ?? home;
};
const isRare = (good: string): good is Rare => (RARES as readonly string[]).includes(good);
const whole = (r: Ruin): string[] => r.layers.flatMap(l => l.buried.filter(b => !b.broken).map(b => GIFTS[b.kind].name.toLowerCase()));
const deep = (r: Ruin): string => `${r.layers.length === 1 ? 'one age' : `${count(r.layers.length)} ages`} deep`;
/** What a player may say of a ruin: its depth shows from afar, what is in it only from near by. */
export function ruinHolds(game: Game, r: Ruin): string {
  const gifts = whole(r);
  if (!readsRuin(game.world, game.me, r)) return `It is ${deep(r)}. ${game.world.companies.some(c => c.owner === game.me && dist(c.x, c.z, r.x, r.z) < BALANCE.ruin.reach) ? 'Climb to the top' : 'Send someone'} to see what is buried there`;
  return gifts.length ? `Under it: ${listed(gifts)}` : 'Nothing whole is left under it';
}
const nearestRuin = (game: Game, at: Spot, most = Infinity): Ruin | null => {
  let best: Ruin | null = null, near = most;
  for (const r of game.world.ruins) if (knowsRuin(game.world, game.me, r)) { const d = dist(r.x, r.z, at.x, at.z); if (d < near) { near = d; best = r; } }
  return best;
};

/** The order to settle the old mound under a point, or null when there is none there. */
export const mound = (at: Spot, game: Game, reach = 34): CommandBody | null => { const r = nearestRuin(game, at, reach), from = sender(game); return r && from ? { type: 'settle-ruin', fromId: from.id, ruinId: r.id } : null; };
const RUIN: Placement = {
  name: 'ruin', size: 34, ask: 'Choose an old mound', ready: 'Your people can move in. Click to settle it', none: 'Point at an old mound',
  body: (at, game) => mound(at, game, 45),
};
const TOWER: Placement = {
  name: 'lookout', size: 6, ask: 'Choose where the lookout will stand. High ground sees furthest', ready: 'This is a good place. Click to build it',
  body: at => ({ type: 'build-lookout', x: Math.round(at.x), z: Math.round(at.z) }),
};

/** Why a player can keep no more lookouts than now. */
const full = (game: Game): string | undefined => { const most = lookoutsAllowed(game.world, game.me); return game.world.lookouts.filter(l => l.owner === game.me).length >= most ? `You can keep ${most} lookouts: ${BALANCE.lookout.perTown} for each town` : undefined; };

export const landOffers: Offers = (game, on) => {
  const { world, me } = game, home = sender(game), cost = `Costs ${price(settleCost(world, me))}, and ${BALANCE.town.settlers} people move there`;
  const mine = world.lookouts.filter(l => l.owner === me).length, most = lookoutsAllowed(world, me);
  const tower = { id: 'build-lookout', label: 'Lookout', about: `A tower that sees far, and what it sees is your land until somebody burns it. You have ${mine} of ${most}. Costs ${price(BALANCE.lookout.cost)}`, does: () => { const why = full(game); if (why) game.tell(why, { bad: true }); else game.placing = TOWER; },
    never: full(game) };
  if (on.type === 'army') {
    const lead = on.companies[0], r = lead ? nearestRuin(game, lead, BALANCE.ruin.reach) : null;
    return [...(r && home ? [{ id: 'settle-here', label: `Settle ${r.name}`, about: `${ruinHolds(game, r)}. ${cost}`, does: { type: 'settle-ruin' as const, fromId: home.id, ruinId: r.id } }] : []),
      ...(on.companies.some(c => !c.scouts) ? [tower] : [])];
  }
  if (on.type !== 'nation') return [];
  return [...(world.ruins.some(r => knowsRuin(world, me, r)) ? [{ id: 'settle-ruin', label: 'Settle ruin', about: `A town on an old mound stands high from the start, and every gift below is yours. Send scouts or a company there first, unless it lies in your land. ${cost}`, does: RUIN }] : []), tower];
};

/** Tags on the land, and the rare goods you have, under the store. */
export class LandPanel implements Panel {
  readonly root = el('div');
  private readonly pins = el('div', 'tags');
  private readonly rares = el('div', 'rares');
  private readonly tags = new Map<string, HTMLElement>();
  private readonly about = new WeakMap<HTMLElement, string>();
  private shown = '';

  constructor() { this.root.append(this.pins, this.rares); }

  update(game: Game): void {
    const now = game.world.players[game.me].rares, key = now.join();
    if (key === this.shown) return;
    this.shown = key;
    this.rares.replaceChildren(...now.map(r => tip(el('span', `card rare ${r}`, el('i'), RARES_DATA[r].name), () => `${RARES_DATA[r].does}. It is yours while your people work it and the road home is open`)));
  }

  frame(game: Game): void {
    const { world, me } = game, used = new Set<string>(), ally = (o: number): boolean => world.players[o].team === world.players[me].team;
    const pin = (key: string, text: string, x: number, up: number, z: number, cls = '', about = ''): void => {
      const t = pinTo(this.pins, this.tags, used, game, key, text, x, groundAt(world.map, x, z) + up, z, about ? `${cls} tells` : cls);
      if (t && about) { this.about.set(t, about); if (t.dataset.tip === undefined) tip(t, () => this.about.get(t) ?? ''); }
    };
    if (game.cutTown === null) {
      for (const r of world.ruins) if (knowsRuin(world, me, r)) { const n = whole(r).length; pin(`r${r.id}`, readsRuin(world, me, r) ? `${r.name}, ${n === 0 ? 'nothing left' : `${count(n)} gift${n > 1 ? 's' : ''}`}` : `${r.name}, ${deep(r)}`, r.x, 8, r.z, 'dark', `An old mound that nobody lives on. ${ruinHolds(game, r)}. Right-click it to send someone there. Then your people can settle it, and every gift below is yours`); }
      for (const l of knownLookouts(world, me)) {
        const burns = l.health < BALANCE.lookout.health && world.companies.some(c => !c.scouts && c.owner !== l.owner && c.state !== 'broken' && dist(c.x, c.z, l.x, l.z) < 12);
        if (burns) pin(`l${l.id}`, 'Lookout on fire', l.x, 16, l.z, ally(l.owner) ? 'red' : 'dark');
        else if (l.progress < 1) pin(`l${l.id}`, `Lookout, ${Math.round(l.progress * 100)}%`, l.x, 11, l.z, ally(l.owner) ? 'dark' : 'red');
        else if (!ally(l.owner)) pin(`l${l.id}`, atPeace(world, l.owner, me) ? `Lookout of ${world.players[l.owner].name}` : 'Enemy lookout', l.x, 16, l.z, atPeace(world, l.owner, me) ? 'dark' : 'red');
      }
      for (const d of world.map.deposits) if (isRare(d.good) && knowsDeposit(world, me, d)) {
        // Who works it shows only while you can see it.
        const by = world.towns.find(t => (ally(t.owner) || canSee(world, me, d2(d, t.owner))) && t.worksites.some(s => s.workers > 0 && s.x === d.x && s.z === d.z));
        pin(`d${d.id}`, by ? `${RARES_DATA[d.good].name}, ${by.owner === me ? 'yours' : world.players[by.owner].name}` : RARES_DATA[d.good].name, d.x, 6, d.z, by && !ally(by.owner) ? 'red' : '',
          `${RARES_DATA[d.good].does}. ${by?.owner === me ? 'Your people work it' : `Found a town near by, but not on top of it, and your people work it, once ${BALANCE.rares.least} live there and a road leads to your capital`}`);
      }
    }
    for (const s of (game.placing && sitesFor(game)?.best) || []) pin(`b${s.x},${s.z}`, signOf(s), s.x, 2, s.z, 'dark');
    for (const [k, t] of this.tags) if (!used.has(k)) { t.remove(); this.tags.delete(k); }
  }
}
const d2 = (at: Spot, owner: number): { owner: number; x: number; z: number } => ({ owner, x: at.x, z: at.z });
