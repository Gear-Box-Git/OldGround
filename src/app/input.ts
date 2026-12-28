/** Mouse and keyboard on the land. */
import { dist } from '../sim/core/dmath.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { RARES_DATA } from '../sim/data/rares.ts';
import { SITE } from '../sim/data/landmarks.ts';
import { atPeace, plotPosition, TOWN_RADIUS, WALL_RADIUS } from '../sim/geometry.ts';
import { plannedPlots } from '../sim/systems/plans.ts';
import { nothingToDig } from '../sim/systems/tunnels.ts';
import { canSee, knowsDeposit, knowsTown, visibleCompanies } from '../sim/view.ts';
import { standsAt } from '../render/airstrip.ts';
import { groundAt } from '../render/ground.ts';
import type { Mark } from '../render/view.ts';
import type { CommandBody, Company, Town } from '../sim/index.ts';
import { aimAt, sitesFor } from '../ui/sites.ts';
import { mound } from '../ui/land.ts';
import { flies } from '../sim/data/units.ts';
import { outOfRange } from '../sim/systems/air.ts';
import { act, arrange, isWork, landArmy, myCapital, noArmy, picked, prospect, shownTown, stopTurning } from '../ui/actions.ts';
import { boxOpen, el } from '../ui/dom.ts';
import { stops } from '../ui/orders.ts';
import { pickGroup } from '../ui/groups.ts';
import { press } from '../ui/press.ts';
import { actionFor, type Action } from '../ui/keys.ts';
import type { Game, Spot } from '../ui/panel.ts';
import { scale } from '../ui/scale.ts';
import { cross, isWay, Walk } from '../ui/walk.ts';
import { choosing, chooseUnder } from '../ui/tunnels.ts';

type At = { clientX: number; clientY: number };
/** Two clicks this close together are one double click, in milliseconds. */
const DOUBLE = 350;

export interface InputOptions { edge(): boolean; goToAlarm(): boolean; faster(by: 1 | -1): void }

export class Input {
  private readonly held = new Set<string>();
  private readonly band = el('div', 'band hidden');
  private down: { x: number; y: number } | null = null;
  private aim: Spot | null = null;
  private mouse = { x: -1, y: -1 };
  private readonly off = new AbortController();
  private readonly game: Game;
  private readonly options: InputOptions;
  private orders: Mark[] = [];
  private clicked = { at: 0, id: -1 };
  private placed = false;
  /** When the order for a new town went out. */
  private founding: { tick: number; id: number } | null = null;
  private sights: { at: number; who: number; seen: Spot[] } = { at: -1e9, who: -1, seen: [] };
  /** For players without a mouse: the buttons, and the cross that points at the land. */
  private readonly walk = new Walk();
  private readonly cross = cross();
  private byKeys = false;
  private menu = '';

