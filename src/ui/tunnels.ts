/**
 * The war below ground: the alarm that opens the cut, the button that sends miners to
 * meet theirs, and the choice of what your own miners dig for. While the cut is open on
 * a town with a tunnel under it, this has the bottom of the screen to itself.
 */
import { cutReached, roomHeight, roomPosition } from '../render/layers/cutaway.ts';
import { wayOf } from '../render/layers/tunnels.ts';
import { groundAt, layersSeen } from '../render/ground.ts';
import { dist } from '../sim/core/dmath.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { TUNNELS } from '../sim/data/tunnels.ts';
import { unitAt, unitOf } from '../sim/data/units.ts';
import { allied, atPeace, findCompany, findTown } from '../sim/geometry.ts';
import type { CommandBody, Company, Town, Tunnel, World } from '../sim/index.ts';
import { musterCost } from '../sim/systems/combat.ts';
import { nothingToDig } from '../sim/systems/tunnels.ts';
import { giftLevel } from '../sim/town.ts';
import { counterTo, digSpeed, findTunnel, haveMet, knowsTunnel, mouthRing, secondsToMeet, secondsToRoom } from '../sim/tunnel.ts';
import { GIFT_KINDS, type BuriedBuilding, type GiftKind } from '../sim/types.ts';
import { knownTowns } from '../sim/view.ts';
import { picked, price } from './actions.ts';
import { el, setClass, setText, tip } from './dom.ts';
import type { Offers } from './offers.ts';
import type { Game, Panel } from './panel.ts';
import { pinTo } from './pins.ts';

/** What the loss of a first burial means, said to its owner and to whoever digs for it. */
const LOSS: Record<GiftKind, readonly [string, string]> = {
  granary: ['20 more people need feeding', '20 more of its people need feeding'], barracks: ['new soldiers start untrained', 'its new soldiers start untrained'],
  kiln: ['the walls stop mending themselves', 'its walls stop mending themselves'], market: ['passing traders pay no toll', 'passing traders pay it no toll'],
  well: ['the town can starve in a siege', 'it can be starved in a siege'], shrine: ['your people can flee', 'its people can flee'],
};
const loss = (t: Town, kind: GiftKind, ours: boolean): string => (giftLevel(t, kind) > 1 ? `the gift of the ${name(kind)} gets weaker` : LOSS[kind][ours ? 0 : 1]);
const name = (kind: GiftKind): string => GIFTS[kind].name.toLowerCase();
const secs = (n: number): string => `${n} second${n === 1 ? '' : 's'}`;
/** The gift a tunnel is dug for. */
export const giftAt = (world: World, tn: Tunnel): BuriedBuilding | undefined => findTown(world, tn.townId)?.layers[tn.layer]?.buried[tn.slot];
export const giftName = (world: World, tn: Tunnel): string => { const b = giftAt(world, tn); return b ? name(b.kind) : 'gift'; };

/** Tunnels under your side's towns that you know of, the most urgent first. */
export function threats(game: Game): Tunnel[] {
  const { world, me } = game;
  if (!world.tunnels.length) return [];
  return world.tunnels.filter(tn => { const t = findTown(world, tn.townId); return !tn.counter && t && allied(world, t.owner, me) && !allied(world, tn.owner, me) && knowsTunnel(world, me, tn); })
    .sort((a, b) => secondsToRoom(world, a) - secondsToRoom(world, b));
}
/** Goes where the most urgent tunnel is and cuts the ground open there. False when there is none, or it is on screen already. */
export function goBelow(game: Game): boolean {
  const tn = threats(game)[0], t = tn && findTown(game.world, tn.townId);
  if (!t || game.cutTown === t.id) return false;
  lookBelow(game, t);
  return true;
}
function lookBelow(game: Game, t: Town): void { game.placing = null; game.menu = 'none'; game.renderer.look(t.x, t.z); game.cutTown = t.id; }

/** Tunnels the player wants to meet with miners who are still being called up, and the tick of the last order. */
const wishes = new WeakMap<Game, Map<number, number>>();
const wishesOf = (game: Game): Map<number, number> => { let w = wishes.get(game); if (!w) wishes.set(game, w = new Map()); return w; };

