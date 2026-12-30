/** What the player can choose from before each match. */
import { dist } from '../sim/core/dmath.ts';
import { rand, type RngState } from '../sim/core/rng.ts';
import { AGES } from '../sim/data/ages.ts';
import { PEOPLES } from '../sim/data/peoples.ts';
import { buildings, wholeGifts } from './growth.ts';
import { homeOf, landOf, siteFor, type Spot } from './land.ts';
import { RULES, STAGES } from './stages.ts';
import type { Chronicle, ChronicleTown, March, NationId } from './types.ts';
import { beside, capital, inside, listed, number, towered } from './words.ts';

/**
 * What a march is about. It is the first word of its id, and the rest are numbers of
 * nations, a town or a ruin: 'ruin-12'.
 */
export type MarchKind = 'land' | 'war' | 'retake' | 'ruin' | 'aid' | 'both' | 'break' | 'last';
export const kindOf = (m: March): MarchKind => m.id.split('-')[0] as MarchKind;
export const partsOf = (m: March): number[] => m.id.split('-').slice(1).map(Number);

export const townsOf = (c: Chronicle, n: NationId): ChronicleTown[] => c.towns.filter(t => t.nation === n);
export const seatOf = (c: Chronicle, n: NationId): ChronicleTown | undefined => c.towns.find(t => t.nation === n && t.capital);
export const stands = (c: Chronicle, n: NationId): boolean => seatOf(c, n) !== undefined;
const ids = (c: Chronicle): NationId[] => c.nations.map((_, n) => n);

/** How much a nation is worth in a war: towns, their ages, what stands in them and what lies under them, and what it has found out. */
export const weight = (c: Chronicle, n: NationId, towns = 99): number =>
  townsOf(c, n).filter(t => !t.free).sort((a, b) => Number(b.capital) - Number(a.capital) || b.layers.length - a.layers.length).slice(0, towns).reduce((s, t) => s + 1 + t.age * 0.5 + wholeGifts(t.layers) * 0.1 + buildings(t) * 0.06, c.nations[n].ideas.length * 0.2);

/** Where strangers land: at the place that the land has for them, or else as near to the player as the match asks. */
export function landing(c: Chronicle, n: NationId, others: readonly Spot[] = []): Spot | null {
  const stage = STAGES[Math.min(c.chapters.length, STAGES.length - 1)], me = seatOf(c, 0)!, home = homeOf(c.land, n), taken = [...c.towns, ...c.ruins, ...others];
  if (dist(home.x, home.z, me.x, me.z) <= stage.reach && taken.every(t => dist(t.x, t.z, home.x, home.z) > 116)) return home;
  const { map } = landOf(c.land);
  for (const aim of [Math.min(stage.reach, 330), 420, 250, 520, 620]) {
    const s = siteFor(map, me, aim, taken, home);
    if (s) return s;
  }
  return null;
}

interface Card extends March { score: number }

