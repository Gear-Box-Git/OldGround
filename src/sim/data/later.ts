/** Numbers for what the later ages bring. What each kind of company becomes is in units.ts. */
export const LATER = {
  /** Bell Age. */
  bell: {
    /** Seconds without an enemy near until it stops by itself, and how near counts. Metres. */
    calm: 20, near: 150,
    /** With everyone behind the wall, this many throw stones, and this many count as one defender of the square. */
    throwers: 80, townsfolk: 2,
    /** Seconds that people hold out behind a broken wall with the enemy in the square. Then the bell falls silent, and stays so until the square is free. */
    holds: 180,
  },
  standing: {
    /** They cost this much more, and start this many ranks higher. */
    dear: 1.5, rank: 1,
    /** What a full company is paid in a minute, and seconds between two pay days. */
    pay: { grain: 30, metal: 50 }, every: 10,
    /** Without pay: nerve lost on each pay day, and seconds until they go home. */
    shaken: 12, patience: 60,
  },
  refit: {
    /** Metres from a town of your own, with no enemy this near the town. */
    near: 75, clear: 100,
    /** Boats are refitted this near a pier. */
    harbour: 30,
    /** New gear costs this share of a new company. Men who are missing cost their full share. */
    share: 0.5, seconds: 15,
  },
  /** Engine Age. */
  factory: 1.25,
  rails: {
    /** One track over 120 metres. Two lanes of road become one track. */
    cost: { timber: 100, metal: 200 }, seconds: 60,
    /** How much longer a train holds out against raiders than a cart. */
    tough: 1.5,
  },
  crack: {
    /** Damage that breaks one gift, and how much of it settles again each second when no gun fires. */
    gift: 5000, heals: 25,
  },
  /** Flight Age. */
  air: {
    /** Metres from the airfield, seconds aloft, and seconds of that won back in each second on the ground. */
    range: 280, aloft: 60, refuel: 3,
    /** Companies that one airfield can hold. */
    wings: 2,
    /** How far they see from up there, and from how high. Metres above the ground. */
    sight: 110, height: 60,
    /** Share of the way round that they can turn in a tick, and the seconds they keep in hand for the way home. */
    turn: 0.16, spare: 5,
    /** They turn for home below this nerve, set out again above the other, and win this much back in a second on the ground. */
    shaken: 25, ready: 70, rest: 3,
  },
} as const;
