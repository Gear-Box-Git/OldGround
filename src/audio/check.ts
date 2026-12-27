/** What every sound is held to. `npm run listen:check` prints it, and the tests refuse a sound that breaks it. */
import { MANNERS } from './ears.ts';
import { alike, measure, type Measure } from './measure.ts';
import { SHOTS, type Shot } from './sounds.ts';

export const LIMITS = {
  /** Share of what is heard in the band that tires ears, for sounds that come often and for news. */
  sharp: 0.45,
  /** Share of a signal that a laptop cannot play. */
  deep: 0.7,
  /** Two takes of one sound more alike than this repeat like a machine. */
  takes: 0.975,
  /** Two signals more alike than this can be taken for one another. */
  signals: 0.75,
};

export function faults(name: Shot, m: readonly Measure[]): string[] {
  const out: string[] = [], how = MANNERS[name];
  if (m.some(x => x.peak > 1 || x.flat > 2)) out.push('cut off at the top');
  if (m.some(x => x.sharp > LIMITS.sharp) && how.db > -20) out.push('sharp');
  if (how.size === 'news' && m.some(x => x.deep > LIMITS.deep)) out.push('lost on a small loudspeaker');
  for (let i = 0; i < m.length; i++) for (let j = 0; j < i; j++) if (alike(m[i], m[j]) > LIMITS.takes) out.push(`takes ${j + 1} and ${i + 1} are the same`);
  return out;
}

/** Every two signals, the most alike first. */
export function pairs(): { a: Shot; b: Shot; like: number }[] {
  const names = (Object.keys(SHOTS) as Shot[]).filter(n => MANNERS[n].size === 'news'), made = new Map(names.map(n => [n, measure(SHOTS[n].make(7).data)])), out: { a: Shot; b: Shot; like: number }[] = [];
  names.forEach((a, i) => { for (const b of names.slice(0, i)) out.push({ a, b, like: alike(made.get(a)!, made.get(b)!) }); });
  return out.sort((x, y) => y.like - x.like);
}
