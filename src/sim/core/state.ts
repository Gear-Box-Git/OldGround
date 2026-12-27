/** Hashing, saving and loading a world. The world is plain data, so all three are generic. */
import type { World } from '../types.ts';

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

/**
 * Hash of everything in the world. Peers compare hashes to detect a desync, and
 * tests compare them to prove determinism. Object keys are visited in sorted
 * order, so a loaded save hashes like the original.
 */
export function hashWorld(world: World): number {
  let h = 0x811c9dc5;
  const mix = (n: number): void => { h = Math.imul(h ^ n, 0x01000193); h ^= h >>> 15; };
  // Adding 0 turns -0 into 0, as JSON does.
  const num = (v: number): void => { f64[0] = v + 0; mix(u32[0]); mix(u32[1]); };
  const visit = (v: unknown): void => {
    if (typeof v === 'number') num(v);
    else if (typeof v === 'string') { mix(v.length); for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i)); }
    else if (typeof v === 'boolean') mix(v ? 3 : 5);
    else if (v === null || v === undefined) mix(7);
    else if (Array.isArray(v)) { mix(v.length); for (const e of v) visit(e); }
    else if (v instanceof Uint8Array || v instanceof Float32Array) { mix(v.length); for (let i = 0; i < v.length; i++) num(v[i]); }
    else if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      for (const k of Object.keys(o).sort()) if (o[k] !== undefined) { visit(k); visit(o[k]); }
    } else throw new Error(`World holds something that is not plain data: ${typeof v}`);
  };
  visit(world);
  return h >>> 0;
}

/** The browser's own way is many times faster, so that saving does not hold up the picture. Node has none yet. */
function toBase64(bytes: Uint8Array): string {
  const own = (bytes as { toBase64?(): string }).toBase64;
  if (own) return own.call(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
function fromBase64(text: string): Uint8Array {
  const s = atob(text), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function saveWorld(world: World): string {
  return JSON.stringify(world, (_k, v) => {
    if (v instanceof Uint8Array) return { $u8: toBase64(v) };
    if (v instanceof Float32Array) return { $f32: toBase64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    return v;
  });
}

export function loadWorld(text: string): World {
  return JSON.parse(text, (_k, v) => {
    if (v && typeof v === 'object') {
      if (typeof v.$u8 === 'string') return fromBase64(v.$u8);
      if (typeof v.$f32 === 'string') return new Float32Array(fromBase64(v.$f32).buffer);
    }
    return v;
  }) as World;
}
