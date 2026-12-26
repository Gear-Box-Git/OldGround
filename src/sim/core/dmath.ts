/**
 * Deterministic maths for the simulation.
 *
 * Every machine in a multiplayer match must compute the same bits. IEEE 754
 * fixes the result of + - * / and Math.sqrt, but not of sin, cos, atan2, exp,
 * pow or hypot, so src/sim must use the versions here (see ADR 2).
 */
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0 at or below `a`, 1 at or above `b`, smooth between. */
export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export const len = (x: number, z: number): number => Math.sqrt(x * x + z * z);
export const dist = (ax: number, az: number, bx: number, bz: number): number => len(bx - ax, bz - az);

export function dsin(a: number): number {
  a -= Math.floor(a / TAU + 0.5) * TAU;
  if (a > PI / 2) a = PI - a;
  else if (a < -PI / 2) a = -PI - a;
  const s = a * a;
  return a * (1 + s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s * (1 / 362880 - s / 39916800)))));
}

export const dcos = (a: number): number => dsin(a + PI / 2);
