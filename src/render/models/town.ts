/**
 * A whole town as one model, drawn from its state. This file knows the plan of a
 * town; each age's file in ages/ knows how its houses, hall and walls look.
 */
import { BufferAttribute, type BufferGeometry } from 'three';
import { mulberry } from '../random.ts';
import { turned } from '../../sim/town.ts';
import { AGES } from '../../sim/data/ages.ts';
import { CELL, heightAt, moundFoot, plotPosition, PLOTS, WALL_RADIUS, WALL_SECTIONS, stepsOf } from '../../sim/geometry.ts';
import { gates, WALL_PARTS } from '../../sim/path.ts';
import { SITE } from '../../sim/data/landmarks.ts';
import { Ground } from '../../sim/types.ts';
import type { Age, BuildingKind, PeopleKind, Town, World } from '../../sim/types.ts';
import { airstrip, STRIP } from '../airstrip.ts';
import { restAt } from '../ground.ts';
import { Kit } from '../kit.ts';
import { STUFF as S } from '../palette.ts';
import { bell } from './ages/bell.ts';
import { bronze } from './ages/bronze.ts';
import { engine } from './ages/engine.ts';
import { flight } from './ages/flight.ts';
import { kethFrom, tamsiFrom, wagon } from './ages/heights.ts';
import { TREK } from '../../sim/data/trek.ts';
import { reed } from './ages/reed.ts';
import { road } from './ages/road.ts';
import { ORU, oruLater, VEYLE } from './ages/shores.ts';
import { signal } from './ages/signal.ts';
import { dome, raft } from './sea.ts';

/** How one age builds. Everything stands on y = 0 and faces +z. */
export interface AgeStyle {
  /** The hall in the middle, within a radius of 10 m. */
  hall(k: Kit): void;
  /** An ordinary home, about 5 by 4 m. `variant` picks shapes and colours. */
  home(k: Kit, variant: number): void;
  /** A building on a plot, within a radius of 4.5 m. */
  building(k: Kit, kind: BuildingKind): void;
  /** Jars, barrels and the like, within a radius of 1 m. */
  clutter(k: Kit, variant: number): void;
  /** One straight run of wall along x, `length` long, or null for no walls. */
  wall: ((k: Kit, length: number) => void) | null;
  tower: ((k: Kit) => void) | null;
  /** Fills a gap in the wall `width` long, with a way through the middle 3.5 m wide. */
  gate: ((k: Kit, width: number) => void) | null;
  /** Height of the highest point of the hall, 12 if left out. It says how deep a town sinks and rises in a Turning. */
  tall?: number;
  /** Height of the wall, 6 if left out. A battered one is about half as high. */
  wallHigh?: number;
  /** What homes on the slope stand on. */
  footing?: number;
}

export const STYLES: Record<Age, AgeStyle> = { 0: reed, 1: bronze, 2: road, 3: bell, 4: engine, 5: flight, 6: signal };
const inEachAge = (as: (style: AgeStyle, age: Age) => AgeStyle): Partial<Record<Age, AgeStyle>> => Object.fromEntries(Object.entries(STYLES).map(([age, style]) => [age, as(style, Number(age) as Age)]));
/** Where a people builds in a way of its own. An age left out looks like everyone else's. */
export const FOLK_STYLES: Partial<Record<PeopleKind, Partial<Record<Age, AgeStyle>>>> = {
  oru: { ...ORU, 3: oruLater(bell), 4: oruLater(engine) },
  veyle: VEYLE,
  keth: inEachAge(kethFrom),
  tamsi: inEachAge(tamsiFrom),
};
/** Towns look like the people who live in them, whoever rules them now. */
export const styleOf = (folk: PeopleKind, age: Age): AgeStyle => FOLK_STYLES[folk]?.[age] ?? STYLES[age];

/** How a building site is drawn, in steps, so the model is not made again every tick. */
const STAGES = 4;
/** 0 fallen, 1 battered, 2 whole. */
const wallState = (t: Town, section: number): number => (t.walls[section] <= 0 ? 0 : t.walls[section] < AGES[t.age].wall * 0.5 ? 1 : 2);

