/** Scholars, the ideas they bring up, landmarks, and rivals' landmarks. */
import { AGES } from '../sim/data/ages.ts';
import { STUDY, type IdeaKind } from '../sim/data/ideas.ts';
import { LANDMARKS, openLandmarks, SITE, type LandmarkKind } from '../sim/data/landmarks.ts';
import { dist } from '../sim/core/dmath.ts';
import { hash2 } from '../sim/core/rng.ts';
import { atPeace } from '../sim/geometry.ts';
import { burners } from '../sim/systems/landmarks.ts';
import { GOODS, type Landmark, type Town } from '../sim/types.ts';
import { fresh, goingTo, move, resting, strike } from './army.ts';
import { near, nearest, powerOf, type Mind, type Spot } from './mind.ts';

/** How often a character takes the idea it leans to. Low enough that every idea turns up. */
const LEAN = 0.72;

export function runLearning(m: Mind): void {
  choose(m); send(m); raise(m);
  if (m.army.length) { shield(m); torch(m); }
}

/** A lot that is fixed for the match, so a loaded save chooses alike. */
const lot = (m: Mind, what: string): number => { let n = 0; for (let i = 0; i < what.length; i++) n = (n * 31 + what.charCodeAt(i)) % 65521; return hash2(m.world.config.seed, m.player * 101 + 7, n); };

export function pickIdea(m: Mind, [a, b]: readonly [IdeaKind, IdeaKind]): IdeaKind {
  const likesA = m.who.leans.includes(a), likesB = m.who.leans.includes(b);
  return lot(m, a) < (likesA === likesB ? 0.5 : likesA ? LEAN : 1 - LEAN) ? a : b;
}
function choose(m: Mind): void { for (const p of m.world.players[m.player].pendingIdeas) m.say({ type: 'choose-idea', townId: p.townId, idea: pickIdea(m, p.options) }); }

/** Two people are soon missed in a small town, so only those with hands to spare send any. */
function send(m: Mind): void {
  let room = m.level.scholars - m.mine.reduce((n, t) => n + t.studies.length, 0);
  for (const t of m.mine) {
    if (room <= 0) return;
    if (t.people < STUDY.least + 6 || near(m.foes, t, 110).length) continue;
    const rooms = t.layers.flatMap((l, layer) => l.buried.map((b, slot) => ({ b, layer, slot }))).filter(r => !r.b.broken && !r.b.studied).sort((x, y) => m.who.gifts[y.b.kind] - m.who.gifts[x.b.kind]);
    for (const { layer, slot } of rooms) if (m.say({ type: 'study', townId: t.id, layer, slot })) { room--; break; }
  }
}

function raise(m: Mind): void {
  const { world, player, capital, level } = m;
  if (!capital || capital.turning || world.landmarks.some(l => l.owner === player && l.progress < 1) || m.mine.some(t => near(m.foes, t, 130).length)) return;
  // The second town comes first, for hands are what a young nation lacks.
  if (level.grows > 1 && m.mine.length < 2 && capital.age < 2) return;
  const goods = world.players[player].goods, next = capital.age < world.config.maxAge ? AGES[capital.age + 1].cost : {};
  const spare = (k: LandmarkKind): boolean => GOODS.every(g => goods[g] >= (LANDMARKS[k].cost[g] ?? 0) + (next[g] ?? 0) * level.thrift);
  /** Whether a rival will be done first. */
  const lost = (k: LandmarkKind): boolean => world.landmarks.some(l => l.kind === k && l.progress > 0.35);
  const kinds = openLandmarks().filter(k => LANDMARKS[k].age <= capital.age && !lost(k) && spare(k)).sort((a, b) => LANDMARKS[b].age + lot(m, b) * 2 - LANDMARKS[a].age - lot(m, a) * 2);
  for (const kind of kinds.slice(0, 2)) for (const t of [capital, ...m.mine.filter(o => o !== capital)]) {
    const at = site(m, t, kind);
    if (!at || !m.say({ type: 'build-landmark', townId: t.id, kind, ...at })) continue;
    for (const g of GOODS) m.spent[g] += LANDMARKS[kind].cost[g] ?? 0;
    return;
  }
}

/** The best of some places by lot: near home, and with the town between it and the enemy. */
function site(m: Mind, t: Town, kind: LandmarkKind): Spot | null {
  let best: Spot | null = null, most = -Infinity;
  const foe = nearest(m.marks, t);
  for (let i = 0; i < 24; i++) {
    const a = hash2(i, m.world.tick, m.player + 3) * Math.PI * 2, d = 58 + hash2(m.world.tick, i, m.player + 5) * (SITE.reach - 60), at = { x: Math.round(t.x + Math.sin(a) * d), z: Math.round(t.z + Math.cos(a) * d) };
    const score = -d + (foe ? dist(foe.x, foe.z, at.x, at.z) * 0.6 : 0);
    if (score > most && m.can({ type: 'build-landmark', townId: t.id, kind, ...at })) { most = score; best = at; }
  }
  return best;
}

/** Drives off whoever tears at a landmark that stands too far out for the guard of a town. */
function shield(m: Mind): void {
  for (const l of m.world.landmarks) {
    if (l.owner !== m.player) continue;
    const seen = new Set(m.foes.map(c => c.id)), foes = burners(m.world, l).filter(c => seen.has(c.id));
    if (!foes.length) continue;
    const help = near(m.army, l, 220).filter(c => c.kind !== 'siege' && (resting(c) || c.state === 'fighting'));
    if (powerOf(help) < powerOf(foes) * m.level.odds) continue;
    strike(m, help.filter(resting), nearest(foes, l)!, foes);
    keep(m, help.map(c => c.id));
  }
}

/** Sends a few companies to burn what a rival is raising, when it is weakly held and they can be there in time. */
function torch(m: Mind): void {
  const { world, player } = m;
  if (!m.level.torches || m.army.length < 5 || m.mine.some(t => near(m.foes, t, 130).length)) return;
  const there = (l: Landmark) => (c: Mind['army'][number]): boolean => goingTo(c, l, 26) || (resting(c) && dist(c.x, c.z, l.x, l.z) < SITE.burnFrom);
  const left = (l: Landmark): number => (1 - l.progress) * LANDMARKS[l.kind].time;
  const aims = world.landmarks.filter(l => l.progress < 1 && !atPeace(world, l.owner, player)).sort((a, b) => a.progress - b.progress);
  for (const l of aims) {
    const gone = m.army.filter(there(l)), guard = powerOf(near(m.foes, l, 80));
    if (gone.length) {
      if (powerOf(gone) < guard * m.level.flee) continue;
      keep(m, gone.map(c => c.id));
      return;
    }
    // A company goes over three metres in a second on open ground, and has to burn it down before the time is up.
    // Only from those at home: an army that has gathered before a town is worth more there.
    const free = m.army.filter(c => resting(c) && fresh(c) && c.kind !== 'siege' && m.mine.some(t => dist(t.x, t.z, c.x, c.z) < 110) && dist(c.x, c.z, l.x, l.z) < Math.min(420, left(l) * 2.4)).sort((a, b) => dist(a.x, a.z, l.x, l.z) - dist(b.x, b.z, l.x, l.z)).slice(0, 3);
    if (free.length < 2 || powerOf(free) < Math.max(1.5, guard * 1.5)) continue;
    move(m, free, l, l);
    keep(m, free.map(c => c.id));
    return;
  }
}
/** These have their orders, and the army plans without them. */
function keep(m: Mind, ids: number[]): void { m.army = m.army.filter(c => !ids.includes(c.id)); }
