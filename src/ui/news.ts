/** What just happened. Alarms can take you to the place, with a click or a key, and show on the small map. */
import { atPeace, cellOf, TOWN_RADIUS } from '../sim/geometry.ts';
import { dist } from '../sim/core/dmath.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { AGES } from '../sim/data/ages.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { RARES_DATA } from '../sim/data/rares.ts';
import { flies, unitOf, walks } from '../sim/data/units.ts';
import { giftCount } from '../sim/town.ts';
import type { SimEvent, World } from '../sim/index.ts';
import type { Rare, Town } from '../sim/types.ts';
import { isRaided } from '../sim/systems/economy.ts';
import { canSee, visibleCompanies } from '../sim/view.ts';
import { DecidePanel } from './decide.ts';
import { el, listed, setText } from './dom.ts';
import { keyOf } from './keys.ts';
import { middle } from './pins.ts';
import { LandmarkNews } from './landmarks.ts';
import type { Game, Panel, Spot, Tell } from './panel.ts';
import { giftName } from './tunnels.ts';
import { lostGoods, seaNews } from './sea.ts';
import { trekNews } from './trek.ts';
import { StudyNews } from './study.ts';
import { TownNews } from './towns.ts';

interface Item { text: string; key: string; count: number; until: number; card: HTMLElement; words: HTMLElement; more: Tell }
/** Seconds on screen. */
const NEWS = 5, ALARM = 9;
/** Seconds in which the alarm key goes on to the alarm before. */
const AGAIN = 4;
/** Ticks that a rare good has to be gone before anybody hears of it. */
const GONE = 200;

/** The name of a company that has made one for itself. */
const famous = (world: World, id: number): string | undefined => { const c = world.companies.find(c => c.id === id); return c && c.rank >= 2 && c.record.fights > 1 ? c.name : undefined; };

export class NewsPanel implements Panel {
  readonly root = el('div', 'news');
  private game: Game | null = null;
  private readonly decide = new DecidePanel(() => this.game);
  /** Places on the small map to flash, with the moment each began. */
  readonly pings: { x: number; z: number; since: number }[] = [];
  private readonly items: Item[] = [];
  /** Alarms, the newest first, and how far back the player has gone through them. */
  private readonly alarms: Tell[] = [];
  private seen = 0;
  private went = -1e9;
  private warned = -1e9;
  /** When stones and raids were last spoken of, so that a long siege does not fill the screen. */
  private stoned = -1e9;
  private raided = -1e9;
  private shelled = -1e9;
  private burned = -999;
  /** Old mounds that you have planned to settle, and when there last was such a plan. */
  private wanted = new Set<string>();
  private kept = -999;
  /** When aircraft and ships were last spoken of, and enemies who stand in a square. */
  private flew = -1e9;
  private stood = -1e9;
  /** Rare goods that stopped coming, and since when. Often they are back a moment later. */
  private readonly gone = new Map<Rare, number>();
  /** Whether the town whose fate is open has a gift to send home. */
  private prize = true;
  private readonly study = new StudyNews();
  private readonly landmarks = new LandmarkNews();
  private readonly towns = new TownNews();

  constructor() { this.root.append(this.decide.root); }

  /** Rings a place on the small map. */
  ring(at: Spot): void { this.pings.push({ ...at, since: performance.now() / 1000 }); if (this.pings.length > 8) this.pings.shift(); }
  /** Goes to the last alarm, and pressed again soon after to the one before it. False when there has been none. */
  goToLast(game: Game): boolean {
    const now = performance.now() / 1000;
    this.seen = now - this.went < AGAIN ? (this.seen + 1) % Math.max(1, this.alarms.length) : 0; this.went = now;
    const m = this.alarms[this.seen];
    if (!m) return false;
    this.go(game, m); return true;
  }
  /** Several alarms from one place count as one. A new one starts the round again. */
  private alarm(m: Tell): void {
    const near = this.alarms.findIndex(o => dist(o.at!.x, o.at!.z, m.at!.x, m.at!.z) < 60);
    if (near >= 0) this.alarms.splice(near, 1); else this.went = -1e9;
    this.alarms.unshift(m); this.alarms.length = Math.min(this.alarms.length, 5);
  }
  private go(game: Game, m: Tell): void { if (m.at) game.renderer.look(m.at.x, m.at.z); m.then?.(); }

