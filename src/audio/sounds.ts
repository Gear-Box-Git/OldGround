/**
 * Every sound in the world, as a recipe. Nothing here is recorded or borrowed:
 * each one is built from struck modes, filtered noise and made-up throats.
 *
 * SHOTS are heard once and have a few variants each, so nothing repeats like a
 * machine. BEDS go round for ever and are turned up and down.
 */
import { dice, Filter, held, loop, RATE, swell, Tape, type Dice, type Mode } from './dsp.ts';

const TAU = Math.PI * 2;
const between = (roll: Dice, a: number, b: number): number => a + (b - a) * roll();

// ---------------------------------------------------------------- materials

const wood = (hz: number, k = 1): Mode[] => [[hz, 0.12 * k, 1], [hz * 2.57, 0.07 * k, 0.6], [hz * 4.9, 0.04 * k, 0.35], [hz * 7.3, 0.02 * k, 0.2]];
const stone = (hz: number): Mode[] => [[hz, 0.06, 1], [hz * 1.83, 0.05, 0.8], [hz * 3.1, 0.035, 0.6], [hz * 4.6, 0.02, 0.5]];
const iron = (hz: number, k = 1): Mode[] => [[hz, 0.5 * k, 0.5], [hz * 1.51, 0.42 * k, 0.6], [hz * 2.33, 0.3 * k, 0.7], [hz * 3.47, 0.2 * k, 0.5], [hz * 4.71, 0.12 * k, 0.4], [hz * 6.2, 0.07 * k, 0.3]];
const pot = (hz: number): Mode[] => [[hz, 0.22, 1], [hz * 2.1, 0.14, 0.5], [hz * 3.4, 0.08, 0.3], [hz * 5.2, 0.04, 0.2]];
const skin = (hz: number, k = 1): Mode[] => [[hz, 0.55 * k, 1], [hz * 1.59, 0.3 * k, 0.5], [hz * 2.14, 0.22 * k, 0.35], [hz * 2.65, 0.16 * k, 0.25], [hz * 3.6, 0.1 * k, 0.15]];
/** Bells have a hum an octave down and a minor third, which is what makes them sound like bells. */
export const bronze = (hz: number, k = 1): Mode[] => [[hz * 0.5, 5 * k, 0.55], [hz, 4 * k, 0.8], [hz * 1.19, 3 * k, 0.55], [hz * 1.5, 2.2 * k, 0.4], [hz * 2, 2.4 * k, 0.6], [hz * 2.52, 1.2 * k, 0.3], [hz * 3.01, 1 * k, 0.25], [hz * 4.1, 0.6 * k, 0.18], [hz * 5.4, 0.35 * k, 0.12]];
const gong = (hz: number): Mode[] => [[hz, 6, 1], [hz * 1.03, 5.5, 0.6], [hz * 1.48, 4, 0.5], [hz * 2.09, 3.2, 0.5], [hz * 2.74, 2.4, 0.35], [hz * 3.61, 1.8, 0.3], [hz * 4.9, 1, 0.2], [hz * 6.7, 0.6, 0.15]];

/** A cow horn: buzzes into brightness as the breath arrives. */
function horn(tape: Tape, at: number, hz: number, length: number, amp: number, hard = 1, from = 0.94): void {
  tape.sing(at, {
    hz: t => hz * (from + (1 - from) * Math.min(1, t / 0.09)) * (1 + 0.004 * Math.sin(TAU * 5.1 * t) * Math.min(1, t / 0.5)) * (t > length - 0.12 ? 1 - (t - length + 0.12) * 0.25 : 1),
    length, amp, count: 14, attack: 0.05, release: 0.14,
    harmonics: (n, t) => Math.exp(-(n - 1) * (0.75 - 0.42 * hard * Math.min(1, t / 0.16))) * (n === 1 ? 0.7 : 1),
  });
}

/** One throat. Vowels are three peaks; `rough` is how hard it is shouting. */
function throat(tape: Tape, roll: Dice, at: number, hz: number, length: number, amp: number, vowel: readonly [number, number, number], rough: number, fall = 0.8): void {
  const wobble = between(roll, 4, 7), lean = roll() * TAU;
  tape.sing(at, {
    hz: t => hz * (1 + (fall - 1) * (t / length) ** 1.6) * (1 + 0.025 * Math.sin(TAU * wobble * t + lean) + rough * 0.03 * (roll() - 0.5)),
    length, amp, count: 22, attack: 0.04 + 0.05 * roll(), release: Math.min(length * 0.5, 0.25),
    harmonics: n => { const f = n * hz; let a = 0; vowel.forEach((v, i) => { const w = 90 + v * 0.09; a += [1, 0.6, 0.35][i] / (1 + ((f - v) / w) ** 2); }); return a * n ** (-0.55 + rough * 0.3); },
  });
}
const AH = [720, 1180, 2550] as const, OH = [480, 860, 2450] as const, EH = [560, 1720, 2500] as const, MM = [280, 1050, 2200] as const;

// ---------------------------------------------------------------- heard once

const made = (seconds: number, make: (t: Tape, roll: Dice) => void, peak = 0.9): ((seed: number) => Tape) => seed => { const t = new Tape(seconds); make(t, dice(seed)); return t.finish(peak); };

interface Recipe { variants: number; make: (seed: number) => Tape }

