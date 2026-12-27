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
  /** What stands in their capital from the start. */
  starts?: BuildingKind[];
}

export const PEOPLES: Record<PeopleKind, PeopleData> = {
  oru: { name: 'Oru', of: 'the river islands', way: 'They live on an island, with extra plots on rafts beside it. Hard to reach, and their Turnings take longer.', towns: ['Orumai', 'Hollin', 'Tarn', 'Sedgemoor', 'Ilwey', 'Pellan'], effects: { 'turning-time': 1.5 }, rafts: 4 },
  keth: { name: 'Keth', of: 'the high slopes', way: 'They build up a mountainside in steps. They see far from the start, but every sack of grain is carried up.', towns: ['Kethra', 'Dunmarrow', 'Skarn', 'Ossel', 'Vaith', 'Brack'], effects: {} },
  tamsi: { name: 'Tamsi', of: 'the open plain', way: 'They have no mound. Their gifts travel in wagons, so the town can move, and be robbed on the road.', towns: ['Tamsin', 'Ashfold', 'Korrel', 'Wend', 'Ulmar', 'Sarrow'], effects: {} },
  veyle: { name: 'Veyle', of: 'the harbours', way: 'Merchants call at their port, and they buy buried gifts out of old ruins. Rich, and helpless when the port is blocked.', towns: ['Vess', 'Merrow', 'Calder', 'Lisk', 'Averne', 'Thole'], effects: { 'work-grain': 0.9, 'work-timber': 0.85, 'work-clay': 0.85, 'work-metal': 0.85 }, merchants: true, buysGifts: true, starts: ['dock'] },
};
