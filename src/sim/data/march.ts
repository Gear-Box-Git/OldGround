/** Numbers for marching: how fast ground is crossed, and how companies keep their places. */
import { Ground } from '../types.ts';

export const MARCH = {
  /** Time to cross each kind of ground, against open grass. A ford is sand. 0 means nobody can. */
  ground: { [Ground.Grass]: 1, [Ground.Forest]: 1.3, [Ground.Rock]: 1.25, [Ground.Sand]: 1.1, [Ground.Water]: 0 } as Record<Ground, number>,
  /** From the Road Age, everything on a road goes this much faster. */
  roadSpeed: 1.4,
  /** And armies on their own rails, or a friend's, this much. */
  railSpeed: 2.2,
  /** Steeper than this and nobody climbs it. Metres up for each metre forward. */
  cliff: 1.9,
  /** How much each metre up in the next two slows a company. Riders also pay `steep` for every metre past `steepFrom`. */
  climb: 0.4, steep: 2.5, steepFrom: 0.5,

  /** Metres between the companies of a line, and between its rows. */
  file: 14, row: 12, perRow: 6,
  /** Friends keep this far apart, centre to centre, and squeeze to `tight` in a narrow place. */
  gap: 9, tight: 7,
  /** How far ahead a company looks for somebody in its way. */
  look: 16,
  /** An enemy who stands and fights lets nobody nearer than this. */
  block: 7,
  /** Attackers stay in line until they are this near. */
  closeIn: 50,
  /** Who marches together keeps pace. A company this many metres of way behind the one before it is on its own, so that nobody crawls for the sake of recruits two rivers back. */
  apart: 60,
  /** Sent against a town, the first wait this far from it for those still coming, if they are no more than `latest` metres of way behind. */
  gather: 110, latest: 200,
  /** Seconds that anyone waits so in all, and the nerve below which nobody does: they are being shot at. */
  patience: 25, shaken: 85,

  /** Within this many metres of the walls of a shut enemy town, the way of whoever passes by counts this many times. */
  berth: 32, shun: 3,

  /** A company remembers this many orders after the one it is carrying out. */
  queue: 16,

  /** Searching stops for this tick after this many cells, or after this many companies have their way. The rest wait for the next one. */
  searchCells: 9000, searchWays: 16,
  /** With this many companies going to one place, one search serves them all. */
  shareFrom: 3,
} as const;
