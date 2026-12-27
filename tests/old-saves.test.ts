import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadMatch, Match, saveMatch } from '../src/app/match.ts';
import { upToDate } from '../src/app/saves.ts';
import { faultsOf } from '../src/campaign/faults.ts';
import { chronicleRules as rules } from '../src/campaign/rules.ts';
import { hashWorld } from '../src/sim/index.ts';
import { look } from '../tools/look.ts';

// One save of each released version since 0.3.0, of a late match with most things in it (0.4.0: the fifth of a Chronicle). `stories` holds a Chronicle as each version kept it, between two matches. They are never made again: they stand for the saves that people have.
const all = new URL('./saves/', import.meta.url), stories = new URL('./saves/stories/', import.meta.url), files = (at: URL): string[] => readdirSync(at).filter(f => f.endsWith('.gz'));

describe('saves of earlier versions', () => {
  for (const name of files(all)) it(`${name.replace('.json.gz', '')} opens and plays on`, () => {
    const m = loadMatch(gunzipSync(readFileSync(new URL(name, all))).toString()), from = m.world.tick;
    for (let i = 0; i < 1500 && !m.world.outcome; i++) {
      for (const e of m.tick()!) expect(e.type === 'rejected' ? e.reason : '').not.toBe('That order makes no sense');
      if (i === 700) expect(hashWorld(loadMatch(saveMatch(m)).world)).toBe(hashWorld(m.world));
    }
    expect(m.world.tick).toBeGreaterThan(from + 1000);
    expect(look(m.world)).toBeNull();
  }, 60_000);

  for (const name of files(stories)) it(`the Chronicle of ${name.replace('.json.gz', '')} goes on`, () => {
    const c = upToDate(JSON.parse(gunzipSync(readFileSync(new URL(name, stories))).toString()))!;
    expect(faultsOf(c)).toEqual([]);
    const m = new Match(rules.matchFor(c, c.marches[0].id));
    for (let i = 0; i < 300; i++) m.tick();
    expect(look(m.world)).toBeNull();
  }, 60_000);
});