const S = {
  // Work on the land
  chop: { variants: 4, make: made(0.4, (t, r) => { t.strike(0.002, wood(between(r, 210, 290), 1.3), 1).rush(0, r, { from: 2600, to: 700, decay: 0.05, amp: 1.1 }); if (r() < 0.6) t.rush(0.09, r, { from: 3200, decay: 0.12, amp: 0.12 }); }) },
  pick: { variants: 4, make: made(0.45, (t, r) => { t.strike(0.001, iron(between(r, 1250, 1600), 0.35), 0.5).strike(0, stone(between(r, 330, 460)), 1).rush(0, r, { from: 4200, to: 1800, decay: 0.06, amp: 0.8 }); for (let i = 0; i < 4; i++) t.strike(between(r, 0.08, 0.3), stone(between(r, 700, 1500)), 0.12); }) },
  reap: { variants: 4, make: made(0.6, (t, r) => { const slow = between(r, 0.7, 1.5), strokes = r() < 0.4 ? 2 : 1; for (let k = 0; k < strokes; k++) t.rush(k * 0.24, r, { from: between(r, 1200, 1900), to: between(r, 2600, 4200), sharp: 1.1, attack: 0.12 * slow, decay: 0.2 * slow, amp: 1 - k * 0.35 }); for (let i = 0; i < 9; i++) t.rush(between(r, 0.08, 0.38), r, { from: between(r, 1800, 4200), decay: 0.03, amp: 0.35 }); t.filter(3600); }) },
  hammer: { variants: 4, make: made(0.35, (t, r) => t.strike(0, wood(between(r, 420, 560), 0.8), 1).strike(0, iron(between(r, 2100, 2600), 0.12), 0.35).rush(0, r, { from: 3000, decay: 0.02, amp: 0.7 })) },
  goods: { variants: 3, make: made(0.7, (t, r) => { for (let i = 0; i < 3; i++) { const at = i * 0.12 + r() * 0.05; t.strike(at, pot(between(r, 380, 620)), 0.8 - i * 0.15).rush(at, r, { from: 900, decay: 0.08, amp: 0.5, pass: 'low' }); } }) },
  bird: { variants: 6, make: made(1.1, (t, r) => {
    const top = between(r, 2600, 4300), n = 2 + Math.floor(r() * 4), gap = between(r, 0.1, 0.2), bend = between(r, -0.3, 0.35);
    for (let i = 0; i < n; i++) t.sing(0.01 + i * gap, { hz: q => top * (1 + bend * Math.sin((q / gap) * 3) - i * 0.03), length: gap * between(r, 0.5, 0.85), amp: 0.8 - i * 0.08, count: 2, attack: 0.012, release: 0.03, harmonics: k => (k === 1 ? 1 : 0.12) });
  }, 0.7) },

  // Fighting
  clash: { variants: 7, make: made(0.8, (t, r) => {
    const hits = 2 + Math.floor(r() * 2);
    for (let i = 0; i < hits; i++) {
      const at = i * between(r, 0.09, 0.17);
      if (r() < 0.62) t.strike(at, iron(between(r, 780, 1500), between(r, 0.4, 0.8)), 0.55).rush(at, r, { from: 5200, decay: 0.03, amp: 0.7 });
      t.strike(at, wood(between(r, 140, 230), 1.2), 0.9).rush(at, r, { from: 900, to: 350, decay: 0.08, amp: 0.8 });
    }
    throat(t, r, between(r, 0.02, 0.2), between(r, 130, 210), between(r, 0.18, 0.32), 0.5, r() < 0.5 ? AH : EH, 1, 0.75);
  }) },
  arrows: { variants: 4, make: made(1.3, (t, r) => {
    for (let i = 0; i < 9; i++) t.pluck(r() * 0.22, between(r, 95, 150), 0.12, 0.45, r, 0.7);
    for (let i = 0; i < 14; i++) t.rush(0.06 + r() * 0.3, r, { from: between(r, 3800, 6200), to: between(r, 1400, 2200), sharp: 2.2, attack: 0.09, decay: between(r, 0.3, 0.55), amp: 0.42 });
    for (let i = 0; i < 9; i++) t.strike(between(r, 0.65, 1.1), wood(between(r, 260, 480), 0.5), 0.3);
    t.filter(2100);
  }) },
  sling: { variants: 4, make: made(1.6, (t, r) => { const hz = between(r, 78, 122), arm = between(r, 0.5, 0.95); t.strike(0, wood(hz, 2.4), 0.8).strike(0.004, wood(hz * between(r, 2.7, 3.6), 1.8), 0.6).strike(0.02, skin(between(r, 56, 72)), 0.5).rush(between(r, 0.02, 0.07), r, { from: between(r, 380, 620), to: between(r, 1100, 1900), sharp: 1.6, attack: arm * 0.25, decay: arm, amp: 0.9 }).rush(0, r, { from: 2000, decay: 0.05, amp: 0.4 }); creak(t, r, arm * 0.6, between(r, 0.15, 0.4), between(r, 120, 200), 0.3); }) },
  muskets: { variants: 3, make: made(1.4, (t, r) => { for (let i = 0; i < 12; i++) { const at = r() ** 1.4 * 0.5; t.rush(at, r, { from: 2600, to: 420, sharp: 0.5, attack: 0.0006, decay: 0.16, amp: 0.6 }).strike(at, [[between(r, 120, 170), 0.12, 0.6]]); } t.rush(0.05, r, { from: 420, decay: 1.1, amp: 0.18, pass: 'low' }).warm(1.6).filter(2300); }) },
  cannon: { variants: 4, make: made(2.6, (t, r) => { const roll = between(r, 0.8, 2.4), hz = between(r, 44, 58); t.strike(0, [[hz, 0.6, 0.9], [hz * 1.9, 0.35, 0.8], [between(r, 140, 200), 0.2, 0.9], [between(r, 260, 340), 0.1, 0.5]]).rush(0, r, { from: between(r, 1500, 2600), to: between(r, 170, 260), sharp: 0.5, attack: 0.001, decay: between(r, 0.3, 0.9), amp: between(r, 1.3, 2), pass: 'low' }).rush(0.05, r, { from: between(r, 280, 640), to: 150, decay: roll, attack: 0.05, amp: 0.6 }); if (r() < 0.6) t.rush(between(r, 0.3, 0.6), r, { from: 500, to: 180, attack: 0.06, decay: 1.1, amp: 0.3 }); t.warm(1.8); }) },
  /** Drier and quicker than muskets: a crackle along the line, each with a crack at its head. */
  rifles: { variants: 4, make: made(1.3, (t, r) => { for (let i = 0; i < 11; i++) { const at = r() ** 1.2 * 0.6; t.rush(at, r, { from: 5200, to: 900, sharp: 0.6, attack: 0.0004, decay: 0.09, amp: 0.75 }).rush(at + 0.012, r, { from: 900, to: 300, decay: 0.2, amp: 0.3 }).strike(at, [[between(r, 170, 230), 0.07, 0.5]]); } t.rush(0.05, r, { from: 600, decay: 1, amp: 0.1, pass: 'low' }).warm(1.4).filter(2700); }) },
  /** Two guns that take turns, eleven rounds a second. */
  machine: { variants: 5, make: made(1.5, (t, r) => { const guns = r() < 0.35 ? 1 : 2; for (let g = 0; g < guns; g++) { const from = g * between(r, 0.3, 0.7), gap = between(r, 0.078, 0.112), tone = between(r, 140, 230), rounds = 4 + Math.floor(r() * 7); for (let i = 0; i < rounds; i++) { const at = from + i * gap * between(r, 0.96, 1.04); if (at < 1.35) t.rush(at, r, { from: 2600, to: 600, sharp: 0.7, attack: 0.0005, decay: 0.07, amp: between(r, 0.45, 0.7) }).strike(at, [[tone, 0.06, 0.65], [tone * 2.4, 0.03, 0.35]]).strike(at + 0.03, iron(2300, 0.05), 0.06); } } t.warm(1.5).filter(2500); }) },
  /** A long steel barrel: a hard slap, then the ring of the breech. */
  tankgun: { variants: 4, make: made(2.1, (t, r) => { const hz = between(r, 56, 74); t.rush(0, r, { from: between(r, 2200, 3200), to: between(r, 260, 420), sharp: 0.5, attack: 0.0006, decay: between(r, 0.16, 0.3), amp: 1.5 }).strike(0, [[hz, 0.4, 0.8], [hz * 2.1, 0.2, 0.9], [hz * 4.3, 0.1, 0.6]]).rush(0.03, r, { from: between(r, 380, 620), to: 160, decay: between(r, 1, 1.9), attack: 0.03, amp: 0.55 }).strike(between(r, 0.34, 0.6), iron(between(r, 640, 900), 0.35), 0.16).warm(1.9).filter(2600); }) },
  /** Fire leaving a tube, a hiss that climbs away, and the far end of it. */
  rocket: { variants: 4, make: made(2.6, (t, r) => { const fly = between(r, 0.7, 1.35); t.rush(0, r, { from: between(r, 500, 850), to: between(r, 2300, 3300), sharp: 0.7, attack: 0.05, decay: fly * 1.1, amp: 1.1 }).rush(0, r, { from: 240, to: 120, attack: 0.02, decay: 0.6, amp: 1, pass: 'low' }).rush(fly, r, { from: between(r, 1000, 1700), to: 150, attack: 0.002, decay: between(r, 0.6, 1.1), amp: 1, pass: 'low' }).strike(fly, [[between(r, 56, 80), 0.4, 0.7], [between(r, 150, 210), 0.15, 0.6]]).warm(1.4); }) },
  /** A shell comes down: earth goes up, and patters back. */
  blast: { variants: 4, make: made(2.6, (t, r) => { const at = 0.5; t.strike(at, [[between(r, 42, 56), 0.5, 0.9], [between(r, 84, 110), 0.3, 0.7], [between(r, 170, 230), 0.14, 0.7]]).rush(at, r, { from: between(r, 1400, 2200), to: 190, sharp: 0.5, attack: 0.002, decay: between(r, 0.6, 1), amp: 1.7, pass: 'low' }).rush(at, r, { from: 420, to: 190, attack: 0.01, decay: 0.9, amp: 0.7 }); for (let i = 0; i < 26; i++) t.rush(at + 0.35 + r() * 1.3, r, { from: between(r, 500, 1700), decay: between(r, 0.03, 0.08), amp: 0.22 * r() }); t.warm(1.6); }) },
  /** A bomb falls with a whistle. */
  bomb: { variants: 3, make: made(3.2, (t, r) => { const top = between(r, 860, 1300), hits = between(r, 0.85, 1.35); t.sing(0, { hz: q => top * (1 - q * 0.42), length: hits, amp: 0.22, count: 2, attack: 0.25, release: 0.05, harmonics: n => (n === 1 ? 1 : 0.15) }).rush(0, r, { from: 2200, to: 1100, sharp: 2, attack: 0.5, decay: 0.6, amp: 0.3 }).strike(hits, [[between(r, 42, 52), 0.7, 1], [between(r, 88, 110), 0.3, 0.7], [190, 0.15, 0.6]]).rush(hits, r, { from: between(r, 1300, 2000), to: 120, sharp: 0.5, attack: 0.002, decay: between(r, 0.9, 1.6), amp: 1.5, pass: 'low' }).warm(1.6); }) },
  /** Steam through a brass whistle: three notes that never quite agree. */
  whistle: { variants: 3, make: made(1.9, (t, r) => { const k = between(r, 0.86, 1.08), blows: [number, number][] = r() < 0.55 ? [[0.02, between(r, 0.9, 1.4)]] : [[0.02, 0.32], [0.5, between(r, 0.8, 1.2)]]; for (const [at, long] of blows) { for (const hz of [587, 740, 880]) t.sing(at + r() * 0.03, { hz: q => hz * k * (0.95 + 0.05 * Math.min(1, q / 0.12)) * (1 + 0.004 * Math.sin(TAU * 6 * q)), length: long, amp: 0.3, count: 3, attack: 0.05, release: Math.min(0.3, long / 3), harmonics: n => [1, 0.3, 0.12][n - 1] }); t.rush(at, r, { from: 2900, sharp: 0.9, attack: 0.05, decay: long, amp: 0.35 }); } }, 0.7) },
  stones: { variants: 3, make: made(0.9, (t, r) => { for (let i = 0; i < 9; i++) { const at = r() * 0.6; t.strike(at, stone(between(r, 210, 520)), 0.6).rush(at, r, { from: between(r, 900, 1800), decay: 0.05, amp: 0.4 }); } }) },
  wall: { variants: 4, make: made(1, (t, r) => { t.strike(0, skin(between(r, 76, 100), 0.6), 0.7).strike(0, stone(between(r, 170, 240)), 1.3).rush(0, r, { from: 1200, to: 300, decay: 0.16, amp: 1 }); for (let i = 0; i < 7; i++) t.strike(between(r, 0.12, 0.7), stone(between(r, 450, 1300)), 0.16 * r()); }) },
  breach: { variants: 2, make: made(3.2, (t, r) => {
    t.strike(0, skin(48, 2), 1.4).rush(0, r, { from: 700, to: 110, attack: 0.05, decay: 2.6, amp: 1.5, pass: 'low' });
    for (let i = 0; i < 46; i++) { const at = 0.05 + r() ** 1.7 * 2.2, k = 1 - at / 3; t.strike(at, stone(between(r, 110, 650)), 0.65 * k).rush(at, r, { from: between(r, 500, 1700), decay: 0.09, amp: 0.5 * k }); }
    t.warm(1.5);
  }) },
  rout: { variants: 3, make: made(1.7, (t, r) => { for (let i = 0; i < 9; i++) throat(t, r, r() * 0.45, between(r, 150, 290), between(r, 0.5, 1.1), 0.35, r() < 0.6 ? AH : OH, 1, between(r, 0.45, 0.65)); t.rush(0.1, r, { from: 700, attack: 0.2, decay: 1.2, amp: 0.15 }); }) },
  cheer: { variants: 2, make: made(2, (t, r) => { for (let i = 0; i < 14; i++) throat(t, r, r() * 0.3, between(r, 140, 270), between(r, 0.7, 1.4), 0.3, r() < 0.5 ? AH : OH, 0.7, between(r, 0.92, 1.12)); }) },
  crash: { variants: 2, make: made(1.3, (t, r) => { for (let i = 0; i < 8; i++) { const at = r() ** 1.5 * 0.5; t.strike(at, wood(between(r, 150, 420), 1.6), 0.8).rush(at, r, { from: between(r, 900, 2600), decay: 0.07, amp: 0.7 }); } t.strike(0.35, pot(420), 0.4).strike(0.5, pot(560), 0.3); }) },

  // Signals: news for you, wherever you look
  /** A watchman's cry, and then his horn. */
  alarm: { variants: 1, make: made(3, (t, r) => { throat(t, r, 0, 262, 0.2, 0.6, AH, 0.8, 1.05); throat(t, r, 0.2, 330, 0.42, 0.75, OH, 0.8, 0.86); for (const [at, l] of [[0.5, 0.34], [0.95, 0.34], [1.4, 1.3]]) { horn(t, at, 147, l, 0.8, 1.15); horn(t, at + 0.012, 220.5, l, 0.42, 1); t.strike(at, skin(98), 0.9).rush(at, r, { from: 500, decay: 0.1, amp: 0.3 }); } }) },
  /** An iron bar beaten round a hoop as fast as an arm can, and men shouting under it. */
  storming: { variants: 1, make: made(2.6, (t, r) => { for (let i = 0; i < 17; i++) t.strike(i * 0.115 + r() * 0.01, iron(i % 2 ? 640 : 760, 0.28), i % 2 ? 0.7 : 1); for (let i = 0; i < 5; i++) throat(t, r, between(r, 0.1, 1.2), between(r, 170, 250), between(r, 0.3, 0.6), 0.22, AH, 1, 0.8); }) },
  raid: { variants: 1, make: made(1.3, t => { for (const at of [0, 0.11, 0.22]) t.strike(at, wood(620, 1.2), 0.7); horn(t, 0.34, 294, 0.24, 0.6); horn(t, 0.6, 220, 0.55, 0.6); }) },
  /** The town's great bell calls everybody inside the walls, and two lighter ones let them out again. */
  toll: { variants: 1, make: made(6.5, (t, r) => { for (let i = 0; i < 4; i++) t.strike(i * 0.95, bronze(196, 0.9), 0.62, 0.003).strike(i * 0.95 + 0.47, bronze(247, 0.8), 0.4, 0.003).rush(i * 0.95, r, { from: 1800, decay: 0.03, amp: 0.15 }); }) },
  clear: { variants: 1, make: made(3.4, t => { for (const [i, hz] of [494, 659, 494, 659, 988].entries()) t.strike(i * 0.36, bronze(hz, 0.42), 0.42); }) },
  /** Bolts drawn and shut again along a row of men, then a drum. */
  refit: { variants: 1, make: made(1.5, (t, r) => { for (let i = 0; i < 7; i++) { const at = i * 0.07 + r() * 0.015; t.strike(at, iron(between(r, 1500, 2100), 0.1), 0.4).strike(at + 0.045, wood(between(r, 380, 460), 0.5), 0.5); } for (const at of [0.68, 0.8]) t.strike(at, skin(118, 0.7), 0.8).rush(at, r, { from: 1800, decay: 0.04, amp: 0.2 }); t.strike(0.8, bronze(587, 0.16), 0.3); }) },
  /** The last few coins in a wide bowl. */
  unpaid: { variants: 1, make: made(1.6, (t, r) => { for (const at of [0, 0.16, 0.5]) t.strike(at, iron(between(r, 2300, 2900), 0.35), 0.35).strike(at, pot(between(r, 640, 720)), 0.3); reed(t, 0.75, 294, 0.3, 0.45); reed(t, 1.05, 262, 0.5, 0.45); }) },
  hungry: { variants: 1, make: made(1.5, t => { t.strike(0, pot(294), 0.7).strike(0.22, pot(262), 0.6); reed(t, 0.45, 349, 0.38, 0.5); reed(t, 0.83, 294, 0.6, 0.5); }) },
  routed: { variants: 1, make: made(1.7, (t, r) => { for (const [at, hz, l] of [[0, 330, 0.17], [0.19, 294, 0.17], [0.38, 247, 0.17], [0.57, 196, 0.8]]) horn(t, at, hz, l, 0.6, 0.6); for (let i = 0; i < 9; i++) t.strike(0.62 + i * 0.09 + r() * 0.03, skin(between(r, 120, 150), 0.3), 0.5 - i * 0.045); }) },
  ready: { variants: 1, make: made(1.5, (t, r) => { for (let i = 0; i < 8; i++) t.strike(i * 0.055, skin(118, 0.5), 0.25 + i * 0.06).rush(i * 0.055, r, { from: 1800, decay: 0.03, amp: 0.12 }); horn(t, 0.45, 220, 0.22, 0.5); horn(t, 0.68, 294, 0.6, 0.55); }) },
  built: { variants: 1, make: made(1.2, t => { for (const [i, at] of [0, 0.13, 0.26].entries()) t.strike(at, wood([392, 440, 587][i], 1.6), 0.7); t.strike(0.26, bronze(587, 0.16), 0.35); }) },
  founded: { variants: 1, make: made(2.4, (t, r) => { t.strike(0, skin(82), 1).rush(0, r, { from: 600, decay: 0.12, amp: 0.3 }); reed(t, 0.2, 440, 0.4, 0.45); reed(t, 0.62, 587, 0.3, 0.45); reed(t, 0.94, 659, 1, 0.45); }) },
  lane: { variants: 1, make: made(0.9, (t, r) => { for (const at of [0, 0.16, 0.27]) t.strike(at, stone(320), 0.7).rush(at, r, { from: 1500, decay: 0.05, amp: 0.35 }); t.strike(0.42, pot(587), 0.5); }) },
  full: { variants: 1, make: made(1.1, (t, r) => { creak(t, r, 0, 0.5, 190, 0.7); t.strike(0.55, wood(247, 1.5), 0.6).strike(0.72, wood(208, 1.5), 0.6); }) },
  turning: { variants: 1, make: made(6, (t, r) => t.strike(0, gong(98), 0.6, 0.02).strike(0.5, gong(147), 0.5, 0.02).strike(1, gong(220), 0.2, 0.02).rush(0, r, { from: 160, to: 620, attack: 1.8, decay: 3.8, amp: 1.1 })) },
  turned: { variants: 1, make: made(6.5, (t, r) => {
    t.strike(0, gong(98), 0.4, 0.01).strike(0, skin(82, 1.4), 0.9).rush(0, r, { from: 900, to: 180, attack: 0.02, decay: 2.2, amp: 0.9 });
    for (const [i, hz] of [293.7, 440, 587.3, 659.3, 880].entries()) t.strike(0.35 + i * 0.16, bronze(hz, 0.7), 0.3);
  }) },
  taken: { variants: 1, make: made(3.4, (t, r) => { for (const at of [0, 0.3, 0.45, 0.6]) t.strike(at, skin(82), 0.8).rush(at, r, { from: 900, decay: 0.05, amp: 0.2 }); for (const [at, hz, l] of [[0, 220, 0.28], [0.3, 294, 0.28], [0.6, 370, 0.28], [0.9, 440, 1.7]]) { horn(t, at, hz, l, 0.42); horn(t, at, hz / 2, l, 0.32); } }) },
  lost: { variants: 1, make: made(4.6, (t, r) => { for (const [at, hz, l] of [[0, 220, 0.9], [0.95, 208, 0.9], [1.9, 165, 2.2]]) { horn(t, at, hz, l, 0.5, 0.25, 0.98); reed(t, at + 0.02, hz * 1.4142, l * 0.9, 0.22); } t.strike(1.9, gong(82), 0.4).rush(0, r, { from: 1100, to: 260, attack: 0.02, decay: 0.8, amp: 0.7 }); for (let i = 0; i < 14; i++) t.strike(between(r, 0.02, 0.9), stone(between(r, 180, 600)), 0.35 * r()); }) },
  victory: { variants: 1, make: made(7, (t, r) => {
    for (let i = 0; i < 14; i++) t.strike(i * 0.06, skin(98, 0.6), 0.15 + i * 0.03);
    for (const [at, hz, l] of [[0.85, 294, 0.36], [1.25, 294, 0.18], [1.45, 370, 0.36], [1.85, 440, 0.36], [2.25, 587, 2.6]]) { horn(t, at, hz, l, 0.34); horn(t, at, hz * 0.6667, l, 0.24); horn(t, at, hz / 2, l, 0.28); }
    for (const [i, hz] of [587, 740, 880, 1175].entries()) t.strike(2.25 + i * 0.14, bronze(hz, 0.9), 0.17);
    t.strike(2.25, gong(73.4), 0.45); for (let i = 0; i < 12; i++) throat(t, r, 2.4 + r() * 0.5, between(r, 150, 280), between(r, 0.9, 1.7), 0.1, AH, 0.6, 1);
  }) },
  defeat: { variants: 1, make: made(7, (t, r) => { t.strike(0, gong(49), 0.9).strike(2.4, gong(46.2), 0.8).strike(0, bronze(147, 1.2), 0.3).strike(2.4, bronze(139, 1.2), 0.3); reed(t, 0.8, 440, 0.7, 0.3); reed(t, 1.55, 349, 0.7, 0.3); reed(t, 2.4, 330, 0.8, 0.3); reed(t, 3.25, 294, 2.4, 0.3); t.rush(0, r, { from: 300, attack: 2, decay: 4.8, amp: 0.15, pass: 'low' }); }) },
  /** Knocking below, three and three, with a hush between: someone listens with an ear to the floor. */
  dig: { variants: 1, make: made(2.3, (t, r) => { for (const at of [0, 0.17, 0.34, 1.05, 1.22, 1.39]) t.strike(at, skin(104, 0.4), 0.8).strike(at + 0.006, stone(between(r, 250, 280)), 1).rush(at + 0.03, r, { from: 700, decay: 0.12, amp: 0.35 }); throat(t, r, 1.62, 196, 0.16, 0.5, EH, 0.4, 1.1); throat(t, r, 1.8, 233, 0.4, 0.6, OH, 0.5, 0.82); }) },
  /** Two tunnels have met: blows, close and muffled, and earth coming down. */
  below: { variants: 1, make: made(2, (t, r) => { for (let i = 0; i < 8; i++) { const at = 0.05 + i * between(r, 0.14, 0.2); t.strike(at, i % 3 ? wood(between(r, 170, 260), 1.2) : iron(between(r, 520, 760), 0.3), 0.8).rush(at, r, { from: 600, decay: 0.09, amp: 0.6 }); } for (let i = 0; i < 4; i++) throat(t, r, between(r, 0.1, 1.2), between(r, 130, 190), 0.3, 0.45, OH, 0.9, 0.8); t.filter(900).rush(0.9, r, { from: 420, to: 200, attack: 0.1, decay: 0.9, amp: 0.4 }); }) },
  /** The roof comes down, and nobody knocks any more. */
  cavein: { variants: 1, make: made(2.6, (t, r) => { creak(t, r, 0, 0.4, 170, 0.9); t.rush(0.38, r, { from: 900, to: 190, attack: 0.02, decay: 1.7, amp: 1.5 }); for (let i = 0; i < 22; i++) t.strike(0.4 + r() ** 1.6 * 1.3, stone(between(r, 170, 620)), 0.55 * r()); for (const at of [1.55, 1.95]) t.strike(at, wood(233 - (at > 1.6 ? 37 : 0), 1.6), 0.8); }) },
  /** The same fall of earth, heard by those it saved. */
  sealed: { variants: 1, make: made(2.4, (t, r) => { t.rush(0, r, { from: 900, to: 200, attack: 0.02, decay: 0.8, amp: 1.1 }); for (let i = 0; i < 9; i++) t.strike(r() * 0.5, stone(between(r, 200, 620)), 0.4 * r()); for (const [i, hz] of [294, 440, 587].entries()) t.strike(0.75 + i * 0.17, wood(hz, 2.2), 0.8).strike(0.75 + i * 0.17, bronze(hz * 2, 0.18), 0.25); }) },
  /** A gate is barred: a town cut off, or a port shut. */
  shut: { variants: 1, make: made(1.9, (t, r) => { creak(t, r, 0, 0.45, 150, 0.8); t.strike(0.46, wood(131, 2.2), 1.2).strike(0.46, iron(392, 0.6), 0.6).rush(0.46, r, { from: 900, to: 260, decay: 0.3, amp: 0.8 }).strike(0.78, iron(330, 0.5), 0.7).strike(0.78, wood(196, 1.2), 0.7); reed(t, 1.05, 233, 0.7, 0.4); }) },
  /** Somebody else is about to win: a great clock, and a note that will not settle. */
  threat: { variants: 1, make: made(4, (t, r) => { for (let i = 0; i < 7; i++) t.strike(i * 0.5, wood(i % 2 ? 392 : 523, 1.3), 0.95).strike(i * 0.5, iron(1568, 0.08), 0.3).rush(i * 0.5, r, { from: 1500, decay: 0.03, amp: 0.4 }); for (const at of [1, 2.5]) { horn(t, at, 156, 1.2, 0.36, 0.5, 0.99); horn(t, at, 220.5, 1.2, 0.26, 0.5, 0.99); } }) },
  /** The same clock, but it runs for you. */
  promise: { variants: 1, make: made(3.6, (t, r) => { for (let i = 0; i < 6; i++) t.strike(i * 0.5, wood(i % 2 ? 392 : 523, 1.3), 0.7).rush(i * 0.5, r, { from: 1500, decay: 0.03, amp: 0.25 }); for (const [i, hz] of [587, 740, 880, 1175].entries()) t.strike(0.75 + i * 0.25, bronze(hz, 0.5), 0.4); }) },
  /** The last minute, and the last ten seconds. */
  hurry: { variants: 1, make: made(2, (t, r) => { for (let i = 0; i < 8; i++) t.strike(i * 0.2, wood(i % 2 ? 494 : 659, 1), 0.6 + i * 0.05).strike(i * 0.2, iron(1976, 0.07), 0.25).rush(i * 0.2, r, { from: 1800, decay: 0.02, amp: 0.3 }); t.strike(1.4, bronze(330, 0.3), 0.5); }) },
  /** Something lay in the ground, or came out of it. */
  find: { variants: 1, make: made(1.5, (t, r) => { t.rush(0, r, { from: 1100, to: 500, attack: 0.05, decay: 0.16, amp: 0.6 }).strike(0.16, pot(494), 0.7).strike(0.32, pot(659), 0.7).strike(0.48, pot(988), 0.5).strike(0.48, iron(1976, 0.3), 0.18); }) },
  crack: { variants: 1, make: made(2.6, (t, r) => { for (let i = 0; i < 14; i++) t.strike(r() ** 2 * 0.7, pot(between(r, 240, 900)), 0.5); t.rush(0, r, { from: 1400, to: 200, decay: 1.2, amp: 0.6 }).strike(0.5, gong(69), 0.5); }) },
  idea: { variants: 1, make: made(3, t => { for (const [i, hz] of [587, 880, 1319].entries()) t.strike(i * 0.2, bronze(hz, 0.4), 0.35); }) },
  pact: { variants: 1, make: made(2, t => { t.strike(0, bronze(440, 0.35), 0.5).strike(0.25, bronze(660, 0.35), 0.5); }) },
  broken: { variants: 1, make: made(1.8, (t, r) => { t.strike(0, wood(170, 2), 1).rush(0, r, { from: 2400, decay: 0.1, amp: 0.7 }).strike(0.12, bronze(311, 0.3), 0.4).strike(0.12, bronze(330, 0.3), 0.4); }) },
  /** A peal, as from a tower: six bells tumbling down, and again. */
  landmark: { variants: 1, make: made(5, t => { const peal = [1175, 1047, 880, 784, 698, 587]; for (let k = 0; k < 2; k++) for (const [i, hz] of peal.entries()) t.strike(k * 1.5 + i * 0.23, bronze(k && i % 2 && i < 5 ? peal[i + 1] : hz, 0.4), 0.42); t.strike(3, bronze(294, 0.6), 0.6).strike(3, bronze(440, 0.5), 0.4); }) },
  honour: { variants: 1, make: made(1.2, t => { t.strike(0, bronze(880, 0.2), 0.5).strike(0.1, bronze(1175, 0.2), 0.45); }) },

  // Under your fingers
  click: { variants: 2, make: made(0.12, (t, r) => t.strike(0, wood(between(r, 700, 760), 0.45), 0.8).rush(0, r, { from: 3500, decay: 0.012, amp: 0.3 }), 0.6) },
  march: { variants: 3, make: made(0.6, (t, r) => { const hz = between(r, 118, 165), beats = [[0, 0.13], [0, 0.1, 0.2], [0, 0.2]][Math.floor(r() * 3)]; for (const at of beats) t.strike(at, skin(hz, 0.4), 0.8).strike(at, wood(hz * 2.6, 0.5), 0.35).rush(at, r, { from: 1500, decay: 0.03, amp: 0.3 }); }, 0.7) },
  charge: { variants: 1, make: made(0.8, (t, r) => { for (const at of [0, 0.09, 0.18]) t.strike(at, skin(110, 0.5), 0.8).rush(at, r, { from: 1800, decay: 0.03, amp: 0.3 }); horn(t, 0.2, 294, 0.4, 0.5, 1.1); }, 0.8) },
  /** "Mm-mm", and a knock on wood. */
  refuse: { variants: 1, make: made(0.42, (t, r) => { const hz = between(r, 135, 190); throat(t, r, 0, hz * 1.12, 0.12, 0.8, MM, 0.1, 1); throat(t, r, 0.15, hz * 0.9, 0.2, 0.8, MM, 0.1, 0.92); t.strike(0, wood(196, 0.9), 0.7).strike(0.15, wood(165, 0.9), 0.7); }, 0.7) },
} satisfies Record<string, Recipe>;

