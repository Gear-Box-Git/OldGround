/** How the peoples of the water build: Oru in sun-dried brick with palms between, Veyle in white plaster and dark beams under slate. */
import type { Kit } from '../../kit.ts';
import { STUFF as S } from '../../palette.ts';
import type { AgeStyle } from '../town.ts';
import { bell, framed, house } from './bell.ts';
import { bronze } from './bronze.ts';
import { chimney, drape, pane, pitched, sides } from './parts.ts';
import { flag, pot, reed, woodpile } from './reed.ts';

function palm(k: Kit, x: number, z: number, h: number, v: number): void {
  k.group({ x, z, ry: v * 1.7 }, () => {
    const lean = 0.13 + (v % 3) * 0.05;
    for (let i = 0; i < 4; i++) k.drum(0.24 - i * 0.03, 0.2 - i * 0.03, h / 4 + 0.05, 7, S.trunk, { x: Math.sin(lean) * (i / 4) * h * 0.9, y: (i / 4) * h, rz: -lean });
    const X = Math.sin(lean) * h * 0.92, leaves = k.fine ? 9 : 6;
    for (let i = 0; i < leaves; i++) k.group({ x: X, y: h, ry: (i / leaves) * Math.PI * 2 + v }, () => {
      const p = (t: number, w: number): number[] => [w * Math.sin(t * Math.PI * 0.9 + 0.25) * 0.5, 0.5 * Math.sin(t * 2.4) - t * t * 1.5, t * 2.9];
      for (let j = 0; j < 3; j++) k.cloth([[p(j / 3, -1), p(j / 3, 1), p((j + 1) / 3, 1), p((j + 1) / 3, -1)]], i % 2 ? S.leaf : S.leafLight);
    });
    k.ball(0.2, S.clay, { x: X + 0.2, y: h - 0.2 }, 1, 4).ball(0.2, S.clay, { x: X - 0.15, y: h - 0.25, z: 0.2 }, 1, 4);
  });
}

/** The same age as everyone's, with brick homes and palms among it. */
const oruFrom = (style: AgeStyle, brick: number): AgeStyle => ({
  ...style,
  hall(k) { style.hall(k); palm(k, -8.7, 6.6, 6, 1); palm(k, 8.8, 5.8, 5.2, 2); },
  home(k, v) {
    if (v % 9 === 4) { palm(k, -0.6, 0.4, 5.6, v); palm(k, 1.4, -0.9, 4.4, v + 1); pot(k, 0.6, 1.6); return; }
    (v % 10 < brick ? bronze : style).home(k, v);
  },
});
export const ORU: Partial<Record<0 | 1 | 2 | 3 | 4, AgeStyle>> = {
  0: { ...reed, hall(k) { reed.hall(k); palm(k, -8.4, -5.4, 6.2, 1); palm(k, 8.6, -4.8, 5.4, 2); }, home(k, v) { reed.home(k, v); if (v % 2) palm(k, -3.6, -1.2, 5.4, v); } },
  1: oruFrom(bronze, 10),
  2: { ...oruFrom({ ...bronze, hall: k => { k.box(18.5, 1.2, 15, S.mudDark, {}, 0.97); k.group({ y: 1.2 }, () => bronze.hall(k)); for (const x of [-7.6, 7.6]) { k.box(3, 5.4, 3, S.lime, { x, y: 1.2, z: -4.6 }, 0.9).box(3.2, 0.5, 3.2, S.gold, { x, y: 6.5, z: -4.6 }); } } }, 10), wall: (k, length) => { bronze.wall!(k, length); k.box(length, 0.5, 1.9, S.lime, { y: 3.1 }); }, wallHigh: 5.8 },
};
export const oruLater = (style: AgeStyle): AgeStyle => oruFrom(style, 6);