const ready = (c: Company): boolean => c.kind === 'miners' && c.state !== 'broken' && c.state !== 'mustering' && c.men > 0;
/** Whoever on your side has been told to meet a tunnel. */
const sentTo = (world: World, me: number, tn: Tunnel): Company | undefined => world.companies.find(c => c.order.type === 'counter-dig' && c.order.tunnelId === tn.id && c.state !== 'broken' && allied(world, c.owner, me));
/** Your miners who could be there first, and whether that is in time. */
function nearest(game: Game, tn: Tunnel): { company: Company; inTime: boolean } | null {
  const { world, me } = game, t = findTown(world, tn.townId)!;
  const list = world.companies.filter(c => c.owner === me && ready(c) && c.order.type !== 'counter-dig').map(company => ({ company, takes: Math.max(0, dist(company.x, company.z, t.x, t.z) - mouthRing(t)) / unitOf(company).speed })).sort((a, b) => a.takes - b.takes)[0];
  return list ? { company: list.company, inTime: list.takes * 1.2 < secondsToRoom(world, tn) - 3 } : null;
}
/** The order that calls up miners soonest, or why none can be given. */
function callUp(game: Game, tn: Tunnel): { body: CommandBody; cost: string } | string {
  const { world, me } = game, t = findTown(world, tn.townId)!, left = secondsToRoom(world, tn);
  let why = 'You have no miners';
  for (const o of world.towns.filter(o => o.owner === me && !o.free).sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z))) {
    const body: CommandBody = { type: 'muster', townId: o.id, kind: 'miners', standing: false }, no = game.why(body);
    if (no) { if (o === t) why = `You have no miners. ${no}`; continue; }
    if (o !== t && (dist(o.x, o.z, t.x, t.z) - mouthRing(t)) / unitAt('miners', o.age).speed > left) continue;
    return { body, cost: price(musterCost(world, me, 'miners', o.age)) };
  }
  return why;
}

/** What "Dig to meet them" would do now. */
function plan(game: Game, tn: Tunnel): { why: string | null; about: string; run(): void } {
  const near = nearest(game, tn), send = (c: Company): void => { game.send({ type: 'counter-dig', companyIds: [c.id], tunnelId: tn.id }); wishesOf(game).set(tn.id, game.world.tick); };
  if (near?.inTime) return { why: null, about: `${near.company.name} are free and go at once`, run: () => send(near.company) };
  const call = callUp(game, tn);
  if (typeof call !== 'string') return { why: null, about: `Calls up miners for ${call.cost}. They start as soon as they are ready`, run: () => { game.send(call.body); wishesOf(game).set(tn.id, game.world.tick); } };
  return near ? { why: null, about: 'Your miners are far away and may come too late', run: () => send(near.company) } : { why: call, about: call, run: () => {} };
}
function answer(game: Game, tn: Tunnel): void { const p = plan(game, tn); if (p.why) game.tell(p.why, { bad: true }); else p.run(); }

/** The buried layers that the player has seen, which is what the cut shows. */
const seen = (game: Game, t: Town): Town['layers'] => t.layers.slice(0, layersSeen(game.world.map, t));

/** Miners among what is picked. */
const minersOf = (game: Game): Company[] => picked(game).filter(ready);
/** Enemy towns you know of with something to dig for, the nearest to these miners first. */
function targets(game: Game, from: Company): Town[] {
  const { world, me } = game;
  return knownTowns(world, me).filter(t => !atPeace(world, t.owner, me) && nothingToDig(t) === null).sort((a, b) => dist(a.x, a.z, from.x, from.z) - dist(b.x, b.z, from.x, from.z));
}
const mineUnder = (game: Game, t: Town): Company | undefined => game.world.companies.find(c => c.owner === game.me && c.state !== 'broken' && c.order.type === 'dig' && c.order.townId === t.id);
/** The enemy town whose rooms the player is choosing from, while the cut is open there with miners picked. */
export function choosing(game: Game): Town | null {
  const t = game.cutTown === null || game.burying ? undefined : findTown(game.world, game.cutTown);
  return t && !atPeace(game.world, t.owner, game.me) && !mineUnder(game, t) && nothingToDig(t) === null && minersOf(game).length ? t : null;
}
/** Opens the choice of rooms under a town. */
export function chooseUnder(game: Game, t: Town): void { const why = nothingToDig(t); if (why) game.tell(why, { bad: true }); else lookBelow(game, t); }

