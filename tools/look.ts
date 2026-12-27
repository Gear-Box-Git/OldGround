import type { World } from '../src/sim/index.ts';

/** What is wrong with a world, if anything: broken numbers and debts. */
export function look(w: World): string | null {
  const bad = (v: unknown, path: string): string | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? null : `${path} is ${v}`;
    if (v instanceof Uint8Array || typeof v !== 'object' || v === null) return null;
    if (v instanceof Float32Array) return v.every(Number.isFinite) ? null : `${path} holds a broken number`;
    for (const [k, x] of Object.entries(v)) { const b = bad(x, `${path}.${k}`); if (b) return b; }
    return null;
  };
  for (const p of w.players) for (const [g, n] of Object.entries(p.goods)) if (n < -1e-6) return `player ${p.id} owes ${-n} ${g}`;
  return bad(w, 'world');
}
