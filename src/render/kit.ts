/**
 * Builds models from simple shapes with flat faces and painted vertices. All the
 * art in the game is made here in code, so it is original and weighs nothing.
 *
 * Paint a shape TEAM and each instance shows it in its owner's colour.
 */
import * as THREE from 'three';

/** Stands for "the owner's colour". */
export const TEAM = -1;

export interface At {
  x?: number; y?: number; z?: number;
  /** Turns, in radians, applied in the order x, z, y. */
  rx?: number; ry?: number; rz?: number;
}

const c = new THREE.Color();

export class Kit {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly team: number[] = [];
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

  private matrix(at: At): THREE.Matrix4 {
    this.e.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, 'YZX');
    return this.m.makeRotationFromEuler(this.e).setPosition(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  }

  /** Flat faces from a list of polygons, each a list of points, anticlockwise from outside. */
  faces(polys: number[][][], colour: number | number[], at: At = {}): this {
    const m = this.matrix(at).clone().premultiply(this.frame), shade = 1 + (this.random() - 0.5) * 2 * this.vary;
    polys.forEach((poly, n) => {
      const paint = Array.isArray(colour) ? colour[n % colour.length] : colour;
      if (paint === TEAM) c.setRGB(1, 1, 1); else c.setHex(paint);
      const pts = poly.map(p => this.v.set(p[0], p[1], p[2]).applyMatrix4(m).toArray());
      for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) {
        this.pos.push(p[0], p[1], p[2]);
        this.col.push(c.r * shade, c.g * shade, c.b * shade);
        this.team.push(paint === TEAM ? 1 : 0);
      }
    });
    return this;
  }

  /** Box standing on y = 0. `taper` shrinks the top. Colours: one, or [sides, top]. */
  box(w: number, h: number, d: number, colour: number | [number, number], at: At = {}, taper = 1): this {
    const x = w / 2, z = d / 2, X = x * taper, Z = z * taper;
    const a = [-x, 0, z], b = [x, 0, z], e = [x, 0, -z], f = [-x, 0, -z], A = [-X, h, Z], B = [X, h, Z], E = [X, h, -Z], F = [-X, h, -Z];
    const [side, top] = Array.isArray(colour) ? colour : [colour, colour];
    return this.faces([[a, b, B, A], [b, e, E, B], [e, f, F, E], [f, a, A, F], [A, B, E, F]], [side, side, side, side, top], at);
  }

  /** Drum, cone or prism standing on y = 0. A top radius of 0 gives a point. */
  drum(r0: number, r1: number, h: number, sides: number, colour: number | [number, number], at: At = {}): this {
    const [side, top] = Array.isArray(colour) ? colour : [colour, colour], polys: number[][][] = [], paint: number[] = [], cap: number[][] = [];
    for (let i = 0; i < sides; i++) {
      const p = (i / sides) * Math.PI * 2, q = ((i + 1) / sides) * Math.PI * 2;
      const a = [Math.sin(p) * r0, 0, Math.cos(p) * r0], b = [Math.sin(q) * r0, 0, Math.cos(q) * r0];
      const A = [Math.sin(p) * r1, h, Math.cos(p) * r1], B = [Math.sin(q) * r1, h, Math.cos(q) * r1];
      polys.push(r1 > 0 ? [a, b, B, A] : [a, b, A]); paint.push(side);
      cap.push(A);
    }
    if (r1 > 0) { polys.push(cap); paint.push(top); }
    return this.faces(polys, paint, at);
  }

  /** A lump: a ball with `detail` rings, squashed by sy. Good for leaves, smoke, helmets and rocks. */
  ball(r: number, colour: number, at: At = {}, sy = 1, detail = 4, rough = 0): this {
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
    return this.faces(polys, colour, at);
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

  get empty(): boolean { return this.pos.length === 0; }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('team', new THREE.Float32BufferAttribute(this.team, 1));
    g.computeVertexNormals();
    return g;
  }
}
