import { describe, expect, it } from 'vitest';
import { Match } from '../src/app/match.ts';
import { current, newSeen, STEPS, type Lesson } from '../src/ui/guide.ts';
import { firstConfig } from '../src/ui/setup.ts';
import { follow } from '../tools/newcomer.ts';

describe('the first match', () => {
  // Quick hands and slow ones: an order every three seconds, or every eight.
  it.each([30, 80])('can be won on easy by doing what it says, one order every %i ticks', pause => {
    const { times, match } = follow(35, pause);
    expect(Object.keys(times)).toEqual(STEPS.map(s => s.id));
    expect(match.world.outcome?.team).toBe(0);
  }, 60_000);

  it('goes back to an earlier lesson when something is lost', () => {
    const { world } = new Match(firstConfig(7)), l: Lesson = { world, me: 0, selected: new Set(), seen: newSeen() }, at = (id: string): string => current(l, STEPS.findIndex(s => s.id === id))!.id;
    const t = world.towns.find(t => t.owner === 0)!;
    expect(at('rise')).toBe('bury');
    expect(at('road')).toBe('found'); expect(at('march')).toBe('build-barracks'); expect(at('win')).toBe('build-workshop');
    t.plots[0] = { kind: 'barracks', progress: 1, health: 400 };
    expect(at('march')).toBe('spears');
    world.towns.push({ ...structuredClone(t), id: 999, capital: false });
    expect(at('lane')).toBe('rejoin');
  });
  it('names the way to a rival nobody has seen, and shows the place only once it is known', () => {
    const { world } = new Match(firstConfig(7)), l: Lesson = { world, me: 0, selected: new Set(), seen: newSeen() }, win = STEPS.at(-1)!, foe = world.towns.find(t => t.owner === 1)!;
    const text = (): string => (win.text as (l: Lesson) => string)(l), spot = () => win.spot!({ ...l, selected: new Set<number>(), menu: 'none', placing: null, burying: null, why: () => null });
    expect(text()).toMatch(/march (north|south|east|west)/); expect(spot()).toBeNull();
    world.players[0].known.push(foe.id);
    expect(text()).toContain('right-click the rival capital'); expect(spot()).toBe(foe);
  });
});