/** How much of a town of wagons is packed away, in quarters: more and more before it leaves, and less and less once it has camped. */
function packed(world: World, t: Town): number {
  if (t.trek) return t.trek.at < 0 ? Math.min(3, Math.floor((1 + t.trek.at / (TREK.pack * TREK.speed)) * 4)) : 0;
  return t.camped ? Math.max(0, 3 - Math.floor((world.tick - t.camped) / 20)) : 0;
}
/** Changes when, and only when, the town must be drawn again. */
export function townKey(world: World, t: Town, people = t.people): string {
  return [t.owner, t.wagons ? `${t.x} ${t.z} ${packed(world, t)}` : t.steps ?? '', t.age, t.folk, t.layers.length, t.plots.map(p => (p ? p.kind + Math.floor(Math.min(1, p.progress) * STAGES) : '-')).join(''), people, t.walls.map((_, i) => wallState(t, i)).join(''),
    t.turning ? `${t.turning.to}:${Math.floor(turned(t) * 6)}` : '', gates(world, t).join('.'), t.worksites.length, world.landmarks.filter(l => Math.hypot(l.x - t.x, l.z - t.z) < 110).map(l => l.id).join('.')].join('|');
}

type Look = Pick<Town, 'age' | 'folk'>;
const parts = new Map<string, Kit>();
/** A part of a town in the style of its age, drawn the first time it is asked for and copied after that. */
function part(k: Kit, t: Look, name: string, draw: (k: Kit, style: AgeStyle) => void): void {
  const { age, folk } = t, key = `${folk}|${age}|${name}|${k.fine}`;
  let made = parts.get(key);
  if (!made) { made = new Kit(age * 1009 + name.length * 31 + name.charCodeAt(name.length - 1)); made.fine = k.fine; made.grounded = 0.2; made.vary = 0.07; draw(made, styleOf(folk, age)); parts.set(key, made); }
  k.stamp(made);
}
/** Different homes in each age. More would only cost memory. */
const HOMES = 42;
const home = (k: Kit, t: Look, v: number): void => part(k, t, `home${v % HOMES}`, (k, s) => s.home(k, v % HOMES));
const clutter = (k: Kit, t: Look, v: number): void => part(k, t, `clutter${v % 12}`, (k, s) => s.clutter(k, v % 12));

/** From this number on, homes stand out in the fields. */
const FARMS = 1000;
interface Site { x: number; z: number; ry: number; v: number; scale: number; order: number }

