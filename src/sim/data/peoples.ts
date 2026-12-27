import type { PeopleKind } from '../types.ts';
import type { Effects } from './effects.ts';

/** `effects` go with the nation. What goes with a town, such as rafts and wagons, follows from Town.folk. */
export interface PeopleData { name: string; of: string; way: string; towns: string[]; effects: Effects }

export const PEOPLES: Record<PeopleKind, PeopleData> = {
  oru: { name: 'Oru', of: 'the river islands', way: 'Their homes float, so they have plots out on the water as well as on the mound. Hard to reach and slow to climb.', towns: ['Orumai', 'Hollin', 'Tarn', 'Sedgemoor', 'Ilwey', 'Pellan'], effects: {} },
  keth: { name: 'Keth', of: 'the high slopes', way: 'They build up a mountainside in steps. They see far from the start, but every sack of grain is carried up.', towns: ['Kethra', 'Dunmarrow', 'Skarn', 'Ossel', 'Vaith', 'Brack'], effects: {} },
  tamsi: { name: 'Tamsi', of: 'the open plain', way: 'They have no mound. Their gifts travel in wagons, so the town can move, and be robbed on the road.', towns: ['Tamsin', 'Ashfold', 'Korrel', 'Wend', 'Ulmar', 'Sarrow'], effects: {} },
  veyle: { name: 'Veyle', of: 'the harbours', way: 'They buy gifts from other players’ ruins and ship them home. Rich, and helpless if the port is blocked.', towns: ['Vess', 'Merrow', 'Calder', 'Lisk', 'Averne', 'Thole'], effects: {} },
};
