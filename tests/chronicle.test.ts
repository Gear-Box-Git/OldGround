import { expect, test } from 'vitest';
import { Match } from '../src/app/match.ts';
import { wholeGifts } from '../src/campaign/growth.ts';
import { chronicleRules as rules } from '../src/campaign/rules.ts';
import { RULES, STAGES } from '../src/campaign/stages.ts';
import { MATCHES, type Chronicle } from '../src/campaign/types.ts';
import { faultsOf } from '../src/campaign/faults.ts';
import { dist } from '../src/sim/core/dmath.ts';
import { landShare, viewShare } from '../src/sim/systems/victory.ts';
import { homesIn, peopleOf } from '../src/sim/town.ts';
import type { World } from '../src/sim/types.ts';

const begin = (seed: number, people: Parameters<typeof rules.begin>[0]['people'] = 'oru'): Chronicle => rules.begin({ people, difficulty: 'fair', seed }, `story ${seed}`, 5);
/** A match that is over after a few seconds. */
const played = (c: Chronicle, march: number, end: (w: World) => void, ticks = 40): World => {
  const config = rules.matchFor(c, c.marches[march].id);
  config.players[0].controller = 'computer';
  const m = new Match(config);
  for (let i = 0; i < ticks; i++) m.tick();
  end(m.world);
  return m.world;
};
const win = (w: World): void => { w.outcome = { how: 'conquest', team: 0, tick: w.tick }; }, lose = (w: World): void => { w.outcome = { how: 'conquest', team: 1, tick: w.tick }; };
/** The other side takes the player's capital, as at the end of a lost war. */
const fall = (w: World): void => { const seat = w.towns.find(t => t.owner === 0 && t.capital)!; seat.owner = w.players.find(p => p.team === 1)!.id; seat.capital = false; w.companies = w.companies.filter(c => c.owner !== 0); w.players[0].alive = w.towns.some(t => t.owner === 0 && !t.free); lose(w); };

test('a story begins with two neighbours to choose from, and the same choice gives the same story', () => {
  const c = begin(3), again = begin(3);
  expect(again).toEqual(c);
  expect(faultsOf(c)).toEqual([]);
  expect(c.nations[0]).toMatchObject({ name: 'You', stance: 'you', people: 'oru' });
  expect(new Set(c.nations.map(n => n.name)).size).toBe(8);
  expect(new Set(c.marches.flatMap(m => m.against)).size).toBeGreaterThan(1);
  expect(begin(4).land).not.toEqual(c.land);
});

test('every nation keeps its number in a match, and whoever is not in the war stands aside', () => {
  const c = begin(3), was = structuredClone(c), march = c.marches[0], config = rules.matchFor(c, march.id);
  expect(rules.matchFor(c, march.id)).toEqual(config);
  expect(c).toEqual(was);
  expect(config.players.map(p => p.name)).toEqual(c.nations.map(n => n.name));
  expect(config.players[0]).toMatchObject({ controller: 'human', team: 0 });
  expect(config.players.flatMap((p, i) => (p.role ? [] : [i]))).toEqual([0, ...march.against]);
  expect(config.players.filter(p => p.role === 'aside')).toHaveLength(1);
  expect(config.chronicle).toEqual({ id: c.id, match: 1 });
  expect(() => rules.matchFor(c, 'nowhere')).toThrow();
});