  /** Things that happen again while their card is up are counted on it instead. `plural` words the count. */
  say(game: Game, text: string, more: Tell = {}, plural?: (n: number) => string): void {
    const now = performance.now() / 1000, refusal = !!more.bad && !more.at, until = now + (more.stays ?? (more.bad && !refusal ? ALARM : NEWS)), key = plural ? plural(0) : text, old = this.items.find(i => i.key === key);
    if (more.bad && more.at) { this.alarm(more); this.pings.push({ ...more.at, since: now }); if (this.pings.length > 8) this.pings.shift(); }
    if (old) { old.count++; old.until = until; old.more = more; if (plural) setText(old.words, plural(old.count)); return; }
    // Only the last refusal matters. A pile of them would cover the land you are trying to click.
    if (refusal) for (const i of this.items.filter(i => i.more.bad && !i.more.at)) this.drop(i);
    const words = el('span', '', text), card = el('button', `card${more.bad ? ' bad' : ''}`, words, more.at && more.bad && el('kbd', '', keyOf('alarm')));
    const item: Item = { text, key, count: 1, until, card, words, more };
    card.addEventListener('click', () => { this.go(game, item.more); this.drop(item); });
    this.items.push(item); this.root.append(card);
    // Good news makes room for bad.
    while (this.items.length > 4) this.drop(this.items.find(i => !i.more.bad && !i.more.stays) ?? this.items.find(i => !i.more.stays) ?? this.items[0]);
  }
  private drop(i: Item): void { const at = this.items.indexOf(i); if (at >= 0) this.items.splice(at, 1); i.card.remove(); }

