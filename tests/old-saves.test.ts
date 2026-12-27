import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadMatch, saveMatch } from '../src/app/match.ts';
import { hashWorld } from '../src/sim/index.ts';
import { look } from '../tools/look.ts';

// One save of each released version since 0.3.0, of a late match between four peoples with most things in it. They are never made again: they stand for the saves that people have.
const all = new URL('./saves/', import.meta.url);

describe('saves of earlier versions', () => {
  for (const name of readdirSync(all)) it(`${name.replace('.json.gz', '')} opens and plays on`, () => {
    const m = loadMatch(gunzipSync(readFileSync(new URL(name, all))).toString()), from = m.world.tick;
    for (let i = 0; i < 1500 && !m.world.outcome; i++) {
      for (const e of m.tick()!) expect(e.type === 'rejected' ? e.reason : '').not.toBe('That order makes no sense');
      if (i === 700) expect(hashWorld(loadMatch(saveMatch(m)).world)).toBe(hashWorld(m.world));
    }
    expect(m.world.tick).toBeGreaterThan(from + 1000);
    expect(look(m.world)).toBeNull();
  }, 60_000);
});
