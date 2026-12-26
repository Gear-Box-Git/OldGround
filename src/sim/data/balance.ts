/** Numbers that belong to no single table. Starting points for playtesting. */
export const BALANCE = {
  start: { goods: { grain: 120, timber: 80, clay: 45, metal: 0 }, people: 15 },
  /** Goods one worker makes in a minute, before age and building bonuses. */
  workRate: { grain: 7.5, timber: 9, clay: 7, metal: 5 },
  /** Grain one person eats in a minute. */
  eats: 1.6,
  /** Seconds between new people while there is food and room. */
  growth: 8,
  houseHomes: 10,

  roads: {
    cartLoad: 20, cartSpeed: 6, cartHealth: 40,
    /** Seconds between carts on one lane, so a lane carries 60 / headway carts a minute. */
    headway: 7,
    laneCost: { timber: 40, clay: 60 }, laneSeconds: 40, newRoadCost: { timber: 60 },
    maxLanes: 4,
    /** Seconds a cart may wait half empty before it leaves anyway. */
    patience: 20,
  },

  town: { found: { grain: 80, timber: 120, clay: 40 }, settlers: 8, max: 6 },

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
  gifts: { freeEaters: 20, freeEatersAgain: 15, wallMend: 2, toll: 4 },
  lookout: { cost: { timber: 50 }, seconds: 15, health: 150, sight: 90, eye: 12 },
  depot: { cost: { timber: 60, grain: 60 }, seconds: 20, health: 150 },
  sight: { town: 130, perLayer: 22, company: 60, eye: 2 },
  muster: { seconds: 12 },
  victory: { deepRootsSeconds: 480, longViewShare: 0.6 },
} as const;
