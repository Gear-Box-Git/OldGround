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
  grass: 0x93a24a, grassDark: 0x74883a, grassDry: 0xb0a85c, sand: 0xc7b083, rock: 0x9c9079, dirt: 0xc09a6c, dirtDark: 0xa98660,
  riverbed: 0x5d8f80, water: 0x2a9aa0, soilTop: 0x6b3f22, soilMid: 0x6d5550, soilLow: 0x452b20,
};

export const STUFF = {
  thatch: 0xc8963e, thatchDark: 0xa67530, reedWall: 0xa9702f, wood: 0x5f3a22, woodDark: 0x3b2416, scaffold: 0xb98f3c,
  mud: 0xc48b5a, mudDark: 0xb0764a, lime: 0xe0d6c1, limeShade: 0xcfc3aa, tile: 0xc24a26, tileDark: 0xa83c1e,
  stone: 0xc9bfa9, stoneDark: 0xafa58f, slate: 0x4a5c6b, gold: 0xc79a2f, door: 0x39241a, glow: 0xffe2a8,
  skin: 0xb9794f, linen: 0xefe8d8, straw: 0xd9b45c, iron: 0x4a4744, horse: 0x54301c, canvas: 0xf2ecdf,
  leaf: 0x6d9139, leafDark: 0x3f6b2c, leafLight: 0x93ab4a, cypress: 0x2c5637, trunk: 0x5b3b22, boulder: 0x9b8d7d,
  wheat: 0xdab155, wheatDark: 0xc0923f, crop: 0x7fa03c, cropDark: 0x5f8530, furrow: 0x6b4327, furrowDark: 0x4f2f1b, smoke: 0xe9e6e0,
};
