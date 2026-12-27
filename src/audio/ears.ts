/**
 * Decides what you hear. It reads the world and its events the way the screen
 * does, and answers with sounds, loudness and places. It plays nothing itself,
 * so tests can ask what a battle sounds like without a loudspeaker.
 *
 * Two rules keep a big war clear. Crowds are beds, one loop each however many
 * soldiers there are, and single sounds queue for a few places at a time.
 */
import { clamp, dist } from '../sim/core/dmath.ts';
import { allied, capitalOf, CELL, cellOf, findCompany, findRoad, findTown, mapWidth, TICKS_PER_SECOND, TOWN_RADIUS } from '../sim/geometry.ts';
import type { CommandBody, SimEvent, World } from '../sim/index.ts';
import { Ground, type Company, type Town } from '../sim/types.ts';
import { clocksOf } from '../sim/systems/victory.ts';
import { canSee, sightAt } from '../sim/view.ts';
import { gunsAt } from '../render/guns.ts';
import type { Bed, Shot } from './sounds.ts';

/** Where the player is looking from. */
export interface Listener { x: number; z: number; /** Metres from the camera to the ground. */ zoom: number; /** Camera turn, in radians. */ spin: number; /** The ground is cut open. */ cut: boolean }

/** `far` runs from 0, right here, to 1, dull with distance. `pan` runs from -1 to 1. */
export interface Place { level: number; pan: number; far: number }
export interface Cue extends Place { shot: Shot; /** News: heard over everything else, and the rest steps back for it. */ news: boolean; /** The town an alarm is for. */ town?: number }
export type Beds = Record<Bed, Place>;

/** How a kind of sound behaves. `db` is loudness up close; `room` is how many may sound within `gap` seconds. */
interface Manner { db: number; size: 'small' | 'big' | 'news' | 'hand'; room: number; gap: number }
const small = (db: number, room = 2, gap = 0.35): Manner => ({ db, size: 'small', room, gap });
const big = (db: number, room = 2, gap = 0.4): Manner => ({ db, size: 'big', room, gap });
const news = (db: number, gap = 1.5): Manner => ({ db, size: 'news', room: 1, gap });
const hand = (db: number, gap = 0.05): Manner => ({ db, size: 'hand', room: 1, gap });

export const MANNERS: Record<Shot, Manner> = {
  chop: small(-20, 2, 0.3), pick: small(-23, 2, 0.3), reap: small(-25, 1, 0.4), hammer: small(-19, 2, 0.25), goods: small(-24, 1, 1.2), bird: small(-26, 1, 0.8),
  clash: big(-18, 3, 0.3), arrows: big(-17, 2, 0.4), sling: big(-14), muskets: big(-12, 2, 0.35), rifles: big(-13, 2, 0.35), machine: big(-14, 2, 0.4), tankgun: big(-10, 2, 0.4), rocket: big(-12, 2, 0.45), cannon: big(-8, 2, 0.4), blast: big(-11, 2, 0.5), bomb: big(-10, 2, 0.7), whistle: small(-19, 1, 6), stones: big(-18), wall: big(-12, 2, 0.35), breach: big(-6, 1, 0.8),
  rout: big(-14, 1, 0.9), cheer: big(-17, 1, 2), crash: big(-13, 1, 0.5),
  alarm: news(-8, 6), storming: news(-7, 6), raid: news(-11, 6), toll: news(-8, 4), clear: news(-12, 4), refit: news(-15), unpaid: news(-14, 12), hungry: news(-14, 8), routed: news(-12, 7), ready: news(-15), built: news(-17), founded: news(-14), lane: news(-18), full: news(-17, 10),
  turning: news(-9), turned: news(-8), taken: news(-9), lost: news(-8), victory: news(-7), defeat: news(-7), dig: news(-8, 6), below: news(-10, 5), cavein: news(-10), sealed: news(-12), shut: news(-10, 6), threat: news(-7, 6), promise: news(-10, 6), hurry: news(-9, 6), find: news(-15), crack: news(-9), idea: news(-14), pact: news(-15), broken: news(-13), landmark: news(-11), honour: news(-19, 3),
  click: hand(-25), march: hand(-20, 0.12), charge: hand(-16, 0.3), refuse: hand(-18, 0.25),
};
/** When two pieces of news arrive together, the first of these wins the ear. */
const URGENT: readonly Shot[] = ['victory', 'defeat', 'lost', 'storming', 'threat', 'alarm', 'toll', 'dig', 'hurry', 'below', 'cavein', 'crack', 'shut', 'taken', 'turned', 'turning', 'raid', 'routed', 'hungry', 'unpaid', 'broken', 'sealed', 'promise', 'landmark'];
/** News still worth telling to someone who was in another window when it happened. */
export const KEPT: readonly Shot[] = ['victory', 'defeat', 'lost', 'taken', 'crack', 'turned', 'threat'];
/** At most this many single sounds start in one tick, news aside. */
export const PER_TICK = 5;

