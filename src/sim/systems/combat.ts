/**
 * Calling up, fighting, nerve and running home.
 *
 * While a company is in a fight its state is 'fighting' and this system moves it:
 * it steps out to meet an enemy, crosses weapons, makes room for friends or, with
 * bows, gives ground. The movement system moves everyone else.
 */
import { clamp, dist, len } from '../core/dmath.ts';
import { AGES } from '../data/ages.ts';
import { BALANCE } from '../data/balance.ts';
import { BATTLE as B } from '../data/battle.ts';
import { LATER } from '../data/later.ts';
import { flies, unitAt, unitOf } from '../data/units.ts';
import { boost, boosts } from '../effects.ts';
import { allied, atPeace, cellOf, findCart, findCompany, findTown, heightAt, inside, seconds, TICKS_PER_SECOND, TOWN_RADIUS } from '../geometry.ts';
import { canStand } from '../path.ts';
import { addCompany } from '../spawn.ts';
import { hasMounts, countBuildings, gatesOpen, giftLevel, homesIn, peopleOf } from '../town.ts';
import type { Age, Company, Goods, Town, UnitKind, World } from '../types.ts';
import { footing, isFord, isShip, portFor, quaysOf } from '../water.ts';
import { aloft, hangarFull } from './air.ts';
import { isHungry } from './supply.ts';
import { owned } from './towns.ts';
import { lacks, NOT_YET, pay, priced, type SimContext, type System } from './system.ts';

export const fullStrength = (world: World, player: number): boolean => world.companies.filter(c => c.owner === player && !c.scouts).length >= BALANCE.muster.most;
/** What a company costs this nation in a town of this age. */
export const musterCost = (world: World, player: number, kind: UnitKind, age: Age, standing = false): Partial<Goods> => { const u = unitAt(kind, age); return priced(u.cost, boost(world, player, 'muster-cost') * (u.engine ? boost(world, player, 'fuel') : 1) * (standing ? LATER.standing.dear : 1)); };

type How = 'melee' | 'shoot' | 'meet';
/** What a company does about an enemy this tick. `at` is the enemy's place in world.companies. */
interface Fight { at: number; how: How; d: number }

const DT = 1 / TICKS_PER_SECOND;