/** Whether a house can stand in the fields here: on grass, with nothing in its way. */
const open = (world: World, x: number, z: number): boolean => {
  const { map, landmarks, towns, ruins } = world, on = (dx: number, dz: number): boolean => { const cx = Math.floor((x + dx) / CELL), cz = Math.floor((z + dz) / CELL); return cx >= 0 && cz >= 0 && cx < map.size && cz < map.size && map.ground[cz * map.size + cx] === Ground.Grass; };
  const strip = towns.every(t => { const s = airstrip(world, t); if (!s) return true; const dx = x - s.x, dz = z - s.z, out = dx * s.ox + dz * s.oz; return Math.abs(dx * s.dx + dz * s.dz) > STRIP.half + 5 || out < -STRIP.wide / 2 - 14 || out > STRIP.deep + 5; });
  return strip && on(0, 0) && on(3, 0) && on(-3, 0) && on(0, 3) && on(0, -3) && landmarks.every(l => Math.hypot(l.x - x, l.z - z) > SITE.radius + 5) && map.deposits.every(d => Math.hypot(d.x - x, d.z - z) > 13)
    && towns.every(o => Math.hypot(o.x - x, o.z - z) > moundFoot(stepsOf(o)) + 5 && o.worksites.every(s => Math.hypot(s.x - x, s.z - z) > 12.5)) && ruins.every(o => Math.hypot(o.x - x, o.z - z) > moundFoot(o.layers.length) + 4);
};
/** Where homes stand, the first to be built first. It depends on the land and the roads, never on how many people there are, so homes stay put. */
function sites(world: World, t: Town, ways: number[]): Site[] {
  const out: Site[] = [], map = world.map, random = mulberry(t.id * 7919 + 13), reedy = t.age === 0 && !t.wagons && !t.steps, late = t.age > 3, foot = moundFoot(stepsOf(t));
  const lines = world.roads.filter(r => r.way !== 'sea' && (r.a === t.id || r.b === t.id)).map(r => r.line);
  const ring = (r: number, gap: number, chance: number, scale: number, first: number, inward: boolean, above = -Infinity): void => {
    const n = Math.floor((r * Math.PI * 2) / gap), start = random();
    for (let i = 0; i < n; i++) {
      const loose = inward ? 0.12 : 0.5, a = ((i + start + (random() - 0.5) * loose) / n) * Math.PI * 2, d = r + (random() - 0.5) * (inward ? 0.7 : 3), x = Math.sin(a) * d, z = Math.cos(a) * d, roll = random(), v = Math.floor(random() * 97), bend = (random() - 0.5) * (inward ? 0.16 : 0.7);
      const away = Math.min(...ways.map(g => { const turn = Math.abs(a - (g / WALL_PARTS) * Math.PI * 2) % (Math.PI * 2); return Math.min(turn, Math.PI * 2 - turn) * d; }));
      if (roll > chance || (inward && !reedy && away < 3.9) || (!inward && away < 4.4) || lines.some(l => near(l, t.x + x, t.z + z) < 4.6)) continue;
      if (!inward && (heightAt(map, t.x + x, t.z + z) < map.waterLevel + 1 || t.worksites.some(s => Math.hypot(s.x - t.x - x, s.z - t.z - z) < 12.5))) continue;
      const h = above > -Infinity ? heightAt(map, t.x + x, t.z + z) : 0;
      if (h < above || (above > -Infinity && Math.abs(heightAt(map, t.x + x * 1.06, t.z + z * 1.06) - h) > 6)) continue;
      if (above === -1e6 && !(open(world, t.x + x, t.z + z) && h < t.baseHeight + 4)) continue;
      out.push({ x, z, ry: a + (inward ? Math.PI : 0) + bend, v, scale, order: first + (inward ? random() : Math.min(away, 30) * 0.5 + random() * 14) });
    }
  };
  // Tents stand between the plots and the wagons, and a few herders sleep outside the ring.
  if (t.wagons) { ring(22.9, 6.3, 0.85, 0.82, 0, true); ring(WALL_RADIUS + 8.5, 9.5, 0.6, 0.85, 100, false); return out.sort((a, b) => a.order - b.order); }
  if (reedy) ring(24.3, 12.6, 1, 1.2, 0, true);
  else ring(23.7, 4.75, 1, 0.9, 0, true);
  // Outside the walls homes gather by the roads first, then all along the slope.
  if (!reedy) for (let r = WALL_RADIUS + 5.6, i = 0; r < foot + 6; r += 5.4, i++) ring(r, late ? 5 : 5.6, late ? 0.88 : 0.74, 0.92, 100 + i * 7, false);
  // From the Bronze Age on, farmsteads scatter over the grass beyond the foot. They keep clear of woods, water, pits and landmarks.
  if (!reedy && !t.steps) for (let i = 0; i < 3; i++) ring(foot + 11 + i * 6.5, 8, 0.6 - i * 0.12, 0.96, FARMS + i * 5, false, -1e6);
  // Keth build on up the mountain behind the town, in rows that thin out the higher they get.
  if (t.steps) for (let i = 0; i < 9; i++) ring(foot + 9 + i * 5.2, 5.4, 0.84 - i * 0.075, 0.94, 100 + i * 5, false, t.baseHeight + 2.5 + i * 0.8);
  return out.sort((a, b) => a.order - b.order);
}

/** Directions, in radians, in which people can walk into the square without passing through a house. */
export function waysIn(world: World, t: Town): number[] {
  const ways = gates(world, t);
  if (t.age > 0 || t.steps || t.wagons) return ways.map(g => (g / WALL_PARTS) * Math.PI * 2);
  const homes = sites(world, t, ways), clear = [...Array(PLOTS).keys()].map(i => (i / PLOTS) * Math.PI * 2).filter(a => homes.every(h => Math.hypot(h.x - Math.sin(a) * 24, h.z - Math.cos(a) * 24) > 4.4));
  return clear.length ? clear : [0];
}

function near(l: number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], u = Math.min(1, Math.max(0, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - l[i] - dx * u, z - l[i + 1] - dz * u));
  }
  return best;
}