  update(game: Game): void {
    const now = performance.now() / 1000, { world, me } = game;
    this.game = game; this.decide.update(game);
    for (const i of [...this.items]) if (i.until < now) this.drop(i);
    while (this.pings.length && now - this.pings[0].since > 6) this.pings.shift();
    // A plan is off the list before its bad news arrives, so what was wanted is kept here.
    this.wanted = new Set([...world.players[me].plans.flatMap(p => (p.work.type === 'settle-ruin' ? [world.ruins.find(r => r.id === (p.work as { ruinId: number }).ruinId)?.name ?? ''] : [])), ...(world.tick - this.kept < 20 ? this.wanted : [])]);
    if (world.players[me].plans.some(p => p.work.type === 'settle-ruin')) this.kept = world.tick;
    if (world.tick - this.burned >= 300) {
      const l = world.lookouts.find(l => l.owner === me && l.health < BALANCE.lookout.health * 0.95 && world.companies.some(c => !c.scouts && c.state !== 'broken' && !atPeace(world, c.owner, me) && dist(c.x, c.z, l.x, l.z) < 13));
      if (l) { this.burned = world.tick; this.say(game, 'Enemies have set a lookout on fire', { bad: true, at: { x: l.x, z: l.z } }); }
    }
    const say = (text: string, more?: Tell): void => { this.say(game, text, more); };
    for (const [rare, since] of this.gone) if (world.tick - since >= GONE) { this.gone.delete(rare); this.say(game, `You have no ${RARES_DATA[rare].name.toLowerCase()} any more. Nobody works it, or its town has no open road`); }
    const won = world.towns.find(t => t.captor === me); if (won) this.prize = giftCount(won) > 0;
    this.study.update(game, say); this.landmarks.update(game, say); this.towns.update(game, say);
    // People stop work wherever an enemy stands close, seen or not.
    if (world.tick - this.raided >= 300) {
      const t = world.towns.find(t => t.owner === me && !t.free && t.worksites.some(s => isRaided(world, t, s))), s = t?.worksites.find(s => isRaided(world, t, s));
      if (t && s) { this.raided = this.warned = world.tick; this.say(game, `Raiders are among the ${s.good === 'grain' ? 'fields' : s.good === 'timber' ? 'woods' : s.good in RARES_DATA ? RARES_DATA[s.good as Rare].name.toLowerCase() : 'pits'} of ${t.name}. Nobody works there now`, { bad: true, at: { x: s.x, z: s.z } }); }
    }
    // Says so when enemies walk onto your land, at most every twenty seconds.
    if (world.tick - this.warned < 200 && world.tick - this.stood < 200) return;
    const foes = visibleCompanies(world, me).filter(c => !atPeace(world, c.owner, me) && c.state !== 'broken' && c.state !== 'mustering' && !c.scouts && world.land[cellOf(world.map, c.x, c.z)] === me + 1);
    // Inside the walls, and too few to take the town so far. When they are enough the simulation says so.
    const held = world.tick - this.stood < 200 ? undefined : world.towns.find(t => t.owner === me && !t.storm && foes.some(c => walks(c) && dist(c.x, c.z, t.x, t.z) < TOWN_RADIUS - 6));
    if (held) { this.stood = this.warned = world.tick; this.say(game, `Enemies stand in the square of ${held.name}. Its people still hold it. Send soldiers`, { bad: true, at: { x: held.x, z: held.z } }); return; }
    if (world.tick - this.warned < 200) return;
    const closest = (c: Spot): Town | undefined => world.towns.filter(t => t.owner === me).sort((a, b) => dist(a.x, a.z, c.x, c.z) - dist(b.x, b.z, c.x, c.z))[0];
    const raider = foes.find(walks), other = foes.find(c => !walks(c));
    if (!raider) {
      // They come and go, and cannot take a town. Said less often, and by what they are.
      if (other && world.tick - this.flew >= 450) { this.flew = world.tick; const t = closest(other); this.say(game, `${flies(other) ? 'Enemy aircraft are over' : 'Enemy ships are near'} ${t?.name ?? 'your land'}`, { bad: true, at: { x: other.x, z: other.z } }); }
      return;
    }
    this.warned = world.tick;
    const near = closest(raider);
    this.say(game, near ? `Enemies are near ${near.name}` : 'Enemies are in your land', { bad: true, at: { x: raider.x, z: raider.z } });
  }