/** Buttons for the bar: the alarm as long as it lasts, whatever is picked, and digging for miners. */
export const belowOffers: Offers = (game, on) => {
  const { world, me } = game, out: ReturnType<Offers> = [];
  for (const tn of threats(game).slice(0, 2)) {
    const t = findTown(world, tn.townId)!, sent = sentTo(world, me, tn) !== undefined || wishesOf(game).has(tn.id), k = counterTo(world, tn);
    const now = haveMet(tn, k) ? `Your miners fight them below ${t.name}` : k ? `Your miners meet them in ${secs(secondsToMeet(world, tn, k))}` : `Miners reach the ${giftName(world, tn)} of ${t.name} in ${secs(secondsToRoom(world, tn))}`;
    out.push({ id: `meet${tn.id}`, card: true, label: sent ? 'Look below' : 'Dig to meet them', about: now, does: () => { if (!sent) answer(game, tn); lookBelow(game, t); } });
  }
  const m = on.type === 'army' ? on.companies.find(ready) : undefined;
  if (m) {
    const t = targets(game, m)[0];
    out.push({ id: 'dig', label: 'Dig', about: t ? `Dig from outside the walls to something buried under ${t.name}, and break it. You choose what` : 'You know of no enemy town with anything buried under it', does: () => { if (t) lookBelow(game, t); else game.tell('You know of no enemy town with anything buried under it', { bad: true }); } });
  }
  return out;
};

/** What to write on a buried room. The rooms you can choose from have tags of their own. */
export function roomTag(game: Game, t: Town, layer: number, slot: number): { text: string; cls: string } | null {
  const b = t.layers[layer].buried[slot], what = GIFTS[b.kind].name;
  if (b.broken) return { text: `${what}, lost`, cls: 'red' };
  if (choosing(game) === t) return null;
  const tn = game.world.tunnels.find(o => !o.counter && o.townId === t.id && o.layer === layer && o.slot === slot && knowsTunnel(game.world, game.me, o));
  return tn ? { text: `${what}, ${secondsToRoom(game.world, tn)} s`, cls: allied(game.world, tn.owner, game.me) ? '' : 'red' } : { text: what, cls: 'dark' };
}

export class TunnelPanel implements Panel {
  readonly root = el('div', 'below');
  private readonly foot = el('div', 'turnfoot hidden');
  private readonly title = el('h2');
  private readonly text = el('p');
  private readonly cards = el('div', 'cards');
  private readonly go = el('button', 'act go', 'Dig to meet them');
  private readonly other = el('button', 'act back', 'Another town');
  private readonly pins = el('div');
  private readonly tags = new Map<string, HTMLElement>();
  private key = '';

  constructor(game: Game) {
    const back = el('button', 'act back', 'Look above');
    back.dataset.act = 'above'; back.addEventListener('click', () => { game.cutTown = null; back.blur(); });
    this.go.dataset.act = 'meet';
    this.go.addEventListener('click', () => { const tn = threats(game).find(o => o.townId === game.cutTown); if (tn && !this.go.classList.contains('off')) answer(game, tn); this.go.blur(); });
    tip(this.go, () => { const tn = threats(game).find(o => o.townId === game.cutTown); return tn && !sentTo(game.world, game.me, tn) ? plan(game, tn).about : ''; });
    this.other.dataset.act = 'other';
    this.other.addEventListener('click', () => { const m = minersOf(game)[0], all = m ? targets(game, m) : [], i = all.findIndex(t => t.id === game.cutTown); if (all.length) lookBelow(game, all[(i + 1) % all.length]); this.other.blur(); });
    this.foot.append(el('div', 'turnrow', el('div', 'card head', this.title, this.text), this.go, this.other, back), this.cards);
    this.root.append(this.pins, this.foot);
  }

