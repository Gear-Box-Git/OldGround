/** Fighting ships. The water line is y = 0 and the bow is at +z. Each flies the owner's colour. */
import type { BufferGeometry } from 'three';
import { Kit, TEAM } from '../kit.ts';
import { STUFF as S } from '../palette.ts';

/** A cut across the hull: where it is, half its breadth, and how high its deck lies. */
type Rib = readonly [z: number, half: number, deck: number];

const LEVEL = Math.PI / 2;

/** A hull through its ribs: sides that lean in below, a band along the top, and a deck. */
function hull(k: Kit, ribs: readonly Rib[], side: number, band: number, deck: number, rail = 0.35, keel = 0.6): void {
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [z0, w0, h0] = ribs[i], [z1, w1, h1] = ribs[i + 1];
    for (const s of [-1, 1]) {
      const face = (a: number, b: number, c: number, d: number, inA: number, inB: number): number[][] => { const f = [[s * w0 * inA, a, z0], [s * w1 * inA, b, z1], [s * w1 * inB, c, z1], [s * w0 * inB, d, z0]]; return s > 0 ? f.reverse() : f; };
      const low0 = h0 - 0.45, low1 = h1 - 0.45;
      k.faces([face(-0.7, -0.7, low1, low0, keel, 0.96), face(low0, low1, h1 + rail, h0 + rail, 0.96, 1.02)], [side, band]);
      if (rail > 0) k.faces([face(h0 + rail, h1 + rail, h1 - 0.02, h0 - 0.02, 1.02, 0.94)], band);
    }
    k.faces([[[-w0 * 0.97, h0, z0], [-w1 * 0.97, h1, z1], [w1 * 0.97, h1, z1], [w0 * 0.97, h0, z0]]], deck);
  }
  // The flat stern.
  const [z, w, h] = ribs[0];
  k.faces([[[-w * 1.02, h + rail, z], [w * 1.02, h + rail, z], [w * keel, -0.7, z], [-w * keel, -0.7, z]]], band);
}

/** A square sail that bellies forward, with a stripe of the owner's colour down the middle. */
function sail(k: Kit, z: number, y: number, wide: number, high: number): void {
  const rows = k.fine ? 4 : 2, at = (u: number, v: number): number[] => [u * wide * (0.42 + v * 0.08), y - v * high, z + 0.25 + Math.sin(v * Math.PI * 0.85) * wide * 0.17 * (1 - u * u * 0.35)];
  k.box(wide * 0.95, 0.13, 0.13, S.woodDark, { y, z });
  for (const [a, b, paint] of [[-1, -0.34, S.canvas], [-0.34, 0.34, TEAM], [0.34, 1, S.canvas]] as const) for (let r = 0; r < rows; r++) k.cloth([[at(a, r / rows), at(a, (r + 1) / rows), at(b, (r + 1) / rows), at(b, r / rows)]], paint);
}

const flag = (k: Kit, z: number, y: number, h: number, long = 1.5): void => { k.drum(0.07, 0.04, h, 5, S.woodDark, { y, z }).cloth([[[0, y + h, z], [0, y + h - 0.95, z], [0, y + h - 0.85, z - long], [0, y + h - 0.15, z - long]]], TEAM); };

/** A round or square house that turns, with its guns level. */
function turret(k: Kit, z: number, y: number, r: number, guns: number, long: number, paint: number, back = false): void {
  k.group({ z, y, ry: back ? Math.PI : 0 }, () => {
    k.box(r * 1.9, r * 0.75, r * 2.2, paint, { z: -r * 0.1 }, 0.86);
    for (let i = 0; i < guns; i++) k.drum(0.13, 0.09, long, k.fine ? 7 : 4, [S.gunmetal, S.ember], { x: guns > 1 ? (i - (guns - 1) / 2) * r * 0.7 : 0, y: r * 0.42, z: r * 0.8, rx: LEVEL - 0.05 });
  });
}

