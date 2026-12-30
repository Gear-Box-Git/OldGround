/** Name tags pinned to the land: towns, buildings, roads and companies in trouble. */
import { onRaft } from '../sim/water.ts';
import { plannedPlots } from '../sim/systems/plans.ts';
import { allied, atPeace, cellOf, findTown, plotPosition, WALL_RADIUS } from '../sim/geometry.ts';
import { groundAt, layersSeen } from '../render/ground.ts';
import { AGES } from '../sim/data/ages.ts';
import { SITE } from '../sim/data/landmarks.ts';
import { isCutOff } from '../sim/systems/economy.ts';
import { flies } from '../sim/data/units.ts';
import { WAYS } from '../sim/data/ways.ts';
import { roadLoad } from '../sim/systems/roads.ts';
import { findRuin } from '../sim/systems/ruins.ts';
import { CLAIM_TICKS } from '../sim/systems/finds.ts';
import { awaited } from '../sim/systems/movement.ts';
import { sectionAngle, standoff, STORM_TICKS } from '../sim/systems/siege.ts';
import { turned } from '../sim/town.ts';
import { canSee, knownTowns, knowsFind, sightAt } from '../sim/view.ts';
import type { Company } from '../sim/index.ts';
import { seatOf } from '../sim/systems/victory.ts';
import { cutReached, roomHeight, roomPosition } from '../render/layers/cutaway.ts';
import { topOf } from '../render/models/landmarks.ts';
import { el } from './dom.ts';
import { stops } from './orders.ts';
import type { Game, Panel } from './panel.ts';
import { middle, pinTo } from './pins.ts';
import { kindName } from './actions.ts';
import { landmarkLabel } from './landmarks.ts';
import { workName } from './plans.ts';
import { seaTags } from './sea.ts';
import { trekTag, trekTags } from './trek.ts';
import { roomTag } from './tunnels.ts';

const SIDES = ['South', 'South-east', 'East', 'North-east', 'North', 'North-west', 'West', 'South-west'];
/** Companies this near each other in the same trouble share one tag. Metres at a zoom of 150. */
const TOGETHER = 28;
/** Below this zoom every landmark on screen has its name, and beyond it only one in the middle. */
const NEAR = 210;
const nearTo = (a: { x: number; z: number }, b: { x: number; z: number }): boolean => Math.hypot(a.x - b.x, a.z - b.z) < SITE.radius * 3;

export class LabelPanel implements Panel {
  readonly root = el('div', 'tags');
  private readonly tags = new Map<string, HTMLElement>();