test('seven matches make a story, whoever wins them', { timeout: 120_000 }, () => {
  for (const [seed, people, wins] of [[11, 'veyle', () => true], [12, 'tamsi', () => false], [13, 'keth', (n: number) => n % 2 === 1]] as const) {
    let c = begin(seed, people);
    for (let n = 1; n <= MATCHES; n++) {
      const w = played(c, n % c.marches.length, w => {
        expect(w.config.maxAge).toBe(STAGES[n - 1].ends);
        const seat = w.towns.find(t => t.owner === 0 && t.capital)!;
        expect(seat.age).toBe(STAGES[n - 1].opens);
        expect(seat.layers.length).toBeGreaterThanOrEqual(seat.age);
        // Nothing is decided before it begins.
        expect(w.clocks).toEqual([]);
        for (const team of [0, 1]) expect(landShare(w, team)).toBeLessThan(viewShare(w) * 0.9);
        if (wins(n)) win(w); else fall(w);
      });
      const next = rules.after(c, w, 9);
      expect(next).not.toBe(c); expect(rules.after(c, w, 9)).toEqual(next);
      expect(rules.after(next, w, 10)).toBe(next);
      expect(faultsOf(next), `seed ${seed}, match ${n}`).toEqual([]);
      expect(next.chapters.at(-1)).toMatchObject({ match: n, won: wins(n), against: c.marches[n % c.marches.length].against });
      expect(next.chapters.at(-1)!.lines.length).toBeGreaterThan(0);
      for (const l of [...next.chapters.at(-1)!.lines, ...next.marches.map(m => m.text)]) { expect(l).toMatch(/^[A-Z].*[.]$/); expect(l).not.toMatch(/undefined|NaN|null/); }
      c = next;
    }
    expect(c.chapters).toHaveLength(MATCHES);
    expect(c.marches).toEqual([]);
  }
});

test('a lost war costs gifts and towns, but the capital is yours again', () => {
  let c = begin(5); c = rules.after(c, played(c, 0, win), 1);
  const seat = c.towns.find(t => t.nation === 0 && t.capital)!, n = rules.after(c, played(c, 0, fall), 2), now = n.towns.find(t => t.id === seat.id)!;
  expect(now).toMatchObject({ nation: 0, capital: true, name: seat.name });
  expect(now.taken).toBeUndefined();
  // One gift is lost, and of the three that the quiet years bury two stay whole.
  expect(wholeGifts(now.layers)).toBe(wholeGifts(seat.layers) - 1 + 2);
  expect(n.chapters[1].lines.join(' ')).toContain(`emptied ${seat.name}`);
  expect(n.marches.length).toBeGreaterThan(1);
});

test('a match that was given up counts as lost', () => {
  const c = begin(5), n = rules.after(c, played(c, 0, () => {}), 1);
  expect(n.chapters[0].won).toBe(false); expect(n.marches.length).toBeGreaterThan(1);
});

test('towns taken, founded and fallen stay on the map, with their past', () => {
  const c = begin(6), foe = c.marches[0].against[0];
  let theirs = '';
  const n = rules.after(c, played(c, 0, w => {
    const t = w.towns.find(t => t.owner === foe)!; theirs = t.name;
    t.owner = 0; t.capital = false;
    w.ruins.push({ id: w.nextId++, name: 'Fallen', was: foe, x: 500, z: 500, baseHeight: 8, layers: [{ age: 0, buried: [{ kind: 'well', broken: false, studied: false }] }] });
    win(w);
  }), 1);
  expect(n.towns.find(t => t.name === theirs)).toMatchObject({ nation: 0, capital: false, taken: { from: foe, match: 1 } });
  expect(n.ruins.find(r => r.name === 'Fallen')).toMatchObject({ was: foe, fell: 1 });
  expect(n.nations[foe]).toMatchObject({ gone: true });
});

test('whoever gives a town back to its people has a friend', () => {
  const c = begin(6), foe = c.marches[0].against[0], n = rules.after(c, played(c, 0, w => { const t = w.towns.find(t => t.owner === foe)!; t.owner = 0; t.capital = false; t.free = true; win(w); }), 1);
  expect(n.nations[foe]).toMatchObject({ stance: 'ally' });
  expect(n.towns.find(t => t.nation === foe)).toMatchObject({ capital: true });
  expect(n.nations[foe].gone).toBeUndefined();
});

