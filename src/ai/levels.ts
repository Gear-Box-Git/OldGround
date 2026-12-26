import { T } from './tmp.ts';
/** What sets easy, fair and hard apart: how often they think and what they know how to do. Nobody gets extra goods or sight. */
export type Difficulty = 'easy' | 'fair' | 'hard';

export interface Level {
  /** Seconds between thoughts. */
  every: number;
  /** Share of a nation's people it is willing to keep under arms. */
  armed: number;
  /** Marches when it has this share of the army it wants. */
  gathered: number;
  /** Fights when it is this many times as strong as the enemies it can see, and turns back below `flee`. */
  odds: number;
  flee: number;
  /** Puts goods aside for what matters most instead of spending on whatever it can afford. */
  saves: boolean;
  /** Companies of riders sent out to raid. */
  raiders: number;
  /** Gathers at a camp near the enemy, and waits there for rams or an open gate. */
  camps: boolean;
  /** Calls up what beats the companies it has seen. */
  counters: boolean;
  /** Sends riders round to the back of a line. */
  flanks: boolean;
  /** Knows that people arrive town by town, so it digs wells and founds towns before anything else. */
  grows: boolean;
  /** The most towns and companies it keeps, whatever it could afford. */
  towns: number;
  companies: number;
  /** Minute of the match before which it never marches on a town, and the share of its army that stays behind when it does. */
  warFrom: number;
  staysHome: number;
  /** Mends walls, and sends soldiers to the fields when people are short. */
  tidy: boolean;
}

export const LEVELS: Record<Difficulty, Level> = {
  easy: { every: 6, armed: 0.3, gathered: 0.9, odds: 0.8, flee: 0.2, saves: false, raiders: 0, camps: false, counters: false, flanks: false, grows: false, towns: 2, companies: 4, warFrom: 12, staysHome: 0.34, tidy: false },
  fair: { every: 3, armed: 0.8, gathered: 0.85, odds: 1, flee: 0.5, saves: true, raiders: 1, camps: false, counters: false, flanks: false, grows: false, towns: 4, companies: 40, warFrom: 0, staysHome: 0, tidy: true },
  hard: { every: 1, armed: 0.8, gathered: 0.8, odds: 1.1, flee: 0.6, saves: true, raiders: 2, camps: true, counters: true, flanks: true, grows: true, towns: 4, companies: 40, warFrom: 0, staysHome: 0, tidy: true },
};
Object.assign(LEVELS.hard, T.hard ?? {}); Object.assign(LEVELS.fair, T.fair ?? {}); Object.assign(LEVELS.easy, T.easy ?? {});
