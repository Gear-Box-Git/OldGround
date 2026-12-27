/**
 * Builds models from simple shapes with flat faces and painted vertices. All the
 * art in the game is made here in code, so it is original and weighs nothing.
 *
 * Paint a shape TEAM and each instance shows it in its owner's colour.
 */
import * as THREE from 'three';
import { SURFACES } from './palette.ts';

/** Stands for "the owner's colour". */
export const TEAM = -1;

export interface At {
  x?: number; y?: number; z?: number;
  /** Turns, in radians, applied in the order x, z, y. */
  rx?: number; ry?: number; rz?: number;
}

/**
 * A part that swings about an axis running left to right through (y, z). `walk` and `act` say how far
 * it follows the two angles that Pool.pose gives each figure. Positive tips the top forwards.
 */
export interface Limb { y: number; z?: number; walk?: number; act?: number }

const c = new THREE.Color();
const ab = new THREE.Vector3(), ac = new THREE.Vector3();

/** Numbers that grow as they are added. Much quicker than a plain array for a whole town. */
class Heap {
  at = new Float32Array(1536);
  n = 0;
  push(a: number, b: number, c: number): void { if (this.n + 3 > this.at.length) this.room(3); const { at } = this; at[this.n++] = a; at[this.n++] = b; at[this.n++] = c; }
  room(more: number): void { if (this.n + more <= this.at.length) return; const big = new Float32Array(Math.max(this.at.length * 2, this.n + more)); big.set(this.at.subarray(0, this.n)); this.at = big; }
  one(a: number): void { if (this.n + 1 > this.at.length) this.room(1); this.at[this.n++] = a; }
  cut(): Float32Array { return this.at.slice(0, this.n); }
}