  update(game: Game): void {
    this.keepWishes(game);
    const { world } = game, t = game.cutTown === null || game.burying ? undefined : findTown(world, game.cutTown), tn = t && threats(game).find(o => o.townId === t.id), mine = t && mineUnder(game, t), choose = choosing(game);
    const on = !!t && !!(tn || mine || choose);
    setClass(this.foot, 'hidden', !on);
    if (this.root.parentElement) setClass(this.root.parentElement, 'cutting', on);
    setClass(this.go, 'hidden', !tn); setClass(this.other, 'hidden', !choose || targets(game, minersOf(game)[0]).length < 2);
    if (choose) this.offerRooms(game, choose); else if (this.key) { this.key = ''; this.cards.replaceChildren(); }
    if (!on || !t) return;
    if (tn) this.alarm(game, t, tn);
    else if (mine) this.digging(game, t, mine);
    else {
      const m = minersOf(game)[0], speed = digSpeed(world, m, false), all = Math.ceil((mouthRing(t) - TUNNELS.room) / speed), heard = Math.min(all, Math.ceil(TUNNELS.hears / speed));
      setText(this.title, `Dig under ${t.name}`); setText(this.text, !seen(game, t).some(l => l.buried.some(b => !b.broken)) ? 'Nobody has seen what lies here now. Go closer first' : `Choose what your miners break. It takes about ${secs(all)}, and the town hears the last ${heard}`);
    }
  }

  /** Their miners are under one of our towns. */
  private alarm(game: Game, t: Town, tn: Tunnel): void {
    const { world, me } = game, left = secondsToRoom(world, tn), b = giftAt(world, tn), k = counterTo(world, tn), sent = sentTo(world, me, tn), what = giftName(world, tn), ours = k && findCompany(world, k.companyId), theirs = findCompany(world, tn.companyId);
    const p = sent || wishesOf(game).has(tn.id) ? null : plan(game, tn);
    if (haveMet(tn, k)) { setText(this.title, `They fight under ${t.name}`); setText(this.text, `${ours?.men ?? 0} of yours against ${theirs?.men ?? 0}. Whoever breaks first loses the tunnel`); }
    else if (k) { setText(this.title, `Your miners meet them in ${secs(secondsToMeet(world, tn, k))}`); setText(this.text, `They are still ${secs(left)} from the ${what}`); }
    else { setText(this.title, `Miners reach the ${what} in ${secs(left)}`); setText(this.text, p?.why ?? (b ? `Lose it and ${loss(t, b.kind, true)}` : '')); }
    setText(this.go, haveMet(tn, k) ? 'They are fighting' : k ? 'They are digging' : sent ? 'They are on their way' : p ? 'Dig to meet them' : 'They are getting ready');
    setClass(this.go, 'off', !p || p.why !== null);
  }

  /** Our miners are at work under one of theirs, or on their way there. */
  private digging(game: Game, t: Town, c: Company): void {
    const { world } = game, tn = world.tunnels.find(o => o.companyId === c.id && !o.counter), k = tn && counterTo(world, tn), o = c.order, b = o.type === 'dig' ? t.layers[o.layer]?.buried[o.slot] : undefined, what = b ? name(b.kind) : 'gift';
    if (tn && haveMet(tn, k)) { setText(this.title, `They fight under ${t.name}`); setText(this.text, `${c.men} of yours against ${findCompany(world, k!.companyId)?.men ?? 0}. Whoever breaks first loses the tunnel`); return; }
    setText(this.title, tn ? `Your miners reach the ${what} in ${secs(secondsToRoom(world, tn))}` : `Your miners walk to ${t.name}`);
    setText(this.text, tn ? `Then ${b ? loss(t, b.kind, false) : 'it is lost'}. Keep the enemy away from the mouth` : `There they dig for the ${what}. Send soldiers to guard them`);
  }