  constructor(game: Game, canvas: HTMLCanvasElement, ui: HTMLElement, options: InputOptions) {
    this.game = game; this.options = options;
    ui.append(this.band, this.cross);
    const o = { signal: this.off.signal };
    canvas.addEventListener('contextmenu', e => e.preventDefault(), o);
    canvas.addEventListener('wheel', e => { e.preventDefault(); game.renderer.zoomBy(Math.exp(Math.max(-1, Math.min(1, e.deltaY / 100)) * 0.14)); }, { ...o, passive: false });
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 0) this.down = { x: e.clientX, y: e.clientY };
      if (e.button === 2) { this.aim = this.ground(e); if (this.back()) this.aim = null; }
    }, o);
    canvas.addEventListener('pointermove', e => {
      this.mouse = { x: e.clientX, y: e.clientY };
      if (e.buttons & 4) game.renderer.pan(-e.movementX * game.renderer.zoom / innerHeight * 0.6, e.movementY * game.renderer.zoom / innerHeight * 0.75);
      const d = this.down, big = d && !game.placing && !game.burying && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6, k = scale();
      this.band.classList.toggle('hidden', !big);
      if (d && big) Object.assign(this.band.style, { left: `${Math.min(d.x, e.clientX) / k}px`, top: `${Math.min(d.y, e.clientY) / k}px`, width: `${Math.abs(d.x - e.clientX) / k}px`, height: `${Math.abs(d.y - e.clientY) / k}px` });
      game.hovered = d || game.placing || game.burying ? null : this.thingAt(e);
      canvas.style.cursor = game.placing ? 'crosshair' : game.hovered !== null ? 'pointer' : '';
    }, o);
    canvas.addEventListener('pointerup', e => { if (e.button === 0) this.pick(e); if (e.button === 2) this.order(e); }, o);
    // Tags and news lie over the land. A right click goes through both, and any click through a tag that only explains something.
    const through = (e: PointerEvent): boolean => { const t = e.target as Element; return !!t.closest('.tag.tells') || (e.button === 2 && !!t.closest('.news .card')); };
    ui.addEventListener('contextmenu', e => e.preventDefault(), o);
    // On a panel the right button only puts away what was to be placed.
    ui.addEventListener('pointerdown', e => { if (e.button === 2 && !through(e) && game.placing) { this.back(); return; } if (!through(e)) return; if (e.button === 0) this.down = { x: e.clientX, y: e.clientY }; if (e.button === 2) { this.aim = this.ground(e); if (this.back()) this.aim = null; } }, o);
    ui.addEventListener('pointermove', e => { if (through(e)) this.mouse = { x: e.clientX, y: e.clientY }; }, o);
    ui.addEventListener('pointerup', e => { if (!through(e)) return; if (e.button === 0 && this.down) this.pick(e); if (e.button === 2 && this.aim) this.order(e); }, o);
    canvas.addEventListener('pointercancel', () => { this.down = this.aim = null; this.band.classList.add('hidden'); }, o);
    canvas.addEventListener('pointerleave', () => { this.mouse = { x: -1, y: -1 }; game.hovered = null; }, o);
    addEventListener('keydown', e => this.key(e), o);
    // The mouse is back.
    addEventListener('pointermove', e => { if (e.movementX || e.movementY) this.keysOnly(false); }, o);
    addEventListener('pointerdown', () => { this.keysOnly(false); }, o);
    addEventListener('keyup', e => { this.held.delete(e.code); if (actionFor(e.code) === 'cut' && !game.burying) game.cutTown = null; }, o);
    addEventListener('blur', () => { this.held.clear(); if (!game.burying) game.cutTown = null; this.mouse = { x: -1, y: -1 }; }, o);
  }

  /** Steps out of whatever is open: placing, the Turning, then a list. False when nothing was. */
  back(): boolean {
    const { game } = this;
    if (this.walk.walking) this.walk.stop();
    else if (game.placing) game.placing = null;
    else if (game.burying) stopTurning(game);
    // The list of what can be read belongs to the open ground, so both close at once.
    else if (game.menu === 'read') { game.menu = 'none'; game.cutTown = null; }
    else if (game.menu !== 'none') game.menu = 'none';
    // The Study button leaves the ground open.
    else if (game.cutTown !== null) game.cutTown = null;
    else return false;
    return true;
  }

  private ground(e: At): Spot | null { return this.game.renderer.pick((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }

  /** Company, or else town, or else landmark, or else one of your roads, under the mouse. */
  private thingAt(e: At): number | null {
    const g = this.ground(e), { world, me } = this.game;
    if (!g) return null;
    let best: number | null = null, bd = 7;
    for (const c of world.companies) if (canSee(world, me, c)) { const at = standsAt(world, c), d = dist(at.x, at.z, g.x, g.z); if (d < bd) { bd = d; best = c.id; } }
    if (best !== null) return best;
    const town = world.towns.find(t => knowsTown(world, me, t) && dist(t.x, t.z, g.x, g.z) < TOWN_RADIUS);
    if (town) return town.id;
    const landmark = world.landmarks.find(l => dist(l.x, l.z, g.x, g.z) < SITE.radius + 2);
    if (landmark) return landmark.id;
    bd = 6;
    for (const r of world.roads) if (r.owner === me) for (let i = 0; i + 3 < r.line.length; i += 2) {
      const [ax, az, bx, bz] = r.line.slice(i, i + 4), l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = l2 ? Math.max(0, Math.min(1, ((g.x - ax) * (bx - ax) + (g.z - az) * (bz - az)) / l2)) : 0;
      const d = dist(ax + (bx - ax) * t, az + (bz - az) * t, g.x, g.z);
      if (d < bd) { bd = d; best = r.id; }
    }
    return best;
  }

  /** A town you have just founded is picked, because what you build next is meant for it. */
  private greet(): void {
    const { game } = this, { world, me } = game;
    if (this.founding === null) return;
    const t = world.towns.find(t => t.owner === me && t.id >= this.founding!.id);
    if (t) { this.founding = null; if (game.menu === 'none' && !game.placing && !game.burying && !picked(game).length) game.select([t.id]); }
    else if (world.tick > this.founding.tick + 20) this.founding = null;
  }

  /** The free plot under a point, or the nearest one within reach. */
  private plotAt(town: Town, g: Spot | null, reach: number): number | null {
    const planned = plannedPlots(this.game.world, town);
    let best: number | null = null, bd = reach;
    if (g) town.plots.forEach((p, i) => { if (p || planned.includes(i)) return; const at = plotPosition(town, i), d = dist(at.x, at.z, g.x, g.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  /** Where the thing being placed would go: the order for it, or null when the mouse is nowhere useful. */
  private site(e: At): CommandBody | null {
    const { game } = this, p = game.placing, g = this.ground(e);
    if (!p || !g) return null;
    if (p === 'town') { const from = myCapital(game), old = mound(g, game); return old ?? (from ? { type: 'found-town', fromId: from.id, x: Math.round(g.x), z: Math.round(g.z) } : null); }
    if ('body' in p) return p.body(g, game);
    const town = game.world.towns.find(t => t.id === p.townId), plot = town ? this.plotAt(town, g, 9) : null;
    return plot === null ? null : { type: 'build', townId: p.townId, plot, kind: p.build };
  }
  /** Places it, or plans it when it has to wait. `more` puts it at the end of the plans and keeps the hand full for another building. */
  private place(body: CommandBody | null, more: boolean): void {
    const { game } = this, now = body?.type === 'found-town' && prospect(game, body).wait === null;
    if (!body) return;
    if (isWork(body)) { if (!arrange(game, body, more)) return; }
    else { const why = game.why(body); if (why) { game.tell(why, { bad: true }); return; } game.send(body); }
    if (!more || body.type !== 'build') { game.placing = null; game.menu = 'none'; }
    if (now) this.founding = { tick: game.world.tick, id: game.world.nextId };
  }

  private pick(e: At & { shiftKey: boolean; timeStamp: number }): void {
    const { game } = this, { world, me } = game, d = this.down;
    this.down = null; this.band.classList.add('hidden');
    if (!d || game.burying) return;
    if (game.placing) { this.place(this.site(e), e.shiftKey); return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      const ids = this.inside(Math.min(d.x, e.clientX), Math.min(d.y, e.clientY), Math.max(d.x, e.clientX), Math.max(d.y, e.clientY)).map(c => c.id);
      game.select(e.shiftKey ? [...picked(game).map(c => c.id), ...ids] : ids);
      return;
    }
    const id = this.thingAt(e);
    // A click beside a room must not let go of the miners who are to dig for it.
    if (id !== null && choosing(game)?.id === id) return;
    const company = world.companies.find(c => c.id === id && c.owner === me), twice = e.timeStamp - this.clicked.at < DOUBLE && this.clicked.id === id;
    this.clicked = { at: e.timeStamp, id: id ?? -1 };
    if (company && twice) game.select(this.inside(0, 0, innerWidth, innerHeight).filter(c => c.kind === company.kind && c.scouts === company.scouts).map(c => c.id));
    else if (company && e.shiftKey) { const now = picked(game).map(c => c.id); game.select(now.includes(company.id) ? now.filter(x => x !== company.id) : [...now, company.id]); }
    else { if (game.cutTown !== null && id !== game.cutTown) game.cutTown = null; game.menu = 'none'; game.select(id === null ? [] : [id]); }
  }

  /** Your companies inside a part of the screen. */
  private inside(x0: number, y0: number, x1: number, y1: number): Company[] {
    const { world, me, renderer } = this.game;
    return world.companies.filter(c => {
      if (c.owner !== me || c.state === 'broken') return false;
      const at = standsAt(world, c), p = renderer.project(at.x, groundAt(world.map, at.x, at.z) + 1, at.z);
      return p && p.x * innerWidth >= x0 && p.x * innerWidth <= x1 && p.y * innerHeight >= y0 && p.y * innerHeight <= y1;
    });
  }

  /** Right click: attack an enemy, guard a friend, or march there. Drag to choose which way to face. */
  private order(e: At & { shiftKey: boolean }): void {
    const { game } = this, { world, me } = game, from = this.aim, to = this.ground(e);
    this.aim = null;
    const group = picked(game), companyIds = group.map(c => c.id);
    if (!from || !to || !companyIds.length) return;
    const dragged = dist(from.x, from.z, to.x, to.z) > 6, id = dragged ? null : this.thingAt(e);
    const hit = [...world.companies, ...world.towns].find(t => t.id === id && !atPeace(world, t.owner, me));
    // Whoever is sent at soldiers inside a town is sent at the town. Or they would stop when those have run, with the walls still up.
    const foe = hit && !('walls' in hit) ? world.towns.find(t => t.owner === hit.owner && knowsTown(world, me, t) && dist(t.x, t.z, hit.x, hit.z) < WALL_RADIUS) ?? hit : hit;
    // Miners sent at a town dig, if there is anything to dig for.
    if (foe && 'walls' in foe && group.every(c => c.kind === 'miners') && !nothingToDig(foe)) { chooseUnder(game, foe); return; }
    if (foe) { this.mark('attack', foe.x, foe.z); this.give({ type: 'attack', companyIds, targetId: foe.id, queue: e.shiftKey }); return; }
    const friend = dragged ? undefined : world.carts.find(c => c.owner === me && dist(c.x, c.z, to.x, to.z) < 6) ?? world.companies.find(c => c.id === id && !companyIds.includes(c.id));
    if (friend) { this.mark('go', friend.x, friend.z); this.give({ type: 'guard', companyIds, targetId: friend.id, queue: e.shiftKey }); return; }
    const cx = group.reduce((n, c) => n + c.x, 0) / group.length, cz = group.reduce((n, c) => n + c.z, 0) / group.length;
    const fx = dragged ? to.x - from.x : from.x - cx, fz = dragged ? to.z - from.z : from.z - cz, l = Math.hypot(fx, fz) || 1;
    const goal = (dragged ? null : this.smokeAt(e, to)) ?? from;
    this.mark('go', goal.x, goal.z, fx / l, fz / l);
    this.give({ type: 'move', companyIds, x: goal.x, z: goal.z, fx, fz: fx === 0 && fz === 0 ? 1 : fz, queue: e.shiftKey });
  }
  /** The find whose smoke or fire is under the mouse, so that nobody has to hit the exact spot on the ground. */
  private smokeAt(e: At, g: Spot): Spot | null {
    const { world, renderer } = this.game;
    for (const f of world.map.finds ?? []) {
      if (dist(f.x, f.z, g.x, g.z) < 14) return f;
      const y = groundAt(world.map, f.x, f.z), a = renderer.project(f.x, y, f.z), b = renderer.project(f.x, y + 18, f.z);
      if (!a || !b) continue;
      const ax = a.x * innerWidth, ay = a.y * innerHeight, dx = b.x * innerWidth - ax, dy = b.y * innerHeight - ay, t = Math.max(0, Math.min(1, ((e.clientX - ax) * dx + (e.clientY - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(e.clientX - ax - dx * t, e.clientY - ay - dy * t) < 24) return f;
    }
    return null;
  }
  private give(body: Extract<CommandBody, { companyIds: number[] }>): void {
    const { game } = this, why = game.why(body);
    if (why) { game.tell(why, { bad: true }); return; }
    game.send(body);
    // The rest go, so nobody would hear of those that stay on their field.
    const at = body.type === 'move' ? body : body.type === 'attack' ? [...game.world.companies, ...game.world.towns].find(t => t.id === body.targetId) : undefined, wings = picked(game).filter(flies).map(c => c.id);
    if (at && wings.length && wings.length < body.companyIds.length && outOfRange(game.world, wings, game.me, at.x, at.z)) game.tell('Your aircraft stay behind. It is too far from their airfield');
  }

  private mark(kind: Mark['kind'], x: number, z: number, fx = 0, fz = 0): void { this.orders.push({ kind, x, z, fx, fz, age: 0, size: 5 }); }

  /** Signs to draw on the ground this frame. */
  marks(dt: number): Mark[] {
    this.orders = this.orders.filter(m => (m.age += dt) < 1.4);
    const { game } = this, out = [...this.orders], at = { clientX: this.mouse.x, clientY: this.mouse.y }, over = this.mouse.x >= 0;
    if (this.aim && picked(game).length) { const g = this.ground(at), d = g ? dist(this.aim.x, this.aim.z, g.x, g.z) : 0; if (g && d > 6) out.push({ kind: 'go', x: this.aim.x, z: this.aim.z, fx: (g.x - this.aim.x) / d, fz: (g.z - this.aim.z) / d, age: 0, size: 5 }); }
    const p = game.placing;
    if (p && (p === 'town' || 'body' in p)) {
      const g = over ? this.ground(at) : null, body = g && this.site(at);
      if (g && p !== 'town') p.over?.(g); else if (p === 'town') aimAt(game.world, body);
      const seen = body && isWork(body) ? prospect(game, body) : null;
      game.siteProblem = !body ? (p !== 'town' && p.none) || 'Point at your land' : seen ? seen.never : game.why(body);
      game.siteWaits = seen?.wait ?? null;
      // A town may not cover what is rare, so the ground to keep off shows.
      if (p === 'town') for (const d of game.world.map.deposits) if (d.good in RARES_DATA && knowsDeposit(game.world, game.me, d) && g && dist(d.x, d.z, g.x, g.z) < 90) out.push({ kind: 'bad', x: d.x, z: d.z, fx: 0, fz: 0, age: 0, size: BALANCE.rares.clear });
      if (p !== 'town' && p.town === undefined) for (const s of p.spots ?? []) out.push({ kind: 'plot', x: s.x, z: s.z, fx: 0, fz: 0, age: 0, size: 2.2 });
      // An old mound is taken whole, so the ring lies round it.
      const ruin = body?.type === 'settle-ruin' ? game.world.ruins.find(r => r.id === body.ruinId) : undefined, spot = ruin ?? g;
      if (spot) out.push({ kind: game.siteProblem ? 'bad' : 'good', x: spot.x, z: spot.z, fx: 0, fz: 0, age: 0, size: p === 'town' ? TOWN_RADIUS + 4 : p.size });
      // Good places to begin with. The land itself shows all the others.
      for (const s of sitesFor(game)?.best ?? []) out.push({ kind: 'plot', x: s.x, z: s.z, fx: 0, fz: 0, age: 0, size: 6 });
    } else if (p) {
      const town = game.world.towns.find(t => t.id === p.townId), near = town && over ? this.plotAt(town, this.ground(at), 9) : null;
      const planned = town ? plannedPlots(game.world, town) : [];
      if (!town || town.owner !== game.me || !town.plots.some((b, i) => !b && !planned.includes(i))) game.placing = null;
      else town.plots.forEach((b, i) => { if (!b && !planned.includes(i)) { const s = plotPosition(town, i); out.push({ kind: i === near ? 'good' : 'plot', x: s.x, z: s.z, fx: 0, fz: 0, age: 0, size: i === near ? 5 : 4 }); } });
    }
    // Where the picked companies are going, and in which order.
    for (const s of stops(game)) out.push({ kind: 'order', x: s.x, z: s.z, fx: s.fx, fz: s.fz, age: 0, size: 5, from: s.from ?? undefined });
    return out;
  }

  /** Whether the cross stands in for the mouse. */
  private keysOnly(on: boolean): void {
    if (!on && this.walk.walking) this.walk.stop();
    if (this.byKeys === on) return;
    document.body.classList.toggle('bykeys', on);
    this.byKeys = on; this.cross.classList.toggle('hidden', !on);
    if (on) this.mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  }
  /** A click in the middle of the view, for either button. */
  private strike(left: boolean, e: KeyboardEvent): void {
    this.keysOnly(true); this.walk.stop();
    const at = { clientX: innerWidth / 2, clientY: innerHeight / 2, shiftKey: e.shiftKey, timeStamp: e.timeStamp };
    if (left) { this.down = { x: at.clientX, y: at.clientY }; this.pick(at); return; }
    this.aim = this.ground(at);
    if (this.back()) this.aim = null; else this.order(at);
  }

  /** Looks at one smoke, enemy company or enemy town after the other, beginning with the nearest to what is picked. */
  private sight(): void {
    const { game } = this, { world, me } = game, group = picked(game), now = performance.now(), from = group[0] ?? myCapital(game) ?? game.renderer.focus;
    // Pressed again soon it goes on from there. After a while, or for others, it begins anew.
    if (now - this.sights.at > 8000 || this.sights.who !== (group[0]?.id ?? -1)) this.sights = { at: now, who: group[0]?.id ?? -1, seen: [] };
    const all = [...world.map.finds ?? [], ...visibleCompanies(world, me).filter(c => !atPeace(world, c.owner, me)), ...world.towns.filter(t => !atPeace(world, t.owner, me) && knowsTown(world, me, t))];
    if (!all.length) { game.tell('No smoke and no enemy that you know of'); return; }
    const near = (s: Spot): number => dist(s.x, s.z, from.x, from.z), left = all.filter(s => !this.sights.seen.some(o => dist(o.x, o.z, s.x, s.z) < 12)).sort((a, b) => near(a) - near(b)), next = left[0] ?? [...all].sort((a, b) => near(a) - near(b))[0];
    if (!left.length) this.sights.seen = [];
    this.sights.seen.push({ x: next.x, z: next.z }); this.sights.at = now;
    this.keysOnly(true); game.renderer.look(next.x, next.z);
  }

  private key(e: KeyboardEvent): void {
    const { game } = this, { world, me } = game;
    if (boxOpen() || e.target instanceof HTMLInputElement) return;
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    if (this.walk.walking) {
      if (isWay(e.code)) { e.preventDefault(); this.walk.go(e.code); return; }
      // The browser presses the button.
      if (e.code === 'Enter') return;
    }
    if (e.repeat) return;
    if (/^Digit[1-9]$/.test(e.code)) {
      const digit = Number(e.code.slice(5));
      if (!e.ctrlKey && !e.metaKey) { pickGroup(game, digit); return; }
      e.preventDefault();
      const ids = picked(game).map(c => c.id);
      // A company belongs to one group, so its number is never in doubt.
      for (const [d, had] of game.groups) if (d !== digit) game.groups.set(d, had.filter(id => !ids.includes(id)));
      if (ids.length) game.groups.set(digit, ids); else game.groups.delete(digit);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.held.add(e.code);
    const p = game.placing;
    if (e.code === 'Enter' && p && typeof p === 'object' && 'build' in p) {
      const town = world.towns.find(t => t.id === p.townId), plot = town ? this.plotAt(town, this.mouse.x >= 0 ? this.ground({ clientX: this.mouse.x, clientY: this.mouse.y }) : { x: town.x, z: town.z + 20 }, Infinity) : null;
      if (plot !== null) this.place({ type: 'build', townId: p.townId, plot, kind: p.build }, e.shiftKey);
      return;
    }
    const action = actionFor(e.code);
    if (action === 'point' || action === 'send') this.strike(action === 'point', e);
    else if (action === 'buttons') { e.preventDefault(); if (this.walk.walking) this.walk.stop(); else { this.keysOnly(true); this.walk.start(); } }
    else if (action) this.run(action, me, e.shiftKey);
  }

  private run(action: Action, me: number, later: boolean): void {
    const { game } = this, { world } = game;
    // While you choose what to bury, only the view and the way out work.
    if (game.burying && !['turn', 'alarm', 'faster', 'slower'].includes(action)) return;
    switch (action) {
      case 'cut': game.cutTown = shownTown(game)?.id ?? null; break;
      case 'home': { const t = myCapital(game); if (t) { game.cutTown = null; game.renderer.look(t.x, t.z); game.select([t.id]); } break; }
      case 'next': { const all = world.towns.filter(t => t.owner === me), t = all[(all.findIndex(t => game.selected.has(t.id)) + 1) % all.length]; if (t) { game.menu = 'none'; game.placing = null; game.cutTown = null; game.renderer.look(t.x, t.z); game.select([t.id]); } break; }
      case 'closer': game.renderer.zoomBy(0.8); break;
      case 'further': game.renderer.zoomBy(1.25); break;
      case 'sight': this.sight(); break;
      case 'army': { const all = landArmy(game); if (all.length) game.select(all.map(c => c.id)); else game.tell(noArmy(game)); break; }
      case 'idle': {
        const free = world.companies.filter(c => c.owner === me && c.state === 'ready' && c.order.type === 'hold').sort((a, b) => a.id - b.id);
        if (!free.length) { game.tell('Every company has something to do'); break; }
        if (later) { game.select(free.map(c => c.id)); break; }
        // One after the other, for a click meant for one must not march off the whole army.
        const now = Math.max(...picked(game).map(c => c.id), -1), c = free.find(c => c.id > now) ?? free[0];
        game.select([c.id]); game.renderer.look(c.x, c.z); break;
      }
      case 'alarm': if (game.burying) stopTurning(game); if (!this.options.goToAlarm()) game.tell('No alarms so far'); break;
      case 'faster': this.options.faster(1); break;
      case 'slower': this.options.faster(-1); break;
      default: if (!press(game, action, later)) act(game, action, later);
    }
  }

  update(dt: number): void {
    const { game } = this, r = game.renderer, { x, y } = this.mouse, edge = 3, on = (a: Action, arrow = ''): number => ([...this.held].some(c => c === arrow || actionFor(c) === a) ? 1 : 0);
    if (boxOpen()) { this.held.clear(); return; }
    const open = `${game.menu} ${game.burying !== null}`;
    // What is to be placed goes on the land, so Enter has to be free for it.
    if (this.walk.walking && game.placing && !this.placed) this.walk.stop();
    this.placed = game.placing !== null;
    this.walk.update(open !== this.menu); this.menu = open;
    this.greet();
    if (this.byKeys) this.mouse = { x: innerWidth / 2, y: innerHeight / 2 };
    if (game.burying) return;
    const push = this.options.edge() && x >= 0 && !this.byKeys;
    const right = on('right', 'ArrowRight') - on('left', 'ArrowLeft') + (push && x >= innerWidth - edge ? 1 : 0) - (push && x < edge ? 1 : 0);
    const up = on('up', 'ArrowUp') - on('down', 'ArrowDown') + (push && y < edge ? 1 : 0) - (push && y >= innerHeight - edge ? 1 : 0);
    if (right || up) r.pan(right * dt * r.zoom * 0.75, up * dt * r.zoom * 0.75);
    const turn = on('spinRight') - on('spinLeft');
    if (turn) r.turnBy(turn * dt * 1.4);
  }

  dispose(): void { this.off.abort(); this.band.remove(); this.cross.remove(); }
}
