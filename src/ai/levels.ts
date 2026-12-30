/** What sets the levels apart: how often they think and what they know how to do. Nobody gets extra goods or sight. */
import type { Difficulty } from '../sim/types.ts';
export type { Difficulty };

export interface Level {
  /** Seconds between thoughts. */
  every: number;
  /** Share of a nation's people it is willing to keep under arms. */
  armed: number;
  /** Metres from its towns within which it goes out to meet enemies. */
  sally: number;
  /** Fights when it is this many times as strong as the enemies it can see, and turns back below `flee`. */
  odds: number;
  flee: number;
  /** The least strength it marches on a town with. A full company of spears counts 1. */
  least: number;
  /** Puts goods aside for what matters most instead of spending on whatever it can afford. */
  saves: boolean;
  /** Companies of riders sent out to raid. A character may add to them, so with -1 nobody ever does. */
  raiders: number;
  /** Gathers at a camp near the enemy, and waits there for rams or an open gate. */
  camps: boolean;
  /** Calls up what beats the companies it has seen. */
  counters: boolean;
  /** Sends riders round to the back of a line. */
  flanks: boolean;
  /** People arrive town by town, so it founds this many towns before it saves for anything else. */
  grows: number;
  /** The most towns and companies it keeps, whatever it could afford. */
  towns: number;
  companies: number;
  /** Minutes after `warFrom` in which it learns to keep one more company, and one more house in each town. 0 for never. */
  adds: number;
  /** Houses in one town, and the minute before which it does not leave the Bronze Age. */
  houses: number;
  lingers: number;
  /** Minute of the match before which it never marches on a town, and the share of its army that stays behind when it does. */
  warFrom: number;
  /** Multiplies the minutes that a match of many ages leaves towns and capitals in peace. */
  patient: number;
  staysHome: number;
  /** Metres from home within which its scouts look for finds. */
  roams: number;
  /** War boats it sends to lie before a rival's port. */
  boats: number;
  /** Gifts it buys out of ruins, if its people do that. */
  bargains: number;
  /** Old mounds it settles over and above the towns it wants, and lookouts it keeps for each town. */
  mounds: number;
  lookouts: number;
  /** Comes back for a capital it has lost while the conquest clock runs. */
  returns: boolean;
  /** Pairs of scholars it keeps below at once. */
  scholars: number;
  /** Raises a landmark only with this share of the next Turning's price left over. */
  thrift: number;
  /** Marches out to burn a rival's landmark before it is done. */
  torches: boolean;
  /** Mends walls, and sends soldiers to the fields when people are short. */
  tidy: boolean;
  /** Digs under enemy towns, and digs to meet whoever digs under its own. */
  digs: boolean;
  /** How much of a war that has begun before the match it takes up at once, from 0 to 1: the armies that stand ready come on top of what it calls up, and it waits less before it attacks. */
  warlike: number;
}

export const LEVELS: Record<Difficulty, Level> = {
  easy: { sally: 45, every: 7, armed: 0.3, odds: 0.8, flee: 0.3, least: 1.8, saves: true, raiders: -1, camps: false, counters: false, flanks: false, grows: 1, towns: 2, companies: 3, adds: 6, houses: 1, lingers: 18, warFrom: 13, patient: 1.5, staysHome: 0, roams: 170, boats: 1, bargains: 1, mounds: 0, lookouts: 0, returns: false, scholars: 1, thrift: 0.8, torches: false, tidy: true, digs: false, warlike: 0.3 },
  calm: { sally: 50, every: 7, armed: 0.4, odds: 0.85, flee: 0.3, least: 3, saves: true, raiders: 0, camps: false, counters: false, flanks: false, grows: 1, towns: 2, companies: 4, adds: 3, houses: 2, lingers: 15, warFrom: 17, patient: 1.25, staysHome: 0, roams: 200, boats: 1, bargains: 2, mounds: 0, lookouts: 0, returns: true, scholars: 1, thrift: 0.8, torches: false, tidy: true, digs: false, warlike: 0.3 },
  steady: { sally: 60, every: 6, armed: 0.5, odds: 0.85, flee: 0.3, least: 3, saves: true, raiders: 0, camps: false, counters: false, flanks: false, grows: 1, towns: 3, companies: 5, adds: 3, houses: 4, lingers: 13, warFrom: 14, patient: 1.1, staysHome: 0, roams: 200, boats: 1, bargains: 2, mounds: 0, lookouts: 0, returns: true, scholars: 1, thrift: 0.8, torches: false, tidy: true, digs: false, warlike: 0.6 },
  fair: { sally: 70, every: 5, armed: 0.6, odds: 0.9, flee: 0.35, least: 3, saves: true, raiders: 0, camps: false, counters: false, flanks: false, grows: 2, towns: 3, companies: 9, adds: 2, houses: 3, lingers: 13, warFrom: 13, patient: 1, staysHome: 0, roams: 240, boats: 1, bargains: 2, mounds: 0, lookouts: 0.5, returns: true, scholars: 2, thrift: 0.5, torches: true, tidy: true, digs: true, warlike: 1 },
  hard: { sally: 95, every: 3, armed: 0.8, odds: 1, flee: 0.5, least: 5.5, saves: true, raiders: 1, camps: false, counters: false, flanks: false, grows: 2, towns: 4, companies: 40, adds: 0, houses: 8, lingers: 0, warFrom: 0, patient: 1, staysHome: 0, roams: 330, boats: 1, bargains: 3, mounds: 1, lookouts: 0.5, returns: true, scholars: 2, thrift: 0.5, torches: true, tidy: true, digs: true, warlike: 1 },
  fierce: { sally: 95, every: 2, armed: 0.8, odds: 1.1, flee: 0.6, least: 5.5, saves: true, raiders: 2, camps: true, counters: true, flanks: true, grows: 3, towns: 4, companies: 40, adds: 0, houses: 8, lingers: 0, warFrom: 0, patient: 1, staysHome: 0, roams: 600, boats: 2, bargains: 6, mounds: 2, lookouts: 1, returns: true, scholars: 4, thrift: 0.35, torches: true, tidy: true, digs: true, warlike: 1 },
};