/** Model of a town, in world space around (0, 0, 0) at the town's centre. `fine` is off for a town seen from far away. */
export function townModel(world: World, t: Town, fine = true, people = t.people): BufferGeometry {
  const k = new Kit(t.id * 7919), style = styleOf(t.folk, t.age), map = world.map, top = restAt(map, t.x, t.z), ways = gates(world, t);
  const y = (x: number, z: number): number => restAt(map, t.x + x, t.z + z) - top;
  k.fine = fine; k.grounded = 0.2; k.vary = 0.07;
  // Homes, walls and towers stand or go as one thing when the ground is cut.
  const things: [number, number][] = [], one = (draw: () => void): void => { const from = k.count; draw(); things.push([from, k.count]); };

  if (t.turning) {
    // The old hall is down, and the next one grows inside its scaffold.
    const high = Math.min(23, Math.max(11, (styleOf(t.folk, t.turning.to).tall ?? 12) * 0.7));
    k.ceiling = 1 + Math.floor(turned(t) * 6) * (high - 1.4) / 6; part(k, { folk: t.folk, age: t.turning.to }, 'hall', (k, s) => s.hall(k)); k.ceiling = Infinity;
    scaffold(k, 17.5, 13.5, high);
  } else part(k, t, 'hall', (k, s) => s.hall(k));

  for (let i = 0; i < t.plots.length; i++) {
    const p = plotPosition(t, i), b = t.plots[i], x = p.x - t.x, z = p.z - t.z, ry = Math.atan2(x, z) + Math.PI, floats = i >= PLOTS, ground = floats ? map.waterLevel + 0.55 - top : y(x, z);
    // Doors face the square.
    k.group({ x, y: ground, z, ry }, () => {
      if (floats) part(k, t, 'raft', raft);
      if (floats && (!b || (b.kind === 'house' && b.progress >= 1))) { if (b) part(k, t, `dome${i % 2}`, k => dome(k, i % 2)); else k.group({ x: 2.4, z: 2 }, () => clutter(k, t, i + t.id)); }
      else if (!b) {
        // From the Bronze Age on, a free plot fills up with ordinary homes until something is built there.
        const homes = t.wagons ? 0 : t.age > 0 || t.steps ? Math.min(3 + (i % 2), Math.floor(people / 9)) : 0;
        for (let h = 0; h < homes; h++) { const v = i * 5 + h * 7 + t.id; one(() => k.group({ x: h % 2 ? 2.25 : -2.25, z: h < 2 ? 1.9 : -2.3, ry: ((v * 13) % 7 - 3) * 0.05 + (h < 2 ? 0 : Math.PI) }, () => home(k, t, v), 0.86)); }
        if (!homes && i % 2 === 0) k.group({ x: 2, z: 1 }, () => clutter(k, t, i + t.id));
      } else if (b.progress < 1) {
        const step = Math.floor(Math.max(0, b.progress) * STAGES) / STAGES;
        k.box(7.4, 0.15, 6, S.sack);
        k.ceiling = ground + 0.5 + step * 3.6; part(k, t, b.kind, (k, s) => s.building(k, b.kind)); k.ceiling = Infinity;
        scaffold(k, 8, 6.4, 4.4);
        for (let n = 0; n < 5; n++) k.box(2.6, 0.2, 0.26, S.scaffold, { x: 3.2, y: Math.floor(n / 2) * 0.2, z: 3.8 + (n % 2) * 0.4, ry: 0.1 });
      } else part(k, t, b.kind, (k, s) => s.building(k, b.kind));
    });
  }

  const all = sites(world, t, ways), plainAge = t.age === 0 && !t.steps && !t.wagons, within = plainAge ? 99 : all.filter(s => s.order < 100).length;
  const homes = t.wagons ? Math.floor(Math.min(all.length, 7 + Math.floor(people / 4)) * (1 - packed(world, t) / 4)) : t.steps ? Math.min(within, 8 + Math.floor(people * 0.7)) + Math.min(110, 18 + Math.floor(people * 0.9)) : t.age === 0 ? Math.min(11, 5 + Math.floor(people / 4)) : Math.min(within, 12 + Math.floor(people * 0.8)) + Math.min(t.age > 3 ? 116 : 84, Math.floor(Math.max(0, people - 12) * (t.age > 3 ? 1.05 : 0.85)));
  // Some live out in the fields long before the slope is full.
  const farms = all.filter(s => s.order >= FARMS), near = t.steps || t.wagons ? all : all.filter(s => s.order < FARMS);
  [...near.slice(0, homes), ...(near === all ? [] : farms.slice(0, Math.floor(Math.max(0, people - 14) * 0.32)))].forEach(s => one(() => k.group({ x: s.x, y: y(s.x, s.z) - 0.2, z: s.z, ry: s.ry }, () => {
    home(k, t, s.v);
    // On the slope a home stands on a footing that reaches down to the ground in front of it.
    if (s.order >= 100 && !t.wagons) k.box(4.4, 3.4, 3.7, style.footing ?? (t.age === 1 ? S.mudDark : S.stoneDark), { y: -3.35 });
  }, s.scale)));

  // Odds and ends around the square, between the ways out.
  if (fine) for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.35, r = t.age === 0 ? 15 : 12.6, x = Math.sin(a) * r, z = Math.cos(a) * r; if (Math.abs(a - Math.PI * 2) > 0.3 && a > 0.3) k.group({ x, y: y(x, z), z }, () => clutter(k, t, i + t.id)); }

  if (style.wall && (t.walls.length || t.wagons)) {
    const run = 2 * WALL_RADIUS * Math.sin(Math.PI / WALL_PARTS);
    const around = (i: number, draw: (state: number) => void, sink: number): void => {
      const a = (i / WALL_PARTS) * Math.PI * 2, x = Math.sin(a) * WALL_RADIUS, z = Math.cos(a) * WALL_RADIUS, section = Math.floor(((Math.round(i) + 1) % WALL_PARTS) / 3) % WALL_SECTIONS;
      one(() => k.group({ x, y: y(x, z) - sink, z, ry: a }, () => draw(wallState(t, section))));
    };
    const gone = packed(world, t) * 5;
    for (let i = 0; i < WALL_PARTS; i++) if (!t.wagons || (i * 7) % WALL_PARTS >= gone) around(i, state => {
      if (state === 0 && t.wagons) part(k, t, 'wreck', k => k.group({ y: 0.9, z: 0.8, rx: 1.25 }, () => wagon(k, true)));
      else if (state === 0) rubble(k, i, 9);
      else if (ways.includes(i)) part(k, t, 'gate', (k, s) => s.gate!(k, run + 0.3));
      else if (state === 1) { const h = y(Math.sin((i / WALL_PARTS) * Math.PI * 2) * WALL_RADIUS, Math.cos((i / WALL_PARTS) * Math.PI * 2) * WALL_RADIUS); k.ceiling = h + (style.wallHigh ?? 6) * (0.45 + (i % 3) * 0.15); part(k, t, 'wall', (k, s) => s.wall!(k, run + 0.3)); k.ceiling = Infinity; k.group({ z: 1.9 }, () => rubble(k, i, 4)); }
      else part(k, t, 'wall', (k, s) => s.wall!(k, run + 0.3));
    }, 0.5);
    // Eight towers stand on the joints between runs, clear of the gates.
    if (style.tower) for (let i = 0; i < 8; i++) {
      const at = [1.5, 2.5, 0.5].map(d => i * 3 + d).find(j => !ways.includes(Math.floor(j)) && !ways.includes(Math.ceil(j) % WALL_PARTS));
      if (at !== undefined) around(at, state => { if (state) part(k, t, 'tower', (k, s) => s.tower!(k)); else rubble(k, i, 12); }, 0.6);
    }
  }
  const g = k.geometry(), at = g.getAttribute('position').array, whole = new Float32Array(k.count).fill(-1e6);
  for (const [from, to] of things) {
    let south = -Infinity;
    for (let i = from; i < to; i++) south = Math.max(south, at[i * 3 + 2]);
    // A doorstep over the line is sliced off rather than taking the house with it.
    whole.fill(south - 0.4, from, to);
  }
  g.setAttribute('whole', new BufferAttribute(whole, 1));
  return g;
}