const amp = (db: number): number => 10 ** (db / 20);
const NOTHING: Place = { level: 0, pan: 0, far: 0 };

/** How a sound at a point reaches the player: `size` 'small' things are lost from high up, 'big' ones carry. */
export function carry(l: Listener, x: number, z: number, size: 'small' | 'big'): Place {
  const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz), reach = 24 + l.zoom * 0.5, r = d / reach;
  const height = size === 'small' ? clamp((290 - l.zoom) / 200, 0, 1) : clamp(1.15 - l.zoom / 700, 0.35, 1);
  // Falls to nothing at two and a half reaches, so whatever is off the screen is soon silent.
  const level = (height * clamp(1 - r / 2.5, 0, 1)) / (1 + r * r);
  return { level, pan: clamp((dx * Math.cos(l.spin) - dz * Math.sin(l.spin)) / (reach * 1.6), -0.85, 0.85), far: clamp((Math.hypot(d, l.zoom) - 90) / 480, 0, 1) };
}

class Blend {
  private power = 0; private pan = 0; private far = 0; private weight = 0;
  add(p: Place, amount: number): void { const g = p.level * amount; if (g <= 0) return; this.power += g * g; this.pan += p.pan * g; this.far += p.far * g; this.weight += g; }
  /** Twice as many people are louder, but never twice as loud, and there is a ceiling. */
  get place(): Place { return this.weight === 0 ? NOTHING : { level: Math.tanh(Math.sqrt(this.power)), pan: this.pan / this.weight, far: this.far / this.weight }; }
}

/** What a company sounds like when it shoots, by the weapons it carries, and what its shots do where they land. */
export function gunfire(c: Pick<Company, 'kind' | 'gear'>): { shot: Shot; lands?: Shot } {
  const { kind, gear } = c;
  if (kind === 'siege') return gear < 3 ? { shot: 'sling' } : gear < 6 ? { shot: 'cannon', lands: 'blast' } : { shot: 'rocket', lands: 'blast' };
  if (kind === 'ships') return gear < 3 ? { shot: 'arrows' } : gear < 6 ? { shot: 'cannon', lands: 'blast' } : { shot: 'tankgun', lands: 'blast' };
  if (kind === 'planes') return gear < 6 ? { shot: 'machine', lands: 'bomb' } : { shot: 'rocket' };
  if (kind === 'riders') return gear < 6 ? { shot: 'machine' } : { shot: 'tankgun', lands: 'blast' };
  if (kind === 'archers') return { shot: gear < 3 ? 'arrows' : gear < 5 ? 'muskets' : gear < 6 ? 'machine' : 'rocket' };
  return { shot: gear < 6 ? 'rifles' : 'machine' };
}
/** Goes on wheels with a motor, or on tracks. */
const motored = (c: Pick<Company, 'kind' | 'gear'>): boolean => (c.kind === 'riders' && c.gear > 4) || ((c.kind === 'siege' || c.kind === 'spears') && c.gear > 5) || (c.kind === 'ships' && c.gear > 3);

/** So many companies in it make a battle, wherever it is. */
const MANY = 4;

/** 0 peace, 1 an enemy is near, 2 fighting, 3 fighting over walls. */
export type Tension = 0 | 1 | 2 | 3;

