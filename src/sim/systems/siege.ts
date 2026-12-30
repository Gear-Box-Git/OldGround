/** Walls, storming and what happens to a town that falls. */
import { TAU, dist } from '../core/dmath.ts';
import { BATTLE } from '../data/battle.ts';
import { AGES } from '../data/ages.ts';
import { BALANCE } from '../data/balance.ts';
import { LATER } from '../data/later.ts';
import { flies, unitOf, walks } from '../data/units.ts';
import { boost } from '../effects.ts';
import { allied, atPeace, capitalOf, findCompany, findTown, moundFoot, moundHeight, shapeMound, seconds, stepsOf, TICKS_PER_SECOND, TOWN_RADIUS, WALL_RADIUS, WALL_SECTIONS } from '../geometry.ts';
import { leadsIn } from '../breach.ts';
import { gatesOpen, nearestTown } from '../town.ts';
import { canSee } from '../view.ts';
import type { Company, Goods, Town, World } from '../types.ts';
import { aloft } from './air.ts';
import { wound } from './combat.ts';
import { give } from './movement.ts';
import { ALL, every, lacks, newId, noGoods, pay, type SimContext, type System } from './system.ts';
import { owned } from './towns.ts';
import { breakGift, nothingToDig } from './tunnels.ts';

const S = BATTLE.siege, C = BATTLE.capture;

/** Which wall section faces a point. Section 0 is centred on the south, and they count towards the east. */
export function sectionFacing(town: { x: number; z: number }, x: number, z: number): number {
  // Compare against section directions rather than using atan2, which differs between machines.
  let best = 0, bd = -Infinity;
  for (let i = 0; i < WALL_SECTIONS; i++) {
    const [sx, sz] = SECTION_DIRS[i], d = sx * (x - town.x) + sz * (z - town.z);
    if (d > bd) { bd = d; best = i; }
  }
  return best;
}
const H = Math.sqrt(0.5);
const SECTION_DIRS: readonly (readonly [number, number])[] = [[0, 1], [H, H], [1, 0], [H, -H], [0, -1], [-H, -H], [-1, 0], [-H, H]];
export const sectionAngle = (i: number): number => (i / WALL_SECTIONS) * TAU;

/** How long attackers must hold the square. */
export const STORM_TICKS = seconds(S.storm);

/** The foot of a wall, where attackers are stopped, and where archers wait for it to fall, out of reach of stones. */
const FOOT = TOWN_RADIUS + 5, WAIT = TOWN_RADIUS + 13;

/** What mending all of a town's walls costs. */
export const repairCost = (t: Town): Partial<Goods> => ({ clay: Math.ceil((missing(t) - t.repairs) / S.perClay) });

/** Metres from the middle of a town at which a company with guns can still hit its walls, or 0 for one that has to come up to them. Tanks break walls too, but from close by, because they mean to go in. */
export const gunReach = (c: Company): number => { const u = unitOf(c); return u.reach > 0 && u.siege >= 0.5 && (c.kind === 'siege' || c.kind === 'ships') ? WALL_RADIUS + u.reach : 0; };
/** Guns heavy enough to break what lies under a town. */
export const canCrack = (c: Company): boolean => unitOf(c).cracks === true;
const STRIKES = TOWN_RADIUS + 10;

const missing = (t: Town): number => t.walls.reduce((n, h) => n + AGES[t.age].wall - h, 0);
const enemyNear = (world: World, t: Town): boolean =>
  enemyWithin(world, t, S.enemyNear);
/** With `seen`, only those that the town's owner can see, so that nobody learns from it what the fog hides. */
const enemyWithin = (world: World, t: Town, metres: number, seen = false): boolean =>
  world.companies.some(c => walks(c) && !c.scouts && c.state !== 'broken' && c.state !== 'mustering' && dist(c.x, c.z, t.x, t.z) < metres && !atPeace(world, c.owner, t.owner) && (!seen || canSee(world, t.owner, c)));

