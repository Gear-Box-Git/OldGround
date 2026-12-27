/** Numbers for water, ports and ships. What a sea road carries is in ways.ts, and what warships can do in units.ts. */
export const SEA = {
  /** Water shallower than this floats nothing. Metres. */
  draught: 0.2,
  /** Time to sail across shallows at a ford, and along a shore, against open water. */
  ford: 2.5, shore: 1.4,
  /** A town can have docks when the water is this near. It needs this many cells of it, or it is only a pond. */
  quayReach: 84, pond: 60,
  /** Piers a town has room for, and metres between them. */
  quays: 3, quayGap: 17,
  /** Metres from the middle of a town within which rafts float, between two of them, and the gap beyond which further apart is no better. */
  rafts: { near: 40, far: 66, gap: 13, apart: 30 },

  /** A sea road between two docks. */
  roadCost: { timber: 80 },
  /** Enemy warships this near a pier shut the port, once they have been there for so long. It opens again as fast. Seconds. */
  blockade: { reach: 60, after: 4 },
  /** Ships wait this far off a port that is shut. Metres. */
  standOff: 80,
  /** Warships sink a trade ship that comes this near. Metres, and damage a second. */
  hunt: 24, sinks: 25,
  /** Damage that sinks a trade ship. */
  hull: 80,

  /** Damage each man on a warship does in a second to a raft this near, and what a raft regains in a second of peace. */
  burn: { reach: 30, each: 0.6, mends: 2 },

  /** Merchants from over the sea: seconds between two for each dock, how far off they come into sight, and what one brings before the age counts. */
  merchant: { every: 25, from: 230, load: 18 },
  /** What a bought gift costs, and how much more each one before it makes the next. What one is worth in each good to raiders, who save half of it. A layer has room for so many. Nobody sells with an enemy this near the ruin. */
  gift: { cost: { timber: 90, clay: 90 }, more: 0.5, worth: 100, layer: 6, guarded: 45 },
} as const;