/** A reed pipe for signals. The music has a finer one. */
function reed(t: Tape, at: number, hz: number, length: number, amp: number): void {
  t.sing(at, { hz: q => hz * (1 - 0.03 * Math.exp(-q * 40)) * (1 + 0.006 * Math.sin(TAU * 5.4 * q) * Math.min(1, q / 0.3)), length, amp, count: 7, attack: 0.03, release: 0.09, harmonics: n => [1, 0.22, 0.42, 0.1, 0.16, 0.05, 0.06][n - 1] });
}
/** Dry wood turning on wood: it sticks and slips many times a second. */
function creak(t: Tape, r: Dice, at: number, length: number, hz: number, amp: number): void {
  const f = new Filter(hz * 4, 5), g = new Filter(hz * 7.3, 6);
  let next = 0;
  t.lay(at, length, q => {
    let x = 0;
    if (q >= next) { x = 1 + r(); next = q + (1 / hz) * between(r, 1.4, 2.6) * (1 + Math.sin((q / length) * 3) * 0.6); }
    return (f.run(x).band + g.run(x).band * 0.6) * held(q, length, 0.06, 0.12) * amp * 6;
  });
}

export type Shot = keyof typeof S;
export const SHOTS: Readonly<Record<Shot, Recipe>> = S;

