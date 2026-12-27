/** Numbers for the war below ground. */
export const TUNNELS = {
  /** Share of a cracked building that has to be put up again before it works. */
  cracked: 0.6,
  /** Buildings that crack above one broken room, and how far from it they may stand. Metres. */
  above: 2, reach: 16,
} as const;