export class Ears {
  /** What the music goes by. Fighting holds it up for a while after the last blow. */
  tension: Tension = 0;
  private readonly world: World;
  private readonly me: number;
  private readonly heard = new Map<Shot, number[]>();
  /** For each town: when its alarm last rang, when an enemy was last near, and whether an alarm is still owed. */
  private readonly guard = new Map<number, { rang: number; near: number; owed: { x: number; z: number } | null }>();
  private blows = -99;
  private near = -99;
  /** When walls or a mound were last fought over, by you or against you. */
  private walls = -99;
  /** When each of your companies last fought. */
  private readonly fought = new Map<number, number>();
  private listener: Listener = { x: 0, z: 0, zoom: 150, spin: 0, cut: false };
  /** When each company last shot or was shot at. */
  private readonly fire = new Map<number, number>();
  /** Seconds of the match, which stand still in a pause. What is new goes by this; what overlaps goes by real time. */
  private get clock(): number { return this.world.tick / TICKS_PER_SECOND; }
  /** Every victory clock that runs, by name, with whose it is and how often its end has been called out. */
  private readonly races = new Map<string, { ours: boolean; called: number }>();
  private ended = false;
  private roll: () => number;

  constructor(world: World, me: number, roll: () => number = Math.random) { this.world = world; this.me = me; this.roll = roll; }

  private mine(owner: number): boolean { return owner === this.me; }
  private friend(owner: number): boolean { return allied(this.world, this.me, owner); }

  /** Whether there is room for one more of these now. */
  private room(shot: Shot, now: number): boolean {
    const m = MANNERS[shot], past = (this.heard.get(shot) ?? []).filter(t => now - t < m.gap && t <= now);
    if (past.length >= m.room) return false;
    past.push(now); this.heard.set(shot, past);
    return true;
  }

