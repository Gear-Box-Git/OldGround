/** Pieces that the later ages share: windows, roofs, chimneys, silos and fences. */
import { TEAM, type Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';

/** A flat sheet, such as a window, facing +z. It costs two triangles, so a street of windows is cheap. */
export const pane = (k: Kit, x: number, y: number, z: number, w: number, h: number, paint: number): void => { k.faces([[[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0]]], paint, { x, y, z }); };

/** Draws on each side of a building w by d in turn, as if that side faced +z and lay at z = 0. Side 0 is the front. */
export function sides(k: Kit, w: number, d: number, draw: (width: number, side: number) => void, at: { x?: number; z?: number } = {}): void {
  for (let i = 0; i < 4; i++) k.group({ x: at.x, z: at.z, ry: (i * Math.PI) / 2 }, () => k.group({ z: (i % 2 ? w : d) / 2 + 0.03 }, () => draw(i % 2 ? d : w, i)));
}

/**
 * Rows of windows all round. From far away each column is one long strip. `lit` is
 * the share of windows with a lamp behind them, and `v` picks which.
 */
export function windows(k: Kit, w: number, d: number, o: { from: number; rows: number; rise: number; wide?: number; high?: number; gap?: number; lit?: number; v?: number; x?: number; z?: number; door?: boolean; paint?: number }): void {
  const wide = o.wide ?? 0.5, high = o.high ?? 0.85, gap = o.gap ?? 1.15, lit = o.lit ?? 0.14, paint = o.paint ?? S.pane;
  sides(k, w, d, (width, side) => {
    const n = Math.max(1, Math.floor((width - 0.5) / gap));
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * gap;
      if (!k.fine) { pane(k, x, o.from, 0, wide, (o.rows - 1) * o.rise + high, paint); continue; }
      for (let r = 0; r < o.rows; r++) {
        if (o.door && side === 0 && r === 0 && i === n >> 1) { pane(k, x, 0.05, 0.01, 0.9, 1.6, S.door); continue; }
        const lamp = (Math.sin((o.v ?? 0) * 12.9 + side * 78.2 + i * 37.7 + r * 11.3) * 43758.5) % 1;
        pane(k, x, o.from + r * o.rise, 0, wide, high, Math.abs(lamp) < lit ? S.glow : paint);
      }
    }
  }, o);
}

/** A ledge round the top of a w by d building. */
export const cornice = (k: Kit, w: number, d: number, y: number, paint: number, out = 0.35, high = 0.3, x = 0, z = 0): void => { k.box(w + out * 2, high, d + out * 2, paint, { x, y, z }); };

/** A steep roof with its ridge along x, ribbed down both slopes. */
export function pitched(k: Kit, w: number, d: number, rise: number, y: number, tile: number, rib: number, end: number, x = 0, z = 0, over = 0.45): void {
  const half = d / 2, slope = Math.atan2(rise, half), long = Math.hypot(rise, half) * (1 + over / (half + over)) * 0.985, drop = (over / (half + over)) * rise, n = k.fine ? Math.round(w / 0.85) : 0;
  k.gable(w, rise, d, tile, end, { x, y, z }, over);
  for (let i = 0; i <= n && n; i++) for (const s of [-1, 1]) k.box(0.13, 0.12, long, rib, { x: x - w / 2 - 0.28 + (i / n) * (w + 0.56), y: y + (rise - drop) / 2 + 0.17, z: z + (s * (half + over)) / 2, rx: s * slope });
  k.box(w + over * 2, 0.2, 0.34, rib, { x, y: y + rise + 0.05, z });
}

/** A low roof that slopes on all four sides, to a short ridge or a flat top. */
export function hipped(k: Kit, w: number, d: number, rise: number, y: number, tile: number, x = 0, z = 0, over = 0.4): void {
  const X = w / 2 + over, Z = d / 2 + over, r = Math.max(0.25, X - Z * 0.75), f = Math.max(0.2, Z - X * 0.75);
  const a = [-X, 0, Z], b = [X, 0, Z], c = [X, 0, -Z], e = [-X, 0, -Z], A = [-r, rise, f], B = [r, rise, f], C = [r, rise, -f], E = [-r, rise, -f];
  k.faces([[a, b, B, A], [b, c, C, B], [c, e, E, C], [e, a, A, E], [A, B, C, E]], tile, { x, y, z });
}

