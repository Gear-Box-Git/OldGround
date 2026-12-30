/** What the player is told: how the match went, who is to blame, and what would stop a rival. */
import { expect, test } from 'vitest';
import type { SimEvent } from '../src/sim/index.ts';
import { addCompany, addTown } from '../src/sim/spawn.ts';
import { lacks } from '../src/sim/systems/system.ts';
import { waysOf, win } from '../src/sim/systems/victory.ts';
import { handsShort } from '../src/sim/town.ts';
import type { Clock } from '../src/sim/types.ts';
import { raceText } from '../src/ui/decide.ts';
import { landmarkAbout } from '../src/ui/landmarks.ts';
import type { Game } from '../src/ui/panel.ts';
import { blame, progress } from '../src/ui/pacts.ts';
import { nextStop } from '../src/ui/path.ts';
import { ending, Story } from '../src/ui/story.ts';
import { TownNews } from '../src/ui/towns.ts';
import { Bench } from './helpers.ts';

const named = (teams: number[]): Bench => new Bench(5, { maxAge: 6, players: teams.map((team, i) => ({ name: ['You', 'Vess', 'Corin', 'Ilse'][i], people: 'oru', team, controller: 'human', difficulty: 'fair' })) });
const gifts = (b: Bench, owner: number, whole: number): void => { const t = b.world.towns.find(t => t.owner === owner && t.capital)!; t.age = 6; t.layers = Array.from({ length: 6 }, (_, a) => ({ age: a as 0, buried: Array.from({ length: 3 }, (_, i) => ({ kind: 'well' as const, broken: a * 3 + i >= whole, studied: false })) })); };

test('the story of a long match holds its ending, and leaves no part of the match out', () => {
  const b = named([0, 1]), w = b.world, s = new Story(2), at = (minute: number, ...e: SimEvent[]): void => { w.tick = minute * 600; s.events(e, w); }, theirs = w.towns[1].id;
  // Towns change hands all through the match, the more the earlier.
  for (let m = 5; m < 40; m += 2) at(m, { type: 'town-captured', townId: theirs, from: m % 4 === 1 ? 0 : 1, by: m % 4 === 1 ? 1 : 0 });
  w.clocks = [{ how: 'long-view', team: 0, since: 0 }];
  at(56, { type: 'victory-clock', how: 'long-view', team: 0, running: true });
  w.tick = 36000; win(w, b.ctx, 'long-view', 0); at(60, { type: 'match-over', team: 0 });
  const told = s.told(9, 0);
  expect(told).toHaveLength(9);
  expect(told.at(-1)!.text).toBe('You won: nobody took enough of the land away');
  expect(told.at(-2)!.text).toBe('You held the land it takes for the Long view');
  // The captures it keeps are spread out, not the first seven.
  expect(told[6].tick).toBeGreaterThan(30 * 600);
});

test('a story speaks to the player, and says who lost what in a fight', () => {
  const b = named([0, 1, 2]), w = b.world, s = new Story(3), foe = w.towns[1], text = (): string[] => s.tale.lines.map(l => l.text);
  s.events([{ type: 'town-captured', townId: foe.id, from: 0, by: 1 }], w);
  expect(text()).toContain(`Vess took ${foe.name} from you`);
  addCompany(w, b.ctx, w.towns[0], 'spears', false, 0);
  const c = w.companies.at(-1)!; c.state = 'ready';
  for (const id of [901, 902, 903]) s.events([{ type: 'broke', companyId: id, owner: 1, x: c.x, z: c.z } as SimEvent], w);
  w.tick += 400; s.events([], w);
  expect(text().at(-1)).toMatch(/^You won a fight near .*\. Three of Vess’s companies broke, and none of yours$/);
});

test('eighteen gifts under a friend are not called yours', () => {
  const b = named([0, 1, 0, 1]), w = b.world, root = w.towns.find(t => t.owner === 2 && t.capital)!;
  gifts(b, 2, 18); w.clocks = [{ how: 'deep-roots', team: 0, townId: root.id, since: 0 }]; win(w, b.ctx, 'deep-roots', 0);
  expect(ending(w, 0).text).toContain(`under ${root.name}, the capital of your friend Corin`);
  expect(ending(w, 2).text).toContain('under your capital');
  expect(ending(w, 1).text).toContain('Corin kept all eighteen gifts whole');
});

