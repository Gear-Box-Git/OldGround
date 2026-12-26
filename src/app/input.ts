/** Mouse and keyboard on the land. */
import { dist } from '../sim/core/dmath.ts';
import { TOWN_RADIUS } from '../sim/geometry.ts';
import { canSee, knowsTown } from '../sim/view.ts';
import { groundAt } from '../render/ground.ts';
import { shownTown } from '../ui/top.ts';
import type { Mark } from '../render/view.ts';
import type { CommandBody } from '../sim/index.ts';
import { el } from '../ui/dom.ts';
import type { Game } from '../ui/panel.ts';

export class Input {
  hovered: number | null = null;
  private readonly keys = new Set<string>();
  private readonly band = el('div', 'band hidden');
  private down: { x: number; y: number } | null = null;
  private aim: { x: number; z: number } | null = null;
  private mouse = { x: -1, y: -1 };
  private readonly groups = new Map<string, number[]>();
  private readonly off = new AbortController();
  private readonly game: Game;
  private orders: Mark[] = [];

  constructor(game: Game, canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.game = game;
    ui.append(this.band);
    const o = { signal: this.off.signal };
    canvas.addEventListener('contextmenu', e => e.preventDefault(), o);
    canvas.addEventListener('wheel', e => { e.preventDefault(); game.renderer.zoomBy(Math.exp(Math.sign(e.deltaY) * 0.14)); }, { ...o, passive: false });
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 0) this.down = { x: e.clientX, y: e.clientY };
      if (e.button === 2) { this.aim = this.ground(e); if (game.placing) { game.placing = null; this.aim = null; } }
    }, o);
    canvas.addEventListener('pointermove', e => {
      this.mouse = { x: e.clientX, y: e.clientY };
      if (e.buttons & 4) game.renderer.pan(-e.movementX * game.renderer.zoom / innerHeight * 0.6, e.movementY * game.renderer.zoom / innerHeight * 0.75);
      const d = this.down, big = d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6;
      this.band.classList.toggle('hidden', !big);
      if (d && big) Object.assign(this.band.style, { left: `${Math.min(d.x, e.clientX)}px`, top: `${Math.min(d.y, e.clientY)}px`, width: `${Math.abs(d.x - e.clientX)}px`, height: `${Math.abs(d.y - e.clientY)}px` });
      this.hovered = d ? null : this.thingAt(e);
    }, o);
    canvas.addEventListener('pointerup', e => { if (e.button === 0) this.pick(e); if (e.button === 2) this.order(e); }, o);
    canvas.addEventListener('pointerleave', () => { this.mouse = { x: -1, y: -1 }; }, o);
    addEventListener('keydown', e => this.key(e), o);
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === 'Space') game.cutTown = null; }, o);
    addEventListener('blur', () => { this.keys.clear(); game.cutTown = null; this.mouse = { x: -1, y: -1 }; }, o);
  }

  private ground(e: { clientX: number; clientY: number }): { x: number; z: number } | null { return this.game.renderer.pick((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }

  /** Company, or else town, under the mouse. */
  private thingAt(e: { clientX: number; clientY: number }): number | null {
    const g = this.ground(e), { world, me } = this.game;
    if (!g) return null;
    let best: number | null = null, bd = 7;
    for (const c of world.companies) if (canSee(world, me, c)) { const d = dist(c.x, c.z, g.x, g.z); if (d < bd) { bd = d; best = c.id; } }
    return best ?? world.towns.find(t => knowsTown(world, me, t) && dist(t.x, t.z, g.x, g.z) < TOWN_RADIUS)?.id ?? null;
  }

  private pick(e: PointerEvent): void {
    const { game } = this, d = this.down;
    this.down = null; this.band.classList.add('hidden');
    if (!d) return;
    if (game.placing === 'town') { const g = this.ground(e), from = game.world.towns.find(t => t.owner === game.me && t.capital); if (!g || !from) return; const body: CommandBody = { type: 'found-town', fromId: from.id, x: Math.round(g.x), z: Math.round(g.z) }; if (game.why(body) === null) { game.send(body); game.placing = null; } return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      const [x0, x1] = [Math.min(d.x, e.clientX) / innerWidth, Math.max(d.x, e.clientX) / innerWidth], [y0, y1] = [Math.min(d.y, e.clientY) / innerHeight, Math.max(d.y, e.clientY) / innerHeight];
      const ids = game.world.companies.filter(c => { if (c.owner !== game.me) return false; const p = game.renderer.project(c.x, groundAt(game.world.map, c.x, c.z) + 1, c.z); return p && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; }).map(c => c.id);
      game.select(e.shiftKey ? [...game.selected, ...ids] : ids);
      return;
    }
    const id = this.thingAt(e);
    if (e.shiftKey && id !== null) game.select(game.selected.has(id) ? [...game.selected].filter(x => x !== id) : [...game.selected, id]);
    else game.select(id === null ? [] : [id]);
  }

  /** Right click: attack what is there, or march there. Drag to choose which way to face. */
  private order(e: PointerEvent): void {
    const { game } = this, { world, me } = game, from = this.aim, to = this.ground(e);
    this.aim = null;
    const companyIds = world.companies.filter(c => c.owner === me && game.selected.has(c.id)).map(c => c.id);
    if (!from || !to || !companyIds.length) return;
    const dragged = dist(from.x, from.z, to.x, to.z) > 6, id = dragged ? null : this.thingAt(e), foe = [...world.companies, ...world.towns].find(t => t.id === id && world.players[t.owner].team !== world.players[me].team);
    if (foe) { this.mark('attack', foe.x, foe.z); game.send({ type: 'attack', companyIds, targetId: foe.id, queue: e.shiftKey }); return; }
    const group = world.companies.filter(c => companyIds.includes(c.id)), cx = group.reduce((n, c) => n + c.x, 0) / group.length, cz = group.reduce((n, c) => n + c.z, 0) / group.length;
    const fx = dragged ? to.x - from.x : from.x - cx, fz = dragged ? to.z - from.z : from.z - cz;
    const l = Math.hypot(fx, fz) || 1;
    this.mark('go', from.x, from.z, fx / l, fz / l);
    game.send({ type: 'move', companyIds, x: from.x, z: from.z, fx, fz: fx === 0 && fz === 0 ? 1 : fz, queue: e.shiftKey });
  }

  private mark(kind: Mark['kind'], x: number, z: number, fx = 0, fz = 0): void { this.orders.push({ kind, x, z, fx, fz, age: 0, size: 5 }); }

  /** Signs to draw on the ground this frame. */
  marks(dt: number): Mark[] {
    this.orders = this.orders.filter(m => (m.age += dt) < 1.4);
    const { game } = this, out = [...this.orders], at = { clientX: this.mouse.x, clientY: this.mouse.y };
    if (this.aim && game.selected.size) { const g = this.ground(at), d = g ? dist(this.aim.x, this.aim.z, g.x, g.z) : 0; if (g && d > 6) out.push({ kind: 'go', x: this.aim.x, z: this.aim.z, fx: (g.x - this.aim.x) / d, fz: (g.z - this.aim.z) / d, age: 0, size: 5 }); }
    if (game.placing === 'town') {
      const g = this.ground(at), from = game.world.towns.find(t => t.owner === game.me && t.capital);
      game.siteProblem = !g || !from ? 'Point at your land' : game.why({ type: 'found-town', fromId: from.id, x: Math.round(g.x), z: Math.round(g.z) });
      if (g) out.push({ kind: game.siteProblem ? 'bad' : 'good', x: g.x, z: g.z, fx: 0, fz: 0, age: 0, size: TOWN_RADIUS + 4 });
    }
    return out;
  }

  private key(e: KeyboardEvent): void {
    const { game } = this, { world, me } = game;
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'Space') { e.preventDefault(); game.cutTown = shownTown(game)?.id ?? null; }
    else if (e.code === 'KeyH') { const t = shownTown(game); if (t) { game.renderer.look(t.x, t.z); game.select([t.id]); } }
    else if (e.code === 'KeyF') game.select(world.companies.filter(c => c.owner === me && c.state !== 'broken').map(c => c.id));
    else if (/^Digit[1-9]$/.test(e.code)) {
      if (e.ctrlKey) { e.preventDefault(); this.groups.set(e.code, world.companies.filter(c => game.selected.has(c.id) && c.owner === me).map(c => c.id)); }
      else { const ids = (this.groups.get(e.code) ?? []).filter(id => world.companies.some(c => c.id === id)); if (ids.length) game.select(ids); }
    }
  }

  update(dt: number): void {
    const k = this.keys, r = this.game.renderer, on = (...c: string[]): number => (c.some(x => k.has(x)) ? 1 : 0), { x, y } = this.mouse, edge = 3;
    const right = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + (x >= innerWidth - edge ? 1 : 0) - (x >= 0 && x < edge ? 1 : 0);
    const up = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') + (y >= 0 && y < edge ? 1 : 0) - (y >= innerHeight - edge ? 1 : 0);
    if (right || up) r.pan(right * dt * r.zoom * 0.75, up * dt * r.zoom * 0.75);
    const turn = on('KeyE') - on('KeyQ');
    if (turn) r.turnBy(turn * dt * 1.4);
  }

  dispose(): void { this.off.abort(); this.band.remove(); }
}