export const combat: System = {
  name: 'combat',
  handlers: {
    muster: {
      check(world, c) {
        const t = findTown(world, c.townId), u = t && unitAt(c.kind, t.age);
        const bad = owned(world, c.townId, c.player);
        if (bad || !t) return bad;
        if (!u) return 'Nobody knows that trade';
        if (u.soon) return NOT_YET;
        if (c.standing && t.age < 3) return `Standing troops need the ${AGES[3].name}`;
        if (t.age < u.age) return `Needs the ${AGES[u.age].name}`;
        if (countBuildings(t, u.from) === 0 && !hasMounts(world, c.player, c.kind, t.age)) return `Needs ${u.from === 'airfield' ? 'an' : 'a'} ${u.from}`;
        if (flies(c) && hangarFull(world, t)) return `An airfield holds ${LATER.air.wings} companies. Build another`;
        if (homesIn(t) < u.men + 4) return `Needs ${u.men + 4} people at home. Build a house first`;
        if (t.people < u.men + 4) return `Needs ${u.men + 4} people at home`;
        if (fullStrength(world, c.player)) return `${BALANCE.muster.most} companies is the most`;
        return lacks(world.players[c.player].goods, musterCost(world, c.player, c.kind, t.age, c.standing));
      },
      run(world, c, ctx) {
        const t = findTown(world, c.townId)!, u = unitAt(c.kind, t.age);
        pay(world.players[c.player].goods, musterCost(world, c.player, c.kind, t.age, c.standing));
        t.people -= u.men;
        const company = addCompany(world, ctx, t, c.kind, c.standing, Math.min(3, giftLevel(t, 'barracks') + (c.standing ? LATER.standing.rank : 0)));
        company.state = 'mustering'; company.timer = seconds(BALANCE.muster.seconds * boost(world, c.player, 'muster-time'));
        if (countBuildings(t, 'shrine') > 0) company.nerve = 115;
      },
    },
  },

  run(world, ctx) {
    const all = world.companies, n = all.length, moving = world.towns.some(t => t.trek);
    for (const c of all) {
      if (c.state !== 'mustering') continue;
      // Whoever is being called up in a town on the road rides along, and is ready once it camps.
      if (moving) { const t = findTown(world, c.homeId); if (t?.trek && t.trek.at >= 0) { c.x = t.x; c.z = t.z; continue; } }
      if (--c.timer > 0) continue;
      c.state = 'ready'; c.timer = 0;
      if (c.refit === undefined) { ctx.events.push({ type: 'mustered', companyId: c.id }); continue; }
      c.gear = c.refit; delete c.refit;
      ctx.events.push({ type: 'refitted', companyId: c.id, gear: c.gear });
    }
    if (n === 0) return;

    const strength = boosts(world, 'power'), loses = boosts(world, 'nerve-loss'), wheel = boosts(world, 'turn');
    const friends = world.players.map((_, a) => world.players.map((_, b) => atPeace(world, a, b)));
    const shelter = all.map(c => shelterOf(world, c));
    for (const c of all) if (c.charging) aimCharge(world, c, friends[c.owner]);

    // Everything is worked out from the same moment and applied afterwards, so list order gives nobody the first blow.
    for (const c of all) if (c.order.type !== 'hold') delete c.post; else c.post ??= { x: c.x, z: c.z };
    const fights = all.map((_, i) => choose(world, ctx, i, friends[all[i].owner], shelter));
    const met = new Int32Array(n).fill(-1);
    fights.forEach((f, i) => { if (f?.how === 'melee' && all[f.at].state !== 'broken') { if (met[f.at] < 0) met[f.at] = i; } });
    const held = all.map((c, i) => isHeld(c, all, fights[i], met[i]));

    const hurt = new Float64Array(n), shaken = new Float64Array(n), most = new Float64Array(n), by = new Int32Array(n).fill(-1);
    const stepX = new Float64Array(n), stepZ = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = all[i], f = fights[i], u = unitOf(c);
      // Nobody has to stand still to shoot at aircraft, and they never stand still themselves.
      if (!f || (!held[i] && all[f.at].state !== 'broken' && !flies(c) && !flies(all[f.at]))) continue;
      const e = all[f.at], eu = unitOf(e), j = f.at, ex = e.x - c.x, ez = e.z - c.z, l = f.d > 0.01 ? f.d : 1;

      let retreating = false;
      if (held[i]) {
        if (f.how === 'meet') { const s = Math.min(u.speed * DT, Math.max(0, f.d - B.stand)); stepX[i] += (ex / l) * s; stepZ[i] += (ez / l) * s; }
        else if (f.how === 'melee') {
          const s = clamp(f.d - B.stand, -0.05, u.speed * DT * 0.5);
          stepX[i] += (ex / l) * s; stepZ[i] += (ez / l) * s;
        } else retreating = u.shy === true && shelter[i] === 0 && giveGround(world, ctx, c, friends[c.owner], stepX, stepZ, i);
      }
      if (f.how === 'meet') continue;

      const close = f.how === 'melee', high = footing(world.map, c) - footing(world.map, e);
      // How squarely the enemy faces us: 1 in front, 0 at the side, -1 behind.
      const square = f.d > 0.01 ? -(e.fx * ex + e.fz * ez) / f.d : 1, side = square > 0.35 ? 0 : square > -0.4 ? 1 : 2;
      const strikers = close ? Math.min(c.men, c.frontage * B.ranks) : c.men;
      let power = (close ? u.melee : u.ranged) * (u.against[e.kind] ?? 1) * strength[c.owner] * (1 + c.rank * B.rankPower) * (close ? B.flank : B.arrowFlank)[side];
      power *= 1 + clamp(high * B.high * (c.kind === 'riders' && high < 0 ? 2 : 1), B.highMin * (c.kind === 'riders' ? 2 : 1), B.highMax);
      if (e.state === 'broken') power *= B.fleeing;
      if (retreating) power *= B.giveGround.power;
      if (!close && shelter[j] > 0) power *= B.siege.cover;
      if (close && c.charging) {
        if (c.timer <= -seconds(B.charge.runUp)) {
          c.timer = seconds(B.charge.seconds);
          if (c.kind === 'riders' && !u.engine && e.kind === 'spears' && side === 0) shaken[i] += B.charge.onSpears;
          else shaken[j] += u.charge * B.flank[side];
        }
        if (c.timer > 0) power *= B.charge.power;
      }
      const damage = strikers * power * DT;
      hurt[j] += damage;
      if (damage > most[j]) { most[j] = damage; by[j] = i; }
      shaken[j] += (damage / eu.health / e.maxMen) * B.nerve.casualties + (close ? B.pressure[side] * Math.min(1, strikers / 8) * DT : 0);
      if (close) { if (world.tick % 12 === c.id % 12) ctx.events.push({ type: 'clash', aId: c.id, bId: e.id, x: (c.x + e.x) / 2, z: (c.z + e.z) / 2 }); }
      else if (world.tick % 25 === c.id % 25) ctx.events.push({ type: 'volley', companyId: c.id, targetId: e.id });
    }
    makeRoom(all, friends, fights, held, stepX, stepZ);

    const breaking: Company[] = [], fell = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const c = all[i], f = fights[i];
      if (c.state === 'mustering') continue;
      if (hurt[i] > 0) fell[i] = wound(c, hurt[i]);
      else if (!isHungry(c) && c.nerve < 100 && !held[i]) c.nerve = Math.min(100, c.nerve + B.nerve.rest * DT);
      c.nerve -= shaken[i] * width(c) * (1 - c.rank * B.nerve.rank) * loses[c.owner];
      if (isHungry(c)) c.nerve -= (c.bread <= 0 ? B.nerve.starving : B.nerve.hungry) * DT * loses[c.owner];
      if (c.state === 'broken') continue;

      tireOfCharging(c, f?.how === 'melee' && held[i]);
      if (stepX[i] !== 0 || stepZ[i] !== 0) shift(world, ctx, c, stepX[i], stepZ[i]);
      if (held[i]) {
        const e = all[f ? f.at : met[i]];
        turnTo(c, e.x - c.x, e.z - c.z, wheel[c.owner]);
        if (c.state !== 'fighting') { c.state = 'fighting'; c.record.fights++; }
        c.path = [];
      } else if (c.state === 'fighting') c.state = 'ready';
      // Shaken aircraft turn for home by themselves (air.ts).
      if (c.nerve <= 0 && c.men > 0) { if (flies(c)) c.nerve = 1; else breaking.push(c); }
    }
    for (let i = 0; i < n; i++) if (fell[i] > 0) credit(world, ctx, all[by[i]], fell[i]);
    for (const c of breaking) breakCompany(world, ctx, c, friends[c.owner], loses[c.owner]);
    reap(world, ctx);
  },
};

