import { describe, expect, it } from 'vitest';
import { FORKS } from '../src/sim/data/ideas.ts';
import { landmarkLabel, LandmarkNews } from '../src/ui/landmarks.ts';
import { offersFor, type Offer } from '../src/ui/offers.ts';
import type { Game, Placement } from '../src/ui/panel.ts';
import { roomLabel, StudyNews } from '../src/ui/study.ts';
import { checkCommand } from '../src/sim/index.ts';
import type { Command, CommandBody, Layer } from '../src/sim/index.ts';
import { Bench } from './helpers.ts';

/** Enough of a game to ask for buttons, and to press them. */
function table(): { b: Bench; game: Game; told: string[]; ids(on: 'town' | 'nation'): string[]; press(id: string, on?: 'town' | 'nation'): void } {
  const b = new Bench().rich(), told: string[] = [], t = b.town;
  t.people = 40; b.run(2);
  t.layers = [{ age: 0, since: 0, buried: ['barracks', 'kiln', 'barracks'].map(kind => ({ kind, broken: false, studied: false })) } as unknown as Layer];
  const game = { world: b.world, ctx: b.ctx, me: 0, menu: 'none', cutTown: null, placing: null, selected: new Set<number>(), renderer: { look() {}, zoomTo() {} }, select() {}, tell: (s: string) => { told.push(s); }, why: () => null, send(body: CommandBody) { b.run(1, { ...body, player: 0 } as Command); } } as unknown as Game;
  const all = (on: 'town' | 'nation'): Offer[] => offersFor(game, on === 'town' ? { type: 'town', town: t } : { type: 'nation' });
  return { b, game, told, ids: on => all(on).map(o => o.id), press(id, on = 'town') { const o = all(on).find(o => o.id === id)!; if (typeof o.does === 'function') o.does(); else if ('body' in o.does) game.placing = o.does; else game.send(o.does); } };
}

describe('the buttons of study', () => {
  it('opens the ground, sends scholars, and puts the choice in front of the player', () => {
    const { b, game, ids, press } = table(), t = b.town;
    expect(ids('town')).toContain('study'); expect(ids('town')).not.toContain('study-0-0');
    press('study'); expect(game.cutTown).toBe(t.id);
    // One card for each kind, for a second barracks teaches the next thing and not another.
    expect(ids('town').filter(i => /^study-\d/.test(i))).toEqual(['study-0-0', 'study-0-1']);
    press('study-0-0');
    expect(roomLabel(t, 0, 0, t.layers[0].buried[0]).text).toMatch(/^Scholars in the old barracks, \d+\ss$/);
    expect(ids('town').filter(i => /^study-\d/.test(i))).toEqual(['study-0-1', 'study-0-2']);
    b.run(1000);
    expect(roomLabel(t, 0, 0, t.layers[0].buried[0]).text).toBe('Barracks, read');
    const [one, two] = FORKS.barracks[0];
    for (const on of ['town', 'nation'] as const) expect(ids(on).slice(0, 3)).toEqual(['study-complete', `idea-${one}`, `idea-${two}`]);
    // More people can go down before the choice is made.
    expect(ids('town')).not.toContain('study-0-1'); press('study-more'); expect(ids('town')).toContain('study-0-1'); press('study-more');
    press(`idea-${two}`, 'nation');
    expect(b.world.players[0].ideas).toEqual([two]); expect(ids('nation')).not.toContain('study-complete');
  });
  it('reminds the player of a choice that waits', () => {
    const { b, game } = table(), news = new StudyNews(), said: string[] = [], look = (): void => news.update(game, s => { said.push(s); });
    look(); b.world.players[0].pendingIdeas.push({ townId: b.town.id, options: ['drill', 'muster'] });
    look(); look(); expect(said).toEqual(['Your scholars are back: Drill or Muster?']);
    b.run(460); look(); expect(said[1]).toBe('An idea still waits: Drill or Muster?');
    b.world.players[0].pendingIdeas = []; b.run(460); look(); expect(said).toHaveLength(2);
  });
});

