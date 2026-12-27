import { readdirSync, readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { expect, test } from 'vitest';
import { Match } from '../src/app/match.ts';
import { ReplayTurns, type LocalTurns } from '../src/net/turns.ts';
import { hashWorld, loadWorld, makeContext, saveWorld, step } from '../src/sim/index.ts';
import { dcos, dsin } from '../src/sim/core/dmath.ts';
import { botMatch } from './helpers.ts';

const files = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? files(p) : [p]; });

test('the simulation uses nothing that differs between machines, and imports nothing outside itself', () => {
  for (const f of files('src/sim')) {
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code, f).not.toMatch(/Math\.(sin|cos|tan|atan2?|asin|acos|exp|log\w*|pow|hypot|cbrt|random)\b|\bDate\b|performance\.|\*\*|\bwindow\b|\bdocument\b|localeCompare/);
    for (const [, from] of code.matchAll(/from '([^']+)'/g)) {
      expect(from, f).toMatch(/^\./);
      expect(posix.join(f, '..', from), f).toMatch(/^src\/sim\//);
    }
  }
});

test('home-made sine and cosine are close to the real ones', () => {
  for (let a = -20; a < 20; a += 0.37) { expect(dsin(a)).toBeCloseTo(Math.sin(a), 6); expect(dcos(a)).toBeCloseTo(Math.cos(a), 6); }
});

test('a replay ends in the same world as the match it came from', () => {
  const a = botMatch(11);
  for (let i = 0; i < 4500; i++) a.tick();
  const b = new Match(a.world.config, { turns: new ReplayTurns((a.turns as LocalTurns).recording), bots: false });
  for (let i = 0; i < 4500; i++) b.tick();
  expect(hashWorld(b.world)).toBe(hashWorld(a.world));
});

test('a loaded save plays on exactly like the original', () => {
  const a = botMatch(5);
  for (let i = 0; i < 6000; i++) a.tick();
  const copy = loadWorld(saveWorld(a.world)), ctx = makeContext();
  expect(hashWorld(copy)).toBe(hashWorld(a.world));
  for (let i = 0; i < 600; i++) { step(a.world, [], a.ctx); step(copy, [], ctx); }
  expect(hashWorld(copy)).toBe(hashWorld(a.world));
});