/** How much wider than usual a company stands, counted in men who can strike. */
function width(c: Company): number {
  const usual = Math.min(c.maxMen, unitOf(c).frontage * B.ranks);
  return clamp(Math.min(c.maxMen, c.frontage * B.ranks) / usual, B.wideMin, B.wideMax);
}

/** Whether a company can walk straight to a spot, so that nobody stares across a river. */
function clearWay(world: World, ctx: SimContext, kind: UnitKind, ax: number, az: number, bx: number, bz: number): boolean {
  const steps = Math.ceil(dist(ax, az, bx, bz) / 2);
  for (let i = 1; i < steps; i++) if (!canStand(world, ctx, ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps, kind)) return false;
  return true;
}

/** Takes damage and returns how many men fell. */
export function wound(c: Company, damage: number): number {
  c.wound += damage / unitOf(c).health;
  const fallen = Math.min(c.men, Math.floor(c.wound));
  c.men -= fallen; c.wound -= Math.floor(c.wound);
  return fallen;
}

/** Men felled count towards the next rank. */
export function credit(world: World, ctx: SimContext, c: Company, fallen: number): void {
  c.record.felled += fallen;
  const learns = boost(world, c.owner, 'learning');
  while (c.rank < 3 && c.record.felled * learns >= B.felled[c.rank + 1]) { c.rank++; ctx.events.push({ type: 'ranked', companyId: c.id, rank: c.rank }); }
}

/** The town whose shut walls a company stands behind, or 0. */
function shelterOf(world: World, c: Company): number {
  for (const t of world.towns) if (!gatesOpen(t) && dist(t.x, t.z, c.x, c.z) < TOWN_RADIUS && allied(world, t.owner, c.owner)) return t.id;
  return 0;
}