describe('the buttons of landmarks', () => {
  it('lists what the age allows and nobody has, and says how far rivals are', () => {
    const { b, game, ids, press, told } = table(), w = b.world, rival = w.towns[1];
    press('landmark'); expect(game.menu).toBe('landmark');
    expect(ids('town').filter(i => i.startsWith('landmark-'))).toEqual(['landmark-reed-watch', 'landmark-smoke-house', 'landmark-first-fire']);
    w.landmarks.push({ id: w.nextId++, owner: 1, kind: 'first-fire', townId: rival.id, x: rival.x + 70, z: rival.z, progress: 0.5, health: 400 });
    expect(offersFor(game, { type: 'town', town: b.town }).find(o => o.id === 'landmark-first-fire')!.about).toContain('has 50% of it');
    expect(landmarkLabel(w, w.landmarks[0]).text).toBe('The First Fire, 50%');
    press('landmark-smoke-house'); expect(game.placing).toMatchObject({ name: 'smoke-house' });
    w.landmarks[0].progress = 1; expect(ids('town')).not.toContain('landmark-first-fire');
    w.landmarks.push({ id: w.nextId++, owner: 0, kind: 'reed-watch', townId: b.town.id, x: 0, z: 0, progress: 0.25, health: 400 });
    expect(offersFor(game, { type: 'nation' }).find(o => o.id === 'landmark-rising')).toMatchObject({ part: 0.25, card: true });
    game.placing = null; press('landmark-smoke-house'); expect(game.placing).toBeNull(); expect(told[0]).toMatch(/^One at a time/);
  });
  it('shows good ground, and asks no friend to burn anything', () => {
    const { b, game, press } = table(), w = b.world, said: string[] = [];
    press('landmark'); press('landmark-first-fire');
    const p = game.placing as Placement;
    expect(p.spots!.length).toBeGreaterThan(3);
    for (const s of p.spots!) expect(checkCommand(w, { ...p.body(s, game)!, player: 0 } as Command, b.ctx)).toBeNull();
    w.players[1].team = w.players[0].team;
    new LandmarkNews().events([{ type: 'landmark-started', landmarkId: 1, owner: 1, kind: 'red-gate', x: 1, z: 1 }], game, s => { said.push(s); });
    expect(said[0]).toContain('if you want it yourself');
  });
  it('greys what cannot be built, and folds away what is old', () => {
    const { b, game, ids, press } = table(), t = b.town, on = { type: 'town', town: t } as const;
    b.world.players[0].goods.timber = 100; press('landmark');
    expect(offersFor(game, on).find(o => o.id === 'landmark-first-fire')!.wait).toBe('Needs 80 more timber');
    t.age = 6; const all = ids('town').filter(i => i.startsWith('landmark-')); expect(all).toHaveLength(6); expect(all[0]).toBe('landmark-common-hall');
    press('landmark-more'); expect(ids('town')).toContain('landmark-first-fire'); expect(ids('town')).not.toContain('landmark-common-hall');
    press('landmark'); expect(game.menu).toBe('none');
  });
  it('tells everyone of a race, and the loser what comes back', () => {
    const { b, game } = table(), w = b.world, news = new LandmarkNews(), said: string[] = [], say = (s: string): void => { said.push(s); }, at = { kind: 'red-gate', x: 1, z: 1 } as const;
    w.landmarks.push({ id: 77, owner: 1, kind: 'red-gate', townId: 0, x: 1, z: 1, progress: 1, health: 1 });
    news.events([{ type: 'landmark-started', landmarkId: 77, owner: 1, ...at }, { type: 'landmark-finished', landmarkId: 77 }, { type: 'landmark-lost', landmarkId: 78, owner: 0, by: 1, ...at }, { type: 'landmark-lost', landmarkId: 79, owner: 0, by: null, ...at }], game, say);
    const them = w.players[1].name;
    expect(said).toEqual([`${them} has begun the Red Gate. Finish it first, or burn it down`, `${them} has finished the Red Gate. It serves them alone: their walls take a third less damage`, 'Your work on the Red Gate is pulled down. You get 130 timber and 160 clay back', 'You have lost the Red Gate']);
  });
});