  frame(game: Game): void {
    const { world, me, renderer } = game, used = new Set<string>(), ally = (owner: number): boolean => allied(world, owner, me), calm = (owner: number): boolean => atPeace(world, owner, me);
    const pin = (key: string, text: string, x: number, y: number, z: number, cls = ''): HTMLElement | null => pinTo(this.root, this.tags, used, game, key, text, x, y, z, cls);
    if (game.cutTown !== null) {
      const t = findTown(world, game.cutTown);
      if (t && cutReached(t)) t.layers.slice(0, layersSeen(world.map, t)).forEach((l, i) => l.buried.forEach((_, s) => { const p = roomPosition(t, i, s), tag = roomTag(game, t, i, s); if (tag) pin(`room${i}.${s}`, tag.text, p.x, p.y + roomHeight(t, i) + 0.35, p.z, `room ${tag.cls}`); }));
    } else {
      for (const t of knownTowns(world, me)) {
        const rival = !ally(t.owner), y = groundAt(world.map, t.x, t.z) + [8, 13, 13, 28, 18, 34, 40][t.age], seen = canSee(world, me, t);
        const trek = seen ? trekTag(world, me, t) : null, stands = seen ? standoff(world, t, me) : null;
        if (trek) pin(`t${t.id}`, trek.text, t.x, groundAt(world.map, t.x, t.z) + 9, t.z, trek.bad ? 'red' : 'dark');
        else if (t.turning && seen) pin(`t${t.id}`, `${t.name}, new ${AGES[t.turning.to].hall}, ${Math.round(turned(t) * 100)}%`, t.x, y, t.z, rival ? 'red' : 'dark');
        else if (t.storm && seen) pin(`t${t.id}`, `${t.name} is falling, ${Math.round((t.storm.ticks / STORM_TICKS) * 100)}%`, t.x, y, t.z, rival ? 'dark' : 'red');
        else if (seen && stands && stands.need > stands.men) pin(`t${t.id}`, rival ? `${t.name}: ${t.sheltering ? 'everyone in it holds' : 'its people hold'} the square. At least ${stands.need} men needed, ${stands.men} there` : `${t.name}: your people hold the square`, t.x, y, t.z, rival ? 'dark' : 'red');
        else if (isCutOff(t) && seen) pin(`t${t.id}`, `${t.name}, cut off and starving`, t.x, y, t.z, rival ? 'dark' : 'red');
        else pin(`t${t.id}`, t.name + (rival || t.owner !== me && !t.free ? `, ${rival ? calm(t.owner) ? `${world.players[t.owner].name}, at peace` : seatOf(world, t.owner) === t ? `capital of ${world.players[t.owner].name}` : world.players[t.owner].name : `${world.players[t.owner].name}, ally`}` : t.free ? ', free town' : t.capital ? ', capital' : seatOf(world, me) === t && !t.captor ? ', counts as your capital' : ''), t.x, y, t.z, rival && !calm(t.owner) ? 'red' : '');
        // The two weakest sections say enough. All eight would hide the town.
        if (seen) t.walls.map((h, i) => ({ h, i })).filter(({ h }) => h > 0 && h <= AGES[t.age].wall * 0.97).sort((a, b) => a.h - b.h).slice(0, 2).forEach(({ h, i }) => {
          const full = AGES[t.age].wall;
          const a = sectionAngle(i), x = t.x + Math.sin(a) * WALL_RADIUS, z = t.z + Math.cos(a) * WALL_RADIUS;
          pin(`w${t.id}.${i}`, `${SIDES[i]} ${t.wagons ? 'wagons' : 'wall'}, ${Math.ceil((h / full) * 100)}%`, x, groundAt(world.map, x, z) + 7, z, rival ? 'dark' : 'red');
        });
      }
      for (const r of world.roads) if (r.owner === me) {
        const { x, z } = middle(r.line), y = Math.max(world.map.waterLevel, groundAt(world.map, x, z)) + 3;
        if (r.cutUntil > world.tick) pin(`r${r.id}`, `Road shut for ${Math.ceil((r.cutUntil - world.tick) / 10)} s`, x, y, z, 'red');
        else if (r.rails !== undefined) pin(`r${r.id}`, `Rails, ${Math.round(r.rails * 100)}%`, x, y, z, 'dark');
        else if (r.laneProgress >= 0) pin(`r${r.id}`, `New lane, ${Math.round(r.laneProgress * 100)}%`, x, y, z, 'dark');
        else if (roadLoad(world, r) >= 0.95) pin(`r${r.id}`, `${WAYS[r.way].name} full`, x, y, z, 'red');
        else if (game.selected.has(r.id)) pin(`r${r.id}`, r.way === 'sea' ? 'Sea road' : `${r.way === 'rail' ? 'Railway' : 'Road'} clear`, x, y, z);
      }
      seaTags(game, pin); trekTags(game, pin);
      for (const d of world.depots) if (canSee(world, me, d)) pin(`d${d.id}`, d.progress < 1 ? `Camp, ${Math.round(d.progress * 100)}%` : d.owner === me ? `Your camp, ${Math.floor(d.grain)} grain` : 'Enemy camp', d.x, groundAt(world.map, d.x, d.z) + 6, d.z, ally(d.owner) ? '' : 'red');

      // Everybody follows a landmark while it rises. One that stands is named when you come close.
      for (const l of world.landmarks) {
        const { text, trouble } = landmarkLabel(world, l), friend = ally(l.owner);
        if (l.progress < 1 || trouble || renderer.zoom < NEAR || nearTo(renderer.focus, l)) pin(`l${l.id}`, text, l.x, groundAt(world.map, l.x, l.z) + Math.max(6, topOf(l.kind) * Math.min(1, l.progress + 0.12)) + 2, l.z, friend ? (trouble ? 'red' : 'dark') : trouble ? 'dark' : 'red');
      }
      for (const f of world.map.finds ?? []) {
        const known = knowsFind(world, me, f), watched = known && f.claim !== null && (ally(f.claim.by) || sightAt(world, me, f.x, f.z) === 2), what = !known ? 'Smoke' : f.kind === 'family' ? `A family of ${f.amount}` : `${f.amount} ${f.kind}`;
        pin(`f${f.id}`, watched && f.claim ? `${what}, ${Math.round((f.claim.ticks / CLAIM_TICKS) * 100)}%` : what, f.x, groundAt(world.map, f.x, f.z) + 7, f.z, watched && f.claim && !ally(f.claim.by) ? 'red' : '');
      }
      // Planned work stands where it will be. In towns only while you look at one, or it would hide the houses.
      for (const { id, work } of world.players[me].plans) {
        const t = work.type === 'build' && game.selected.has(work.townId) ? findTown(world, work.townId) : undefined;
        const at = work.type === 'found-town' || work.type === 'build-lookout' || work.type === 'build-landmark' ? work : work.type === 'settle-ruin' ? findRuin(world, work.ruinId) : t && work.type === 'build' ? plotPosition(t, work.plot) : null;
        if (at) pin(`p${id}`, `${workName(world, work)}, planned`, at.x, groundAt(world.map, at.x, at.z) + 2, at.z, 'plan');
      }
      // Houses hide the rings round free plots, so each has a sign too.
      const hand = typeof game.placing === 'object' && game.placing && 'build' in game.placing ? findTown(world, game.placing.townId) : undefined;
      if (hand) { const taken = plannedPlots(world, hand); hand.plots.forEach((b, i) => { if (b || taken.includes(i)) return; const p = plotPosition(hand, i); pin(`+${i}`, onRaft(i) ? '+ raft' : '+', p.x, Math.max(world.map.waterLevel, groundAt(world.map, p.x, p.z)), p.z, 'free'); }); }
      // Numbers only when there is an order to the orders.
      const way = stops(game);
      if (way.some(s => s.step > 0)) way.forEach((s, i) => pin(`o${i}`, `${s.step + 1}${s.what === 'march' ? '' : `, ${s.what}`}`, s.x, groundAt(world.map, s.x, s.z) + 1, s.z, 'num'));

      // Trouble first: each company gets at most one word, and neighbours with the same word share it.
      const said: { text: (n: number) => string; cls: string; id: number; x: number; z: number; n: number }[] = [], near = TOGETHER * Math.max(1, renderer.zoom / 150);
      const say = (c: Company, cls: string, text: (n: number) => string): void => {
        const same = said.find(s => s.text === text && Math.abs(s.x / s.n - c.x) < near && Math.abs(s.z / s.n - c.z) < near);
        if (same) { same.n++; same.x += c.x; same.z += c.z; } else said.push({ text, cls, id: c.id, x: c.x, z: c.z, n: 1 });
      };
      let late = 0;
      for (const c of world.companies) if (canSee(world, me, c)) {
        if (c.id === game.hovered) pin(`c${c.id}`, `${ally(c.owner) ? c.name : `${calm(c.owner) ? `${world.players[c.owner].name},` : 'Enemy'} ${kindName(c).toLowerCase()}`}, ${c.men}`, c.x, groundAt(world.map, c.x, c.z) + 6.5, c.z, calm(c.owner) ? '' : 'red');
        else if (c.state === 'broken') say(c, 'red', ally(c.owner) ? BROKEN : THEY_BROKE);
        else if (c.owner !== me) continue;
        else if (flies(c)) continue;
        else if (c.nerve < 35) say(c, 'red', NERVE);
        else if (c.bread <= 0) say(c, 'red', NO_BREAD);
        else if (c.bread < 40) say(c, 'dark', HUNGRY);
        else if ((late = awaited(world, c).length)) say(c, 'dark', WAITS[Math.min(late, WAITS.length) - 1]);
        else if (c.bread < 100 && world.land[cellOf(world.map, c.x, c.z)] !== me + 1) { if (game.selected.has(c.id)) pin(`c${c.id}`, `Bread for ${c.bread >= 60 ? '1 min ' : ''}${Math.floor(c.bread % 60)} s`, c.x, groundAt(world.map, c.x, c.z) + 6.5, c.z, 'dark'); }
      }
      for (const s of said) { const x = s.x / s.n, z = s.z / s.n; pin(`s${s.id}`, s.text(s.n), x, groundAt(world.map, x, z) + 5.5, z, s.cls); }
      for (const [digit, ids] of game.groups) {
        const c = world.companies.filter(c => ids.includes(c.id));
        if (c.length) { const lead = c[0]; pin(`g${digit}`, String(digit), lead.x, groundAt(world.map, lead.x, lead.z) + 2, lead.z, 'num'); }
      }
    }
    for (const [k, t] of this.tags) if (!used.has(k)) { t.remove(); this.tags.delete(k); }
  }
}
const word = (one: string, many: string) => (n: number): string => (n === 1 ? one : `${n} ${many}`);
/** One for each number, because companies share a sign only when it is the same one. */
const WAITS = Array.from({ length: 12 }, (_, i) => () => `Wait for ${i + 1} more to come up`);
const BROKEN = word('Broken', 'broken'), THEY_BROKE = word('They run', 'on the run'), NERVE = word('Nerve breaking', 'losing nerve'), NO_BREAD = word('No bread', 'without bread'), HUNGRY = word('Hungry', 'hungry');
