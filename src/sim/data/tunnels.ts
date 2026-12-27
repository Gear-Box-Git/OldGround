/** Numbers for the war below ground. Metres and seconds. */
export const TUNNELS = {
  /** Metres of tunnel a full company digs in a second. A hungry one digs this much of it. */
  speed: 0.45, hungry: 0.6,
  /** From the age of powder on, miners dig this much faster, and are heard this much further off. */
  powderFrom: 4, powder: 1.5, loud: 1.4,
  /** Under their own town, diggers know the ground. */
  home: 1.5,
  /** The mouth lies at most this far outside the foot of the mound. Counter-tunnels start inside the same ring. */
  mouth: 14,
  /** The room lies this far from the middle of the town. No tunnel is shorter than `least`. */
  room: 12, least: 18,
  /** A town hears digging this near to the room. */
  hears: 20,
  /** Its people do not know the soil of a mouth from any other, but soldiers this near to one do. */
  sees: 35,
  /** Tunnels one nation can have under one town. */
  each: 1,
  /** Men who can fight side by side below, how much harder they hit there, and the edge of those who fight under their own town. */
  abreast: 3, fierce: 5, edge: 1.25,
  /** Share of a wall section's full strength lost when the ground under it gives way. */
  wall: 0.4,
  /** Share of a cracked building that has to be put up again before it works. */
  cracked: 0.6,
  /** Buildings that crack above one broken room, and how far from it they may stand. */
  above: 2, reach: 16,
} as const;