export const siege: System = {
  name: 'siege',
  handlers: {
    'repair-walls': {
      check(world, c) {
        const bad = owned(world, c.townId, c.player);
        if (bad) return bad;
        const t = findTown(world, c.townId)!;
        if (t.walls.length === 0) return 'This town has no walls yet';
        if (t.turning) return 'The Turning will raise new walls';
        if (missing(t) - t.repairs < 1) return t.repairs > 0 ? 'The walls are being mended' : 'The walls are sound';
        if (enemyNear(world, t)) return 'Not with the enemy at the walls';
        return lacks(world.players[c.player].goods, repairCost(t));
      },
      run(world, c) { const t = findTown(world, c.townId)!; pay(world.players[c.player].goods, repairCost(t)); t.repairs = missing(t); },
    },
    'ring-bell': {
      check: (world, c) => owned(world, c.townId, c.player) ?? (findTown(world, c.townId)!.age < 3 ? `Needs the ${AGES[3].name}` : wornOut(findTown(world, c.townId)!) ? 'The people have held out for as long as they can. Drive the enemy out of the square first' : null),
      run(world, c, ctx) { const t = findTown(world, c.townId)!; bell(ctx, t, !t.sheltering); },
    },
    crack: {
      check(world, c) {
        const t = findTown(world, c.townId), guns = world.companies.filter(g => g.owner === c.player && c.companyIds.includes(g.id) && g.state !== 'broken');
        if (!guns.length) return 'No company can take that order';
        if (!guns.some(canCrack)) return 'Only heavy guns can crack a mound';
        if (!t) return 'The target is gone';
        return allied(world, t.owner, c.player) ? 'That is a friend' : atPeace(world, t.owner, c.player) ? 'You have a pact with them. End it first' : nothingToDig(t);
      },
      run(world, c) { for (const g of world.companies) if (g.owner === c.player && c.companyIds.includes(g.id) && g.state !== 'broken' && canCrack(g)) give(world, g, { type: 'attack', targetId: c.townId, mound: true }, c.queue); },
    },
    'capture-choice': {
      check(world, c) {
        const t = findTown(world, c.townId);
        if (!t || t.captor !== c.player) return 'There is nothing to decide here';
        return c.choice !== 'keep' && t.capital ? 'It is your capital, so you must keep it' : null;
      },
      run(world, c, ctx) { decide(world, ctx, findTown(world, c.townId)!, c.choice); },
    },
  },

  run(world, ctx) {
    for (const t of [...world.towns]) {
      if (t.captor !== null && world.tick >= choiceEnds(t)) decide(world, ctx, t, 'keep');
      const shut = !gatesOpen(world, t), below: Company[] = [];
      const inside: Company[] = [];
      let defenders = Math.floor(t.people / (t.sheltering ? LATER.bell.townsfolk : S.townsfolk)), throwers = Math.min(t.sheltering ? LATER.bell.throwers : S.throwers, Math.floor(t.people)), shelled = false;
      for (const c of world.companies) {
        if (c.state === 'mustering' || c.state === 'broken' || c.men <= 0) continue;
        const d = dist(c.x, c.z, t.x, t.z);
        const strikes = Math.max(STRIKES, gunReach(c));
        if (d > strikes + 4 || (flies(c) && !aloft(c))) continue;
        if (allied(world, c.owner, t.owner)) { if (d > TOWN_RADIUS + 14 || !walks(c)) continue; defenders += c.men; if (shut && d < TOWN_RADIUS && !unitOf(c).shy) throwers += c.men; continue; }
        // Someone we have a pact with stands by and does nothing, for us or against us.
        if (atPeace(world, c.owner, t.owner)) continue;
        if (shut && d < TOWN_RADIUS + 10 && walks(c)) below.push(c);
        if (!besieges(world, c, t)) continue;
        if (c.order.type === 'attack' && c.order.mound) { if (d < strikes && c.state !== 'fighting' && canCrack(c)) { shelled = true; shell(world, ctx, t, c); } continue; }
        if (shut) { if (d < strikes && c.state !== 'fighting') batter(world, ctx, t, c); }
        else if (d < TOWN_RADIUS - 6 && walks(c)) inside.push(c);
      }
      for (const c of below) {
        const damage = (throwers * S.stones * boost(world, t.owner, 'stones') * (c.kind === 'siege' ? S.roof : 1)) / below.length / TICKS_PER_SECOND;
        wound(c, damage);
        // Nobody rests under a rain of stones, so what combat gave back this tick goes too.
        if (throwers > 0 && c.state !== 'fighting') c.nerve -= BATTLE.nerve.rest / TICKS_PER_SECOND;
        c.nerve -= (damage / unitOf(c).health / c.maxMen) * BATTLE.nerve.casualties * (1 - c.rank * BATTLE.nerve.rank) * boost(world, c.owner, 'nerve-loss');
        if (throwers > 0 && every(world, 20, c.id)) ctx.events.push({ type: 'stones', townId: t.id, targetId: c.id });
      }
      // A town falls when an enemy has held its square for a while and nobody is left to stop them.
      const by = strongest(world, t, inside, defenders);
      if (by !== null) {
        if (t.storm?.by !== by) { t.storm = { by, ticks: 0 }; ctx.events.push({ type: 'storming', townId: t.id, by }); }
        if (++t.storm.ticks >= STORM_TICKS) capture(world, ctx, t, by);
      } else if (t.storm && --t.storm.ticks <= 0) t.storm = null;

      if (t.crack && !shelled) { t.crack -= (LATER.crack.heals * boost(world, t.owner, 'mend')) / TICKS_PER_SECOND; if (t.crack <= 0) delete t.crack; }
      // Without an end to it, an army too small to take the square and a town too weak to clear it would stand there for the rest of the match.
      if (!inside.length) delete t.held;
      else if (t.sheltering) { t.held = (t.held ?? 0) + 1; if (wornOut(t)) bell(ctx, t, false); }
      if (t.sheltering) {
        t.calm = enemyWithin(world, t, LATER.bell.near, true) ? 0 : (t.calm ?? 0) + 1;
        if (t.calm >= seconds(LATER.bell.calm)) bell(ctx, t, false);
      }
      if (t.repairs > 0 && !t.turning && !enemyNear(world, t)) mend(t, boost(world, t.owner, 'mend'));
    }
    for (const c of world.companies) if (walks(c) && c.state !== 'broken' && c.state !== 'mustering') stopAtWalls(world, c);
  },
  onTurned(_world, _ctx, t) { t.repairs = 0; },
  onCapture(_world, _ctx, t) { delete t.crack; delete t.calm; delete t.held; },
};