// ---------------------------------------------------------------- going round

/** Slow random weather between 0 and 1, `rate` changes a second. */
function gusts(roll: Dice, rate: number): (t: number) => number {
  const at: number[] = Array.from({ length: 64 }, roll);
  return t => { const p = t * rate, i = Math.floor(p), u = p - i, s = u * u * (3 - 2 * u); return at[i % 64] * (1 - s) + at[(i + 1) % 64] * s; };
}

const B = {
  wind: (s: number) => loop(11, 2, n => { const r = dice(s), t = new Tape(n), f = new Filter(400, 1.4), g = new Filter(1500, 1), a = gusts(r, 0.5), b = gusts(r, 0.8); return t.lay(0, n, (q, i) => { if (i % 32 === 0) { f.set(230 + a(q) * 420); g.set(900 + b(q) * 1400); } const x = r() * 2 - 1; return f.run(x).band * (0.35 + a(q)) + g.run(x).band * 0.16 * b(q); }); }, 0.12),
  meadow: (s: number) => loop(9, 1, n => { const r = dice(s), t = new Tape(n), f = new Filter(3800, 0.8), a = gusts(r, 0.7); t.lay(0, n, q => f.run(r() * 2 - 1).band * 0.4 * a(q)); for (let k = 0; k < 6; k++) { const hz = between(r, 3600, 5900), beat = between(r, 17, 27), on = gusts(r, 0.6), c = r() * 9; t.lay(0, n, q => Math.sin(TAU * hz * q) * Math.max(0, Math.sin(TAU * beat * q + c)) ** 3 * Math.max(0, on(q) - 0.6) * 0.1); } return t; }, 0.05),
  water: (s: number) => loop(9, 1.5, n => { const r = dice(s), t = new Tape(n), f = new Filter(700, 0.7), a = gusts(r, 1.1); t.lay(0, n, (q, i) => { if (i % 32 === 0) f.set(500 + a(q) * 700); return f.run(r() * 2 - 1).band * 0.4; }); for (let i = 0; i < 60; i++) { const hz = between(r, 380, 1100), up = between(r, 1.2, 2), l = between(r, 0.04, 0.12); let p = 0; t.lay(r() * (n - 0.2), l, q => { p += (hz * (1 + (up - 1) * (q / l))) / RATE; return Math.sin(TAU * p) * held(q, l, 0.01, l * 0.7) * 0.08; }); } return t; }, 0.1),
  town: (s: number) => loop(10, 1, n => { const r = dice(s), t = new Tape(n); for (let i = 0; i < 95; i++) { const hz = between(r, 105, 270); let at = r() * (n - 1.6); for (let k = 0, w = 2 + Math.floor(r() * 4); k < w; k++) { const l = between(r, 0.1, 0.24); throat(t, r, at, hz * between(r, 0.88, 1.15), l, between(r, 0.1, 0.3), [AH, OH, EH, MM][Math.floor(r() * 4)], 0.1, between(r, 0.85, 1.1)); at += l * 0.95; } } t.filter(1500); for (let i = 0; i < 16; i++) t.strike(r() * (n - 0.5), r() < 0.5 ? pot(between(r, 500, 1000)) : wood(between(r, 300, 600)), 0.15 * r()); return t; }, 0.09),
  fire: (s: number) => loop(7, 1, n => { const r = dice(s), t = new Tape(n), f = new Filter(260, 0.7), a = gusts(r, 2.5); t.lay(0, n, q => f.run(r() * 2 - 1).low * (0.4 + a(q) * 0.5)); for (let i = 0; i < 120; i++) t.rush(r() * (n - 0.1), r, { from: between(r, 1500, 5000), decay: between(r, 0.006, 0.03), amp: r() ** 3 * 1.4, attack: 0.0005 }); return t; }, 0.08),
  march: (s: number) => loop(4, 0.3, n => { const r = dice(s), t = new Tape(n); for (let at = 0; at < n - 0.2; at += 0.5) for (let i = 0; i < 12; i++) { const q = at + r() * 0.07; t.strike(q, [[between(r, 80, 130), 0.07, 0.16]]).rush(q, r, { from: between(r, 500, 1500), to: 350, decay: between(r, 0.05, 0.1), amp: 0.32 }); if (i < 2 && r() < 0.5) t.strike(q + 0.05, iron(between(r, 1700, 2600), 0.16), 0.05); } return t; }, 0.13),
  hooves: (s: number) => loop(4, 0.3, n => { const r = dice(s), t = new Tape(n); for (let h = 0; h < 7; h++) { const pace = between(r, 0.42, 0.5), off = r() * 0.4; for (let at = off; at < n - 0.3; at += pace) for (const [i, q] of [0, 0.11, 0.2].entries()) t.strike(at + q + r() * 0.012, wood(between(r, 120, 180), 0.8), 0.5 - i * 0.08).rush(at + q, r, { from: 800, decay: 0.05, amp: 0.3 }); } return t; }, 0.12),
  wheels: (s: number) => loop(6, 0.6, n => { const r = dice(s), t = new Tape(n), f = new Filter(210, 0.8), a = gusts(r, 5); t.lay(0, n, q => f.run(r() * 2 - 1).band * (0.5 + a(q))); for (let i = 0; i < 9; i++) creak(t, r, r() * (n - 0.8), between(r, 0.2, 0.55), between(r, 150, 260), 0.16); for (let i = 0; i < 26; i++) t.strike(r() * (n - 0.3), wood(between(r, 130, 260), 0.8), 0.22 * r()); return t; }, 0.09),
  battle: (s: number) => loop(8, 1, n => {
    const r = dice(s), t = new Tape(n);
    for (let i = 0; i < 110; i++) throat(t, r, r() * (n - 1), between(r, 120, 270), between(r, 0.25, 0.9), between(r, 0.12, 0.4), [AH, OH, EH][Math.floor(r() * 3)], 1, between(r, 0.65, 1.15));
    const far = new Tape(n);
    for (let i = 0; i < 150; i++) { const at = r() * (n - 0.6); if (r() < 0.45) far.strike(at, iron(between(r, 800, 2100), between(r, 0.2, 0.6)), 0.2 * r()); else far.strike(at, wood(between(r, 130, 300)), 0.4 * r()).rush(at, r, { from: between(r, 500, 1800), decay: 0.07, amp: 0.35 * r() }); }
    return t.filter(2600).mix(far);
  }, 0.14),
  rumble: (s: number) => loop(8, 1.5, n => { const r = dice(s), t = new Tape(n), f = new Filter(75, 1.2), g = new Filter(330, 0.8), a = gusts(r, 1.2), b = gusts(r, 2); t.lay(0, n, q => { const x = r() * 2 - 1; return f.run(x).low * (0.6 + a(q)) + g.run(x).band * 0.5 * b(q); }); for (let i = 0; i < 34; i++) t.strike(r() * (n - 0.4), i % 3 ? stone(between(r, 160, 420)) : wood(between(r, 180, 420), 1.4), 0.3 * r()); return t; }, 0.16),
  /** Motors and tracks: a beat that never settles, and links that rattle. */
  engines: (s: number) => loop(6, 0.8, n => { const r = dice(s), t = new Tape(n), a = gusts(r, 0.9), f = new Filter(420, 0.8); for (const [hz, amp] of [[31, 0.5], [37, 0.4], [44, 0.3]]) { let p = r(); t.lay(0, n, q => { p += (hz * (0.94 + a(q) * 0.12)) / RATE; const u = p % 1; return (Math.exp(-u * 7) * Math.sin(TAU * u * 3) + 0.4 * Math.exp(-((u + 0.5) % 1) * 9)) * amp; }); } t.lay(0, n, q => f.run(r() * 2 - 1).band * (0.22 + a(q) * 0.2)); for (let i = 0; i < 90; i++) t.strike(r() * (n - 0.2), iron(between(r, 900, 1700), 0.07), 0.12 * r()); return t.filter(2200); }, 0.12),
  /** Propellers heard from below: two that drift against each other. */
  planes: (s: number) => loop(8, 1.5, n => { const r = dice(s), t = new Tape(n), a = gusts(r, 0.5), f = new Filter(800, 0.8); for (const [hz, amp] of [[86, 0.5], [88.6, 0.45], [129, 0.25]]) t.sing(0, { hz: q => hz * (0.97 + a(q) * 0.05), length: n, amp, count: 12, attack: 0.01, release: 0.01, harmonics: k => 1 / k ** 0.9 }); t.lay(0, n, (q, i) => { if (i % 32 === 0) f.set(600 + a(q) * 900); return f.run(r() * 2 - 1).band * 0.7; }); return t.filter(2600); }, 0.11),
  /** A works: belts, a slow press, and steam. */
  works: (s: number) => loop(8, 1, n => { const r = dice(s), t = new Tape(n), f = new Filter(190, 0.9), a = gusts(r, 1); t.lay(0, n, q => f.run(r() * 2 - 1).band * (0.5 + 0.3 * Math.sin(TAU * 3 * q)) * (0.6 + a(q) * 0.5)); for (let at = 0; at < n - 0.8; at += 1) { t.strike(at, skin(74, 0.4), 0.55).strike(at + 0.02, iron(410, 0.3), 0.2).rush(at + 0.5, r, { from: 3600, attack: 0.05, decay: 0.3, amp: 0.13 }); for (const q of [0.25, 0.5, 0.75]) t.strike(at + q, wood(310, 0.6), 0.16); } return t; }, 0.09),
  under: (s: number) => loop(10, 2, n => { const r = dice(s), t = new Tape(n), f = new Filter(120, 2.5), a = gusts(r, 0.4); t.lay(0, n, q => f.run(r() * 2 - 1).band * (0.5 + a(q) * 0.5)); for (let i = 0; i < 9; i++) { const at = r() * (n - 0.8), hz = between(r, 900, 1700); for (let e = 0; e < 4; e++) t.lay(at + e * 0.17, 0.12, q => Math.sin(TAU * hz * q * (1 + q * 2)) * swell(q, 0.002, 0.1) * 0.22 * 0.45 ** e); } return t; }, 0.09),
} satisfies Record<string, (seed: number) => Float32Array<ArrayBuffer>>;

export type Bed = keyof typeof B;
export const BEDS: Readonly<Record<Bed, (seed: number) => Float32Array<ArrayBuffer>>> = B;