const sees = (world: World, player: number, x: number, z: number): boolean => world.players[player].sight[cellOf(world.map, x, z)] === 2;

/** The enemy a company deals with this tick: one it can strike, else one it can shoot, else one it should go and meet. */
function choose(world: World, ctx: SimContext, i: number, friend: boolean[], shelter: number[]): Fight | null {
  const all = world.companies, c = all[i], u = unitOf(c), o = c.order;
  if (c.state === 'mustering' || c.state === 'broken' || c.state === 'digging' || c.men <= 0 || o.type === 'home' || (flies(c) && !aloft(c))) return null;
  const target = o.type === 'attack' ? o.targetId : 0, y = u.reach > 0 ? footing(world.map, c) : 0, boat = isShip(c);
  const meets = !u.shy && !flies(c) && c.kind !== 'siege' && c.kind !== 'miners' && o.type !== 'move' && shelter[i] === 0 ? (o.type === 'guard' ? B.guardMeet : B.meet) : 0;
  // A company sent after another is not drawn off by whoever it passes.
  const chasing = target > 0 && all.some(x => x.id === target);
  // Steps out only so far from its post, or from what it guards.
  const ward = o.type === 'guard' ? findCompany(world, o.targetId) ?? findTown(world, o.targetId) ?? findCart(world, o.targetId) : undefined;
  const post = ward ?? c.post, hunts = meets > 0 && c.kind === 'riders' && o.type === 'hold';
  const far = Math.max(B.contact, hunts ? B.hunt : meets, u.reach > 0 ? u.reach + B.highReachMax : 0);
  // Guns sent against a town leave its soldiers to others while there is a wall or a mound to hit.
  const town = c.kind === 'siege' && target > 0 ? findTown(world, target) : undefined, shells = town !== undefined && ((o.type === 'attack' && o.mound === true) || !gatesOpen(town));
  let strike = -1, strikeScore = Infinity, shoot = -1, shootScore = Infinity, meet = -1, meetD = Infinity;
  for (let j = 0; j < all.length; j++) {
    const e = all[j];
    if (friend[e.owner] || e.state === 'mustering' || e.men <= 0) continue;
    // Only some weapons reach the sky, and nothing on an airfield can be got at but the airfield.
    if (flies(e) && (!aloft(e) || !u.against.planes)) continue;
    const dx = e.x - c.x, dz = e.z - c.z;
    if (dx > far || dx < -far || dz > far || dz < -far) continue;
    const d = len(dx, dz), broken = e.state === 'broken', walled = shelter[i] !== shelter[j] || (boat !== isShip(e) && !isFord(world.map, e.x, e.z) && !isFord(world.map, c.x, c.z));
    if (d < B.contact && !walled && !flies(c) && !flies(e)) {
      // Keep to the enemy in front, leave the broken alone, and prefer the one we were sent for.
      const s = d + (broken ? 30 : 0) - (e.id === target ? 6 : 0) + (c.fx * dx + c.fz * dz < 0 ? 5 : 0);
      if (s < strikeScore) { strikeScore = s; strike = j; }
    } else if (u.reach > 0) {
      if (shells) continue;
      if (d > u.reach + clamp((y - footing(world.map, e)) * B.highReach, -10, B.highReachMax) || (d > B.blind && !sees(world, c.owner, e.x, e.z))) continue;
      const s = d + (broken ? 60 : 0) - (e.id === target ? 100 : 0) - ((u.against[e.kind] ?? 1) > 1 ? 10 : 0) + (shelter[j] > 0 ? 15 : 0);
      if (s < shootScore) { shootScore = s; shoot = j; }
    } else if (meets > 0 && d < meetD && !broken && !walled && !chasing) {
      const most = hunts && unitOf(e).shy && e.state === 'fighting' && sees(world, c.owner, e.x, e.z) ? B.hunt : meets;
      if (d < most && (!post || dist(post.x, post.z, e.x, e.z) < most + 4) && clearWay(world, ctx, c.kind, c.x, c.z, e.x, e.z)) { meetD = d; meet = j; }
    }
  }
  const at = strike >= 0 && (all[strike].state !== 'broken' || shoot < 0) ? strike : shoot >= 0 ? shoot : meet;
  if (at < 0) return null;
  return { at, how: at === strike ? 'melee' : at === shoot ? 'shoot' : 'meet', d: dist(c.x, c.z, all[at].x, all[at].z) };
}

