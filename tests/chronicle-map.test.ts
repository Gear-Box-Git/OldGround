/** The Chronicle's map and words. Its rules are tested in chronicle.test.ts, and its screens by tools/story.ts. */
import { describe, expect, it } from 'vitest';
import { pictureOf } from '../src/campaign/picture.ts';
import { sampleChronicle } from '../src/campaign/sample.ts';
import { MATCHES, type Chapter, type Chronicle } from '../src/campaign/types.ts';
import { cellOf, mapWidth } from '../src/sim/geometry.ts';
import { Ground } from '../src/sim/types.ts';
import { resample } from '../src/render/ribbon.ts';
import { aboutRuin, aboutTown, aboutVeteran, beginning, bestFirst, ending, nextTitle, opening, result, ruinName, townName, whoObeys } from '../src/ui/chronicle-words.ts';

const near = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const chapter = (match: number, won: boolean): Chapter => ({ match, title: 'The ford', against: [2], won, how: 'conquest', ticks: 22800, age: 2, lines: [] });

describe('the picture of the land', () => {
  const c = sampleChronicle(), before = structuredClone(c), { world: w, place } = pictureOf(c);
  it('shows every town and ruin in its own nation, all in plain sight, and leaves the story as it was', () => {
    expect(c).toEqual(before);
    expect(w.towns.map(t => [t.name, t.owner, t.age, t.layers.length]).sort()).toEqual(c.towns.map(t => [t.name, t.nation, t.age, t.layers.length]).sort());
    expect(w.ruins.map(r => r.name)).toEqual(c.ruins.map(r => r.name)); expect(w.roads).toHaveLength(1);
    expect(w.players.map(p => p.name)).toEqual(['You', 'Hollin', 'Vess']);
    for (const t of w.towns) expect(w.land[cellOf(w.map, t.x, t.z)], t.name).toBe(t.owner + 1);
    expect(w.players[0].sight.every(v => v === 2)).toBe(true);
  });
  it('is shorter than the land, but keeps each town and its fields at their true size', () => {
    const full = c.towns.find(t => t.name === 'Orumai')!, small = w.towns.find(t => t.name === 'Orumai')!;
    expect(mapWidth(w.map)).toBeLessThan(800);
    expect(near(small, place(full.x, full.z))).toBeLessThan(0.01);
    expect(near(place(full.x + 30, full.z), small)).toBeCloseTo(30, 5);
    for (const t of w.towns) for (const s of t.worksites) { expect(s.x > 0 && s.z > 0 && s.x < mapWidth(w.map) && s.z < mapWidth(w.map)).toBe(true); expect(near(s, t), t.name).toBeGreaterThan(32); }
    // Nobody lives in the river, and it is still there.
    for (const t of w.towns) expect(w.map.ground[cellOf(w.map, t.x, t.z)]).not.toBe(Ground.Water);
    expect(w.map.ground.filter(g => g === Ground.Water).length).toBeGreaterThan(1000);
    // What lies in one line stays in order, so nothing folds over itself.
    for (let z = 20; z < 1000; z += 60) for (let x = 0, last = -1; x < 1000; x += 5) { const p = place(x, z); expect(p.x).toBeGreaterThan(last); last = p.x; }
  });
  it('keeps a nation its colour when others before it are gone, and can show a land that nobody lives on', () => {
    const gone = sampleChronicle(); gone.towns = gone.towns.filter(t => t.nation !== 1); gone.nations[1].gone = true;
    expect(pictureOf(gone).world.towns.find(t => t.name === 'Vess')!.owner).toBe(2);
    gone.towns = []; gone.roads = []; expect(pictureOf(gone).world.towns).toEqual([]);
    const lost = sampleChronicle(); lost.towns = lost.towns.filter(t => t.nation === 2); lost.roads = [];
    expect(pictureOf(lost).world.players[0].sight.length).toBeGreaterThan(0);
  });
});

describe('a border', () => {
  it('stays on its curve, however fine the steps it is made of', () => {
    const ring = Array.from({ length: 400 }, (_, i) => [Math.cos(i / 400 * Math.PI * 2) * 100, Math.sin(i / 400 * Math.PI * 2) * 100]).flat();
    for (const step of [2, 4, 12]) { const l = resample(ring, step, true); for (let i = 0; i < l.length; i += 2) expect(Math.hypot(l[i], l[i + 1]), `step ${step}`).toBeGreaterThan(99); }
  });
});