/** Ticks that a town resists its new owner. Never less than the time to choose what becomes of it. */
export const resists = (world: World, by: number): number => seconds(Math.max(C.choose + 1, BALANCE.town.resists * boost(world, by, 'resist')));

/** When a captured town is kept because nobody chose. */
export const choiceEnds = (t: Town): number => t.chooseBy ?? t.resistsUntil;

/** Sent against a town, or against a company that hides behind its walls. */
function besieges(world: World, c: Company, t: Town): boolean {
  if (c.order.type !== 'attack' || c.scouts) return false;
  if (c.order.targetId === t.id) return true;
  const e = findCompany(world, c.order.targetId);
  return e !== undefined && dist(e.x, e.z, t.x, t.z) < TOWN_RADIUS && allied(world, e.owner, t.owner);
}

/** An attack on the square that does not come through: how many men stand there, and how many it takes against the people and soldiers of the town. Only those that this player sees are counted. Null when there is none, or when the town is falling. */
export function standoff(world: World, t: Town, viewer: number): { by: number; men: number; need: number } | null {
  if (t.storm || !gatesOpen(world, t)) return null;
  let men = 0, by = -1, defenders = Math.floor(t.people / (t.sheltering ? LATER.bell.townsfolk : S.townsfolk));
  for (const c of world.companies) {
    if (c.state === 'mustering' || c.state === 'broken' || !walks(c)) continue;
    const d = dist(c.x, c.z, t.x, t.z);
    if (d > TOWN_RADIUS + 14 || !canSee(world, viewer, c)) continue;
    if (allied(world, c.owner, t.owner)) { if (d <= TOWN_RADIUS + 14) defenders += c.men; } else if (d < TOWN_RADIUS - 6 && c.order.type === 'attack' && c.order.targetId === t.id && !atPeace(world, c.owner, t.owner)) { men += c.men; by = c.owner; }
  }
  return men > 0 ? { by, men, need: Math.floor(defenders * S.odds) + 1 } : null;
}

