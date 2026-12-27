/** New gear for old companies, and pay for standing ones. */
import { dist } from '../core/dmath.ts';
import { AGES } from '../data/ages.ts';
import { LATER } from '../data/later.ts';
import { unitAt, unitOf, walks } from '../data/units.ts';
import { atPeace, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { GOODS, type Company, type EntityId, type Goods, type PlayerId, type Town, type World } from '../types.ts';
import { canSee } from '../view.ts';
import { isShip, quaysOf } from '../water.ts';
import { aloft } from './air.ts';
import { musterCost } from './combat.ts';
import { every, lacks, noGoods, pay, type System } from './system.ts';
import { owned } from './towns.ts';

const R = LATER.refit, S = LATER.standing;
/** People who stay at home whatever happens. */
const STAY = 4;

/** The town that can refit a company where it stands: the one near it with the newest gear. For boats its harbour counts, which may lie further out. */
function townFor(world: World, c: Company): Town | undefined {
  let best: Town | undefined;
  for (const t of world.towns) if (owned(world, t.id, c.owner) === null && !t.turning && (dist(t.x, t.z, c.x, c.z) < R.near || (isShip(c) && quaysOf(world.map, t).some(q => dist(q.x, q.z, c.x, c.z) < R.harbour))) && (!best || t.age > best.age)) best = t;
  return best;
}
const enemyNear = (world: World, t: Town): boolean => world.companies.some(e => !e.scouts && walks(e) && e.state !== 'broken' && e.state !== 'mustering' && !atPeace(world, e.owner, t.owner) && dist(e.x, e.z, t.x, t.z) < R.clear && canSee(world, t.owner, e));

/** Whether a town of this age has something better for a company than what it carries. */
export const outdated = (c: Company, age: number): boolean => !c.scouts && age > c.gear && unitAt(c.kind, age as Town['age']) !== unitOf(c);

/** What a refit brings one company, or why it cannot have one. */
export function refitOffer(world: World, c: Company): { town: Town; cost: Partial<Goods>; men: number; better: boolean } | string {
  if (c.scouts) return 'Scouts carry all they need';
  if (c.state === 'mustering') return 'They are getting ready';
  if (c.state === 'broken') return 'They are running for their lives';
  if (c.state === 'fighting') return 'They are fighting';
  if (c.state === 'digging') return 'They are digging';
  if (aloft(c)) return 'They are in the air';
  const t = townFor(world, c);
  if (!t) return 'Bring them to one of your towns first';
  if (t.age < 3) return `${t.name} must reach the ${AGES[3].name} first`;
  if (enemyNear(world, t)) return 'Not with the enemy so near';
  const better = outdated(c, t.age), missing = c.maxMen - c.men, men = Math.max(0, Math.min(missing, Math.floor(t.people) - STAY));
  if (!better && missing === 0) return t.age > c.gear ? 'Nothing better is known yet' : `${t.name} has nothing newer for them`;
  if (!better && men === 0) return `Nobody in ${t.name} can be spared`;
  const full = musterCost(world, c.owner, c.kind, better ? t.age : c.gear, c.standing), share = men / c.maxMen + (better ? (c.men / c.maxMen) * R.share : 0), cost: Partial<Goods> = {};
  for (const g of GOODS) if (full[g]) cost[g] = Math.ceil(full[g] * share);
  return { town: t, cost, men, better };
}

const mine = (world: World, ids: readonly EntityId[], player: PlayerId): Company[] => world.companies.filter(c => c.owner === player && ids.includes(c.id));

/** What the companies that can be refitted would cost together, and how many they are. */
export function refitBill(world: World, group: readonly Company[]): { cost: Goods; many: number; better: number } {
  const cost = noGoods();
  let many = 0, better = 0;
  for (const c of group) { const o = refitOffer(world, c); if (typeof o === 'string') continue; many++; if (o.better) better++; for (const g of GOODS) cost[g] += o.cost[g] ?? 0; }
  return { cost, many, better };
}

export const refit: System = {
  name: 'refit',
  handlers: {
    refit: {
      check(world, c) {
        const offers = mine(world, c.companyIds, c.player).map(g => refitOffer(world, g));
        if (!offers.length) return 'No company can take that order';
        let why: string | null = null;
        // One that can be paid for is enough. The rest wait for more goods.
        for (const o of offers) { const no = typeof o === 'string' ? o : lacks(world.players[c.player].goods, o.cost); if (no === null) return null; if (why === null || typeof o !== 'string') why = no; }
        return why;
      },
      run(world, c) {
        const store = world.players[c.player].goods;
        for (const g of mine(world, c.companyIds, c.player)) {
          const o = refitOffer(world, g);
          if (typeof o === 'string' || lacks(store, o.cost)) continue;
          pay(store, o.cost);
          o.town.people -= o.men; g.men += o.men;
          if (g.men === g.maxMen) g.wound = 0;
          if (o.better) g.refit = o.town.age;
          g.order = { type: 'hold' }; g.queue = []; g.path = []; g.charging = false;
          g.state = 'mustering'; g.timer = seconds(R.seconds);
        }
      },
    },
  },

  run(world, ctx) {
    for (const c of world.companies) {
      // Out of patience: they walk home, and only pay stops them.
      if (c.unpaid !== undefined && c.unpaid >= S.patience * TICKS_PER_SECOND && c.state !== 'broken' && c.state !== 'mustering' && c.order.type !== 'home') { c.order = { type: 'home' }; c.queue = []; c.path = []; c.charging = false; }
      if (!c.standing || c.scouts || !every(world, seconds(S.every), c.id * 7)) continue;
      const store = world.players[c.owner].goods, due: Partial<Goods> = {}, part = ((c.men / c.maxMen) * S.every) / 60;
      due.grain = S.pay.grain * part; due.metal = S.pay.metal * part;
      if (!lacks(store, due)) { pay(store, due); delete c.unpaid; continue; }
      if (!c.unpaid) ctx.events.push({ type: 'unpaid', companyId: c.id, owner: c.owner });
      c.unpaid = (c.unpaid ?? 0) + seconds(S.every);
      if (c.state === 'broken' || c.state === 'mustering') continue;
      c.nerve -= S.shaken;
    }
  },

  // Nobody is refitted in a town that has fallen.
  onCapture(world, _ctx, t) {
    for (const c of world.companies) if (c.refit !== undefined && c.owner !== t.owner && dist(c.x, c.z, t.x, t.z) < R.near && !townFor(world, c)) { delete c.refit; c.state = 'ready'; c.timer = 0; }
  },
};