  /** Sounds for one tick. `now` is in seconds of real time, so a fast-forward does not pile sounds up. */
  hear(events: readonly SimEvent[], l: Listener, now: number): Cue[] {
    const { world, me } = this, found: Cue[] = [];
    this.listener = l;
    const at = (shot: Shot, x: number, z: number, k = 1): void => {
      const size = MANNERS[shot].size === 'small' ? 'small' : 'big', p = carry(l, x, z, size), level = p.level * amp(MANNERS[shot].db) * k;
      if (level > 0.004) found.push({ shot, ...p, level, news: false });
    };
    const tell = (shot: Shot, x = l.x, z = l.z, town?: number): void => { found.push({ shot, town, level: amp(MANNERS[shot].db), pan: carry(l, x, z, 'big').pan * 0.6, far: 0, news: true }); };
    const seen = (x: number, z: number): boolean => sightAt(world, me, x, z) === 2;
    const town = (id: number, f: (t: Town) => void): void => { const t = findTown(world, id); if (t) f(t); };

    for (const e of events) switch (e.type) {
      case 'rejected': if (e.player === me) found.push({ shot: 'refuse', level: amp(MANNERS.refuse.db), pan: 0, far: 0, news: false }); break;
      case 'built': town(e.townId, t => { if (this.mine(t.owner)) tell('built', t.x, t.z); }); break;
      case 'town-founded': town(e.townId, t => { if (this.mine(t.owner)) tell('founded', t.x, t.z); }); break;
      case 'turning-started': town(e.townId, t => { if (this.mine(t.owner)) tell('turning', t.x, t.z); else if (seen(t.x, t.z)) at('turning', t.x, t.z); }); break;
      case 'turning-finished': town(e.townId, t => { if (this.mine(t.owner)) tell('turned', t.x, t.z); else if (seen(t.x, t.z)) at('turned', t.x, t.z); }); break;
      case 'goods-arrived': town(e.townId, t => { if (this.mine(t.owner)) at('goods', t.x, t.z); }); break;
      case 'road-full': if (findRoad(world, e.roadId)?.owner === me) tell('full'); break;
      case 'lane-finished': if (findRoad(world, e.roadId)?.owner === me) tell('lane'); break;
      case 'cart-lost': if (seen(e.x, e.z) || this.mine(e.owner)) at('crash', e.x, e.z); if (this.mine(e.owner)) tell('raid', e.x, e.z); break;
      case 'ruin-settled': town(e.townId, t => { if (this.mine(t.owner)) tell('founded', t.x, t.z); }); break;
      case 'lookout-built': if (this.mine(e.owner)) { const l = world.lookouts.find(l => l.id === e.lookoutId); tell('built', l?.x, l?.z); } break;
      case 'lookout-lost': if (seen(e.x, e.z) || this.mine(e.owner)) at('crash', e.x, e.z); if (this.mine(e.owner)) tell('raid', e.x, e.z); break;
      case 'rare-gained': if (e.player === me) tell('find'); break;
      case 'rare-lost': break;
      case 'depot-built': if (this.mine(e.owner)) { const d = world.depots.find(d => d.id === e.depotId); tell('built', d?.x, d?.z); } break;
      case 'depot-lost': if (seen(e.x, e.z) || this.mine(e.owner)) at('crash', e.x, e.z); if (this.mine(e.owner)) tell('raid', e.x, e.z); break;
      case 'mustered': { const c = findCompany(world, e.companyId); if (c && this.mine(c.owner)) tell('ready', c.x, c.z); break; }
      case 'volley': {
        const c = findCompany(world, e.companyId), foe = findCompany(world, e.targetId);
        for (const o of [c, foe]) if (o && this.mine(o.owner)) this.fought.set(o.id, this.clock);
        this.fire.set(e.companyId, this.clock); this.fire.set(e.targetId, this.clock);
        if (!c || !canSee(world, me, c)) break;
        const { shot, lands } = gunfire(c), many = 0.6 + Math.min(0.4, c.men / 50);
        at(shot, c.x, c.z, many);
        if (lands && foe && seen(foe.x, foe.z)) at(lands, foe.x, foe.z, many);
        break;
      }
      case 'clash': { for (const id of [e.aId, e.bId]) if (this.mine(findCompany(world, id)?.owner ?? -1)) this.fought.set(id, this.clock); if (seen(e.x, e.z)) at('clash', e.x, e.z); break; }
      case 'broke': if (this.mine(e.owner)) tell('routed', e.x, e.z); if (seen(e.x, e.z)) { at('rout', e.x, e.z); if (!this.friend(e.owner)) at('cheer', e.x, e.z, 0.8); } break;
      case 'destroyed': if (this.mine(e.owner)) tell('routed', e.x, e.z); if (seen(e.x, e.z)) at('rout', e.x, e.z, 0.6); break;
      case 'hungry': if (this.mine(e.owner)) { const c = findCompany(world, e.companyId); tell('hungry', c?.x, c?.z); } break;
      case 'wall-hit': case 'breach': town(e.townId, t => {
        const w = wallPoint(t, e.section);
        if (this.mine(t.owner)) { this.siege(); this.enemy(t.id, w.x, w.z, true); } else if (this.besieges(t)) this.siege();
        if (!seen(t.x, t.z)) return;
        at(e.type === 'breach' ? 'breach' : 'wall', w.x, w.z);
        // Guns are heard where they stand. A ram is only heard at the wall.
        if (e.type === 'wall-hit') { const gun = gunsAt(world, t.id).find(c => canSee(world, me, c)); if (gun) at(gunfire(gun).shot, gun.x, gun.z); }
      }); break;
      case 'mound-hit': town(e.townId, t => {
        const c = findCompany(world, e.companyId);
        if (c && this.mine(c.owner) && this.besieges(t)) this.siege();
        if (this.mine(t.owner)) { this.siege(); this.enemy(t.id, c?.x ?? t.x, c?.z ?? t.z, true); }
        if (c && canSee(world, me, c)) at(gunfire(c).shot, c.x, c.z);
        if (seen(t.x, t.z)) at('blast', t.x, t.z);
      }); break;
      case 'bell': town(e.townId, t => { const shot = e.ringing ? 'toll' : 'clear'; if (this.mine(t.owner)) tell(shot, t.x, t.z); else if (seen(t.x, t.z)) at(shot, t.x, t.z, 0.5); }); break;
      case 'refitted': { const c = findCompany(world, e.companyId); if (c && this.mine(c.owner)) tell('refit', c.x, c.z); break; }
      case 'unpaid': if (this.mine(e.owner)) { const c = findCompany(world, e.companyId); tell('unpaid', c?.x, c?.z); } break;
      case 'rails-laid': { const r = findRoad(world, e.roadId); if (r?.owner === me) { tell('lane'); at('whistle', r.line[0], r.line[1]); } break; }
      case 'raft-lost': if (seen(e.x, e.z)) at('crash', e.x, e.z); town(e.townId, t => { if (this.mine(t.owner)) tell('raid', e.x, e.z); }); break;
      case 'blockade': town(e.townId, t => { if (this.mine(t.owner)) tell(e.shut ? 'shut' : 'clear', t.x, t.z); }); break;
      case 'stones': town(e.townId, t => { if (this.mine(t.owner) || this.besieges(t)) this.siege(); if (seen(t.x, t.z)) { const c = findCompany(world, e.targetId); at('stones', c?.x ?? t.x, c?.z ?? t.z); } }); break;
      case 'storming': town(e.townId, t => { if (this.mine(e.by)) this.siege(); if (this.mine(t.owner)) { this.siege(); tell('storming', t.x, t.z, t.id); } }); break;
      case 'cut-off': town(e.townId, t => { if (this.mine(t.owner)) tell('shut', t.x, t.z); }); break;
      case 'town-captured': town(e.townId, t => { if (this.mine(e.from)) tell('lost', t.x, t.z); else if (this.mine(e.by)) tell('taken', t.x, t.z); }); break;
      case 'ranked': { const c = findCompany(world, e.companyId); if (c && this.mine(c.owner)) tell('honour', c.x, c.z); break; }
      case 'tunnel-spotted': town(e.townId, t => { if (this.mine(t.owner)) tell('dig', t.x, t.z); }); break;
      // Everything below ground is told, because nothing of it can be seen from above.
      case 'tunnel-met': town(e.townId, t => { if (this.mine(t.owner) || [e.tunnelId, e.byId].some(id => this.mine(world.tunnels.find(n => n.id === id)?.owner ?? -1))) tell('below', t.x, t.z); }); break;
      case 'tunnel-lost': town(e.townId, t => { if (this.mine(e.owner)) { if (e.by !== null) tell('cavein', t.x, t.z); } else if (this.mine(t.owner) && e.spotted) tell('sealed', t.x, t.z); }); break;
      // Whoever sent them has lost them, and the town has the tunnel to fear again.
      case 'counter-lost': town(e.townId, t => { if (this.mine(e.owner)) tell('cavein', t.x, t.z); else if (this.mine(t.owner)) tell('dig', t.x, t.z); }); break;
      case 'gift-lost': town(e.townId, t => { if (this.mine(t.owner) || this.mine(e.by)) tell('crack', t.x, t.z); }); break;
      case 'study-finished': if (e.player === me) tell('idea'); break;
      // Everyone hears of a landmark, because only one nation can have it.
      case 'landmark-finished': tell('landmark'); break;
      case 'landmark-lost': if (this.mine(e.owner) && e.by !== me) tell('broken', e.x, e.z); break;
      case 'pact': if (this.mine(e.a) || this.mine(e.b)) tell(e.made ? 'pact' : 'broken'); break;
      case 'pact-offered': if (e.to === me) tell('pact'); break;
      case 'pact-ending': if (e.to === me) tell('broken'); break;
      case 'pact-refused': if (e.from === me) found.push({ shot: 'refuse', level: amp(MANNERS.refuse.db), pan: 0, far: 0, news: false }); break;
      case 'wagon-robbed': town(e.townId, t => { if (this.mine(t.owner)) tell('raid', e.x, e.z); else if (this.mine(e.by)) tell('find', e.x, e.z); }); break;
      case 'gift-homed': if (this.mine(e.by)) tell('find'); break;
      case 'gift-landed': town(e.townId, t => { if (this.mine(t.owner)) tell('find', t.x, t.z); }); break;
      case 'town-settled': town(e.townId, t => { if (this.mine(t.owner)) tell('founded', t.x, t.z); }); break;
      case 'sea-road-opened': if (this.mine(e.owner)) tell('lane'); break;
      case 'found': if (this.mine(e.by)) tell('find', e.x, e.z); break;
      case 'player-out': if (e.player === me) this.end(false, tell); break;
      case 'match-over': this.end(e.team !== null && e.team === world.players[me].team, tell); break;
      case 'terrain-changed': case 'land-changed': case 'capture-decided': break;
    }
    this.clocks(tell);
    if (world.tick % 5 === 0) this.watch(tell);
    const chosen = this.choose(found, now);
    // Only an alarm that is really heard counts. One that found no room is still owed.
    for (const c of chosen) if (c.town !== undefined) { const g = this.guarding(c.town); g.rang = this.clock; g.owed = null; }
    return chosen;
  }

