import { describe, expect, it } from 'vitest';
import { quickMatch } from '../src/app/match.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { checkCommand, type Command, type CommandBody } from '../src/sim/index.ts';
import { TOWN_SPACING } from '../src/sim/geometry.ts';
import { addCompany, addTown, canWork, PIT } from '../src/sim/spawn.ts';
import type { UnitKind } from '../src/sim/types.ts';
import { deed, landArmy, noArmy } from '../src/ui/actions.ts';
import { thickest } from '../src/ui/groups.ts';
import { mound } from '../src/ui/land.ts';
import type { Game } from '../src/ui/panel.ts';
import { pits, pitText, sitesOf } from '../src/ui/sites.ts';
import { Bench } from './helpers.ts';

const gameOf = (b: Bench): Game => ({ world: b.world, ctx: b.ctx, me: 0, menu: 'none', cutTown: null, placing: null, burying: null, selected: new Set<number>(), send() {}, why: (body: CommandBody) => checkCommand(b.world, { ...body, player: 0 } as Command, b.ctx) }) as unknown as Game;
const spots = (b: Bench, id?: number): { x: number; z: number }[] => { const { n, step, free } = sitesOf(gameOf(b), id)!.area; return [...free].flatMap((f, i) => (f ? [{ x: ((i % n) + 0.5) * step, z: (Math.floor(i / n) + 0.5) * step }] : [])); };

describe('the ground that shows where a town may stand', () => {
  it('is just what the rules allow', () => {
    const b = new Bench(7).rich(); b.town.people = 60; b.run(5);
    const free = new Set(spots(b).map(s => `${s.x},${s.z}`)), { step, n } = sitesOf(gameOf(b))!.area;
    expect(free.size).toBeGreaterThan(5);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * step, z = (j + 0.5) * step; expect(checkCommand(b.world, { type: 'found-town', player: 0, fromId: b.town.id, x, z }, b.ctx) === null, `${x},${z}`).toBe(free.has(`${x},${z}`)); }
  });
  it('does not give away a town that nobody has found', () => {
    const b = new Bench(7).rich(); b.town.people = 60; b.run(5);
    const at = spots(b)[0], before = spots(b).length, foe = addTown(b.world, 1, at.x, at.z, false, 20);
    b.world.players[0].known = b.world.players[0].known.filter(id => id !== foe.id); b.world.tick += 50;
    expect(spots(b).length).toBe(before);
    expect(checkCommand(b.world, { type: 'found-town', player: 0, fromId: b.town.id, x: at.x, z: at.z }, b.ctx)).toContain('have not found');
    b.world.players[0].known.push(foe.id); b.world.tick += 50;
    expect(spots(b).every(s => dist(s.x, s.z, foe.x, foe.z) >= TOWN_SPACING)).toBe(true);
  });
  it('promises the pits that the town will work, and warns of those it covers', () => {
    const b = new Bench(7), w = b.world, d = w.map.deposits.find(d => d.good === 'metal' && !w.towns.some(t => dist(t.x, t.z, d.x, d.z) < 130))!;
    w.players[0].sight.fill(2);
    const on = { x: d.x + PIT.clear - 6, z: d.z }, off = { x: d.x + PIT.clear + 6, z: d.z };
    expect(canWork(w, d, on)).toBe(false); expect(pits(w, 0, on).covers).toContain(d); expect(pitText(w, 0, on)).toContain('would cover');
    expect(pits(w, 0, off).works).toContain(d);
    const promised = pits(w, 0, off).works.map(d => `${d.x},${d.z}`).sort(), t = addTown(w, 0, off.x, off.z, false, 20);
    expect(t.worksites.filter(s => s.good !== 'grain' && s.good !== 'timber').map(s => `${s.x},${s.z}`).sort()).toEqual(promised);
  });
  it('shows wagons only where they may camp', () => {
    const c = quickMatch(3, { peoples: true }); c.players[0].people = 'tamsi';
    const b = new Bench(3, c), all = spots(b, b.town.id);
    b.run(5); expect(all.length).toBeGreaterThan(5);
    for (const s of all) expect(checkCommand(b.world, { type: 'move-town', player: 0, townId: b.town.id, ...s }, b.ctx)).toBeNull();
  });
  it('takes a click on an old mound for the wish to settle it', () => {
    const b = new Bench(7, { map: 'seven-ruins' }), r = b.world.ruins[0]; b.world.players[0].sight.fill(2);
    expect(mound({ x: r.x + 10, z: r.z }, gameOf(b))).toMatchObject({ type: 'settle-ruin', ruinId: r.id });
    expect(mound({ x: r.x + 200, z: r.z }, gameOf(b), 34)?.type === 'settle-ruin' && dist(r.x + 200, r.z, r.x, r.z) < 34).toBe(false);
  });
});

describe('picking and sending companies', () => {
  const put = (b: Bench, kind: UnitKind) => Object.assign(addCompany(b.world, b.ctx, b.town, kind, false, 0), { state: 'ready' as const });
  it('every company means those on land', () => {
    const b = new Bench(7, { scouts: true }), g = gameOf(b);
    expect(noArmy(g)).toContain('only scouts'); put(b, 'planes'); expect(landArmy(g)).toEqual([]); expect(noArmy(g)).toContain('aircraft');
    const s = put(b, 'spears'); expect(landArmy(g)).toEqual([s]);
  });
  it('aircraft sent home land, and are never dissolved', () => {
    const b = new Bench(7), sent: CommandBody[] = [], g = Object.assign(gameOf(b), { send: (c: CommandBody) => { sent.push(c); } }), wing = put(b, 'planes'), men = put(b, 'spears');
    g.selected.add(wing.id); deed(g, 'dismiss')!.run(); expect(sent).toEqual([{ type: 'halt', companyIds: [wing.id] }]);
    sent.length = 0; g.selected.add(men.id); const d = deed(g, 'dismiss')!; d.run();
    expect(sent).toEqual([{ type: 'send-home', companyIds: [men.id], queue: false }, { type: 'halt', companyIds: [wing.id] }]); expect(d.about).toContain(b.town.name); expect(d.about).toContain('dissolved');
  });
  it('a spread group is looked at where most of it stands', () => {
    expect(thickest([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 400, z: 0 }])).toEqual({ x: 5, z: 0 });
  });
});
