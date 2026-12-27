/** Numbers for battles and sieges. What each kind of soldier can do is in units.ts. */
export const BATTLE = {
  /** Centre to centre, in metres: where two companies cross weapons, and where they settle while they fight. */
  contact: 9, stand: 6.5,
  /** Companies of one side give each other this much room round an enemy, moving this fast to find it. */
  room: 8, shuffle: 1.2,
  /** A company that holds steps out to meet an enemy this near. A guard looks further. */
  meet: 16, guardMeet: 24,
  /** Riders who hold go for archers at work this near. */
  hunt: 48,
  /** A line this much wider or deeper than usual counts for no more than that: wide lines strike with more men and lose nerve as much faster. */
  wideMin: 0.6, wideMax: 1.6,
  /** Ranks of men who can reach the enemy with a weapon in hand. */
  ranks: 2,
  /** Share of its facing a company can turn towards an enemy in a second. */
  turn: 0.7,

  /** Damage from the front, the side and behind, hand to hand and with arrows. */
  flank: [1, 1.5, 2], arrowFlank: [1, 1.15, 1.3],
  /** Nerve lost each second with an enemy at the side or behind. */
  pressure: [0, 4, 9],
  /** Damage gained for each metre above the enemy, and the most it can lose or gain. Riders lose twice as much uphill. */
  high: 0.03, highMin: -0.25, highMax: 0.35,
  /** Metres of reach for each metre above the enemy. */
  highReach: 1.2, highReachMax: 25,

  nerve: {
    /** Lost when the whole company falls. Half the men gone is enough to break it. */
    casualties: 200,
    /** Regained each second out of a fight. */
    rest: 2.5,
    /** Lost each second when hungry, and when the bread is gone. */
    hungry: 0.4, starving: 1.2,
    /** Lost by friends who see a company break, and gained by enemies, within this many metres. */
    friendBreaks: 8, enemyBreaks: 8, near: 35,
    /** Each rank takes away this share of every loss. */
    rank: 0.12,
  },

  charge: {
    /** Damage while the weight of the charge lasts, and for how many seconds. */
    power: 1.5, seconds: 5,
    /** Seconds of running before a charge has any weight. */
    runUp: 1.5,
    /** Running wears a company out: nerve lost each second, and the nerve at which it falls back to a walk. */
    tires: 0.8, winded: 50,
    /** Riders who charge set spears lose this much nerve themselves. */
    onSpears: 18,
    /** A company told to charge without a target takes the nearest enemy within this distance. */
    look: 60,
  },

  /** Archers walk backwards from slower enemies this near, at this share of their speed, and shoot this much. */
  giveGround: { near: 20, speed: 0.6, power: 0.5, unlessHigher: 2 },
  /** Arrows need the target in sight beyond this distance. */
  blind: 15,
  /** Damage done to the broken as they run, so that most of them get home. */
  fleeing: 0.5,

  /** Men felled to reach each rank, and damage gained with each. */
  felled: [0, 15, 40, 90], rankPower: 0.1,

  siege: {
    /** Damage that arrows do to people behind a wall. */
    cover: 0.45,
    /** Everyone at home up to this many throws stones, and so do soldiers without bows. Damage each does in a second. */
    throwers: 40, stones: 0.1,
    /** Rams have roofs, so stones do this much to them. */
    roof: 0.5,
    /** Seconds attackers must hold the square, how many of them each defender is worth, and how many people at home make one defender. */
    storm: 12, odds: 2, townsfolk: 4,
    /** Wall health laid for one clay, and in a second. No work is done with an enemy this near the town. */
    perClay: 5, laid: 5, enemyNear: 60,
  },
  capture: {
    /** Seconds the captor has to choose before the town is kept. */
    choose: 20,
    /** Gifts a stripped town gives up, and what a gift is worth in each good when the capital has no layer to put it in. */
    strip: 3, giftWorth: 60,
    /** Damage that the cart takes which brings home a gift robbed from wagons. */
    giftCart: 60,
  },
} as const;
