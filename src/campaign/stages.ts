/** The seven matches: how long each is, and what a nation brings to it. The numbers a Chronicle is balanced with. */
import type { Age, Difficulty, Goods } from '../sim/types.ts';

export interface Stage {
  /** The age in which everyone begins, and the last one that can be reached. */
  opens: Age; ends: Age;
  /** Towns of one nation that take orders. More of them stand there as free towns: friends that look after themselves. */
  towns: number;
  /** Companies that march with the player. Nobody has more veterans than this. */
  companies: number;
  /** Rivals that one march can lead against. */
  rivals: number;
  goods: Goods;
  /** Towns that strangers have by the time you meet them, at least. They have as many as you lead, if that is more. */
  landed: number;
  /** Metres from the player's capital within which strangers land. */
  reach: number;
}

/**
 * Each match opens in the age where the one before it could end, so a town goes
 * through its seven ages once in the whole story. The fourth and the sixth have no
 * new age: they are the wars of the Bell and the Engine Age, and by then there is
 * enough to fight over. That leaves two Turnings for the last one, which is the longest.
 */
export const STAGES: readonly Stage[] = [
  { opens: 0, ends: 1, towns: 1, companies: 0, rivals: 1, goods: { grain: 140, timber: 110, clay: 70, metal: 0 }, landed: 1, reach: 420 },
  { opens: 1, ends: 2, towns: 2, companies: 2, rivals: 1, goods: { grain: 220, timber: 180, clay: 120, metal: 40 }, landed: 1, reach: 420 },
  { opens: 2, ends: 3, towns: 2, companies: 3, rivals: 2, goods: { grain: 320, timber: 280, clay: 200, metal: 120 }, landed: 1, reach: 420 },
  { opens: 3, ends: 3, towns: 3, companies: 4, rivals: 2, goods: { grain: 450, timber: 400, clay: 280, metal: 240 }, landed: 2, reach: 520 },
  { opens: 3, ends: 4, towns: 3, companies: 5, rivals: 2, goods: { grain: 600, timber: 500, clay: 350, metal: 320 }, landed: 2, reach: 520 },
  { opens: 4, ends: 4, towns: 3, companies: 6, rivals: 2, goods: { grain: 800, timber: 700, clay: 480, metal: 480 }, landed: 2, reach: 700 },
  { opens: 4, ends: 6, towns: 4, companies: 8, rivals: 3, goods: { grain: 900, timber: 850, clay: 600, metal: 600 }, landed: 3, reach: 2000 },
];

export const RULES = {
  /** The weaker side of a war is made up for with companies and goods, by at most this much. */
  help: 2.6,
  /** Below fair, rivals bring less than their share of companies and goods: this much, and again that much less for each war lost in a row, up to so many. */
  gentle: { easy: 0.7, calm: 0.7, steady: 0.85 } as Partial<Record<Difficulty, number>>, mercy: 0.85, pities: 3,
  /** Share of a town's homes that are filled when a match begins. */
  filled: { capital: 0.75, other: 0.6 },
  /** Of an army that was lost with the last town, this share finds its way back. */
  survivors: 0.5,
  /** How likely an ally is to leave after a lost war, and a beaten rival to ask for peace after a won one. */
  leaves: 0.5, peace: 0.5,
  /** The match from which an ally can be turned on. */
  betray: 5,
  /** Rivals to choose between that there should always be. */
  choices: 2,
  /** Towns that a nation which fell behind founds between two matches, at most. */
  settles: 2,
  /** Plots that stay free in every town when a match begins, so that there is something to decide. */
  free: 2,
  /** Of a town's homes, the share that stays at home even when too many companies live there too. */
  stay: 0.5,
  /** How likely all three gifts stay whole when a rival's capital goes through an age outside a match. Always would hand every rival Deep roots in the last match, and never would keep it from them. */
  care: 0.25,
  /** Gifts that one layer keeps between two matches. One more than a Turning buries, so that a robbed gift can stand in for a lost one. */
  room: 4,
  /** Metres from a ruin within which a rival is after it too. */
  covets: 380,
} as const;
