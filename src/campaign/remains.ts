/** What a match leaves behind, read off its world. It says what is there. What becomes of it is for the rules of the Chronicle. */
import type { PlayerId, Ruin, RoadSetup, Setup, Town, TownSetup, World } from '../sim/types.ts';
import { waysOf } from '../sim/water.ts';

export interface Remains {
  towns: (TownSetup & { owner: PlayerId; capital: boolean })[];
  /** `a` and `b` count along `towns`. */
  roads: (RoadSetup & { owner: PlayerId })[];
  ruins: Pick<Ruin, 'name' | 'x' | 'z' | 'baseHeight' | 'layers' | 'was'>[];
  companies: (NonNullable<Setup['companies']>[number] & { owner: PlayerId })[];
}

/** A company that ran away or is taking up new weapons is still a company. One that never stood is not. A copy, so nothing that happens to it can reach the world. */
export function remains(world: World): Remains {
  const at = new Map(world.towns.map((t, i) => [t.id, i]));
  return structuredClone({
    towns: world.towns.map(t => ({ ...asSetup(world, t), owner: t.owner, capital: t.capital })),
    roads: world.roads.filter(r => at.has(r.a) && at.has(r.b)).map(r => ({ a: at.get(r.a)!, b: at.get(r.b)!, way: r.way, lanes: r.lanes, owner: r.owner })),
    ruins: world.ruins.map(({ name, x, z, baseHeight, layers, was }) => ({ name, x, z, baseHeight, layers, was })),
    companies: world.companies.filter(c => !c.scouts && (c.state !== 'mustering' || c.refit !== undefined)).map(c => ({ kind: c.kind, name: c.name, rank: c.rank, record: c.record, gear: c.gear, standing: c.standing, owner: c.owner })),
  });
}

/** A town as `createWorld` can put it back. Only what is finished stays, and nobody keeps a siege or half a Turning. */
function asSetup(world: World, t: Town): TownSetup {
  const ways = waysOf(world, t);
  return {
    name: t.name, x: t.x, z: t.z, age: t.age, layers: t.layers, people: Math.floor(t.people), folk: t.folk, baseHeight: t.baseHeight,
    mound: (!!ways?.wagons && !t.wagons) || (!!ways?.steps && t.steps === undefined) || undefined,
    steps: t.steps, free: t.free || undefined, plots: t.plots.map(b => (b && b.progress >= 1 ? b.kind : null)),
  };
}