/** Who holds the square: the side with enough men against the defenders and every other enemy in it, or null. */
function strongest(world: World, t: Town, inside: Company[], defenders: number): number | null {
  const men = world.players.map(() => 0);
  let all = 0;
  for (const c of inside) if (c.order.type === 'attack' && c.order.targetId === t.id) { men[c.owner] += c.men; all += c.men; }
  let best: number | null = null, most = 0;
  for (const p of world.players) {
    const side = world.players.reduce((n, q) => n + (allied(world, p.id, q.id) ? men[q.id] : 0), 0);
    if (men[p.id] === 0 || side <= (defenders + all - side) * S.odds) continue;
    // Allies storm together. The one with most men there takes the town, and an even count changes nothing.
    if (men[p.id] > most || (men[p.id] === most && t.storm?.by === p.id)) { best = p.id; most = men[p.id]; }
  }
  return best;
}

const wornOut = (t: Town): boolean => (t.held ?? 0) >= seconds(LATER.bell.holds);

function bell(ctx: SimContext, t: Town, ringing: boolean): void {
  t.sheltering = ringing;
  if (ringing) t.calm = 0; else delete t.calm;
  ctx.events.push({ type: 'bell', townId: t.id, ringing });
}

/** Heavy guns hit the mound. What lies newest is nearest the top, and goes first. */
function shell(world: World, ctx: SimContext, t: Town, c: Company): void {
  let layer = t.layers.length - 1;
  while (layer >= 0 && t.layers[layer].buried.every(b => b.broken)) layer--;
  if (layer < 0 || t.wagons) { c.order = { type: 'hold' }; c.path = []; return; }
  t.crack = (t.crack ?? 0) + (c.men * unitOf(c).siege * boost(world, c.owner, 'siege')) / TICKS_PER_SECOND;
  if (every(world, 10, c.id)) ctx.events.push({ type: 'mound-hit', townId: t.id, companyId: c.id, share: Math.min(1, t.crack / LATER.crack.gift) });
  if (t.crack < LATER.crack.gift) return;
  breakGift(world, ctx, t, layer, t.layers[layer].buried.findIndex(b => !b.broken), c.owner);
  t.crack = 0;
}

