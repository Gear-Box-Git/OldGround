/** The clear colours have to stay apart for eyes that see red, green or blue weakly, or not at all. */
import { afterEach, expect, test } from 'vitest';
import { TEAMS, teamColours } from '../src/render/palette.ts';

type Rgb = [number, number, number];
const linear = (hex: number): Rgb => [16, 8, 0].map(s => { const c = ((hex >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as Rgb;
const times = (m: readonly number[], [r, g, b]: Rgb): Rgb => [0, 3, 6].map(i => m[i] * r + m[i + 1] * g + m[i + 2] * b) as Rgb;
/** Machado, Oliveira and Fernandes (2009), at full strength, on linear light. */
const EYES: Record<string, readonly number[]> = {
  usual: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  'no red': [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  'no green': [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  'no blue': [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
const oklab = (c: Rgb): Rgb => times([0.2104542553, 0.793617785, -0.0040720468, 1.9779984951, -2.428592205, 0.4505937099, 0.0259040371, 0.7827717662, -0.808675766],
  times([0.4122214708, 0.5363325363, 0.0514459929, 0.2119034982, 0.6806995451, 0.1073969566, 0.0883024619, 0.2817188376, 0.6299787005], c.map(v => Math.max(0, Math.min(1, v))) as Rgb).map(Math.cbrt) as Rgb);
/** How far apart the two nearest colours are. */
function nearest(colours: readonly number[], eye: readonly number[]): number {
  const seen = colours.map(c => oklab(times(eye, linear(c))));
  let least = Infinity;
  seen.forEach((a, i) => { for (const b of seen.slice(i + 1)) least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); });
  return least;
}

afterEach(() => { teamColours('painted'); });

test.each(Object.keys(EYES))('eight nations in clear colours stay apart for eyes: %s', eye => {
  teamColours('clear');
  expect(nearest(TEAMS.map(t => t.cloth), EYES[eye])).toBeGreaterThan(0.08);
  expect(nearest(TEAMS.map(t => t.glow), EYES[eye])).toBeGreaterThan(0.06);
});

test('the painted colours come back unchanged', () => {
  const before = structuredClone(TEAMS);
  teamColours('clear'); expect(TEAMS).not.toEqual(before);
  teamColours('painted'); expect(TEAMS).toEqual(before);
});