/**
 * Whether a fight keeps a company where it is. One ordered away may leave, and
 * shows its back as it goes. One ordered forward cannot march through an enemy.
 */
function isHeld(c: Company, all: Company[], f: Fight | null, met: number): boolean {
  if (c.state === 'mustering' || c.state === 'broken' || c.state === 'digging' || c.men <= 0 || c.order.type === 'home') return false;
  if (flies(c)) return false;
  const own = f && all[f.at].state !== 'broken' && !flies(all[f.at]) ? f : null;
  if (c.order.type === 'move') {
    const e = own?.how === 'melee' ? all[own.at] : met >= 0 ? all[met] : null;
    if (!e) return false;
    const x = c.path.length ? c.path[0] : c.order.x, z = c.path.length ? c.path[1] : c.order.z;
    return (x - c.x) * (e.x - c.x) + (z - c.z) * (e.z - c.z) > 0;
  }
  return own !== null || met >= 0;
}

/** Archers walk backwards from slower enemies, unless they hold higher ground or stand in their own town. */
function giveGround(world: World, ctx: SimContext, c: Company, friend: boolean[], sx: Float64Array, sz: Float64Array, i: number): boolean {
  const G = B.giveGround;
  let near: Company | null = null, nd: number = G.near;
  for (const e of world.companies) {
    if (friend[e.owner] || e.state === 'mustering' || e.state === 'broken' || flies(e) || unitOf(e).shy || unitOf(e).speed > unitOf(c).speed) continue;
    const d = dist(e.x, e.z, c.x, c.z);
    if (d < nd) { nd = d; near = e; }
  }
  if (!near || nd < 0.01 || heightAt(world.map, c.x, c.z) - heightAt(world.map, near.x, near.z) > G.unlessHigher) return false;
  if (world.towns.some(t => friend[t.owner] && dist(t.x, t.z, c.x, c.z) < TOWN_RADIUS)) return false;
  const s = (unitOf(c).speed * G.speed * DT) / nd, x = (c.x - near.x) * s, z = (c.z - near.z) * s;
  if (!inside(world.map, c.x + x, c.z + z, 6) || !canStand(world, ctx, c.x + x, c.z + z)) return false;
  sx[i] += x; sz[i] += z;
  return true;
}

/** Friends in one fight spread along the enemy and round its ends, rather than stand in each other. */
function makeRoom(all: Company[], friends: boolean[][], fights: (Fight | null)[], held: boolean[], sx: Float64Array, sz: Float64Array): void {
  const push = B.shuffle * DT;
  for (let i = 0; i < all.length; i++) {
    if (!held[i] || fights[i]?.how !== 'melee') continue;
    for (let j = i + 1; j < all.length; j++) {
      if (!held[j] || fights[j]?.how !== 'melee' || !friends[all[i].owner][all[j].owner]) continue;
      const dx = all[j].x - all[i].x, dz = all[j].z - all[i].z, d = len(dx, dz);
      if (d >= B.room) continue;
      // Two in the very same spot part sideways to the way they face.
      const ux = d > 0.01 ? dx / d : -all[i].fz, uz = d > 0.01 ? dz / d : all[i].fx;
      sx[i] -= ux * push; sz[i] -= uz * push; sx[j] += ux * push; sz[j] += uz * push;
    }
  }
}

function shift(world: World, ctx: SimContext, c: Company, x: number, z: number): void {
  if (inside(world.map, c.x + x, c.z + z, 4) && canStand(world, ctx, c.x + x, c.z + z, c.kind)) { c.x += x; c.z += z; }
}

/** Turns towards an enemy, slowly, so a hit from behind has time to tell. */
function turnTo(c: Company, dx: number, dz: number, faster: number): void {
  const l = len(dx, dz);
  if (l < 0.01) return;
  const k = B.turn * DT * 1.5 * faster;
  let fx = c.fx + (dx / l) * k, fz = c.fz + (dz / l) * k;
  // Straight behind there is no shorter way round, so pick one.
  if ((c.fx * dx + c.fz * dz) / l < -0.98) { fx -= c.fz * k; fz += c.fx * k; }
  const n = len(fx, fz) || 1;
  c.fx = fx / n; c.fz = fz / n;
}

