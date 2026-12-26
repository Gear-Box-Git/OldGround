/** Name tags pinned to the land, and the news. */
import { cellOf, WALL_RADIUS } from '../sim/geometry.ts';
import { AGES } from '../sim/data/ages.ts';
import type { SimEvent } from '../sim/index.ts';
import { GIFTS } from '../sim/data/buildings.ts';
import { roadLoad } from '../sim/systems/roads.ts';
import { sectionAngle, STORM_TICKS } from '../sim/systems/siege.ts';
import { UNITS } from '../sim/data/units.ts';
import { canSee, knownTowns, visibleCompanies } from '../sim/view.ts';
import { groundAt } from '../render/ground.ts';
import { cutReached, roomHeight, roomPosition } from '../render/layers/cutaway.ts';
import { el, setText } from './dom.ts';
import type { Game, Panel } from './panel.ts';

const SIDES = ['South', 'South-east', 'East', 'North-east', 'North', 'North-west', 'West', 'South-west'];

export class LabelPanel implements Panel {
  readonly root = el('div');
  private readonly tags = new Map<string, HTMLElement>();
  private readonly news = el('div', 'news');
  private warned = -1e9;
  constructor() { this.root.append(this.news); }

  /** Says so when enemies walk onto your land, at most every twenty seconds. */
  update(game: Game): void {
    const { world, me } = game, team = world.players[me].team;
    if (world.tick - this.warned < 200) return;
    const raider = visibleCompanies(world, me).find(c => world.players[c.owner].team !== team && c.state !== 'broken' && world.land[cellOf(world.map, c.x, c.z)] === me + 1);
    if (!raider) return;
    this.warned = world.tick;
    const near = world.towns.filter(t => t.owner === me).sort((a, b) => Math.hypot(a.x - raider.x, a.z - raider.z) - Math.hypot(b.x - raider.x, b.z - raider.z))[0];
    this.tell(near ? `Enemies are near ${near.name}` : 'Enemies are in your land', true, () => game.renderer.look(raider.x, raider.z));
  }

  frame(game: Game): void {
    const { world, me, renderer } = game, used = new Set<string>(), w = innerWidth, h = innerHeight;
    const pin = (key: string, text: string, x: number, y: number, z: number, cls = ''): void => {
      const p = renderer.project(x, y, z);
      if (!p || p.x < -0.05 || p.x > 1.05 || p.y < 0 || p.y > 1.05) return;
      used.add(key);
      let t = this.tags.get(key);
      if (!t) { t = el('div'); this.tags.set(key, t); this.root.append(t); }
      const c = `tag ${cls}`; if (t.className !== c) t.className = c;
      setText(t, text); t.style.left = `${(p.x * w).toFixed(1)}px`; t.style.top = `${(p.y * h).toFixed(1)}px`;
    };
    if (game.cutTown !== null) {
      const t = world.towns.find(t => t.id === game.cutTown);
      if (t && cutReached(t)) t.layers.forEach((l, i) => l.buried.forEach((b, s) => { const p = roomPosition(t, i, s); pin(`room${i}.${s}`, b.broken ? `${GIFTS[b.kind].name}, lost` : GIFTS[b.kind].name, p.x, p.y + roomHeight(t, i) + 0.35, p.z, b.broken ? 'room red' : 'room dark'); }));
    } else {
      for (const t of knownTowns(world, me)) {
        const rival = world.players[t.owner].team !== world.players[me].team, y = groundAt(world.map, t.x, t.z) + [8, 13, 13, 13, 13, 13, 13][t.age];
        if (t.turning && canSee(world, me, t)) pin(`t${t.id}`, `${t.name}, new ${AGES[t.turning.to].hall}, ${Math.round(100 - t.turning.ticksLeft / 4)}%`, t.x, y, t.z, rival ? 'red' : 'dark');
        else if (t.storm && canSee(world, me, t)) pin(`t${t.id}`, `${t.name} is falling, ${Math.round((t.storm.ticks / STORM_TICKS) * 100)}%`, t.x, y, t.z, rival ? 'dark' : 'red');
        else pin(`t${t.id}`, t.name + (rival ? ', rival town' : t.capital ? ', capital' : ''), t.x, y, t.z, rival ? 'red' : '');
      }
      for (const t of knownTowns(world, me)) if (canSee(world, me, t)) t.walls.forEach((h, i) => {
        const full = AGES[t.age].wall;
        if (h <= 0 || h > full * 0.97) return;
        const a = sectionAngle(i), x = t.x + Math.sin(a) * WALL_RADIUS, z = t.z + Math.cos(a) * WALL_RADIUS;
        pin(`w${t.id}.${i}`, `${SIDES[i]} wall, ${Math.ceil((h / full) * 100)}%`, x, groundAt(world.map, x, z) + 7, z, world.players[t.owner].team === world.players[me].team ? 'red' : 'dark');
      });
      for (const r of world.roads) if (r.owner === me) {
        const i = Math.floor(r.line.length / 4) * 2, x = r.line[i], z = r.line[i + 1];
        if (r.laneProgress >= 0) pin(`r${r.id}`, `New lane, ${Math.round(r.laneProgress * 100)}%`, x, groundAt(world.map, x, z) + 3, z, 'dark');
        else if (roadLoad(world, r) >= 0.95) pin(`r${r.id}`, 'Road full', x, groundAt(world.map, x, z) + 3, z, 'red');
      }
      for (const c of world.companies) if (canSee(world, me, c)) {
        const y = groundAt(world.map, c.x, c.z) + 5.5;
        if (c.state === 'broken') pin(`c${c.id}`, 'Broken', c.x, y, c.z, 'red');
        else if (c.owner === me && c.nerve < 35) pin(`c${c.id}`, 'Nerve breaking', c.x, y, c.z, 'red');
        else if (c.owner === me && c.bread < 90) pin(`c${c.id}`, c.bread > 0 ? `Bread for ${Math.floor(c.bread / 60) ? '1 min ' : ''}${Math.floor(c.bread % 60)} s` : 'No bread', c.x, y, c.z, 'dark');
      }
    }
    for (const [k, t] of this.tags) if (!used.has(k)) { t.remove(); this.tags.delete(k); }
  }

