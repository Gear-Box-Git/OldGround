import { describe, expect, it } from 'vitest';
import { Match, quickMatch } from '../src/app/match.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { BALANCE } from '../src/sim/data/balance.ts';
import { mapWidth } from '../src/sim/geometry.ts';
import { generateMap } from '../src/sim/mapgen/index.ts';
import { isRaided } from '../src/sim/systems/economy.ts';
import { CLAIM_TICKS } from '../src/sim/systems/finds.ts';
import { addCompany } from '../src/sim/spawn.ts';
import type { Company, Find } from '../src/sim/types.ts';
import { Bench } from './helpers.ts';

/** A bench whose scouts stand still, with one find far from everybody. */
function field(kind: Find['kind'] = 'family', amount = 4): { b: Bench; mine: Company; theirs: Company; f: Find } {
  const b = new Bench(7, { scouts: true }), [mine, theirs] = b.world.companies, f = { ...b.world.map.finds![0], kind, amount, claim: null };
  b.world.map.finds = [f];
  return { b, mine, theirs, f };
}
const put = (c: Company, f: Find, off = 0): void => { c.x = f.x + off; c.z = f.z; };

describe('scouts and finds', () => {
  it('lays the same finds before both sides, on dry land, clear of towns and pits', () => {
    for (const map of ['two-rivers', 'broken-ridge', 'seven-ruins'] as const) for (const players of [2, 3, 4, 8]) for (let seed = 1; seed < 6; seed++) {
      let id = 1;
      const m = generateMap(map, players, seed, () => id++, true), w = mapWidth(m), finds = m.finds!;
      expect(finds.length, `${map} ${players} ${seed}`).toBeGreaterThanOrEqual(Math.ceil(players / 2) * 8);
      for (const f of finds) {
        expect(finds.some(o => o.kind === f.kind && o.amount === f.amount && o.x === w - f.x && o.z === w - f.z)).toBe(true);
        expect(Math.min(...m.starts.map(s => dist(s.x, s.z, f.x, f.z)))).toBeGreaterThan(70);
        for (const d of m.deposits) expect(dist(d.x, d.z, f.x, f.z)).toBeGreaterThan(14);
      }
    }
  });
  it('leaves the land as it was in a match without them', () => {
    let a = 1, b = 1;
    const plain = generateMap('two-rivers', 2, 5, () => a++), rich = generateMap('two-rivers', 2, 5, () => b++, true);
    expect(plain.finds).toBeUndefined();
    expect(rich.height).toEqual(plain.height); expect(rich.ground).toEqual(plain.ground); expect(rich.deposits).toEqual(plain.deposits);
    expect(new Bench(7).world.companies).toHaveLength(0);
  });
  it('takes a few seconds alone, and then a family goes to the nearest town', () => {
    const { b, mine, f } = field(), people = b.town.people;
    put(mine, f); b.run(CLAIM_TICKS - 1);
    expect(b.world.map.finds).toHaveLength(1);
    const events = b.run(1).filter(e => e.type === 'found');
    expect(events).toMatchObject([{ by: 0, kind: 'family', amount: 4 }]);
    expect(b.world.map.finds).toHaveLength(0); expect(b.town.people).toBeGreaterThanOrEqual(people + 4);
  });
  it('gives goods to the store at once', () => {
    const { b, mine, f } = field('metal', 50);
    put(mine, f); b.run(CLAIM_TICKS);
    expect(b.world.players[0].goods.metal).toBeGreaterThanOrEqual(50);
  });
  it('gives nothing while rivals stand there together, and starts again when one has left', () => {
    const { b, mine, theirs, f } = field();
    put(mine, f); b.run(CLAIM_TICKS - 5); put(theirs, f, 10); b.run(5);
    expect(b.world.map.finds![0].claim).toBeNull();
    theirs.x += 200; put(mine, f); mine.state = 'ready'; b.run(CLAIM_TICKS - 1);
    expect(b.world.map.finds).toHaveLength(1);
  });
  it('sends scouts who never eat, never stop work and never take a town', () => {
    const { b, mine, theirs } = field(), rival = b.world.towns[1], s = rival.worksites[0];
    b.world.companies = [mine]; mine.x = s.x; mine.z = s.z; mine.bread = 100;
    expect(isRaided(b.world, rival, s)).toBe(false);
    b.run(50); expect(mine.bread).toBe(100);
    rival.people = 4; mine.x = rival.x; mine.z = rival.z;
    b.run(400, { type: 'attack', player: 0, companyIds: [mine.id], targetId: rival.id, queue: false });
    expect(rival.owner).toBe(1); expect(theirs.scouts).toBe(true);
  });
  it('adds the scouts to the workers once they are sent home, and asks no homes for them before', () => {
    const { b, mine } = field(), before = b.town.people;
    b.run(100, { type: 'send-home', player: 0, companyIds: [mine.id] });
    expect(b.world.companies).not.toContain(mine);
    expect(b.town.people).toBeGreaterThanOrEqual(before + BALANCE.scouts.men);
  });
  it('lets a computer that found everything put its scouts to work, and counts them as no army', () => {
    const c = quickMatch(3, { scouts: true });
    for (const p of c.players) p.controller = 'computer';
    const m = new Match(c), found = [0, 0];
    while (m.world.tick < 4800) for (const e of m.tick()!) if (e.type === 'found') found[e.by]++;
    expect(Math.min(...found)).toBeGreaterThanOrEqual(3);
    expect(m.world.companies.some(c => c.scouts)).toBe(false);
  });
  it('is claimed by an ordinary company too', () => {
    const { b, f } = field('clay', 40), c = addCompany(b.world, b.ctx, b.town, 'spears', false, 0), clay = b.world.players[0].goods.clay;
    put(c, f); b.run(CLAIM_TICKS);
    expect(b.world.players[0].goods.clay).toBeGreaterThanOrEqual(clay + 40);
  });
});
