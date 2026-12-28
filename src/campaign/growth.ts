/** What the quiet years between two matches do to a town. */
import { rand, randInt, type RngState } from '../sim/core/rng.ts';
import { AGES } from '../sim/data/ages.ts';
import { BALANCE } from '../sim/data/balance.ts';
import { openForks, type IdeaKind } from '../sim/data/ideas.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { GIFT_KINDS, type Age, type BuildingKind, type GiftKind, type Layer, type PeopleKind } from '../sim/types.ts';
import { RULES } from './stages.ts';
import type { ChronicleTown } from './types.ts';

type Plot = NonNullable<ChronicleTown['plots']>[number];
const kindOf = (p: Plot): BuildingKind | null => (typeof p === 'string' ? p : p?.kind ?? null), whole = (p: Plot): boolean => typeof p === 'string' || (p !== null && p.progress >= 1);
const isGift = (k: BuildingKind | null): k is GiftKind => (GIFT_KINDS as readonly string[]).includes(k ?? '');

/** What every town has by the time a match opens, however the last one treated it. In the order in which it is missed most. */
const STANDING: Record<'capital' | 'other', readonly { kind: BuildingKind; from: Age }[]> = {
  capital: [{ kind: 'house', from: 1 }, { kind: 'granary', from: 1 }, { kind: 'barracks', from: 1 }, { kind: 'house', from: 1 }, { kind: 'workshop', from: 2 }, { kind: 'market', from: 2 }, { kind: 'well', from: 2 }, { kind: 'house', from: 3 }, { kind: 'stable', from: 3 }, { kind: 'house', from: 3 }, { kind: 'factory', from: 5 }],
  other: [{ kind: 'house', from: 1 }, { kind: 'granary', from: 2 }, { kind: 'house', from: 3 }, { kind: 'market', from: 3 }],
};
export const PLOTS = 12;
export const buildings = (t: Pick<ChronicleTown, 'plots'>): number => (t.plots ?? []).filter(p => p !== null).length;

export const wholeGifts = (layers: readonly Layer[]): number => layers.reduce((n, l) => n + l.buried.filter(b => !b.broken).length, 0);

/**
 * Brings a town up to an age. Each age it goes through on the way buries three of the
 * buildings that stand there, as a Turning does, and by lot where fewer than three stand.
 * One of the three breaks, as in every old mound, unless somebody looked after it: `care` is how likely that is.
 */
export function raise(town: ChronicleTown, to: Age, rng: RngState, care = 0): void {
  town.plots = [...town.plots ?? []];
  while (town.plots.length < PLOTS) town.plots.push(null);
  while (town.age < to) {
    const buried: Layer['buried'] = [];
    for (let i = 0; i < town.plots.length && buried.length < BALANCE.turning.burials; i++) {
      const k = kindOf(town.plots[i]);
      if (isGift(k) && whole(town.plots[i])) { buried.push({ kind: k, broken: false, studied: false }); town.plots[i] = null; }
    }
    while (buried.length < BALANCE.turning.burials) {
      const left = GIFT_KINDS.filter(k => !buried.some(b => b.kind === k));
      buried.push({ kind: left[randInt(rng, left.length)], broken: false, studied: false });
    }
    if (rand(rng) >= care) buried[randInt(rng, buried.length)].broken = true;
    // Two buryings of one age share a layer.
    const same = town.layers.find(l => l.age === town.age);
    if (same) same.buried.push(...buried); else town.layers.push({ age: town.age, buried });
    town.age = (town.age + 1) as Age;
  }
}

/** Gifts that were carried off and stacked under a capital do not all keep: each layer has room for so many. The broken ones go first. Returns the whole ones that are lost. */
export function sort(town: ChronicleTown): GiftKind[] {
  const lost: GiftKind[] = [];
  for (const l of town.layers) while (l.buried.length > RULES.room) { const bad = l.buried.findIndex(b => b.broken), [out] = l.buried.splice(bad >= 0 ? bad : l.buried.length - 1, 1); if (!out.broken) lost.push(out.kind); }
  return lost;
}

const many = (list: readonly (BuildingKind | null)[], k: BuildingKind): number => list.filter(o => o === k).length;
/** Whether the building on a plot is one of those that every town should have. */
const takes = (wanted: readonly BuildingKind[], have: readonly (BuildingKind | null)[], at: number): boolean => many(have.slice(0, at), have[at]!) < many(wanted, have[at]!);
const missing = (wanted: readonly BuildingKind[], have: readonly (BuildingKind | null)[]): number => [...new Set(wanted)].reduce((n, k) => n + Math.max(0, many(wanted, k) - many(have, k)), 0);
export const homesOf = (town: Pick<ChronicleTown, 'age' | 'plots'>): number => AGES[town.age].homes + (town.plots ?? []).filter(p => kindOf(p) === 'house').length * BALANCE.houseHomes;

/** Puts up what is missing, and fills the houses. With `keeps`, everything that stands stays: the player put it there. */
export function settle(town: ChronicleTown, people: PeopleKind, keeps = false): void {
  const plots = town.plots = [...town.plots ?? []];
  while (plots.length < PLOTS) plots.push(null);
  const wanted = STANDING[town.capital ? 'capital' : 'other'].filter(s => s.from <= town.age && !(s.kind === 'stable' && PEOPLES[people].mounts)).map(s => s.kind);
  const starts = town.capital ? PEOPLES[people].starts ?? [] : [];
  wanted.length = Math.min(wanted.length, PLOTS - RULES.free - starts.length); wanted.push(...starts);
  const have = plots.map(kindOf);
  // A town without a free plot gives its player nothing to decide. What it has too many of makes room, the newest first and houses last.
  const spare = plots.map((_, i) => i).filter(i => i < PLOTS && have[i] !== null && have[i] !== 'dock' && !takes(wanted, have, i)).sort((a, b) => Number(have[b] === 'house') - Number(have[a] === 'house') || a - b);
  while (!keeps && spare.length && plots.filter((p, i) => p === null && i < PLOTS).length < RULES.free + missing(wanted, have)) { const i = spare.pop()!; plots[i] = null; have[i] = null; }
  for (const k of wanted) {
    const at = have.indexOf(k);
    if (at >= 0) { have[at] = null; continue; }
    // The first twelve stand on dry ground. What comes after floats.
    const free = plots.findIndex((p, i) => p === null && i < PLOTS);
    if (free >= 0 && !(keeps && !starts.includes(k) && plots.filter((p, i) => p === null && i < PLOTS).length <= RULES.free)) plots[free] = k;
  }
  // What was half built is done by now.
  plots.forEach((p, i) => { if (p !== null) plots[i] = kindOf(p); });
  const homes = homesOf(town);
  town.people = Math.min(homes, Math.max(Math.floor(town.people), Math.round(homes * RULES.filled[town.capital ? 'capital' : 'other'])));
}

/** What a nation has found out by itself, until it knows as much as others. */
export function learn(ideas: readonly IdeaKind[], count: number, rng: RngState): IdeaKind[] {
  const out = [...ideas];
  for (let turn = 0; out.length < count && turn < 3; turn++) {
    const forks = GIFT_KINDS.map(k => openForks(k)[turn]).filter(f => f && !f.some(i => out.includes(i)));
    while (forks.length && out.length < count) out.push(forks.splice(randInt(rng, forks.length), 1)[0][rand(rng) < 0.5 ? 0 : 1]);
  }
  return out;
}
