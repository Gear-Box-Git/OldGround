/** The land behind the title: a capital of the Bell Age on the three towns it buried, with nothing to fear. */
import { createWorld, makeContext, type Age, type BuildingKind, type GiftKind, type MatchConfig } from '../sim/index.ts';
import { shapeMound } from '../sim/geometry.ts';
import { addCompany, addRoad, addTown } from '../sim/spawn.ts';
import { AGES } from '../sim/data/ages.ts';
import { Match } from './match.ts';

const BURIED: readonly (readonly GiftKind[])[] = [['granary', 'kiln', 'barracks'], ['market', 'shrine', 'well'], ['kiln', 'granary', 'barracks']];
const STANDS: readonly BuildingKind[] = ['granary', 'house', 'market', 'house', 'shrine', 'barracks', 'house', 'kiln', 'house', 'well', 'stable', 'house'];

/** The match, ready to run by itself, and the town to cut open. Nobody gives orders in it, so it stays as peaceful as it begins. */
export function showcase(config: MatchConfig): { match: Match; townId: number } {
  const world = createWorld({ ...config, maxAge: 6 }), ctx = makeContext(), t = world.towns[0];
  for (const p of world.players) { p.controller = 'human'; Object.assign(p.goods, { grain: 5000, timber: 2000, clay: 2000, metal: 2000 }); }
  t.age = BURIED.length as Age; t.people = 84;
  t.layers = BURIED.map((kinds, age) => ({ age: age as Age, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) }));
  t.plots = t.plots.map((_, i) => ({ kind: STANDS[i % STANDS.length], progress: 1, health: 300 }));
  t.walls = t.walls.length ? t.walls.map(() => AGES[t.age].wall) : new Array<number>(8).fill(AGES[t.age].wall);
  shapeMound(world.map, t.x, t.z, t.baseHeight, t.layers.length); world.map.version++;
  // A second town behind it, with carts on the road between them.
  const side = world.map.size * 2 > t.x ? 1 : -1, o = addTown(world, 0, t.x + side * 118, t.z - 96, false, 40);
  o.age = 2 as Age; addRoad(world, ctx, o, t);
  for (const [i, kind] of (['spears', 'archers', 'riders'] as const).entries()) { const c = addCompany(world, ctx, t, kind, false, 0); Object.assign(c, { x: t.x + side * (56 + i * 15), z: t.z + 12 - i * 3, fx: 0, fz: 1, state: 'ready', timer: 0, gear: 3, bread: 9000 }); }
  return { match: new Match(world.config, { world, bots: false }), townId: t.id };
}