test('the best companies come along, with their names and records', () => {
  let c = begin(8); c = rules.after(c, played(c, 0, win), 1);
  const before = played(c, 0, w => { const k = w.companies.filter(k => k.owner === 0 && !k.scouts); k[0].rank = 3; k[0].record = { fights: 9, felled: 95, since: 1 }; k[0].name = 'The Old Guard'; win(w); });
  c = rules.after(c, before, 2);
  expect(c.veterans[0]).toMatchObject({ name: 'The Old Guard', rank: 3, since: 2, gear: STAGES[2].opens, record: { felled: 95 } });
  expect(c.veterans.length).toBeLessThanOrEqual(STAGES[2].companies);
  const w = played(c, 0, () => {}, 0), old = w.companies.find(k => k.name === 'The Old Guard')!;
  expect(old).toMatchObject({ owner: 0, rank: 3 });
  expect(w.towns.some(t => t.owner === 0 && dist(t.x, t.z, old.x, old.z) < 120)).toBe(true);
});

test('a chapter says who founded a town, what was lost and who did not come through', () => {
  let c = begin(8); c = rules.after(c, played(c, 0, win), 1);
  const foe = c.marches[0].against[0];
  c.towns.push({ ...structuredClone(c.towns.find(t => t.nation === 0)!), id: c.nextId++, name: 'Lowmere', capital: false, x: 300, z: 300 });
  c.veterans = c.veterans.map((v, i) => ({ ...v, record: { ...v.record, fights: i ? 0 : 3, felled: 50 } }));
  const gone = c.veterans[0]?.name, w = played(c, 0, w => {
    const t = structuredClone(w.towns[0]); Object.assign(t, { id: w.nextId++, name: 'Thole', owner: 0, was: foe, capital: false, x: 620, z: 420 }); w.towns.push(t);
    w.towns = w.towns.filter(t => t.name !== 'Lowmere'); w.roads = []; w.companies = w.companies.filter(k => k.name !== gone);
    win(w);
  }), n = rules.after(c, w, 2), told = n.chapters[1].lines.join(' ');
  expect(n.towns.find(t => t.name === 'Thole')).toMatchObject({ nation: 0, taken: { from: foe, match: 2 } });
  expect(told).toMatch(/You took .*Thole/); expect(told).not.toContain('founded Thole');
  expect(told).toMatch(/You lost Lowmere\. .* left nothing standing/);
  if (gone) expect(told).toContain('did not come through it');
});

test('a town that nobody filled has room to build, and there are homes for its people and its soldiers', () => {
  let c = begin(9);
  for (let n = 1; n <= 5; n++) c = rules.after(c, played(c, 0, win), n);
  const w = played(c, 0, () => {}, 0);
  for (const t of w.towns.filter(t => !w.players[t.owner].role)) {
    expect(t.plots.filter(p => p === null).length, t.name).toBeGreaterThanOrEqual(RULES.free);
    expect(peopleOf(w, t), t.name).toBeLessThanOrEqual(homesIn(t) * 1.15);
  }
});