/** A long hall of beams and plaster under a steep slate roof. Each age gives it a taller lantern. */
function veyleHall(k: Kit, tower: number): void {
  k.box(15.5, 0.7, 11.5, S.stoneDark).box(14.4, 2.2, 9.4, S.stone, { y: 0.7 });
  framed(k, 14.8, 2.7, 9.8, 2.9, 3);
  pitched(k, 14.8, 9.8, 6.2, 5.6, S.slate, S.slateDark, S.plaster, 0, 0, 0.6);
  for (const x of [-4.6, 4.6]) k.group({ x, z: 4.6 }, () => { framed(k, 2.8, 2.3, 1.6, 5.4, 1); k.group({ y: 7.7, ry: Math.PI / 2 }, () => pitched(k, 2.4, 2.8, 2, 0, S.slate, S.slateDark, S.plaster, 0, 0, 0.3)); });
  k.box(4.6, tower, 4.6, S.lime, { z: 1.4 }).box(5.2, 0.45, 5.2, S.stone, { y: tower, z: 1.4 });
  sides(k, 4.6, 4.6, (_, side) => { pane(k, 0, tower - 3, 0.02, 1.5, 2.2, S.glow); if (side === 0) { pane(k, 0, 0.7, 3, 2, 2.4, S.door); drape(k, 0, tower - 6.4, 0.1, 2, 2.6); } }, { z: 1.4 });
  k.drum(3.7, 0, 5.4, 4, S.slate, { y: tower + 0.4, z: 1.4, ry: Math.PI / 4 }).drum(0.12, 0, 1.8, 5, S.gold, { y: tower + 5.6, z: 1.4 });
  chimney(k, -6, -2.6, 7.4, 4.6, S.brick, 0.9); chimney(k, 6, -2.6, 7.4, 4.6, S.brick, 0.9);
  flag(k, 8.4, 5, 7.2); woodpile(k, -8.4, 3.4, 1.4);
}
const cottage = (k: Kit, v: number, storeys: number): void => {
  const w = 4 + ((v * 7) % 5) * 0.22, d = 3.7 + (v % 3) * 0.2;
  k.group({ ry: v % 3 === 2 ? Math.PI / 2 : 0 }, () => house(k, v % 3 === 2 ? 4 : w, d, storeys, v, v % 4 !== 1));
  if (v % 5 === 2) k.group({ x: w / 2 + 0.6, z: 1 }, () => { for (const s of [-1, 1]) k.box(0.12, 1.7, 0.12, S.wood, { z: s }); k.box(0.1, 0.1, 2.3, S.wood, { y: 1.6 }).box(0.05, 1.05, 1.8, S.sack, { y: 0.55 }); });
};
/** Slate roofs over homes and towers long before anyone else has them. */
const veyleFrom = (style: AgeStyle, tower: number, storeys: number): AgeStyle => ({
  ...style, tall: tower + 7,
  hall: k => veyleHall(k, tower),
  home: (k, v) => cottage(k, v, v % 4 === 0 ? storeys : 2),
  building(k, kind) { if (kind === 'house' || kind === 'dock' || kind === 'granary' || kind === 'market' || kind === 'stable') bell.building(k, kind); else style.building(k, kind); },
  tower: style.tower && (k => {
    k.drum(2.6, 2.3, 7.6, 14, S.stone).drum(2.3, 2.8, 0.8, 14, S.stoneDark, { y: 7.3 }).drum(2.8, 2.8, 1, 14, S.lime, { y: 8.1 }).drum(3.1, 0, 4.6, 14, S.slate, { y: 9.1 }).drum(0.09, 0.05, 1.1, 5, S.gold, { y: 13.6 });
    k.box(0.35, 1.2, 0.2, S.door, { y: 4.6, z: 2.45 });
  }),
});
export const VEYLE: Partial<Record<0 | 1 | 2, AgeStyle>> = { 0: veyleFrom(reed, 9, 2), 1: veyleFrom({ ...bronze, wall(k, length) { k.box(length, 5.2, 1.7, [S.stone, S.stoneDark], {}, 0.99).box(length, 0.3, 2, S.wood, { y: 4.4 }); for (let i = 0; i < 5; i++) k.box(0.66, 0.66, 0.5, S.stone, { x: (i - 2) * length * 0.2, y: 5.2, z: 0.6 }); } }, 12, 3), 2: veyleFrom({ ...bell, wallHigh: 7.4 }, 15, 3) };