  events(events: readonly SimEvent[], game: Game): void {
    const { world, me } = game, town = (id: number): string => world.towns.find(t => t.id === id)?.name ?? 'A town', ours = (id: number): boolean => world.towns.find(t => t.id === id)?.owner === me;
    for (const e of events) {
      if (e.type === 'rejected' && e.player === me) this.tell(e.reason, true);
      else if (e.type === 'turning-finished' && ours(e.townId)) this.tell(`${town(e.townId)} has reached the ${AGES[e.to].name}`);
      else if (e.type === 'turning-started' && !ours(e.townId)) this.tell('A rival has begun a Turning. Its gates stand open', true);
      else if (e.type === 'town-captured') this.tell(e.by === me ? `You hold ${town(e.townId)}` : e.from === me ? `${town(e.townId)} has fallen` : `${town(e.townId)} has changed hands`, e.from === me);
      else if (e.type === 'storming' && ours(e.townId)) this.tell(`${town(e.townId)} is falling. Get soldiers into the square`, true);
      else if (e.type === 'mustered') { const c = world.companies.find(c => c.id === e.companyId); if (c?.owner === me) this.tell(`${UNITS[c.kind].name} are ready. Press F to pick everyone`, false, () => { game.select([c.id]); game.renderer.look(c.x, c.z); }); }
      else if (e.type === 'cart-lost' && e.owner === me) this.tell('A cart was lost on the road', true);
      else if (e.type === 'hungry' && e.owner === me) this.tell('A company is running out of bread', true);
      else if (e.type === 'broke') this.tell(e.owner === me ? 'One of your companies broke' : 'An enemy company broke', e.owner === me);
      else if (e.type === 'lane-finished' && world.roads.find(r => r.id === e.roadId)?.owner === me) this.tell('A new lane is open');
    }
  }

  /** `go` runs when the player clicks the message. */
  tell(text: string, bad = false, go?: () => void): void {
    if ([...this.news.children].some(c => c.textContent === text)) return;
    const d = el('div', `card${bad ? ' bad' : ''}`, text);
    if (go) { d.style.cursor = 'pointer'; d.addEventListener('click', go); }
    this.news.append(d);
    while (this.news.children.length > 4) this.news.firstChild!.remove();
    setTimeout(() => d.remove(), 5000);
  }
}