  events(events: readonly SimEvent[], game: Game): void {
    const { world, me } = game, town = (id: number) => world.towns.find(t => t.id === id), ours = (id: number): boolean => town(id)?.owner === me;
    const name = (id: number): string => town(id)?.name ?? 'A town', at = (id: number): Spot | undefined => town(id), team = (id: number): number => world.players[id].team, bad = true;
    const below = (id: number) => (): void => { game.cutTown = id; };
    this.landmarks.events(events, game, (text, more) => { this.say(game, text, more); });
    for (const e of events) switch (e.type) {
      case 'rejected': if (e.player === me) this.say(game, e.reason, { bad }); break;
      case 'turning-finished': if (ours(e.townId)) this.say(game, `${name(e.townId)} has reached the ${AGES[e.to].name}`, { at: at(e.townId) }); break;
      case 'turning-started': if (!ours(e.townId)) { const known = world.players[me].known.includes(e.townId); const who = world.players[town(e.townId)?.owner ?? me].name; this.say(game, known ? `${who === name(e.townId) ? '' : `${who}’s town `}${name(e.townId)} has begun a Turning. Its gates stand open` : `${world.players[town(e.townId)?.owner ?? me].name} has begun a Turning. The gates there stand open`, { at: known ? at(e.townId) : undefined }); } break;
      case 'town-founded': if (ours(e.townId)) this.say(game, `${name(e.townId)} is founded. Its goods come to the capital by road`, { at: at(e.townId) }); break;
      case 'town-captured': if (town(e.townId)?.captor !== me && (e.by === me || e.from === me || world.players[me].known.includes(e.townId))) this.say(game, e.by === me ? `You hold ${name(e.townId)}. Its people resist for a while` : e.from === me ? `${name(e.townId)} has fallen` : `${name(e.townId)} has changed hands`, { bad: e.from === me, at: at(e.townId), then: e.by === me ? () => game.select([e.townId]) : undefined }); break;
      case 'storming': if (ours(e.townId)) this.say(game, `${name(e.townId)} is falling. Get soldiers into the square`, { bad, at: at(e.townId) }); break;
      case 'cut-off': if (ours(e.townId)) this.say(game, `${name(e.townId)} is cut off and starving. Drive the enemy away`, { bad, at: at(e.townId) }); else if (world.players[me].sight[cellOf(world.map, at(e.townId)?.x ?? 0, at(e.townId)?.z ?? 0)] === 2) this.say(game, `${name(e.townId)} is cut off. Its people are starving`, { at: at(e.townId) }); break;
      case 'breach': if (ours(e.townId)) this.say(game, `The wall of ${name(e.townId)} is broken`, { bad, at: at(e.townId) }); break;
      case 'stones': { const c = world.companies.find(c => c.id === e.targetId); if (c?.owner === me && world.tick - this.stoned > 600) { this.stoned = world.tick; this.say(game, `Stones rain from the wall of ${name(e.townId)}. Break the wall quickly, or call them back`, { bad, at: { x: c.x, z: c.z } }); } break; }
      case 'capture-decided': {
        if (e.by === me) this.say(game, e.choice === 'keep' ? `You keep ${name(e.townId)}. Its people resist for a while` : e.choice === 'free' ? `${name(e.townId)} is free, and shares its sight with you` : this.prize ? 'The town is stripped. Its gifts are yours now' : 'The town is gone. There was no gift to take home', { at: at(e.townId) });
        else if (e.choice === 'strip') { const r = world.ruins.find(r => r.id === e.ruinId); if (r && world.players[me].sight[cellOf(world.map, r.x, r.z)]) this.say(game, `${world.players[e.by].name} left ${r.name} in ruins`, { at: { x: r.x, z: r.z } }); }
        break;
      }
      case 'found': {
        const place = { at: { x: e.x, z: e.z } };
        if (e.by === me) this.say(game, e.kind === 'family' ? `A family of ${e.amount} joins you` : `${e.amount} ${e.kind} found and carried to your store`, place);
        if (e.by === me && !world.map.finds?.length && world.companies.some(c => c.owner === me && c.scouts)) this.say(game, 'That was the last smoke. Send your scouts home, and they join the workers', { then: () => game.select(world.companies.filter(c => c.owner === me && c.scouts).map(c => c.id)) });
        else if (e.by !== me && world.players[e.by].team !== team(me)) this.say(game, 'A smoke has gone out. A rival was there first', place);
        break;
      }
      // Everyone hears who was first, because the others have to look elsewhere now.
      case 'ruin-settled': { const t = town(e.townId); if (t) this.say(game, t.owner === me ? `Your people live on ${t.name} now. ${t.layers.some(l => l.buried.some(b => !b.broken)) ? `Its gifts are yours: ${listed(t.layers.flatMap(l => l.buried.filter(b => !b.broken).map(b => GIFTS[b.kind].name.toLowerCase())))}` : 'Nothing whole was left under it'}` : this.wanted.has(t.name) ? `${world.players[t.owner].name} has settled ${t.name} before you. Your plan for it is off` : `${world.players[t.owner].name} has settled the ruin of ${t.name}`, { bad: t.owner !== me && this.wanted.has(t.name), at: { x: t.x, z: t.z } }); break; }
      case 'lookout-built': if (e.owner === me) { const l = world.lookouts.find(l => l.id === e.lookoutId); this.say(game, 'The lookout stands. What it sees is your land', { at: l && { x: l.x, z: l.z } }); } break;
      case 'lookout-lost': if (e.owner === me) this.say(game, 'A lookout was burned. The land around it goes dark', { bad, at: { x: e.x, z: e.z } }); else if (e.by === me) this.say(game, 'You burned a lookout. They are blind there now', { at: { x: e.x, z: e.z } }); break;
      case 'rare-gained': if (e.player === me && !this.gone.delete(e.rare)) this.say(game, `You have ${RARES_DATA[e.rare].name.toLowerCase()} now. ${RARES_DATA[e.rare].does}`); break;
      case 'rare-lost': if (e.player === me) this.gone.set(e.rare, world.tick); break;
      case 'depot-built': if (e.owner === me) { const d = world.depots.find(d => d.id === e.depotId); this.say(game, 'The camp is ready. Bread for the army waits there', { at: d && { x: d.x, z: d.z } }); } break;
      case 'depot-lost': if (e.owner === me) this.say(game, 'A bread camp was burned', { bad, at: { x: e.x, z: e.z } }); break;
      case 'mustered': { const c = world.companies.find(c => c.id === e.companyId); if (c?.owner === me) this.say(game, `${unitOf(c).name} are ready at ${name(c.homeId)}`, { at: { x: c.x, z: c.z }, then: () => game.select([e.companyId]) }); break; }
      case 'cart-lost': if (e.owner === me) { const lost = lostGoods(e.ship === true); this.say(game, lost.one, { bad, at: { x: e.x, z: e.z } }, lost.many); } break;
      case 'hungry': if (e.owner === me) { const c = world.companies.find(c => c.id === e.companyId); this.say(game, 'A company is running out of bread', { bad, at: c && { x: c.x, z: c.z }, then: () => game.select([e.companyId]) }, n => `${n} companies are running out of bread`); } break;
      case 'broke': if (e.owner === me && world.companies.find(c => c.id === e.companyId)?.scouts) this.say(game, 'Enemy soldiers caught your scouts. They run for home', { bad, at: { x: e.x, z: e.z } }); else if (e.owner === me && famous(world, e.companyId)) this.say(game, `The ${famous(world, e.companyId)} broke. Those who get home go back to their fields, and the company is no more`, { bad, at: { x: e.x, z: e.z } }); else if (e.owner === me) this.say(game, 'One of your companies broke', { bad, at: { x: e.x, z: e.z } }, n => `${n} of your companies broke`); else if (world.players[me].sight[cellOf(world.map, e.x, e.z)] === 2) this.say(game, 'An enemy company broke', { at: { x: e.x, z: e.z } }, n => `${n} enemy companies broke`); break;
      case 'road-full': this.roadFull(game, e.roadId); break;
      case 'rails-laid': { const r = world.roads.find(r => r.id === e.roadId); if (r?.owner === me) this.say(game, `The ${name(r.a)} railway is open`, { at: middle(r.line), then: () => game.select([r.id]) }); break; }
      case 'refitted': { const c = world.companies.find(c => c.id === e.companyId); if (c?.owner === me) this.say(game, `${c.name} are ${unitOf(c).name.toLowerCase()} now`, { at: { x: c.x, z: c.z }, then: () => game.select([c.id]) }, n => `${n} companies have new weapons`); break; }
      case 'unpaid': if (e.owner === me) { const c = world.companies.find(c => c.id === e.companyId); this.say(game, 'There is no pay for a standing company. It will leave within a minute', { bad, at: c && { x: c.x, z: c.z }, then: () => game.select([e.companyId]) }, n => `There is no pay for ${n} standing companies. They will leave within a minute`); } break;
      case 'bell': if (ours(e.townId)) this.say(game, e.ringing ? `The bell of ${name(e.townId)} rings. Everyone is behind the walls` : world.towns.some(t => t.id === e.townId && t.held) ? `The people of ${name(e.townId)} can hold out no longer. Drive the enemy out of the square` : `The bell of ${name(e.townId)} is silent. Everyone goes back to work`, { at: at(e.townId) }); break;
      case 'mound-hit': if (ours(e.townId) && world.tick - this.shelled > 300) { this.shelled = world.tick; const g = world.companies.find(c => c.id === e.companyId), seen = g && canSee(world, me, g); this.say(game, `Heavy guns are cracking the mound of ${name(e.townId)}. Drive them off before a gift is lost`, { bad, ...(seen ? { at: { x: g.x, z: g.z } } : { at: at(e.townId), then: () => { game.cutTown = e.townId; } }) }); } break;
      case 'lane-finished': { const r = world.roads.find(r => r.id === e.roadId); if (r?.owner === me) this.say(game, 'A new lane is open'); break; }
      case 'ranked': { const c = world.companies.find(c => c.id === e.companyId); if (c?.owner === me && e.rank >= 2) this.say(game, `${c.name} are ${e.rank === 2 ? 'veterans' : 'famous'} now`, { at: { x: c.x, z: c.z } }); break; }
      case 'gift-lost': if (ours(e.townId)) this.say(game, `The ${gift(world, e)} under ${name(e.townId)} is lost`, { bad, at: at(e.townId), then: below(e.townId) }); else if (e.by === me) this.say(game, `The ${gift(world, e)} under ${name(e.townId)} is broken`, { at: at(e.townId), then: below(e.townId) }); break;
      case 'tunnel-spotted': if (ours(e.townId)) { const tn = world.tunnels.find(t => t.id === e.tunnelId); this.say(game, `Miners are digging to the ${tn ? giftName(world, tn) : 'gifts'} of ${name(e.townId)}`, { bad, at: at(e.townId), then: below(e.townId) }); } break;
      case 'tunnel-met': if (ours(e.townId)) { this.say(game, `Your miners have met them under ${name(e.townId)}`, { at: at(e.townId), then: below(e.townId) }); } else if (world.tunnels.find(t => t.id === e.tunnelId)?.owner === me) this.say(game, `Miners of ${name(e.townId)} have broken into your tunnel`, { bad, at: at(e.townId), then: below(e.townId) }); break;
      case 'counter-lost': if (e.owner === me || ours(e.townId)) this.say(game, `Your miners were beaten back under ${name(e.townId)}`, { bad, at: at(e.townId), then: below(e.townId) }); break;
      case 'tunnel-lost':
        if (e.owner === me && e.by !== null) this.say(game, `Your tunnel under ${name(e.townId)} has fallen in`, { bad, at: at(e.townId) });
        else if (ours(e.townId) && e.spotted) this.say(game, e.by === null ? `The miners under ${name(e.townId)} are gone` : `The enemy tunnel under ${name(e.townId)} has fallen in`, { at: at(e.townId) });
        break;
      default: if (!trekNews(this, game, e)) seaNews(this, game, e);
    }
  }

  /** The simulation says it once each time a road fills up. The red tag on it says the rest. */
  private roadFull(game: Game, id: number): void {
    const r = game.world.roads.find(r => r.id === id), from = r && game.world.towns.find(t => t.id === r.a);
    if (!r || r.owner !== game.me ) return;
    this.say(game, `The ${from?.name ?? ''} road is full. Add a lane, or found a town elsewhere`, { at: middle(r.line), then: () => game.select([id]) });
  }
}

/** What was broken open: "barracks". */
const gift = (w: World, e: { townId: number; layer: number; slot: number }): string => { const b = w.towns.find(t => t.id === e.townId)?.layers[e.layer]?.buried[e.slot]; return b ? GIFTS[b.kind].name.toLowerCase() : 'gift'; };
