/** Makes every sound once, in the background, so neither the download nor the first frame has to carry them. */
import { loudness } from './dsp.ts';
import { BAND, makeNote, samplesOf } from './instruments.ts';
import { BEDS, SHOTS, type Bed, type Shot } from './sounds.ts';

export type Forged =
  | { kind: 'shot'; name: Shot; takes: Float32Array<ArrayBuffer>[]; loud: number[] }
  | { kind: 'note'; who: number; midi: number; data: Float32Array<ArrayBuffer>; loud: number }
  | { kind: 'bed'; name: Bed; sides: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] };

/** What a player needs first comes first: the quiet land, then answers to clicks, then war. */
export function* forge(): Generator<Forged> {
  const bed = (name: Bed): Forged => ({ kind: 'bed', name, sides: [BEDS[name](11), BEDS[name](29)] });
  const shot = (name: Shot): Forged => {
    const takes = Array.from({ length: SHOTS[name].variants }, (_, i) => SHOTS[name].make(i * 101 + 7).data);
    return { kind: 'shot', name, takes, loud: takes.map(loudness) };
  };
  const soon: Shot[] = ['click', 'refuse', 'march', 'charge', 'bird', 'chop', 'pick', 'reap', 'hammer', 'built', 'goods'];
  /** Every note of an instrument at once: with half of them, it would play out of tune. */
  const player = function* (who: number): Generator<Forged> { for (const midi of samplesOf(BAND[who])) { const { data } = makeNote(who, midi); yield { kind: 'note', who, midi, data, loud: loudness(data) }; } };
  yield bed('wind');
  yield* player(0);
  for (const s of soon) yield shot(s);
  yield bed('meadow'); yield bed('water');
  const late: Shot[] = ['victory', 'defeat', 'cheer'];
  for (const s of Object.keys(SHOTS) as Shot[]) if (!soon.includes(s) && !late.includes(s)) yield shot(s);
  for (const b of Object.keys(BEDS) as Bed[]) if (!['wind', 'meadow', 'water'].includes(b)) yield bed(b);
  for (let who = 1; who < BAND.length; who++) yield* player(who);
  for (const s of late) yield shot(s);
}
