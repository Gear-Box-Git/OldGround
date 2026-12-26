/** Calling up, striking, nerve and running home. */
import { clamp, dist } from '../core/dmath.ts';
import { AGES } from '../data/ages.ts';
import { BALANCE } from '../data/balance.ts';
import { UNITS } from '../data/units.ts';
import { allied, findTown, heightAt, seconds, TICKS_PER_SECOND } from '../geometry.ts';
import { addCompany } from '../spawn.ts';
import { countBuildings, giftLevel, homesIn } from '../town.ts';
import type { Company, World } from '../types.ts';
import { isHungry } from './supply.ts';
import { owned } from './towns.ts';
import { lacks, pay, type SimContext, type System } from './system.ts';

/** Centre-to-centre distance at which two companies are in contact. */
const CONTACT = 9;

export const combat: System = {
  name: 'combat',
  handlers: {
    muster: {
      check(world, c) {
        const t = findTown(world, c.townId), u = UNITS[c.kind];
        const bad = owned(world, c.townId, c.player);
        if (bad || !t) return bad;
        if (!u) return 'Nobody knows that trade';
        if (c.standing) return t.age < 3 ? `Standing troops need the ${AGES[3].name}` : 'Standing troops are not ready yet';
        if (t.age < u.age) return `Needs the ${AGES[u.age].name}`;
        if (countBuildings(t, u.from) === 0) return `Needs a ${u.from}`;
        if (homesIn(t) < u.men + 4) return `Needs ${u.men + 4} people at home. Build a house first`;
        if (t.people < u.men + 4) return `Needs ${u.men + 4} people at home`;
        return lacks(world.players[c.player].goods, u.cost);
      },
      run(world, c, ctx) {
        const t = findTown(world, c.townId)!, u = UNITS[c.kind];
        pay(world.players[c.player].goods, u.cost);
        t.people -= u.men;
        const company = addCompany(world, ctx, t, c.kind, c.standing, Math.min(3, giftLevel(t, 'barracks')));
        company.state = 'mustering'; company.timer = seconds(BALANCE.muster.seconds);
        if (countBuildings(t, 'shrine') > 0) company.nerve = 115;
      },
    },
  },

  run(world, ctx) {
    const all = world.companies;
    for (const c of all) {
      if (c.state !== 'mustering') continue;
      if (--c.timer <= 0) { c.state = 'ready'; c.timer = 0; ctx.events.push({ type: 'mustered', companyId: c.id }); }
    }

    // Find each company's foe first, then deal damage, so list order gives nobody the first blow.
    const foes: (Company | null)[] = all.map(c => foe(world, c));
    const hurt = new Float64Array(all.length), shaken = new Float64Array(all.length), touching = new Uint8Array(all.length);
    const at = new Map<number, number>();
    all.forEach((c, i) => at.set(c.id, i));
    all.forEach((c, i) => {
      const e = foes[i];
      if (!e) return;
      const j = at.get(e.id)!, u = UNITS[c.kind], d = dist(c.x, c.z, e.x, e.z), close = d < CONTACT;
      const high = heightAt(world.map, c.x, c.z) - heightAt(world.map, e.x, e.z);
      // How squarely the enemy faces us: 1 in front, 0 at the side, -1 behind.
      const square = d > 0.01 ? (e.fx * (c.x - e.x) + e.fz * (c.z - e.z)) / d : 1;
      const flank = square > 0.35 ? 1 : square > -0.4 ? 1.6 : 2.3;
      const power = (close ? u.melee : u.ranged) * (u.against[e.kind] ?? 1) * (1 + c.rank * 0.12) * (1 + clamp(high * 0.03, -0.25, 0.35)) * (c.charging && close ? 1.4 : 1);
      const damage = (c.men * power * flank) / TICKS_PER_SECOND;
      hurt[j] += damage;
      shaken[j] += (damage / UNITS[e.kind].health / e.maxMen) * 150 + (close ? (flank - 1) * 0.55 : 0);
      if (close) {
        touching[i] = 1; touching[j] = 1;
        if (world.tick % 12 === c.id % 12) ctx.events.push({ type: 'clash', aId: c.id, bId: e.id, x: (c.x + e.x) / 2, z: (c.z + e.z) / 2 });
        // Turn to face the enemy, slowly, so a hit from behind has time to tell.
        const l = d || 1, fx = c.fx + ((e.x - c.x) / l) * 0.06, fz = c.fz + ((e.z - c.z) / l) * 0.06, n = Math.sqrt(fx * fx + fz * fz) || 1;
        c.fx = fx / n; c.fz = fz / n;
      } else if (world.tick % 25 === c.id % 25) ctx.events.push({ type: 'volley', companyId: c.id, targetId: e.id });
    });

    for (let i = 0; i < all.length; i++) {
      const c = all[i], u = UNITS[c.kind];
      if (c.state === 'mustering') continue;
      if (hurt[i] > 0) {
        c.wound += hurt[i] / u.health;
        const fallen = Math.min(c.men, Math.floor(c.wound));
        c.men -= fallen; c.wound -= fallen;
        c.nerve -= shaken[i] * (1 - c.rank * 0.12);
      } else if (!isHungry(c)) c.nerve = Math.min(Math.max(100, c.nerve), c.nerve + 2.5 / TICKS_PER_SECOND);
      if (isHungry(c)) c.nerve -= (c.bread <= 0 ? 1.2 : 0.4) / TICKS_PER_SECOND;

      if (c.state === 'broken') continue;
      if (touching[i] && c.state !== 'fighting') { c.state = 'fighting'; c.record.fights++; c.path = []; }
      else if (!touching[i] && c.state === 'fighting') { c.state = 'ready'; c.charging = false; }
      if (c.nerve <= 0) breakCompany(world, ctx, c);
    }

    reap(world, ctx);
  },
};