export function chimney(k: Kit, x: number, z: number, y: number, h: number, paint: number, wide = 0.5): void {
  k.box(wide, h, wide, paint, { x, y, z });
  if (k.fine) k.box(wide * 1.25, 0.18, wide * 1.25, S.stoneDark, { x, y: y + h, z }).box(wide * 0.6, 0.24, wide * 0.6, S.tileDark, { x, y: y + h + 0.16, z });
}

/** A factory chimney: a tall round stack with a pale crown. */
export function stack(k: Kit, x: number, z: number, h: number, r = 0.75, y = 0): void {
  k.box(r * 2.7, h * 0.12, r * 2.7, S.brickDark, { x, y, z }).drum(r, r * 0.72, h * 0.88, 12, S.brick, { x, y: y + h * 0.12, z }).drum(r * 0.92, r * 0.98, h * 0.04, 12, S.limeShade, { x, y: y + h * 0.93, z }).drum(r * 0.86, r * 0.86, h * 0.045, 12, [S.brickDark, S.ember], { x, y: y + h * 0.97, z });
}

/** A half round roof over a hall w long and d deep, its ridge along x. */
export function vault(k: Kit, w: number, d: number, y: number, paint: number, rib: number, x = 0, z = 0, squash = 0.8, end: number = S.brick): void {
  const n = k.fine ? 10 : 6, r = d / 2, at = (i: number): [number, number] => { const a = (i / n) * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r * squash]; };
  const polys: number[][][] = [], round: number[][][] = [], dir = (i: number): number[] => { const a = (i / n) * Math.PI; return [0, Math.sin(a), Math.cos(a)]; };
  for (let i = 0; i < n; i++) { const [a, b] = at(i), [c, e] = at(i + 1); polys.push([[-w / 2, b, a], [w / 2, b, a], [w / 2, e, c], [-w / 2, e, c]]); round.push([dir(i), dir(i), dir(i + 1), dir(i + 1)]); }
  k.faces(polys, paint, { x, y, z }, round);
  const arc = Array.from({ length: n + 1 }, (_, i) => at(i));
  k.faces([arc.map(([a, b]) => [w / 2, b, a]), arc.map(([a, b]) => [-w / 2, b, a]).reverse()], end, { x, y, z });
  const ribs = k.fine ? Math.round(w / 1.4) : 0;
  for (let j = 0; j <= ribs && ribs; j++) for (let i = 0; i < n; i++) {
    const [a, b] = at(i), [c, e] = at(i + 1), X = -w / 2 + (j / ribs) * w, up = 1.035;
    k.faces([[[X - 0.09, b * up, a * up], [X + 0.09, b * up, a * up], [X + 0.09, e * up, c * up], [X - 0.09, e * up, c * up]]], rib, { x, y, z });
  }
}

/** A round store with a cap, for grain, oil or water. */
export const silo = (k: Kit, x: number, z: number, r: number, h: number, wall: number, cap: number, y = 0): void => { k.drum(r, r, h, 14, wall, { x, y, z }).drum(r * 1.05, r * 0.15, r * 0.55, 14, cap, { x, y: y + h, z }); if (k.fine) for (const f of [0.3, 0.65]) k.drum(r * 1.03, r * 1.03, 0.12, 14, S.steelDark, { x, y: y + h * f, z }); };

/** Teeth round the top of a round tower. */
export function crown(k: Kit, r: number, y: number, n: number, paint: number, high = 0.75): void { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; k.box((r * 3.4) / n, high, 0.45, paint, { x: Math.sin(a) * r, y, z: Math.cos(a) * r, ry: a }); } }

export const mast = (k: Kit, x: number, z: number, y: number, h: number, r = 0.09): void => { k.drum(r, r * 0.4, h, 5, S.steel, { x, y, z }); };

/** A lamp post or a flag of cloth on a wall, in the owner's colour. */
export const drape = (k: Kit, x: number, y: number, z: number, w: number, h: number): void => { k.box(w, h, 0.09, TEAM, { x, y, z }).box(w + 0.2, 0.12, 0.16, S.gold, { x, y: y + h, z }); };

/** A dish that listens to the sky. */
export function dish(k: Kit, x: number, z: number, y: number, r: number, ry = 0): void {
  k.group({ x, y, z, ry }, () => { k.drum(0.16, 0.12, r * 0.8, 6, S.steelDark); k.group({ y: r * 0.9, rx: 0.75 }, () => k.drum(r * 0.25, r, r * 0.36, 14, [S.concrete, S.concreteShade]).drum(0.05, 0.05, r * 0.7, 4, S.steelDark, { y: r * 0.3 }).ball(0.12, S.crane, { y: r }, 1, 3)); });
}