  /** Victory clocks: one starts, one is stopped, and the last minute and the last ten seconds of each. */
  private clocks(tell: (shot: Shot) => void): void {
    const { world } = this, left = new Map(clocksOf(world).map(c => [`${c.how} ${c.team} ${c.townId ?? ''} ${c.since}`, c]));
    // The end of the match stops them all, and has a sound of its own.
    if (world.outcome) return;
    for (const [name, r] of this.races) if (!left.has(name)) { this.races.delete(name); tell(r.ours ? 'broken' : 'clear'); }
    for (const [name, c] of left) {
      const seconds = c.ticksLeft / TICKS_PER_SECOND, late = seconds <= 10 ? 2 : seconds <= 60 ? 1 : 0, r = this.races.get(name), ours = c.team === world.players[this.me].team;
      if (!r) { this.races.set(name, { ours, called: late }); tell(ours ? 'promise' : 'threat'); } else if (late > r.called) { r.called = late; tell('hurry'); }
    }
  }
  private siege(): void { this.blows = this.walls = this.clock; }
  /** Whether you are at this town in strength, or watching, with orders to take it. */
  private besieges(t: Town): boolean { const there = this.world.companies.filter(c => this.mine(c.owner) && c.order.type === 'attack' && c.order.targetId === t.id && dist(c.x, c.z, t.x, t.z) < 190).length; return there >= MANY || (there > 0 && this.watched(t.x, t.z)); }
  /** On the screen, or not far off it. */
  private watched(x: number, z: number): boolean { return dist(x, z, this.listener.x, this.listener.z) < 60 + this.listener.zoom * 0.6; }
  /** Somewhere a company of yours is nearly always in some scuffle. It is war when it is by your town, before your eyes, or fought by many. */
  private atWar(): boolean {
    let many = 0;
    for (const [id, t] of this.fought) {
      const c = findCompany(this.world, id);
      if (!c || this.clock - t > 5) { this.fought.delete(id); continue; }
      if (++many >= MANY || this.watched(c.x, c.z) || this.world.towns.some(o => this.mine(o.owner) && dist(o.x, o.z, c.x, c.z) < 120)) return true;
    }
    return false;
  }