function foe(world: World, c: Company): Company | null {
  if (c.state === 'mustering' || c.state === 'broken' || c.men <= 0) return null;
  const u = UNITS[c.kind];
  const reach = Math.max(CONTACT, u.reach > 0 ? u.reach + clamp((heightAt(world.map, c.x, c.z) - 8) * 1.2, 0, 25) : 0);
  let best: Company | null = null, bd = reach;
  for (const e of world.companies) {
    if (e.owner === c.owner || e.state === 'mustering' || e.men <= 0) continue;
    const dx = e.x - c.x, dz = e.z - c.z;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach || allied(world, c.owner, e.owner)) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

/** The company runs for home, and friends who see it lose heart. */
function breakCompany(world: World, ctx: SimContext, c: Company): void {
  const home = findTown(world, c.homeId);
  if (home && giftLevel(home, 'shrine') > 0 && dist(c.x, c.z, home.x, home.z) < 60) { c.nerve = 5; return; }
  c.state = 'broken'; c.order = { type: 'home' }; c.queue = []; c.path = []; c.charging = false;
  ctx.events.push({ type: 'broke', companyId: c.id, owner: c.owner, x: c.x, z: c.z });
  for (const f of world.companies) if (f.owner === c.owner && f !== c && f.state !== 'broken' && dist(f.x, f.z, c.x, c.z) < 35) f.nerve -= 14;
}

/** Removes the fallen, and lets companies that reached home go back to the fields. */
function reap(world: World, ctx: SimContext): void {
  let gone = false;
  for (const c of world.companies) {
    if (c.men <= 0) { gone = true; ctx.events.push({ type: 'destroyed', companyId: c.id, owner: c.owner, x: c.x, z: c.z }); continue; }
    if (c.order.type !== 'home') continue;
    for (const t of world.towns) if (t.owner === c.owner && dist(t.x, t.z, c.x, c.z) < 34) { t.people += c.men; c.men = 0; gone = true; break; }
  }
  if (gone) world.companies = world.companies.filter(c => c.men > 0);
}