/** Strikes the wall in front, or the section beside it when that is weaker. Where neither leads anywhere, the nearest that does. */
function batter(world: World, ctx: SimContext, t: Town, c: Company): void {
  const at = sectionFacing(t, c.x, c.z);
  // Sections by how far round they are, the near ones first.
  const round = [0, 1, -1, 2, -2, 3, -3, 4].map(k => (at + k + WALL_SECTIONS) % WALL_SECTIONS), leading = (of: number[]): number[] => of.filter(i => leadsIn(world, t, i)), least = (of: number[]): number => of.reduce((a, b) => (t.walls[b] < t.walls[a] ? b : a));
  // Whoever circles above sees where the wall is weakest.
  const beside = flies(c) ? [] : leading(round.slice(0, 3)), s = flies(c) ? least(leading(round)) : beside.length ? least(beside) : round.find(i => leadsIn(world, t, i))!;
  if (t.walls[s] <= 0) return;
  t.walls[s] = Math.max(0, t.walls[s] - (c.men * unitOf(c).siege * boost(world, c.owner, 'siege') * boost(world, t.owner, 'wall-damage')) / TICKS_PER_SECOND);
  if (every(world, 10, c.id)) ctx.events.push({ type: 'wall-hit', townId: t.id, section: s, health: t.walls[s] });
  if (t.walls[s] <= 0) { t.repairs = 0; ctx.events.push({ type: 'breach', townId: t.id, section: s }); }
}

/** Lays paid-for wall, the weakest section first. */
function mend(t: Town, faster: number): void {
  const full = AGES[t.age].wall;
  let s = 0;
  for (let i = 1; i < t.walls.length; i++) if (t.walls[i] < t.walls[s]) s = i;
  const laid = Math.min(t.repairs, full - t.walls[s], (S.laid * faster) / TICKS_PER_SECOND);
  t.walls[s] += laid;
  t.repairs = missing(t) < 0.01 ? 0 : t.repairs - laid;
}

/** A standing wall stops an enemy at its foot. Once a section has fallen, attackers go round to it. */
function stopAtWalls(world: World, c: Company): void {
  for (const t of world.towns) {
    const dx = c.x - t.x, dz = c.z - t.z;
    if (dx > WAIT || dx < -WAIT || dz > WAIT || dz < -WAIT || t.walls.length === 0 || t.turning) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= WAIT || d < 0.01 || allied(world, c.owner, t.owner)) continue;
    const open = gatesOpen(world, t);
    if (!open && unitOf(c).shy && besieges(world, c, t)) {
      // Twice the step they took forwards, so they walk back rather than jump.
      const back = Math.min(WAIT - d, (unitOf(c).speed * 2) / TICKS_PER_SECOND);
      c.x += (dx / d) * back; c.z += (dz / d) * back;
      if (d + back >= FOOT) continue;
    }
    if (d >= FOOT) continue;
    const at = sectionFacing(t, c.x, c.z);
    // Whoever is inside already may stay, or leave by any gate.
    if (open && (d < TOWN_RADIUS || t.walls[at] <= 0)) continue;
    let x = dx / d, z = dz / d;
    if (open && c.state !== 'fighting' && besieges(world, c, t)) {
      let way = 0;
      for (let k = 1; k <= WALL_SECTIONS / 2 && way === 0; k++) {
        const falls = (i: number): boolean => t.walls[i] <= 0 && leadsIn(world, t, i);
        if (falls((at + k) % WALL_SECTIONS)) way = 1;
        else if (falls((at + WALL_SECTIONS - k) % WALL_SECTIONS)) way = -1;
      }
      // Sections count from south towards east: at the south, the next one lies towards +x.
      const step = (unitOf(c).speed * way) / TICKS_PER_SECOND / FOOT, nx = x + z * step, nz = z - x * step, l = Math.sqrt(nx * nx + nz * nz);
      x = nx / l; z = nz / l;
      // The old way led to the spot where it met the wall.
      c.path = [t.x, t.z];
    }
    c.x = t.x + x * FOOT; c.z = t.z + z * FOOT;
  }
}