export class Kit {
  private readonly pos = new Heap();
  private readonly col = new Heap();
  private readonly nor = new Heap();
  /** 1 for the owner's colour, else minus the surface number (palette.ts), which the material draws as straw, brick and so on. */
  private readonly team = new Heap();
  private readonly limbs: number[] = [];
  private joint: [number, number, number, number] = [0, 0, 0, 0];
  private jointed = false;
  /** Nothing rises above this height: walls that are still going up. */
  ceiling = Infinity;
  /** Off for models seen from far away. Skip what is smaller than a hand span when it is. */
  fine = true;
  /** How much darker walls get where they meet the ground, 0 for not at all. */
  grounded = 0;
  /** Darkens a whole model towards its foot: from this height up to that one, and by how much at the bottom. */
  shade: readonly [number, number, number] | null = null;
  private readonly frame = new THREE.Matrix4();
  private readonly stack: THREE.Matrix4[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  /** Small random differences in brightness between shapes, 0 for none. */
  vary = 0.05;
  private seed: number;

  constructor(seed = 1) { this.seed = seed; }

  random(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  /** Everything drawn inside `draw` is moved and turned by `at`. */
  group(at: At, draw: () => void, scale = 1): this {
    this.stack.push(this.frame.clone());
    this.frame.multiply(this.matrix(at));
    if (scale !== 1) this.frame.scale(new THREE.Vector3(scale, scale, scale));
    draw();
    this.frame.copy(this.stack.pop()!);
    return this;
  }

  /** Copies a finished kit in here. Far quicker than drawing it again, so repeated parts are drawn once. Limbs are not copied. */
  stamp(from: Kit): this {
    const e = this.frame.elements, scale = Math.hypot(e[0], e[1], e[2]) || 1, P = from.pos.at, N = from.nor.at, n = from.pos.n;
    this.pos.room(n); this.nor.room(n);
    const p = this.pos.at, d = this.nor.at, o = this.pos.n, r = this.nor.n;
    for (let i = 0; i < n; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], a = N[i] / scale, b = N[i + 1] / scale, c = N[i + 2] / scale;
      p[o + i] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[o + i + 1] = Math.min(this.ceiling, e[1] * x + e[5] * y + e[9] * z + e[13]); p[o + i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      d[r + i] = e[0] * a + e[4] * b + e[8] * c; d[r + i + 1] = e[1] * a + e[5] * b + e[9] * c; d[r + i + 2] = e[2] * a + e[6] * b + e[10] * c;
    }
    this.pos.n += n; this.nor.n += n;
    this.col.room(from.col.n); this.col.at.set(from.col.at.subarray(0, from.col.n), this.col.n); this.col.n += from.col.n;
    this.team.room(from.team.n); this.team.at.set(from.team.at.subarray(0, from.team.n), this.team.n); this.team.n += from.team.n;
    return this;
  }

  /** Everything drawn inside `draw` swings as one limb. */
  limb(l: Limb, draw: () => void): this {
    const before = this.joint;
    this.v.set(0, l.y, l.z ?? 0).applyMatrix4(this.frame);
    this.joint = [this.v.y, this.v.z, l.walk ?? 0, l.act ?? 0]; this.jointed = true;
    draw();
    this.joint = before;
    return this;
  }

  private matrix(at: At): THREE.Matrix4 {
    this.e.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, 'YZX');
    return this.m.makeRotationFromEuler(this.e).setPosition(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  }

  /**
   * Faces from a list of polygons, each a list of points, anticlockwise from outside. They are flat unless
   * `round` gives a direction for each point, in the same shape as `polys`.
   */
  faces(polys: number[][][], colour: number | number[], at: At = {}, round?: number[][][]): this {
    const own = this.matrix(at).clone(), m = own.clone().premultiply(this.frame), shade = 1 + (this.random() - 0.5) * 2 * this.vary;
    // A shape that would begin above the ceiling is not there yet. Squashed flat, many of them would flicker in one plane.
    if (this.ceiling < Infinity && polys.every(poly => poly.every(p => this.v.set(p[0], p[1], p[2]).applyMatrix4(m).y >= this.ceiling))) return this;
    polys.forEach((poly, n) => {
      const paint = Array.isArray(colour) ? colour[n % colour.length] : colour;
      if (paint === TEAM) c.setRGB(1, 1, 1); else c.setHex(paint);
      const kind = paint === TEAM ? 1 : -(SURFACES.get(paint) ?? 0);
      const pts = poly.map(p => {
        const low = this.grounded ? 1 - this.grounded * Math.max(0, 1 - Math.max(0, this.v.set(p[0], p[1], p[2]).applyMatrix4(own).y) / 1.6) : 1;
        this.v.set(p[0], p[1], p[2]).applyMatrix4(m);
        const dim = this.shade ? 1 - this.shade[2] * Math.min(1, Math.max(0, 1 - (this.v.y - this.shade[0]) / (this.shade[1] - this.shade[0]))) : 1;
        return [this.v.x, Math.min(this.v.y, this.ceiling), this.v.z, low * dim];
      });
      const dirs = round?.[n].map(d => this.v.set(d[0], d[1], d[2]).transformDirection(m).toArray());
      for (let i = 1; i + 1 < pts.length; i++) {
        const [p, q, r] = [pts[0], pts[i], pts[i + 1]];
        ab.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).cross(ac.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]));
        const area = ab.length();
        // Faces squashed flat by the ceiling are dropped.
        if (area < 1e-7) continue;
        ab.divideScalar(area);
        for (const j of [0, i, i + 1]) {
          const at = pts[j], d = dirs?.[j];
          this.pos.push(at[0], at[1], at[2]);
          if (d) this.nor.push(d[0], d[1], d[2]); else this.nor.push(ab.x, ab.y, ab.z);
          this.col.push(c.r * shade * at[3], c.g * shade * at[3], c.b * shade * at[3]);
          this.team.one(kind); this.limbs.push(...this.joint);
        }
      }
    });
    return this;
  }

  /** Cloth seen from both sides, and lit the same on both, so a flag never turns black against the sun. */
  cloth(polys: number[][][], colour: number, at: At = {}): this {
    const both = polys.flatMap(p => [p, [...p].reverse()]);
    return this.faces(both, colour, at, both.map(p => p.map(() => [-0.45, 0.75, 0.3])));
  }

  /** Box standing on y = 0. `taper` shrinks the top. Colours: one, or [sides, top]. */
  box(w: number, h: number, d: number, colour: number | [number, number], at: At = {}, taper = 1): this {
    const x = w / 2, z = d / 2, X = x * taper, Z = z * taper;
    const a = [-x, 0, z], b = [x, 0, z], e = [x, 0, -z], f = [-x, 0, -z], A = [-X, h, Z], B = [X, h, Z], E = [X, h, -Z], F = [-X, h, -Z];
    const [side, top] = Array.isArray(colour) ? colour : [colour, colour];
    return this.faces([[a, b, B, A], [b, e, E, B], [e, f, F, E], [f, a, A, F], [A, B, E, F]], [side, side, side, side, top], at);
  }

  /** Drum, cone or prism standing on y = 0. A top radius of 0 gives a point. */
  drum(r0: number, r1: number, h: number, sides: number, colour: number | [number, number], at: At = {}, smooth = sides > 6): this {
    const [side, top] = Array.isArray(colour) ? colour : [colour, colour], polys: number[][][] = [], paint: number[] = [], cap: number[][] = [], round: number[][][] = [], rise = (r0 - r1) / (h || 1);
    for (let i = 0; i < sides; i++) {
      const p = (i / sides) * Math.PI * 2, q = ((i + 1) / sides) * Math.PI * 2;
      const a = [Math.sin(p) * r0, 0, Math.cos(p) * r0], b = [Math.sin(q) * r0, 0, Math.cos(q) * r0];
      const A = [Math.sin(p) * r1, h, Math.cos(p) * r1], B = [Math.sin(q) * r1, h, Math.cos(q) * r1];
      polys.push(r1 > 0 ? [a, b, B, A] : [a, b, A]); paint.push(side);
      const dp = [Math.sin(p), rise, Math.cos(p)], dq = [Math.sin(q), rise, Math.cos(q)];
      round.push(r1 > 0 ? [dp, dq, dq, dp] : [dp, dq, [dp[0] + dq[0], rise * 2, dp[2] + dq[2]]]);
      cap.push(A);
    }
    if (r1 > 0) { polys.push(cap); paint.push(top); round.push(cap.map(() => [0, 1, 0])); }
    return this.faces(polys, paint, at, smooth ? round : undefined);
  }

  /** A lump: a ball with `detail` rings, squashed by sy. Smooth for leaves, smoke and helmets; `rough` ones are flat-faced rocks. */
  ball(r: number, colour: number, at: At = {}, sy = 1, detail = 4, rough = 0, smooth = rough === 0): this {
    const rings = detail, sides = detail * 2, polys: number[][][] = [];
    const point = (i: number, j: number): number[] => {
      const t = (i / rings) * Math.PI, p = ((j % sides) / sides) * Math.PI * 2;
      const k = rough && i > 0 && i < rings ? 1 + Math.sin(i * 12.9 + (j % sides) * 78.2 + r * 37) * rough : 1;
      return [Math.sin(t) * Math.sin(p) * r * k, Math.cos(t) * r * sy * k, Math.sin(t) * Math.cos(p) * r * k];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = point(i, j), b = point(i + 1, j), d = point(i + 1, j + 1), e = point(i, j + 1);
      polys.push(i === 0 ? [a, b, d] : i === rings - 1 ? [a, b, e] : [a, b, d, e]);
    }
    return this.faces(polys, colour, at, smooth ? polys.map(p => p.map(([x, y, z]) => [x, y / (sy * sy), z])) : undefined);
  }

  /** Pitched roof with its ridge along x, over a w by d building. */
  gable(w: number, h: number, d: number, roof: number, end: number, at: At = {}, over = 0.35): this {
    const x = w / 2 + over, z = d / 2 + over, drop = (over / (d / 2 + over)) * h, t = 0.16;
    const L = [-x, -drop, z], R = [x, -drop, z], l = [-x, -drop, -z], r = [x, -drop, -z], P = [-x, h, 0], Q = [x, h, 0];
    const up = (p: number[]): number[] => [p[0], p[1] + t, p[2]], X = w / 2;
    this.faces([[[-X, 0, -d / 2], [-X, 0, d / 2], [-X, h * 0.98, 0]], [[X, 0, d / 2], [X, 0, -d / 2], [X, h * 0.98, 0]]], end, at);
    return this.faces([
      [up(L), up(R), up(Q), up(P)], [up(r), up(l), up(P), up(Q)],
      [L, R, up(R), up(L)], [r, l, up(l), up(r)], [L, up(L), up(P), P], [P, up(P), up(l), l], [Q, up(Q), up(R), R], [r, up(r), up(Q), Q],
    ], roof, at);
  }

  get empty(): boolean { return this.pos.n === 0; }

  /** Corners made so far. */
  get count(): number { return this.team.n; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.cut(), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.cut(), 3));
    g.setAttribute('team', new THREE.BufferAttribute(this.team.cut(), 1));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.cut(), 3));
    if (this.jointed) g.setAttribute('limb', new THREE.Float32BufferAttribute(this.limbs, 4));
    return g;
  }
}
