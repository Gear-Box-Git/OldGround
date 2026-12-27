/** Colours of the world. The interface has its own in ui/theme.css. */
import type { Age } from '../sim/types.ts';

export const SKY = 0xf2b53c;

/** Player colours: cloth and paint, then the glow of the border. */
export const TEAMS: readonly { cloth: number; glow: number; name: string }[] = [
  { cloth: 0x12898f, glow: 0xa6f2ea, name: 'turquoise' },
  { cloth: 0xc22c17, glow: 0xe2472c, name: 'red' },
  { cloth: 0x6b2a92, glow: 0xb878e6, name: 'violet' },
  { cloth: 0xe0911a, glow: 0xffc65c, name: 'orange' },
  { cloth: 0x3f7d2c, glow: 0x9be06c, name: 'green' },
  { cloth: 0x24458f, glow: 0x7da6ff, name: 'blue' },
  { cloth: 0xd76a93, glow: 0xffb3cf, name: 'pink' },
  { cloth: 0x3b3431, glow: 0x9a8c84, name: 'black' },
];

export const LAYER_COLOURS: Record<Age, number> = {
  0: 0xc4914c, 1: 0xa85a34, 2: 0xb8a67d, 3: 0x5d4a45, 4: 0x7f3527, 5: 0x8d8579, 6: 0x6f8d99,
};

export const LAND = {
  grass: 0x9aa455, grassDark: 0x7f8f45, grassDry: 0xb5ab68, sand: 0xcab88e, rock: 0xa39882, dirt: 0xbb9e79, dirtDark: 0xa68b69,
  riverbed: 0x5d8f80, shallows: 0x74bfae, water: 0x2ca4aa, soilTop: 0x6b3f22, soilMid: 0x6d5550, soilLow: 0x54362a, soilDeep: 0x3c261d,
};

export const STUFF = {
  thatch: 0xc99b4c, thatchDark: 0xa47837, thatchPale: 0xd4ab60, reedWall: 0xa9702f, wood: 0x5f3a22, woodDark: 0x3b2416, scaffold: 0xb98f3c,
  mud: 0xc6905f, mudDark: 0xb27a4e, mudPale: 0xd2a273, lime: 0xe0d6c1, limeShade: 0xcfc3aa, tile: 0xc85c38, tileDark: 0xad4c2e, tilePale: 0xd17650,
  stone: 0xc9bfa9, stoneDark: 0xafa58f, slate: 0x4a5c6b, gold: 0xc79a2f, door: 0x39241a, glow: 0xffe2a8, flame: 0xffb347, ember: 0x2f2723, sack: 0xd9c39a, clay: 0xb8683f,
  skin: 0xb9794f, linen: 0xefe8d8, straw: 0xd9b45c, iron: 0x4a4744, horse: 0x54301c, canvas: 0xf2ecdf,
  leaf: 0x6d9139, leafDark: 0x3f6b2c, leafLight: 0x93ab4a, cypress: 0x2c5637, trunk: 0x5b3b22, boulder: 0x9b8d7d,
  // From the Bell Age on: plaster and beams, brick, concrete, glass and steel.
  plaster: 0xeee3cc, beam: 0x4b3122, slateDark: 0x384755, brick: 0xa04531, brickDark: 0x833527, brickPale: 0xb25841, copper: 0x5aa893, copperDark: 0x3d7f76, skylight: 0x86bcc2,
  concrete: 0xd6cdbb, concreteShade: 0xb6ad9b, concreteDark: 0x8d867a, curtain: 0x4d9fc2, pane: 0x33404a, asphalt: 0x625c5b, steel: 0xa3a8a5, steelDark: 0x656c6e, gunmetal: 0x3d4144, rubber: 0x2b2724,
  violetTile: 0x65507f, violetTileDark: 0x4d3c66, violetTilePale: 0x7a6392,
  olive: 0x667038, oliveDark: 0x464e2a, crane: 0xcf4128, amber: 0xe3a53c, violet: 0x6d4390, screen: 0x9fe6e0,
  wheat: 0xdab155, wheatDark: 0xc0923f, crop: 0x7fa03c, cropDark: 0x5f8530, furrow: 0x6b4327, furrowDark: 0x4f2f1b, smoke: 0xe9e6e0,
};

/** Paints that stand for a stuff with a grain to it. The numbers are the kinds in materials.ts. */
const GRAIN: readonly (readonly number[])[] = [
  [], [STUFF.thatch, STUFF.thatchDark, STUFF.thatchPale, STUFF.straw], [STUFF.mud, STUFF.mudDark, STUFF.mudPale], [STUFF.stone, STUFF.stoneDark],
  [STUFF.tile, STUFF.tileDark, STUFF.tilePale, STUFF.slate, STUFF.slateDark, STUFF.violetTile, STUFF.violetTileDark, STUFF.violetTilePale], [STUFF.wood, STUFF.reedWall, STUFF.scaffold], [STUFF.leaf, STUFF.leafDark, STUFF.leafLight, STUFF.cypress, STUFF.wheat, STUFF.crop], [STUFF.glow, STUFF.flame],
  [STUFF.brick, STUFF.brickDark, STUFF.brickPale], [STUFF.curtain], [STUFF.concrete, STUFF.concreteShade, STUFF.concreteDark, STUFF.plaster],
];
export const SURFACES: ReadonlyMap<number, number> = new Map(GRAIN.flatMap((paints, kind) => paints.map(p => [p, kind] as const)));