/** Two or three marches, no two of them alike. */
export function deal(c: Chronicle, rng: RngState): March[] {
  const n = c.chapters.length, stage = STAGES[n];
  if (!stage) return [];
  const near = (s: Spot): number => Math.min(...townsOf(c, 0).map(t => dist(t.x, t.z, s.x, s.z)));
  const rivals = ids(c).filter(i => c.nations[i].stance === 'rival' && stands(c, i)), cards: Card[] = [], name = (i: NationId): string => c.nations[i].name;
  const add = (score: number, m: March): void => { cards.push({ ...m, score: score + rand(rng) * 1.2 }); };
  const far = (s: Spot): number => near(s) / 300;

  for (const r of rivals) {
    const seat = seatOf(c, r)!, n = townsOf(c, r).length;
    add(2.2 - far(seat), { id: `war-${r}`, title: `The walls of ${seat.name}`, text: `${towered(seat)}. ${n > 1 ? `${name(r)} holds ${number(n)} towns, and this is the heart of them` : 'It is all that they have'}.`, x: seat.x, z: seat.z, against: [r] });
    // What was yours once is the best reason of all.
    for (const t of townsOf(c, r)) if (t.taken && (t.taken.from === 0)) add(3.6 - far(t), { id: `retake-${r}-${t.id}`, title: `The way back to ${t.name}`, text: `${t.name} was yours until match ${t.taken.match}. ${wholeGifts(t.layers) ? `Under it still ${wholeGifts(t.layers) === 1 ? 'lies' : 'lie'} ${inside(t.layers)}.` : `${name(r)} has held it since.`}`, x: t.x, z: t.z, against: [r] });
  }
  for (const u of c.ruins) {
    const r = rivals.map(r => ({ r, d: Math.min(...townsOf(c, r).map(t => dist(t.x, t.z, u.x, u.z))) })).sort((a, b) => a.d - b.d)[0], gifts = wholeGifts(u.layers);
    if (!r || r.d > RULES.covets || !gifts || near(u) > RULES.covets) continue;
    const mine = u.was === 0;
    add((mine ? 3.4 : 1.4) + gifts * 0.15 - far(u), { id: `ruin-${r.r}-${u.id}`, title: `The ruin of ${u.name}`, text: `${mine ? `${capital(number(gifts))} of your old gifts ${gifts === 1 ? 'is' : 'are'} still buried there` : `${capital(inside(u.layers))} ${gifts === 1 ? 'lies' : 'lie'} in that old mound, ${beside(c, u)}`}. ${name(r.r)} wants ${gifts === 1 ? 'it' : 'them'} too.`, x: u.x, z: u.z, against: [r.r] });
  }
  if (stage.rivals > 1) for (const a of rivals) for (const b of rivals) if (a < b) {
    const seat = seatOf(c, weight(c, a) >= weight(c, b) ? a : b)!;
    add(2 - far(seat), { id: `both-${a}-${b}`, title: `${name(a)} and ${name(b)} together`, text: `They have sworn to stand by each other. Beat both in one war, or meet them one at a time.`, x: seat.x, z: seat.z, against: [a, b] });
  }
  for (const i of ids(c)) if (c.nations[i].stance === 'neutral' && stands(c, i)) {
    const s = seatOf(c, i)!, r = rivals.map(r => ({ r, d: dist(seatOf(c, r)!.x, seatOf(c, r)!.z, s.x, s.z) })).sort((a, b) => a.d - b.d)[0];
    if (r && n > 0) add(2.6 - far(s) * 0.5, { id: `aid-${r.r}-${i}`, title: `${name(i)} asks for help`, text: `They fear ${name(r.r)}. Stand by them now, and you will have an ally.`, x: s.x, z: s.z, against: [r.r] });
  }
  // Strangers come where there are too few rivals to choose from, and now and then all the same.
  const strangers = ids(c).filter(i => i > 0 && !stands(c, i)), wanted = n === 0 ? 2 : Math.max(1, RULES.choices - rivals.length);
  const come = [...strangers.filter(i => !c.nations[i].gone), ...strangers.filter(i => c.nations[i].gone)];
  const shores: Spot[] = [];
  for (const i of come) {
    if (shores.length >= wanted) break;
    const s = landing(c, i, shores), p = PEOPLES[c.nations[i].people];
    if (!s) continue;
    shores.push(s);
    const back = c.nations[i].gone;
    add(rivals.length ? 1.3 : 2.4, { id: `land-${i}`, title: back ? `${name(i)} comes back` : n === 0 ? `Smoke ${beside(c, s)}` : `Strangers ${beside(c, s)}`,
      text: `${back ? `You thought that they were gone. Now ${name(i)} has settled ${beside(c, s)}` : `${name(i)}, ${n === 0 ? 'your neighbour' : 'a nation'} from ${p.of}, has ${n === 0 ? 'built a first town' : stage.landed > 1 ? `founded towns, the first of the ${AGES[stage.opens].name},` : `founded a town of the ${AGES[stage.opens].name}`} ${beside(c, s)}`}. ${n === 0 ? 'The land between you is too small for both.' : 'Meet them before they grow.'}`, x: s.x, z: s.z, against: [i] });
  }
  if (n + 1 >= RULES.betray && n + 1 < STAGES.length) for (const i of ids(c)) if (c.nations[i].stance === 'ally' && stands(c, i)) {
    const s = seatOf(c, i)!;
    add(1.2 - far(s) * 0.5, { id: `break-${i}`, title: `Turn on ${name(i)}`, text: `Your ally trusts you, and ${towered(s)}. Nobody will call it noble.`, x: s.x, z: s.z, against: [i] });
  }
  if (n === STAGES.length - 1 && rivals.length) {
    // The last match is about everything, so no smaller reason stands beside it. Against one strong rival or against all of them, and never against somebody small.
    const by = [...rivals].sort((a, b) => weight(c, b) - weight(c, a)).slice(0, stage.rivals), top = seatOf(c, by[0])!;
    // Eighteen whole gifts win a war, and by now it is plain whether Turnings alone can still bring that many together.
    const own = wholeGifts(seatOf(c, 0)!.layers), short = own + 3 * (stage.ends - stage.opens) < 18 ? ` Your capital has ${number(own)} whole ${own === 1 ? 'gift' : 'gifts'}, too few to reach eighteen by Turnings alone. Strip the towns you take, and their gifts come home.` : '';
    // Whoever lost more wars than they won is shown the single rival first. The first card is the one that most people take.
    if (by.length > 1) add(c.chapters.filter(ch => ch.won).length * 2 < c.chapters.length ? 18 : 20, { id: `last-${by.join('-')}`, title: 'One land', text: `${capital(listed(by.map(name)))} ${by.length > 2 ? 'have all' : 'have'} joined against you. Whoever wins this war keeps everything that lies under it.${short}`, x: top.x, z: top.z, against: by });
    add(19, { id: `last-${by[0]}`, title: `The last war with ${name(by[0])}`, text: `${towered(top)}. No other rival is as strong, and one of you will write the end of this story.${short}`, x: top.x, z: top.z, against: [by[0]] });
    if (by.length > 1) return cards.filter(k => kindOf(k) === 'last').sort((a, b) => b.score - a.score).map(({ score: _, ...m }) => m);
  }

  cards.sort((a, b) => b.score - a.score);
  const out: Card[] = [];
  const alike = (a: Card, b: Card): boolean => kindOf(a) === kindOf(b) && kindOf(a) !== 'land' && kindOf(a) !== 'last' || dist(a.x, a.z, b.x, b.z) < 40 && a.against.join() === b.against.join();
  // First a choice of enemies, then a choice of reasons.
  for (const other of [true, false]) for (const k of cards) if (out.length < 3 && !out.includes(k) && out.every(o => !alike(o, k)) && (!other || out.every(o => o.against.join() !== k.against.join()))) out.push(k);
  return out.map(({ score: _, ...m }) => m);
}