  private end(won: boolean, tell: (shot: Shot) => void): void { if (!this.ended) { this.ended = true; tell(won ? 'victory' : 'defeat'); } }
  private guarding(town: number) { let g = this.guard.get(town); if (!g) this.guard.set(town, g = { rang: -999, near: -999, owed: null }); return g; }
  /** An enemy is by this town. That is new after 25 quiet seconds, and worth saying again when walls are still being hit after a minute. */
  private enemy(town: number, x: number, z: number, hitting: boolean): void {
    const g = this.guarding(town), t = this.clock;
    if (t - g.near > 25 || (hitting && t - g.rang > 60)) g.owed ??= { x, z };
    g.near = t;
  }

  /** Looks for enemies by your towns twice a second. The first sight of them rings the alarm, and it can ring again once they have been gone for a while. */
  private watch(tell: (shot: Shot, x?: number, z?: number, town?: number) => void): void {
    const { world, me } = this;
    for (const c of world.companies) {
      if (c.scouts || c.state === 'broken' || c.state === 'mustering' || this.friend(c.owner) || !canSee(world, me, c)) continue;
      for (const t of world.towns) {
        if (!this.mine(t.owner)) continue;
        const d = dist(c.x, c.z, t.x, t.z);
        if (d < 170) this.near = this.clock;
        if (d < 85) this.enemy(t.id, c.x, c.z, false);
      }
    }
    // Miners under a town are enemies near it, though nobody sees them.
    for (const n of world.tunnels) if (!n.counter && n.spotted && !this.friend(n.owner) && this.mine(findTown(world, n.townId)?.owner ?? -1)) this.near = this.clock;
    for (const [id, g] of this.guard) if (g.owed) { if (this.clock - g.near > 8 || !this.mine(findTown(world, id)?.owner ?? -1)) g.owed = null; else tell('alarm', g.owed.x, g.owed.z, id); }
    for (const [id, t] of this.fire) if (this.clock - t > 5) this.fire.delete(id);
    if (this.atWar()) this.blows = this.clock; else if (this.fought.size) this.near = this.clock;
    this.tension = this.clock - this.walls < 14 ? 3 : this.clock - this.blows < 9 ? 2 : this.clock - this.near < 14 ? 1 : 0;
  }

