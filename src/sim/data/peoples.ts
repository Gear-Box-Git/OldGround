import type { BuildingKind, PeopleKind } from '../types.ts';
import type { Effects } from './effects.ts';

/** `effects` go with the nation. What goes with a town, such as rafts and wagons, follows from Town.folk. */
export interface PeopleData {
  name: string; of: string; way: string;
  /** Names for their towns. */
  towns: string[];
  effects: Effects;
  /** Plots on the water beside each town they build near some. */
  rafts?: number;
  /** Merchants from over the sea call at the docks of a town they built. */
  merchants?: boolean;
  /** They can buy buried gifts out of ruins. */
  buysGifts?: boolean;
  /** Steps cut into the slope under each town they build. They see further from it, and carry their grain up it (CLIMB in data/trek.ts). */
  steps?: number;
  /** Their towns stand on wagons: no mound, nothing to dig for, and they can move (systems/trek.ts). */
  wagons?: boolean;
  /** Everyone rides, so they need no stable to call up riders. */
  mounts?: boolean;
  /** What stands in their capital from the start. */
  starts?: BuildingKind[];
}

export const PEOPLES: Record<PeopleKind, PeopleData> = {
  oru: { name: 'Oru', of: 'the river islands', way: 'They live on an island, with extra plots on rafts beside it. Hard to reach, their Turnings take longer, they dig less metal, and what runs on fuel costs more.', towns: ['Orumai', 'Hollin', 'Tarn', 'Sedgemoor', 'Ilwey', 'Pellan'], effects: { 'found-cost': 0.9, 'turning-time': 1.1, fuel: 1.6, 'work-metal': 0.9 }, rafts: 4 },
  keth: { name: 'Keth', of: 'the high slopes', way: 'They build up a mountainside in steps. They see far from the start, but every sack of grain is carried up.', towns: ['Kethra', 'Dunmarrow', 'Skarn', 'Ossel', 'Vaith', 'Brack'], effects: {}, steps: 2 },
  tamsi: { name: 'Tamsi', of: 'the open plain', way: 'They have no mound. Their gifts travel in wagons, so the town can move, and be robbed on the road.', towns: ['Tamsin', 'Ashfold', 'Korrel', 'Wend', 'Ulmar', 'Sarrow'], effects: { 'found-cost': 0.95, 'wall-damage': 0.85, fuel: 0.7 }, wagons: true, mounts: true },
  veyle: { name: 'Veyle', of: 'the harbours', way: 'Merchants call at their port, and they buy buried gifts out of old ruins. Rich, and helpless when the port is blocked.', towns: ['Vess', 'Merrow', 'Calder', 'Lisk', 'Averne', 'Thole'], effects: { 'work-grain': 0.92, 'work-timber': 0.8, 'work-clay': 0.8, 'work-metal': 0.8 }, merchants: true, buysGifts: true, starts: ['dock'] },
};
