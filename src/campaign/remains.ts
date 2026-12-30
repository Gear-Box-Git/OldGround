/** What a match leaves behind, read off its world. It says what is there. What becomes of it is for the rules of the Chronicle. */
import { dist } from '../sim/core/dmath.ts';
import { TOWN_SPACING } from '../sim/geometry.ts';
import type { GiftKind, PlayerId, Ruin, RoadSetup, Setup, Town, TownSetup, World } from '../sim/types.ts';
import { waysOf } from '../sim/water.ts';

export interface Remains {
  /** `was`: whom it was taken from in this match. */
  towns: (TownSetup & { owner: PlayerId; capital: boolean; was?: PlayerId })[];
  /** `a` and `b` count along `towns`, and so does the `home` of a company. */
  roads: (RoadSetup & { owner: PlayerId })[];
  /** What the wagons of the player's capital carried, when they were burned. */
  burned?: Town['layers'];
  ruins: Pick<Ruin, 'name' | 'x' | 'z' | 'baseHeight' | 'layers' | 'was'>[];
  companies: (NonNullable<Setup['companies']>[number] & { owner: PlayerId })[];
}

/** A company that ran away or is taking up new weapons is still a company. One that never stood is not. A copy, so nothing that happens to it can reach the world. */
export function remains(match: World): Remains {
  const world = delivered(match);
  const at = new Map(world.towns.map((t, i) => [t.id, i]));
  return structuredClone({
    towns: world.towns.map(t => ({ ...asSetup(world, t), owner: t.owner, capital: t.capital, was: t.was })),
    // Wagons on the move have taken up their roads, to lay them again on arrival.
    roads: [...world.roads, ...world.towns.flatMap(t => (t.trek?.roads ?? []).map(r => ({ ...r, owner: t.owner })))]
      .filter(r => at.has(r.a) && at.has(r.b)).map(r => ({ a: at.get(r.a)!, b: at.get(r.b)!, way: r.way, lanes: r.lanes, owner: r.owner })),
    burned: world.players[0].burned?.layers,
    ruins: world.ruins.map(({ name, x, z, baseHeight, layers, was }) => ({ name, x, z, baseHeight, layers, was })),
    companies: world.companies.filter(c => !c.scouts && (c.state !== 'mustering' || c.refit !== undefined)).map(c => ({ kind: c.kind, name: c.name, rank: c.rank, record: c.record, gear: c.gear, standing: c.standing, home: at.get(c.homeId), owner: c.owner })),
  });
}

/** A town as `createWorld` can put it back. Nobody keeps a siege. A Turning that was paid for is finished, as `systems/towns.ts` does it. */
function asSetup(world: World, was: Town): TownSetup {
  const t = was.turning ? turnedTown(was) : was;
  const ways = waysOf(world, t), from = t.trek?.from;
  // Wagons on the move turn back to their old camp, unless someone else has settled there.
  const back = from && !world.towns.some(o => o !== was && dist(o.x, o.z, from.x, from.z) < TOWN_SPACING) ? from : null;
  return {
    name: t.name, x: back?.x ?? t.x, z: back?.z ?? t.z, age: t.age, layers: t.layers, people: Math.floor(t.people), folk: t.folk, baseHeight: back ? undefined : t.baseHeight,
    mound: (!!ways?.wagons && !t.wagons) || (!!ways?.steps && t.steps === undefined) || undefined,
    steps: t.steps, free: t.free || undefined, plots: t.plots.map(b => (b && (b.progress >= 1 ? b.kind : { kind: b.kind, progress: b.progress }))),
  };
}

function turnedTown(t: Town): Town {
  const { to, bury } = t.turning!, layers = structuredClone(t.layers), buried = bury.flatMap(i => { const p = t.plots[i]; return p ? [{ kind: p.kind as GiftKind, broken: false, studied: false }] : []; }), old = layers.find(l => l.age === t.age);
  if (old) old.buried.push(...buried); else layers.push({ age: t.age, buried });
  return { ...t, layers, age: to, plots: t.plots.map((p, i) => (bury.includes(i) ? null : p)), turning: null };
}
/** Gifts on their way when a match ends arrive all the same, bought or robbed. A copy of the world, or the same one when there are none. */
function delivered(world: World): World {
  const carts = world.carts.filter(c => c.gift && (c.cargo === 'gift' || c.cargo === 'home'));
  if (!carts.length) return world;
  const towns = structuredClone(world.towns);
  for (const c of carts) { const home = towns.find(t => t.owner === c.owner && t.capital); if (home?.layers.length) home.layers.reduce((a, b) => (b.buried.length < a.buried.length ? b : a)).buried.push({ kind: c.gift!.kind, broken: false, studied: false }); }
  return { ...world, towns };
}