  /** Keeps the news that matters most and the nearest few of the rest. */
  private choose(found: Cue[], now: number): Cue[] {
    const rank = (c: Cue): number => { const i = URGENT.indexOf(c.shot); return i < 0 ? URGENT.length : i; };
    const news = found.filter(c => c.news).sort((a, b) => rank(a) - rank(b));
    const rest = found.filter(c => !c.news).sort((a, b) => b.level - a.level);
    const told: Cue[] = [], out: Cue[] = [];
    for (const c of news) if (told.length === 0 || (told.length === 1 && rank(c) < URGENT.length)) { if (this.room(c.shot, now)) told.push(c); }
    for (const c of rest) { if (out.length >= PER_TICK) break; if (this.room(c.shot, now)) out.push(c); }
    return [...told, ...out];
  }

  /** The sound of an order just given. */
  ordered(body: CommandBody, now: number): Cue[] {
    const shot: Shot | null = body.type === 'attack' || body.type === 'charge' ? 'charge' : ['move', 'guard', 'send-home', 'halt', 'dig', 'counter-dig'].includes(body.type) ? 'march' : null;
    return shot && this.room(shot, now) ? [{ shot, level: amp(MANNERS[shot].db), pan: 0, far: 0, news: false }] : [];
  }

  /** Small sounds of people at work, picked at random from what is near. Call it about ten times a second. */
  chores(l: Listener, dt: number, now: number): Cue[] {
    if (l.zoom > 285 || l.cut || this.world.outcome) return [];
    const { world, me } = this, out: Cue[] = [];
    const maybe = (shot: Shot, x: number, z: number, aSecond: number): void => {
      if (this.roll() > aSecond * dt) return;
      const p = carry(l, x, z, 'small'), level = p.level * amp(MANNERS[shot].db) * (0.7 + this.roll() * 0.3);
      if (level > 0.004 && this.room(shot, now)) out.push({ shot, ...p, level, news: false });
    };
    for (const t of world.towns) {
      if (dist(t.x, t.z, l.x, l.z) > 260 || !canSee(world, me, t)) continue;
      for (const s of t.worksites) if (s.workers > 0 && canSee(world, me, { owner: t.owner, x: s.x, z: s.z })) maybe(s.good === 'timber' ? 'chop' : s.good === 'grain' ? 'reap' : 'pick', s.x, s.z, Math.min(1.6, 0.25 + s.workers * 0.12));
      if (t.turning || t.plots.some(b => b && b.progress < 1)) maybe('hammer', t.x, t.z + 12, 2.4);
    }
    for (const c of world.carts) if (findRoad(world, c.roadId ?? -1)?.way === 'rail' && canSee(world, me, c)) maybe('whistle', c.x, c.z, 0.05);
    if (this.tension < 2 && this.wild(l).trees > 0) maybe('bird', l.x + (this.roll() - 0.5) * l.zoom, l.z + (this.roll() - 0.5) * l.zoom, 0.12 + this.wild(l).trees * 0.4);
    return out;
  }

