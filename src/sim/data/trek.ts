/** Numbers for the two peoples of dry land: Keth, who carry everything up their steps, and Tamsi, whose town stands on wagons. */
export const TREK = {
  /** Seconds to load the wagons, with the ring open. Then metres a second: slower than any soldier but a siege crew. */
  pack: 12, speed: 2.6,
  /** Nobody packs with an enemy this near, in metres. */
  clear: 75,
  /** A camp nearer than this to the last one is still on the same grass. */
  least: 60,
  /** The wagons draw together and stand while an enemy is this near. He takes a gift every so many seconds, unless he is fighting. */
  reach: 16, robs: 8,
  /** Share of the wall that stands when the ring closes again. Roads are open again after so many seconds. */
  ring: 0.5, roads: 15,
  /** What the fields give on fresh grass and on grass that is eaten down, and the seconds between the two. */
  grass: { fresh: 1.12, eaten: 0.85, seconds: 600 },
  /** Every other town rises with each layer, sees further and is harder to storm. From the Bell Age on Tamsi riders make up for it: past so many layers each counts this much for how far the town sees,
   * and brings new people this much sooner, for families of the plain ride in. */
  outriders: { from: 2, each: 2.5, people: 0.12 },
  /** Metres that wagons look round for another place when theirs is taken. */
  search: 180,
  /** The column on the road: two files, so far apart, with this between one pair and the next. A pair for every so many people. */
  file: 3.6, gap: 11, pairs: { least: 4, people: 12, most: 8 },
} as const;

/** Share of the grain that is lost to the climb, for each metre a field lies below the top of a Keth town. A field 20 m down gives 1 / (1 + 20 × this). */
export const CLIMB = 0.014;

/** What it takes to raise a Keth town by a step, and how many steps it can have. Each one costs as much again as the one before. */
export const STEPS = { most: 4, cost: { clay: 90, timber: 60 }, clear: 75 } as const;
