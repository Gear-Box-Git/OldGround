/**
 * Goes through every sound with a meter: npm run listen:check. Prints one line
 * for each, with what is wrong with it if anything is, and the pairs of signals
 * that sound most alike. The limits are the ones the tests hold sounds to.
 */
import { MANNERS } from '../src/audio/ears.ts';
import { faults, pairs } from '../src/audio/check.ts';
import { measure } from '../src/audio/measure.ts';
import { BEDS, SHOTS, type Bed, type Shot } from '../src/audio/sounds.ts';

const pc = (x: number): string => `${Math.round(x * 100)}%`.padStart(4);
let bad = 0;
console.log('sound        takes  sec   level  sharp  deep  what is wrong');
for (const name of Object.keys(SHOTS) as Shot[]) {
  const m = Array.from({ length: SHOTS[name].variants }, (_, i) => measure(SHOTS[name].make(i * 101 + 7).data)), most = (f: (x: typeof m[number]) => number): number => Math.max(...m.map(f)), wrong = faults(name, m);
  bad += wrong.length;
  console.log(name.padEnd(13), String(m.length).padStart(3), m[0].seconds.toFixed(1).padStart(6), String(MANNERS[name].db).padStart(6), pc(most(x => x.sharp)).padStart(7), pc(most(x => x.deep)).padStart(5), '', wrong.join(', '));
}
for (const name of Object.keys(BEDS) as Bed[]) { const m = measure(BEDS[name](11)); console.log(name.padEnd(13), 'loop', m.seconds.toFixed(1).padStart(5), ' '.repeat(6), pc(m.sharp).padStart(7), pc(m.deep).padStart(5)); }
console.log('\nSignals most alike:');
for (const p of pairs().slice(0, 25)) console.log(p.like.toFixed(2), p.a, p.b);
process.exitCode = bad ? 1 : 0;