  /** One card for each kind of gift. The tags on the rooms choose an exact one. */
  private offerRooms(game: Game, t: Town): void {
    const kinds = GIFT_KINDS.filter(k => seen(game, t).some(l => l.buried.some(b => b.kind === k && !b.broken))), key = `${t.id}|${kinds.join()}`;
    if (key === this.key) return;
    this.key = key; this.cards.replaceChildren();
    for (const kind of kinds) {
      const b = el('button', 'choice', el('b', '', GIFTS[kind].name), `Break it, and ${loss(t, kind, false)}`);
      b.dataset.dig = kind;
      b.addEventListener('click', () => { const layer = seen(game, t).findIndex(l => l.buried.some(o => o.kind === kind && !o.broken)); if (layer >= 0) this.dig(game, t, layer, t.layers[layer].buried.findIndex(o => o.kind === kind && !o.broken)); b.blur(); });
      this.cards.append(b);
    }
  }
  private dig(game: Game, t: Town, layer: number, slot: number): void {
    const body: CommandBody = { type: 'dig', companyIds: minersOf(game).map(c => c.id), townId: t.id, layer, slot }, why = game.why(body);
    if (why) game.tell(why, { bad: true }); else { game.send(body); game.tell(`Your miners go to dig for the ${name(t.layers[layer].buried[slot].kind)}`); }
  }

  /** Sends miners below as soon as they are ready, for the player who asked for it. */
  private keepWishes(game: Game): void {
    const { world, me } = game, all = wishesOf(game);
    for (const [id, since] of all) {
      const tn = findTunnel(world, id);
      if (!tn || sentTo(world, me, tn)) { all.delete(id); continue; }
      // Orders take a moment to arrive in a network match, so none is given twice in a row.
      if (world.tick - since < 15) continue;
      const near = nearest(game, tn), coming = world.companies.some(c => c.owner === me && c.kind === 'miners' && c.state === 'mustering');
      if (near && (near.inTime || !coming)) { game.send({ type: 'counter-dig', companyIds: [near.company.id], tunnelId: id }); all.set(id, world.tick); }
      else if (!coming) all.delete(id);
    }
  }

  frame(game: Game): void {
    const used = new Set<string>(), { world, me } = game, t = game.cutTown === null ? undefined : findTown(world, game.cutTown), choose = choosing(game);
    const pin = (key: string, text: string, x: number, y: number, z: number, cls: string): HTMLElement | null => pinTo(this.pins, this.tags, used, game, key, text, x, y, z, cls);
    if (!t) for (const tn of world.tunnels) {
      if (tn.counter || !knowsTunnel(world, me, tn)) continue;
      const own = allied(world, tn.owner, me);
      pin(`mouth${tn.id}`, own ? `Your mine, ${secondsToRoom(world, tn)} s` : 'Enemy mine', tn.mouthX, groundAt(world.map, tn.mouthX, tn.mouthZ) + 6, tn.mouthZ, own ? '' : 'red');
    }
    if (t && cutReached(t)) {
      for (const tn of world.tunnels) if (!tn.counter && tn.townId === t.id && t.layers[tn.layer] && knowsTunnel(world, me, tn)) { const w = wayOf(world, t, tn), x = w.x.at(-1)! + w.side, z = roomPosition(t, tn.layer, tn.slot).z, own = allied(world, tn.owner, me); pin(`shaft${tn.id}`, own ? 'Your mine' : 'Enemy mine', x, groundAt(world.map, x, z) + 0.5, z, own ? '' : 'red'); }
      if (choose) seen(game, t).forEach((l, i) => l.buried.forEach((b, s) => {
        if (b.broken) return;
        const p = roomPosition(t, i, s), e = pin(`room${i}.${s}`, GIFTS[b.kind].name, p.x, p.y + roomHeight(t, i) + 0.35, p.z, 'room pick');
        if (e && !e.onclick) { e.classList.add('live'); e.onclick = () => this.dig(game, t, i, s); }
      }));
    }
    for (const [k, e] of this.tags) if (!used.has(k)) { e.remove(); this.tags.delete(k); }
  }
}