/** A company told to charge while it stands picks the nearest enemy in sight. */
function aimCharge(world: World, c: Company, friend: boolean[]): void {
  if (c.order.type !== 'hold' || c.state === 'broken') return;
  let best: Company | null = null, bd: number = B.charge.look;
  for (const e of world.companies) {
    if (friend[e.owner] || e.state === 'mustering' || e.state === 'broken' || flies(e)) continue;
    const d = dist(e.x, e.z, c.x, c.z);
    if (d < bd && sees(world, c.owner, e.x, e.z)) { bd = d; best = e; }
  }
  if (best && bd < B.contact) return;
  if (best) c.order = { type: 'attack', targetId: best.id }; else c.charging = false;
}

function tireOfCharging(c: Company, home: boolean): void {
  if (!c.charging) { c.timer = 0; return; }
  if (c.timer > 0) { if (--c.timer <= 0 || !home) { c.timer = 0; c.charging = false; } return; }
  // Too short a run, or an order to charge given in the middle of a fight: there is no weight behind it.
  if (home) { c.timer = 0; c.charging = false; return; }
  c.timer--;
  c.nerve -= B.charge.tires * DT;
  if (c.nerve < B.charge.winded) c.charging = false;
}

/** The company runs for home. Friends who see it lose heart, and enemies gain it. */
function breakCompany(world: World, ctx: SimContext, c: Company, friend: boolean[], loses: number): void {
  const safe = world.towns.some((t: Town) => t.owner === c.owner && giftLevel(t, 'shrine') > 0 && dist(c.x, c.z, t.x, t.z) < 60);
  if (safe) { c.nerve = 5; return; }
  c.state = 'broken'; c.order = { type: 'home' }; c.queue = []; c.path = []; c.charging = false; c.timer = 0;
  ctx.events.push({ type: 'broke', companyId: c.id, owner: c.owner, x: c.x, z: c.z });
  for (const f of world.companies) {
    if (f === c || f.state === 'broken' || f.state === 'mustering') continue;
    // Whoever was sent after it has done the job.
    if (f.order.type === 'attack' && f.order.targetId === c.id) { f.order = { type: 'hold' }; f.path = []; }
    if (dist(f.x, f.z, c.x, c.z) > B.nerve.near) continue;
    if (f.owner === c.owner) f.nerve -= B.nerve.friendBreaks * (1 - f.rank * B.nerve.rank) * loses;
    else if (!friend[f.owner] && f.nerve < 100) f.nerve = Math.min(100, f.nerve + B.nerve.enemyBreaks);
  }
}

/** Back to the fields. Others have moved into the homes of standing troops, so whoever finds no room there moves on. */
function comeHome(world: World, c: Company, t: Town): void {
  t.people += c.standing && !c.scouts ? Math.min(c.men, Math.max(0, homesIn(t) - peopleOf(world, t))) : c.men;
  c.men = 0;
}

/** Removes the fallen, and lets companies that reached home go back to the fields. */
function reap(world: World, ctx: SimContext): void {
  let gone = false;
  for (const c of world.companies) {
    if (c.men <= 0) { gone = true; ctx.events.push({ type: 'destroyed', companyId: c.id, owner: c.owner, x: c.x, z: c.z }); continue; }
    if (c.order.type !== 'home' && !(c.state === 'broken' && isShip(c))) continue;
    if (isShip(c)) {
      const port = portFor(world, c), town = port && world.towns.find(t => t.owner === c.owner && !t.free && quaysOf(world.map, t).includes(port));
      if (town && dist(port.x, port.z, c.x, c.z) < 12) { comeHome(world, c, town); gone = true; }
      // With no harbour left to run for, a beaten boat is lost.
      else if (!port && c.state === 'broken') { gone = true; c.men = 0; ctx.events.push({ type: 'destroyed', companyId: c.id, owner: c.owner, x: c.x, z: c.z }); }
      continue;
    }
    for (const t of world.towns) if (t.owner === c.owner && !t.free && dist(t.x, t.z, c.x, c.z) < 34) { comeHome(world, c, t); gone = true; break; }
  }
  if (gone) world.companies = world.companies.filter(c => c.men > 0);
}