function rubble(k: Kit, seed: number, n: number): void {
  const random = mulberry(seed + 5);
  for (let i = 0; i < n; i++) k.box(0.7 + random() * 0.9, 0.5 + random() * 0.6, 0.7 + random() * 0.8, i % 3 ? S.stoneDark : S.mudDark, { x: (random() - 0.5) * 6.6, y: i % 4 === 3 ? 0.7 : 0.1, z: (random() - 0.5) * 3, ry: random() * 3, rz: (random() - 0.5) * 0.6 });
}

export function scaffold(k: Kit, w: number, d: number, h: number): void {
  const x = w / 2, z = d / 2, bays = Math.max(1, Math.round(w / 3.5)), decks = Math.max(1, Math.round(h / 2.4));
  for (let i = 0; i <= bays; i++) for (const zz of [-z, z]) k.box(0.24, h + 0.6, 0.24, S.wood, { x: -x + (i / bays) * w, z: zz });
  for (let j = 1; j <= decks; j++) {
    for (const zz of [-z, z]) k.box(w + 1, 0.22, 0.6, S.scaffold, { y: (j / decks) * h, z: zz });
    for (const xx of [-x, x]) k.box(0.6, 0.22, d + 1, S.scaffold, { x: xx, y: (j / decks) * h });
  }
}