function funnel(k: Kit, z: number, y: number, r: number, h: number, paint: number, lean = -0.08): void {
  k.drum(r, r * 0.88, h, 12, [paint, S.ember], { y, z, rx: lean }).drum(r * 1.03, r * 1.0, h * 0.2, 12, TEAM, { y: y + h * 0.55, z: z + lean * h * 0.55, rx: lean }).drum(r * 0.98, r * 0.98, h * 0.12, 12, [S.ember, S.ember], { y: y + h * 0.92, z: z + lean * h * 0.92, rx: lean });
}

const both = (draw: (k: Kit) => void): BufferGeometry => {
  const a = new Kit(6), b = new Kit(6); a.vary = b.vary = 0.02; b.fine = false; draw(a); draw(b);
  const g = a.geometry(); g.userData.far = b.geometry(); return g;
};

export const SHIPS = {
  /** Oars, a row of shields and one sail. */
  warboat: () => both(k => {
    hull(k, [[-7, 0.5, 2.3], [-5.6, 1.1, 1.4], [-2.5, 1.55, 1.05], [2, 1.55, 1.05], [5, 1.05, 1.4], [7, 0.12, 2.6]], S.wood, TEAM, S.scaffold, 0.35);
    k.box(0.25, 1.5, 0.35, S.gold, { y: 2.5, z: 7, rx: -0.3 }).ball(0.32, S.gold, { y: 4, z: 6.7 }, 1.1, 4).box(0.25, 1.3, 0.3, S.wood, { y: 2.3, z: -7, rx: 0.35 });
    k.drum(0.16, 0.1, 7.6, 7, S.wood, { y: 0.8, z: 0.4 }); sail(k, 0.6, 7.8, 6.2, 4.2);
    const n = k.fine ? 7 : 4;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const z = -4 + (i / (n - 1)) * 8; if (k.fine) k.drum(0.42, 0.42, 0.1, 8, [i % 2 ? S.gold : TEAM, i % 2 ? S.gold : S.linen], { x: s * 1.6, y: 1.25, z, rz: -s * LEVEL }, false); k.box(0.09, 3.6, 0.14, S.scaffold, { x: s * 1.5, y: 1.1, z: z + 0.5, rz: -s * 2.05 }); }
  }),

  /** Two decks of guns under three masts. */
  gunship: () => both(k => {
    hull(k, [[-8.6, 1.9, 4.6], [-6, 2.4, 4.2], [-5.9, 2.4, 2.7], [-1, 2.65, 2.4], [4, 2.35, 2.5], [4.1, 2.35, 3.3], [7.4, 1.1, 3.8], [9, 0.15, 4.4]], S.wood, S.woodDark, S.scaffold, 0.55);
    for (const s of [-1, 1]) {
      k.box(0.12, 0.42, 11, S.canvas, { x: s * 2.5, y: 1.05, z: -1 });
      for (let i = 0; i < (k.fine ? 6 : 3); i++) { const z = -5.2 + i * (k.fine ? 1.7 : 3.4); k.box(0.1, 0.5, 0.55, S.ember, { x: s * 2.6, y: 1, z }).drum(0.17, 0.13, 0.8, k.fine ? 6 : 4, S.gunmetal, { x: s * 2.4, y: 1.26, z, rz: -s * LEVEL }); }
    }
    k.box(4, 1.2, 0.12, S.gold, { y: 2.9, z: -8.62 }); if (k.fine) for (const x of [-1.2, -0.4, 0.4, 1.2]) k.box(0.5, 0.6, 0.1, S.glow, { x, y: 3.2, z: -8.7 });
    k.drum(0.16, 0.07, 4.6, 6, S.wood, { y: 4, z: 8.2, rx: 1.15 });
    for (const [z, h, w] of [[4.6, 9.6, 5.4], [-0.4, 11.4, 6.4], [-5.6, 9, 4.8]]) { k.drum(0.21, 0.1, h, 7, S.wood, { y: 2.2, z }); sail(k, z, 2.2 + h * 0.56, w, h * 0.38); sail(k, z, 2.2 + h * 0.95, w * 0.72, h * 0.33); k.cloth([[[0, 2.4 + h + 0.7, z], [0, 2.4 + h, z], [0, 2.7 + h, z - 1.7]]], TEAM); k.drum(0.05, 0.04, 0.9, 4, S.wood, { y: 2.1 + h, z }); }
  }),

  /** Plates of iron, a ram, two funnels and a big gun at each end. */
  ironclad: () => both(k => {
    hull(k, [[-10.5, 1.3, 1.9], [-8, 2.3, 1.7], [-2, 2.9, 1.6], [4, 2.7, 1.65], [8.5, 1.4, 1.95], [11, 0.1, 2.3]], S.gunmetal, TEAM, S.scaffold, 0.25, 0.85);
    k.drum(0.5, 0.05, 2, 6, S.steelDark, { y: -0.2, z: 10.2, rx: LEVEL + 0.1 });
    // The armoured house in the middle, with guns looking out of its sides.
    k.box(4.5, 1.5, 7.4, S.steelDark, { y: 1.6, z: -0.4 }, 0.9).box(4.1, 0.2, 6.9, S.scaffold, { y: 3.1, z: -0.4 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.drum(0.2, 0.15, 1.5, k.fine ? 7 : 4, [S.gunmetal, S.ember], { x: s * 1.8, y: 2.35, z: -2.8 + i * 2.4, rz: -s * LEVEL });
    turret(k, 6, 1.7, 1.25, 2, 2.6, S.steelDark); turret(k, -6.6, 1.65, 1.25, 2, 2.6, S.steelDark, true);
    k.box(2.6, 1.3, 1.6, S.linen, { y: 3.2, z: 2.3 }).box(3.4, 0.16, 2, S.gunmetal, { y: 4.5, z: 2.3 }); if (k.fine) k.box(2.2, 0.5, 0.05, S.pane, { y: 3.7, z: 3.12 });
    funnel(k, 0.1, 3.1, 0.75, 4.4, S.amber); funnel(k, -2.4, 3.1, 0.75, 4.4, S.amber);
    k.drum(0.14, 0.07, 8.4, 6, S.wood, { y: 3, z: 3.6 }).drum(0.5, 0.55, 0.5, 8, S.gunmetal, { y: 8, z: 3.6 }); flag(k, -9.8, 1.8, 4, 2);
  }),

  /** The long grey ship of the harbour picture. */
  warship: () => both(k => {
    hull(k, [[-13, 1.5, 1.9], [-10, 2.1, 1.75], [-3, 2.45, 1.7], [4, 2.25, 1.95], [9.5, 1.3, 2.5], [14, 0.08, 3.2]], S.steel, S.steel, S.concreteShade, 0.12, 0.7);
    k.box(4.4, 0.3, 0.6, S.ember, { y: -0.2, z: -4 });
    turret(k, 8, 2.35, 1.1, 2, 2.9, S.steel); turret(k, 5.2, 2.9, 1.1, 2, 2.9, S.steel); k.box(2, 0.9, 2, S.steelDark, { y: 2, z: 5.1 }); turret(k, -9.4, 1.85, 1.1, 2, 2.9, S.steel, true);
    k.box(3.4, 1.7, 5, S.steel, { y: 1.9, z: 0.9 }, 0.94).box(2.8, 1.5, 2.8, S.steel, { y: 3.6, z: 1.6 }, 0.94).box(3, 0.5, 2.2, S.pane, { y: 4.3, z: 2 }).box(3.1, 0.25, 3.1, TEAM, { y: 5.1, z: 1.6 });
    k.box(2.6, 1.2, 4.4, S.steel, { y: 1.8, z: -4 }).box(1.9, 0.12, 3.4, TEAM, { y: 3, z: -4 });
    funnel(k, -1.6, 2.6, 0.72, 3.3, S.gunmetal, -0.14); funnel(k, -4, 2.8, 0.72, 3, S.gunmetal, -0.14);
    k.drum(0.16, 0.05, 6.4, 5, S.steelDark, { y: 5.2, z: 0.6 }).box(2.6, 0.1, 0.1, S.steelDark, { y: 8.6, z: 0.6 }).box(1.9, 0.75, 0.14, S.steelDark, { y: 7, z: 0.75, ry: 0.4 }).drum(0.3, 0.8, 0.4, 10, S.concrete, { y: 5.35, z: 2.6, rx: 0.9 });
    flag(k, -12.4, 1.9, 3, 1.9);
  }),
} as const;