function capture(world: World, ctx: SimContext, t: Town, by: number): void {
  const from = t.owner;
  ctx.events.push({ type: 'town-captured', townId: t.id, from, by });
  world.roads = world.roads.filter(r => r.a !== t.id && r.b !== t.id);
  t.owner = by; t.was = from; t.turning = null; t.waiting = noGoods(); t.storm = null; t.studies = []; t.repairs = 0; t.free = false; t.sheltering = false;
  t.resistsUntil = world.tick + resists(world, by);
  for (const c of world.companies) if (c.order.type === 'attack' && c.order.targetId === t.id) { c.order = { type: 'hold' }; c.path = []; }
  if (t.capital) {
    t.capital = false;
    // The oldest town left becomes the capital.
    const heir = world.towns.filter(o => o.owner === from && !o.free).sort((a, b) => Number(a.captor !== null) - Number(b.captor !== null) || b.layers.length - a.layers.length || a.id - b.id)[0];
    if (heir) {
      // A town whose fate was still open is needed now, so it is kept.
      heir.capital = true; heir.captor = null;
      for (const g of ['grain', 'timber', 'clay', 'metal'] as const) world.players[from].goods[g] += heir.waiting[g];
      heir.waiting = noGoods();
      world.roads = world.roads.filter(r => r.owner !== from);
    }
  }
  if (!world.towns.some(o => o.owner === by && o.capital)) t.capital = true;
  // The captor has a while to choose. Someone with no other town can only keep it.
  t.captor = t.capital ? null : by; t.chooseBy = world.tick + seconds(C.choose);
  for (const s of ALL) s.onCapture?.(world, ctx, t, from);
}

/** Keep the town, strip it for its gifts and leave a ruin, or free it and gain a friend. */
function decide(world: World, ctx: SimContext, t: Town, choice: 'keep' | 'strip' | 'free'): void {
  const by = t.owner;
  let ruinId: number | null = null;
  t.captor = null;
  if (choice !== 'keep') world.roads = world.roads.filter(r => r.a !== t.id && r.b !== t.id);
  if (choice === 'free') {
    t.free = true; t.resistsUntil = 0;
    // Companies called up here have to go home somewhere else.
    const capital = capitalOf(world, by);
    if (capital) for (const c of world.companies) if (c.owner === by && c.homeId === t.id) c.homeId = capital.id;
  }
  if (choice === 'strip') {
    const capital = capitalOf(world, by);
    let left: number = C.strip;
    // The newest gifts are nearest the top.
    for (let l = t.layers.length - 1; l >= 0; l--) for (let i = t.layers[l].buried.length - 1; i >= 0 && left > 0; i--) {
      const b = t.layers[l].buried[i];
      if (b.broken) continue;
      left--;
      t.layers[l].buried.splice(i, 1);
      const into = capital?.layers.reduce((a, b) => (b.buried.length < a.buried.length ? b : a), capital.layers[0]);
      if (into) into.buried.push({ kind: b.kind, broken: false, studied: b.studied });
      else for (const g of ['grain', 'timber', 'clay', 'metal'] as const) world.players[by].goods[g] += C.giftWorth;
    }
    // Wagons leave no mound behind. What was in the others burns with them.
    if (!t.wagons) {
      ruinId = newId(world);
      // The steps of a Keth town are bare earth now, like the ground they were cut into.
      const baseHeight = t.baseHeight + moundHeight(t.steps ?? 0);
      if (t.steps) shapeMound(world.map, t.x, t.z, baseHeight, t.layers.length);
      world.ruins.push({ id: ruinId, name: t.name, was: t.was ?? null, x: t.x, z: t.z, baseHeight, layers: t.layers, until: world.tick + resists(world, by) });
    }
    if (t.wagons && t.seat !== undefined) world.players[t.seat].burned = { name: t.name, x: t.x, z: t.z, layers: t.layers };
    world.towns = world.towns.filter(o => o !== t);
    // Half its people come along. The rest are gone.
    const refuge = nearestTown(world, by, t.x, t.z);
    if (refuge) refuge.people += Math.floor(t.people / 2);
    ctx.events.push({ type: 'terrain-changed', x: t.x, z: t.z, radius: moundFoot(stepsOf(t)) + 12 });
  }
  ctx.events.push({ type: 'capture-decided', townId: t.id, by, choice, ruinId });
}