describe('the words of the Chronicle', () => {
  const c = sampleChronicle();
  it('name the towns and ruins as the design does', () => {
    expect(c.towns.map(t => townName(c, t).text)).toEqual(['Orumai', 'Tarn, taken in match 3', 'Hollin, an ally', 'Vess']);
    expect(c.ruins.map(r => ruinName(r).text)).toEqual(['Ruin from match 2', 'Luthen']);
    expect(nextTitle(c.marches[0])).toBe('Next match: the ruin by the river');
    expect(nextTitle({ ...c.marches[0], title: 'Orumai burns' })).toBe('Next match: Orumai burns');
    const lost = structuredClone(c); Object.assign(lost.towns[1], { nation: 2, taken: { from: 0, match: 4 } });
    expect(townName(lost, lost.towns[1])).toMatchObject({ text: 'Tarn, lost in match 4', tone: 'rival' });
  });
  it('tell what lies where', () => {
    expect(aboutTown(c, c.towns[1]).join(' ')).toBe('Your town, in the Bronze Age. Veyle built it. You took it from Vess in match 3.');
    expect(aboutTown(c, c.towns[1], ['Orumai']).join(' ')).toContain('It looks after itself in the next match'); expect(aboutTown(c, c.towns[0], ['Orumai']).join(' ')).toContain('takes your orders');
    expect(whoObeys({ led: ['Orumai'], alone: ['Tarn', 'Vess'] })).toBe('You lead Orumai. Tarn and Vess look after themselves'); expect(whoObeys({ led: ['Orumai'], alone: [] })).toBe('');
    expect(aboutTown(c, { ...c.towns[0], id: 9 }).join(' ')).not.toMatch(/live/);
    expect(aboutRuin(c, c.ruins[0]).join(' ')).toBe('Your town until it fell in match 2. Still buried here: a well, a granary and a kiln. Whoever settles on it has them.');
  });
  it('do not call a company famous that has never fought', () => {
    const v = { ...c.veterans[0], name: 'First Orumai Spears', rank: 3, record: { fights: 0, felled: 0, since: 0 as const } };
    expect(aboutVeteran(v)).not.toMatch(/Famous/); expect(bestFirst([v, c.veterans[0]])[0]).toBe(c.veterans[0]);
  });
  it('have an opening for each people, a beginning for each match, and a result for each chapter', () => {
    const all = (['oru', 'keth', 'tamsi', 'veyle'] as const).map(people => opening({ ...c, nations: [{ ...c.nations[0], people }] })[0]); expect(new Set(all).size).toBe(4);
    expect(new Set(Array.from({ length: MATCHES }, (_, i) => beginning(i + 1))).size).toBe(MATCHES);
    expect(result(chapter(1, true))).toBe('You won it by holding every rival capital, after 38 minutes, in the Road Age.');
    expect(result(chapter(1, false))).toBe('You lost it, after 38 minutes, in the Road Age.');
  });
  it('have an ending for every way it can go, and speak only of what is there', () => {
    const at = (won: number, more: Partial<Chronicle> = {}) => ending({ ...sampleChronicle(), chapters: Array.from({ length: MATCHES }, (_, i) => chapter(i + 1, i < won)), marches: [], ...more });
    expect(new Set(Array.from({ length: MATCHES + 1 }, (_, i) => at(i).title)).size).toBe(5);
    const e = at(5); expect(e.facts[0]).toEqual(['Matches won', '5 of 7']); expect(e.text.join(' ')).toContain('Orumai stands on two older towns'); expect(e.text.join(' ')).toContain('Sedgemoor lies under the grass'); expect(e.text.join(' ')).toContain('First Orumai Spears marched with you from match 1');
    const bare = at(0, { towns: [], ruins: [], veterans: [] }); expect(bare.text).toHaveLength(1); expect(bare.text[0]).toMatch(/the last of your towns/);
  });
  it('are free of dashes, doubled words and unfinished sentences', () => {
    const words = [...opening(c), ...Array.from({ length: MATCHES }, (_, i) => beginning(i + 1)), ...[0, 1, 3, 5, 7].flatMap(n => ending({ ...c, chapters: Array.from({ length: MATCHES }, (_, i) => chapter(i + 1, i < n)) }).text), ...c.towns.flatMap(t => aboutTown(c, t)), ...c.ruins.flatMap(r => aboutRuin(c, r))];
    for (const t of words) { expect(t).toMatch(/[.?!]$/); expect(t).not.toMatch(/—|undefined|NaN| {2}|\b(\w+) \1\b/); }
  });
});
