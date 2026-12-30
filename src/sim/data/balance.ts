/** Numbers that belong to no single table. Starting points for playtesting. */
export const BALANCE = {
  start: { goods: { grain: 120, timber: 80, clay: 45, metal: 0 }, people: 15 },
  /** Goods one worker makes in a minute, before age and building bonuses. */
  workRate: { grain: 7, timber: 7.5, clay: 7, metal: 5 },
  /** Worker places at one field, timber camp or pit. */
  places: { grain: 7, timber: 9, clay: 10, metal: 9, rare: 4 },
  rares: {
    /** A deposit takes its people first, once a town has this many at home. */
    least: 12,
    /** They stay at work until fewer than this are left. */
    keeps: 6,
    /** Seconds that a nation still has it after the work has stopped. */
    lasts: 20,
    /** A town this near would cover it. Metres. */
    clear: 43,
    /** Everyone has one between these distances from their start: out of the capital's reach, in reach of a second town. Metres. */
    near: [104, 142],
  },
  /** Goods in store at which people feel half as much need for more of the same. */
  comfort: 200,
  /** An enemy company this near a worksite stops the work there. Metres. */
  raidReach: 22,
  /** Grain one person eats in a minute. */
  eats: 2,
  scouts: { men: 8, frontage: 4 },
  finds: {
    /** Metres from a find at which a company claims it, and at which a town takes it in. Seconds it takes. */
    reach: 12, town: 42, seconds: 5,
    /** Two of these pairs lie near each start, between these distances. The rest lie in the middle, where everyone wants them. */
    near: [92, 150], nearby: [['family', 4], ['timber', 50], ['clay', 40]],
    middle: [['family', 8], ['metal', 50], ['clay', 70]],
  },
  siege: {
    /** A town is ringed when enemies this near have this many times the soldiers of its friends there. Metres. */
    reach: 145, odds: 1.2,
    /** Fewer men than this ring nothing, and nor do soldiers this near a town of their own. Metres. */
    fewest: 30, home: 100,
    /** Seconds until a ringed town is cut off, and then between people who slip away, down to this many. */
    after: 20, leaves: 2, least: 4,
  },
  /** Seconds between new people while there is food and room. */
  growth: 8,
  houseHomes: 10,

  roads: {
    cartLoad: 20, cartSpeed: 6, cartHealth: 40,
    /** Seconds between carts on one lane, so a lane carries 60 / headway carts a minute. */
    headway: 7,
    /** The second lane of a 120 metre road. Longer roads and later lanes cost more in proportion. */
    laneCost: { timber: 40, clay: 60 }, laneSeconds: 40,
    newRoadCost: { timber: 60 },
    maxLanes: 4,
    /** Roads between the same two towns, and how far the second swings out from the first. Metres. */
    maxRoutes: 2, swing: [55, 80, 110],
    /** Outside this distance of both towns, two routes stay this far apart. Metres. */
    shared: 50, apart: 20,
    /** Seconds a road stays shut after a raid. */
    cutSeconds: 15,
    /** Seconds a cart may wait half empty before it leaves anyway. */
    patience: 20,
  },

  town: { found: { grain: 80, timber: 120, clay: 40 }, settlers: 8, max: 6, /** Seconds a captured town works for nobody. */ resists: 180 },

  bread: {
    /** Seconds of bread a company carries. */
    carried: 180,
    /** Seconds of bread it gains each second inside its own land. */
    refill: 12,
    /** Under this many seconds it slows and loses nerve. */
    hungry: 40,
    /** Company-seconds of bread that one cart brings, and what it costs in grain. */
    cartSeconds: 180, cartGrain: 20,
  },

  turning: { seconds: 40, burials: 3 },
  gifts: { freeEaters: 20, freeEatersAgain: 15, wallMend: 3, toll: 3, /** A stranger's cart calls this often, in seconds. */ traderEvery: 20 },
  lookout: {
    cost: { timber: 50 }, seconds: 15, health: 150, sight: 90, eye: 12,
    /** How many a nation can keep for each of its towns, and how far apart they and its towns stand. Metres. */
    perTown: 2, apart: 45,
    /** Metres kept clear round fields and pits. */
    work: 13,
    /** Outside your own land a company has to stand this near, and never this near an enemy town. Metres. */
    reach: 40, clear: 75,
    /** Damage each enemy man beside it does in a second. */
    burn: 0.5,
    /** What its own people put right in a second once they are left alone. */
    mend: 5,
  },
  ruin: {
    /** Old walls and bricks lie about, so it costs less than a new town. */
    cost: { grain: 80, timber: 90 },
    /** Someone of yours has to stand this near, and no rival. Metres. */
    reach: 42,
  },
  depot: {
    cost: { timber: 60, grain: 60 }, seconds: 20, health: 150,
    /** Grain it holds, and what it still holds when no more carts are sent for. */
    holds: 200, restock: 140,
    /** Only where a company of yours stands this near, and never this near an enemy town. Metres. */
    reach: 40, clear: 75, max: 4,
    /** Friends this near eat from it. Damage each enemy man does to it in a second. */
    feeds: 30, burn: 0.5,
  },
  sight: { town: 130, perLayer: 22, company: 60, eye: 2 },
  muster: { seconds: 12, /** Companies one nation can keep. */ most: 40 },
  victory: {
    deepRootsSeconds: 480,
    /** Share of the map for the Long view, by how many sides the match began with, from none to eight. The more sides, the less any of them can own. */
    longViewShare: [1, 0.6, 0.6, 0.5, 0.4, 0.35, 0.32, 0.3, 0.28],
    /** Share that keeps the countdown going. With many borders somebody always gains or loses a field, and that alone should not start it over. */
    longViewKeeps: [1, 0.6, 0.6, 0.43, 0.33, 0.29, 0.26, 0.24, 0.22],
    /** A war of a Chronicle begins with old borders, so there the share starts higher by this much. It falls with every minute, down to the least, and after so many minutes it falls twice as fast and no age is asked for. */
    longViewWar: { more: 0.2, perMinute: 0.01, least: 0.01, anyAge: 45 },
    /** In any other match the shares fall too once it has gone on for long: from this minute, by so much a minute, down to the least. Four equal nations would sit on a quarter of the map each for ever. */
    longViewLate: { from: { short: 30, long: 50 }, perMinute: 0.01, least: 0.15 },
    /** Whoever counts down may fall behind the largest nation by this share before it stops. Two that are nearly equal would take the count from each other for ever. */
    longViewSlack: 0.04,
    longViewSeconds: 240, longViewAge: 6, conquestSeconds: 120,
  },
} as const;