test('what the player built still stands in the next match, a Turning that was paid for is finished, and gifts on their way arrive', () => {
  let c = rules.after(begin(9), played(begin(9), 0, win), 1);
  const w = played(c, 0, w => {
    const t = w.towns.find(t => t.owner === 0 && t.capital)!;
    t.age = 2; t.layers = [{ age: 0, buried: [{ kind: 'well', broken: false, studied: false }] }, { age: 1, buried: [] }];
    t.plots = (['kiln', 'granary', 'market', 'house', 'house', 'house', 'house', 'house', 'house', 'dock', 'workshop', 'barracks'] as const).map(kind => ({ kind, progress: 1, health: 100 }));
    w.carts.push({ id: w.nextId++, owner: 0, cargo: 'gift', load: { grain: 0, timber: 0, clay: 0, metal: 0 }, gift: { kind: 'shrine', broken: false, studied: false }, roadId: null, toId: t.id, line: [0, 0, 1, 1], at: 0, health: 1, x: 0, z: 0 });
    win(w);
  }), seat = w.towns.find(t => t.owner === 0 && t.capital)!;
  const kinds = (c: Chronicle): (string | undefined)[] => (c.towns.find(t => t.name === seat.name)!.plots ?? []).map(p => (typeof p === 'string' ? p : p?.kind));
  const still = rules.after(c, w, 2);
  expect(kinds(still).slice(0, 12)).toEqual(['kiln', 'granary', 'market', 'house', 'house', 'house', 'house', 'house', 'house', 'dock', 'workshop', 'barracks']);
  expect(still.towns.find(t => t.name === seat.name)!.layers.flatMap(l => l.buried.map(b => b.kind))).toContain('shrine');
  seat.turning = { to: 3, bury: [0, 1, 2], ticks: 400, ticksLeft: 30 };
  c = rules.after(c, w, 2);
  const now = c.towns.find(t => t.name === seat.name)!;
  expect(now.age).toBe(3);
  expect(now.layers.find(l => l.age === 2)!.buried.map(b => b.kind)).toEqual(['kiln', 'granary', 'market']);
  expect(kinds(c)).toContain('dock');
  expect(w.towns.find(t => t.id === seat.id)!.turning).not.toBeNull();
});

test('a story says which towns take orders in the next match', () => {
  const c = begin(9), seat = c.towns.find(t => t.nation === 0)!, id = c.marches[0].id;
  expect(rules.leads(c, id)).toEqual({ led: [seat.name], alone: [] });
  c.towns.push({ ...structuredClone(seat), id: c.nextId++, name: 'Lowmere', capital: false, x: 300, z: 300 });
  expect(rules.leads(c, id)).toEqual({ led: [seat.name], alone: ['Lowmere'] });
  const w = played(c, 0, () => {}, 0);
  expect(w.towns.filter(t => t.owner === 0 && t.free).map(t => t.name)).toEqual(['Lowmere']);
});

test('a Turning finished in a lost match stays, though the wagons of the capital were burned', () => {
  let c = begin(5, 'tamsi'); c = rules.after(c, played(c, 0, win), 1);
  const seat = c.towns.find(t => t.nation === 0 && t.capital)!, top = seat.age;
  const burn = (w: World): void => {
    const t = w.towns.find(t => t.owner === 0 && t.capital)!, gift = (kind: 'well' | 'kiln' | 'shrine') => ({ kind, broken: false, studied: false });
    w.players[0].burned = { name: t.name, x: t.x, z: t.z, layers: [...t.layers.filter(l => l.age !== top), { age: top, buried: [gift('well'), gift('kiln'), gift('shrine')] }] };
    w.towns = w.towns.filter(o => o !== t); w.companies = []; w.roads = []; lose(w);
  };
  const n = rules.after(c, played(c, 0, burn), 2), now = n.towns.find(t => t.id === seat.id)!;
  expect(now.age).toBeGreaterThan(top); expect(now.layers.find(l => l.age === top)!.buried.map(b => b.kind)).toEqual(['well', 'kiln', 'shrine']);
  expect(n.chapters[1].lines.join(' ')).toContain('came back with new wagons'); expect(faultsOf(n)).toEqual([]);
});

test('below fair, rivals bring less, and less again after wars lost in a row', () => {
  const army = (c: Chronicle): number => rules.matchFor(c, c.marches[0].id).players.reduce((n, p) => n + (p.team === 1 && !p.role ? p.setup?.companies?.length ?? 0 : 0), 0);
  const at = (difficulty: 'fair' | 'calm', ends: ((w: World) => void)[]): number => { let c = begin(7); ends.forEach((end, i) => { c = rules.after(c, played(c, 0, end), i + 1); }); return army({ ...c, difficulty }); };
  expect(at('calm', [win, win])).toBeLessThan(at('fair', [win, win]));
  const ratio = (ends: ((w: World) => void)[]): number => at('calm', ends) / at('fair', ends);
  expect(ratio([win, lose, lose, lose])).toBeLessThan(ratio([win, lose, lose, win]));
});