test('each rival of a side is shown with the gifts of its own capital', () => {
  const b = named([0, 1, 1]), w = b.world, ways = waysOf(w, 1);
  gifts(b, 1, 18); gifts(b, 2, 4); w.towns.find(t => t.owner === 1)!.age = 5;
  expect(progress(w, w.players[1], ways, true)).toMatch(/^18 of 18 gifts, and counts from the Signal Age\. Their side holds/);
  expect(progress(w, w.players[2], ways, true)).toMatch(/^4 of 18 gifts\. Their side/);
});

test('whoever broke a pact early is named', () => {
  const { world } = named([0, 1, 2]);
  world.pacts.push({ a: 0, b: 1, kind: 'trade', since: 0, brokenBy: 1 } as never);
  expect(blame(world, 0, 1)).toMatch(/Vess broke their word/); expect(blame(world, 1, 0)).toMatch(/You broke your word/);
});

test('a countdown of the land says what they hold, and what would really stop it', () => {
  const b = named([0, 1]), w = b.world, c: Clock & { ticksLeft: number } = { how: 'long-view', team: 1, since: 0, ticksLeft: 2320 };
  w.land.fill(2); w.land.fill(1, 0, Math.floor(w.land.length * 0.35)); w.tick = 79 * 600;
  const said = raceText(w, 0, c);
  expect(said).toContain('with 65% of the land'); expect(said).toContain('several of their towns');
  w.tick = 600; w.land.fill(1, 0, Math.floor(w.land.length * 0.38));
  expect(raceText(w, 0, c)).toMatch(/below 60%: take a town/);
});

test('a refusal names all that is missing, and never tells a full town to build', () => {
  expect(lacks({ grain: 0, timber: 10, clay: 39, metal: 0 }, { timber: 10, clay: 100, metal: 762 })).toBe('Needs 61 more clay and 762 more metal');
  const b = new Bench(), t = b.town; t.people = 1000; t.people = 0;
  b.world.companies = []; for (let i = 0; i < 12; i++) addCompany(b.world, b.ctx, t, 'spears', false, 0);
  expect(handsShort(b.world, t, 20, 4)).toContain('Build a house');
  t.plots = t.plots.map(() => ({ kind: 'house', progress: 1, health: 300 }));
  for (let i = 0; i < 12; i++) addCompany(b.world, b.ctx, t, 'spears', false, 0);
  expect(handsShort(b.world, t, 20, 4)).toContain('Pull something down');
});

test('nobody hears of lost roads while the capital rolls, for they are laid again when it makes camp', () => {
  const b = new Bench(), w = b.world, t = addTown(w, 0, b.town.x + 130, b.town.z, false, 20), news = new TownNews(), said: string[] = [], look = (): void => { news.update({ world: w, me: 0, select() {} }, s => said.push(s)); };
  t.waiting.timber = 50; b.town.trek = { at: 0 } as never;
  for (let i = 0; i < 10; i++) { w.tick += 10; look(); }
  delete b.town.trek; look();
  expect(said).toEqual([]);
  w.tick += 40; look(); expect(said).toHaveLength(1);
});

test('a landmark of somebody else is spoken of as theirs', () => {
  const b = named([0, 1]), l = { id: 1, kind: 'reed-watch', owner: 1, x: 10, z: 10, progress: 1, health: 1e6 } as never;
  expect(landmarkAbout({ world: b.world, me: 0 } as Game, l)).toContain('so they hold more land');
});

test('nobody who has won a bigger match is sent back to the first', () => { expect(nextStop(['own', 'whole'])?.id).toBe('fair'); });

test('a fight belongs to the side of the player who fought it, and one at the other end of the land is another fight', () => {
  const b = named([0, 1, 0]), w = b.world, s = new Story(3), [home, theirs] = w.towns;
  const broke = (owner: number, x: number, z: number): SimEvent => ({ type: 'broke', companyId: w.nextId++, owner, x, z });
  const put = (town: typeof home, x: number, z: number): void => { Object.assign(addCompany(w, b.ctx, town, 'spears', false, 0), { x, z }); };
  put(home, theirs.x + 20, theirs.z); put(w.towns[2], theirs.x + 25, theirs.z);
  w.tick = 100; s.events([broke(1, theirs.x, theirs.z), broke(1, theirs.x, theirs.z), broke(0, theirs.x, theirs.z)], w);
  w.tick = 150; s.events([broke(0, home.x, home.z), broke(0, home.x, home.z)], w);
  w.tick = 9000; s.events([], w);
  const fights = s.tale.lines.map(l => l.text).filter(t => /companies broke/.test(t));
  expect(fights).toHaveLength(2);
  expect(fights[0]).toContain(`You won a fight near ${theirs.name}. Two of `);
  expect(fights[1]).toContain(home.name);
});
