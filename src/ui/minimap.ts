/** The small map: land, borders, towns, armies and what the camera sees. */
import { CELL, mapWidth } from '../sim/geometry.ts';
import { Ground, RARES, type MapState } from '../sim/types.ts';
import { canSee, knownTowns, landFor, knowsDeposit, knowsRuin, visibleCompanies } from '../sim/view.ts';
import { TEAMS } from '../render/palette.ts';
import { el } from './dom.ts';
import type { NewsPanel } from './news.ts';
import type { Game, Panel } from './panel.ts';

const PAINT: Record<Ground, readonly [number, number, number]> = { [Ground.Grass]: [150, 160, 84], [Ground.Sand]: [150, 160, 84], [Ground.Water]: [76, 166, 178], [Ground.Forest]: [118, 138, 66], [Ground.Rock]: [160, 150, 122] };
/** A land from above before anyone lives there, one pixel to a cell. Slopes that face north are lit, so that hills can be read. */
export function paintLand(map: MapState): HTMLCanvasElement {
  const n = map.size, w = n + 1, out = document.createElement('canvas'); out.width = out.height = n;
  const g = out.getContext('2d')!, img = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const t = map.ground[i] as Ground, c = Math.floor(i / n) * w + (i % n), k = t === Ground.Water ? 1 : Math.max(0.6, Math.min(1.35, 1 + (map.height[c + w] - map.height[c] + map.height[c + 1] - map.height[c]) * 0.09));
    PAINT[t].forEach((v, j) => { img.data[i * 4 + j] = v * k; }); img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return out;
}

export class MinimapPanel implements Panel {
  readonly root: HTMLElement;
  private readonly canvas = el('canvas');
  private readonly small = document.createElement('canvas');
  private at = 0;
  private readonly pings: NewsPanel['pings'];

  constructor(game: Game, news: NewsPanel) {
    this.pings = news.pings;
    this.root = el('div', 'card map', this.canvas);
    this.canvas.width = 480; this.canvas.height = 376;
    this.small.width = this.small.height = game.world.map.size;
    const go = (e: PointerEvent): void => {
      const r = this.canvas.getBoundingClientRect(), w = mapWidth(game.world.map), f = this.fit(w);
      game.renderer.look(((e.clientX - r.left) / r.width * 480 - f.x) / f.k, ((e.clientY - r.top) / r.height * 376 - f.y) / f.k);
    };
    this.canvas.addEventListener('pointerdown', e => { this.canvas.setPointerCapture(e.pointerId); go(e); });
    this.canvas.addEventListener('pointermove', e => { if (e.buttons & 1) go(e); });
  }

  private fit(w: number): { k: number; x: number; y: number } { const k = 376 / w; return { k, x: (480 - 376) / 2, y: 0 }; }

  update(game: Game): void {
    if (this.at++ % 3) return;
    const { world, me } = game, n = world.map.size, g = this.small.getContext('2d')!, img = g.createImageData(n, n), sight = world.players[me].sight, land = landFor(world, me);
    for (let i = 0; i < n * n; i++) {
      const t = world.map.ground[i] as Ground, o = land[i];
      let [r, v, b] = PAINT[t];
      if (o && t !== Ground.Water && (o - 1 === me || sight[i])) { const c = TEAMS[o - 1].cloth; r = r * 0.35 + (c >> 16) * 0.65; v = v * 0.35 + ((c >> 8) & 255) * 0.65; b = b * 0.35 + (c & 255) * 0.65; }
      const k = sight[i] === 2 ? 1 : sight[i] === 1 ? 0.78 : 0.45;
      img.data[i * 4] = r * k; img.data[i * 4 + 1] = v * k; img.data[i * 4 + 2] = b * k; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const c = this.canvas.getContext('2d')!, f = this.fit(n * CELL);
    c.fillStyle = '#5e6239'; c.fillRect(0, 0, 480, 376);
    c.drawImage(this.small, f.x, f.y, 376, 376);
    const hex = (h: number): string => '#' + h.toString(16).padStart(6, '0');
    // Old mounds are hollow rings, rare goods gold diamonds, lookouts small towers.
    for (const r of world.ruins) if (knowsRuin(world, me, r)) { c.beginPath(); c.arc(f.x + r.x * f.k, r.z * f.k, 9, 0, 7); c.fillStyle = '#cbb894'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#2b1a12'; c.stroke(); }
    for (const d of world.map.deposits) if ((RARES as readonly string[]).includes(d.good) && knowsDeposit(world, me, d)) for (const [size, paint] of [[8.5, '#4a2c12'], [6, '#f0b63a']] as const) { const x = f.x + d.x * f.k, y = d.z * f.k; c.fillStyle = paint; c.beginPath(); c.moveTo(x, y - size); c.lineTo(x + size, y); c.lineTo(x, y + size); c.lineTo(x - size, y); c.fill(); }
    for (const l of world.lookouts) if (canSee(world, me, l)) for (const [size, paint] of [[9, '#f7edd6'], [6, hex(TEAMS[l.owner].cloth)]] as const) { const x = f.x + l.x * f.k, y = l.z * f.k; c.fillStyle = paint; c.beginPath(); c.moveTo(x, y - size); c.lineTo(x + size * 0.8, y + size * 0.8); c.lineTo(x - size * 0.8, y + size * 0.8); c.fill(); }
    for (const t of knownTowns(world, me)) { c.fillStyle = '#f7edd6'; c.fillRect(f.x + t.x * f.k - 9, t.z * f.k - 9, 18, 18); c.fillStyle = hex(TEAMS[t.owner].cloth); c.fillRect(f.x + t.x * f.k - 6, t.z * f.k - 6, 12, 12); }
    // Landmarks are three-cornered, hollow while they rise.
    for (const l of world.landmarks) { const x = f.x + l.x * f.k, y = l.z * f.k; c.beginPath(); c.moveTo(x, y - 11); c.lineTo(x + 10, y + 8); c.lineTo(x - 10, y + 8); c.closePath(); c.fillStyle = l.progress < 1 ? '#f7edd6' : hex(TEAMS[l.owner].cloth); c.fill(); c.strokeStyle = l.progress < 1 ? hex(TEAMS[l.owner].cloth) : '#f7edd6'; c.lineWidth = 3; c.stroke(); }
    for (const p of world.map.finds ?? []) { c.fillStyle = '#4a4340'; c.beginPath(); c.arc(f.x + p.x * f.k, p.z * f.k, 6.5, 0, 7); c.fill(); c.fillStyle = '#fff6df'; c.beginPath(); c.arc(f.x + p.x * f.k, p.z * f.k, 4.5, 0, 7); c.fill(); }
    for (const a of visibleCompanies(world, me)) { c.fillStyle = hex(TEAMS[a.owner].glow); c.beginPath(); c.arc(f.x + a.x * f.k, a.z * f.k, 5, 0, 7); c.fill(); }
    for (const p of this.pings) { const age = performance.now() / 1000 - p.since; if (age > 6) continue; c.strokeStyle = '#b8281c'; c.lineWidth = 5; c.beginPath(); c.arc(f.x + p.x * f.k, p.z * f.k, 8 + (age % 1) * 34, 0, 7); c.stroke(); }
    const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => game.renderer.overPlane(x, y));
    { c.strokeStyle = '#fff6df'; c.lineWidth = 3; c.beginPath(); corners.forEach((p, i) => (i ? c.lineTo(f.x + p.x * f.k, p.z * f.k) : c.moveTo(f.x + p.x * f.k, p.z * f.k))); c.closePath(); c.stroke(); }
  }
}