  /** How much of the view is trees, open ground and water, 0 to 1. */
  private wild(l: Listener): { trees: number; open: number; water: number; bank: Blend } {
    const { map } = this.world, w = mapWidth(map), step = Math.max(CELL, l.zoom * 0.16), bank = new Blend();
    let trees = 0, open = 0, water = 0;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = l.x + i * step, z = l.z + j * step;
      if (x < 0 || z < 0 || x >= w || z >= w || sightAt(this.world, this.me, x, z) === 0) continue;
      const g = map.ground[cellOf(map, x, z)];
      if (g === Ground.Forest) trees++; else if (g === Ground.Grass) open++; else if (g === Ground.Water) { water++; bank.add(carry(l, x, z, 'small'), 0.42); }
    }
    return { trees: trees / 49, open: open / 49, water: water / 49, bank };
  }

  /** How loud each loop should be now. */
  beds(l: Listener): Beds {
    const { world, me } = this, wild = this.wild(l), high = clamp((l.zoom - 60) / 400, 0, 1), low = clamp((290 - l.zoom) / 200, 0, 1);
    const b = { town: new Blend(), fire: new Blend(), march: new Blend(), hooves: new Blend(), wheels: new Blend(), engines: new Blend(), planes: new Blend(), works: new Blend(), battle: new Blend(), rumble: new Blend() };
    for (const t of world.towns) {
      if (!canSee(world, me, t)) continue;
      const near = carry(l, t.x, t.z, 'small');
      // People keep indoors while there is fighting in the streets.
      b.town.add(near, Math.min(1, t.people / 55) * (t.storm ? 0.2 : 1) * 0.9);
      for (const p of t.plots) if (p && p.progress >= 1 && (p.kind === 'kiln' || p.kind === 'workshop' || p.kind === 'factory')) (t.age < 4 ? b.fire : b.works).add(near, p.kind === 'factory' ? 0.6 : 0.35);
      if (t.turning) b.rumble.add(carry(l, t.x, t.z, 'big'), 1.2);
      if (t.storm) b.battle.add(carry(l, t.x, t.z, 'big'), 0.8);
    }
    for (const c of world.companies) {
      if (c.state === 'mustering' || !canSee(world, me, c)) continue;
      const crowd = Math.sqrt(c.men / 20);
      if (c.kind === 'planes') { if (c.state === 'marching' || c.state === 'fighting') b.planes.add(carry(l, c.x, c.z, 'big'), 0.75 * crowd + 0.25); continue; }
      if (c.state !== 'fighting' && this.clock - (this.fire.get(c.id) ?? -99) < 3) b.battle.add(carry(l, c.x, c.z, 'big'), 0.2 * crowd);
      if (c.state === 'fighting') b.battle.add(carry(l, c.x, c.z, 'big'), 0.42 * crowd);
      else if (c.state === 'marching' || c.state === 'broken') (motored(c) ? b.engines : c.kind === 'riders' ? b.hooves : c.kind === 'ships' ? b.wheels : c.kind === 'siege' ? b.wheels : b.march).add(carry(l, c.x, c.z, 'small'), 0.5 * crowd);
    }
    for (const c of world.carts) if (canSee(world, me, c)) (c.roadId !== null && (capitalOf(world, c.owner)?.age ?? 0) > 3 ? b.engines : b.wheels).add(carry(l, c.x, c.z, 'small'), 0.4);
    const calm = 1 - Math.min(0.85, b.battle.place.level), flat = (level: number): Place => ({ level, pan: 0, far: 0 });
    const out: Beds = {
      wind: flat(0.16 + high * 0.5), meadow: flat((wild.open * 0.6 + wild.trees * 0.8) * low * calm), water: wild.bank.place,
      town: scale(b.town.place, calm), fire: scale(b.fire.place, calm), march: b.march.place, hooves: b.hooves.place, wheels: b.wheels.place, engines: b.engines.place, planes: b.planes.place, works: scale(b.works.place, calm), battle: b.battle.place, rumble: b.rumble.place, under: NOTHING,
    };
    // The world stops when the match ends, and a fight must not go on for ever behind the result.
    if (world.outcome) for (const k of Object.keys(out) as Bed[]) if (!['wind', 'meadow', 'water'].includes(k)) out[k] = NOTHING;
    // With the ground cut open you listen from below: the world goes dull and the earth is close.
    if (l.cut) { for (const k of Object.keys(out) as Bed[]) out[k] = { ...out[k], level: out[k].level * 0.4, far: Math.min(1, out[k].far + 0.6) }; out.under = flat(0.8); }
    return out;
  }
}

const scale = (p: Place, k: number): Place => ({ ...p, level: p.level * k });
/** The middle of a wall section. Section 0 looks south, and they count towards the east. */
const wallPoint = (t: { x: number; z: number }, section: number): { x: number; z: number } => { const a = (section / 8) * Math.PI * 2; return { x: t.x + Math.sin(a) * TOWN_RADIUS, z: t.z + Math.cos(a) * TOWN_RADIUS }; };
