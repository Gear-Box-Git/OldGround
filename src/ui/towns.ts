/** All your towns at a glance: how each is doing, and which of them needs you. */
import { AGES } from '../sim/data/ages.ts';
import { isCutOff } from '../sim/systems/economy.ts';
import { roadLoad } from '../sim/systems/roads.ts';
import { homesIn, peopleOf } from '../sim/town.ts';
import { GOODS, type Town, type World } from '../sim/types.ts';
import { count, number } from './dom.ts';
import type { Offers } from './offers.ts';
import type { Game, Tell } from './panel.ts';

/** Your towns, the capital first, then the oldest. */
export const myTowns = ({ world, me }: Pick<Game, 'world' | 'me'>): Town[] => world.towns.filter(t => t.owner === me).sort((a, b) => Number(b.capital) - Number(a.capital) || Number(a.free) - Number(b.free) || a.id - b.id);

/** No way at all for its goods to go home. The capital keeps its own. */
export const isCutLoose = (world: World, t: Town): boolean => !t.capital && !t.free && !t.trek && t.captor === null && world.tick >= t.resistsUntil && !world.roads.some(r => r.a === t.id);
const held = (t: Town): number => GOODS.reduce((n, g) => n + t.waiting[g], 0);

/** What a town is busy with. `bad` when it needs the player. */
export function stateOf(world: World, t: Town): { text: string; bad: boolean } {
  const say = (text: string, bad = false): { text: string; bad: boolean } => ({ text, bad }), roads = world.roads.filter(r => r.a === t.id);
  if (t.free) return say('Free, and looks after itself');
  if (t.storm) return say('Enemies are in the square', true);
  if (isCutOff(t)) return say('Cut off and starving', true);
  if (t.captor !== null) return say('Waits to hear what becomes of it', true);
  if (t.trek) return t.trek.robbed ? say('Its wagons are robbed', true) : say('On the road');
  if (world.tick < t.resistsUntil) return say(`Resists you for ${Math.ceil((t.resistsUntil - world.tick) / 10)} s`);
  if (t.turning) return say(`Turns to the ${AGES[t.turning.to].name}`);
  if (isCutLoose(world, t)) return say(`No road. ${number(held(t))} goods wait`, true);
  if (roads.length && roads.every(r => roadLoad(world, r) >= 0.95) && held(t) >= 60) return say(`Road full. ${number(held(t))} goods wait`, true);
  const now = t.plots.filter(p => p && p.progress < 1).length;
  if (now) return say(`Builds ${now === 1 ? 'something' : `${count(now)} things`}`);
  if (peopleOf(world, t) >= homesIn(t)) return say('Every home is full');
  const free = t.plots.filter(p => !p).length;
  return say(free ? `${free} free plot${free === 1 ? '' : 's'}` : 'At work');
}

/** One card for each town. A click goes there and picks it. */
export const townList: Offers = (game, on) => {
  if (on.type !== 'nation' || game.menu !== 'towns') return [];
  return myTowns(game).map(t => {
    const { text, bad } = stateOf(game.world, t);
    return { id: `town-${t.id}`, label: t.name, about: `${AGES[t.age].name}, ${number(peopleOf(game.world, t))} people`, more: 'Click to go there', ...(bad ? { alert: text } : { note: text }), card: true, does: () => { game.menu = 'none'; game.cutTown = null; game.select([t.id]); game.renderer.look(t.x, t.z); } };
  });
};

/** Ticks without a road before it is news. The roads of a capital on wagons are laid again in the moment it makes camp. */
const LOOSE = 30;
/** Says once that a town you took has no road, when its people have stopped resisting and could work for you. */
export class TownNews {
  private readonly told = new Set<number>();
  private readonly since = new Map<number, number>();
  update({ world, me, select }: Pick<Game, 'world' | 'me' | 'select'>, say: (text: string, more?: Tell) => void): void {
    const rolls = world.towns.some(t => t.owner === me && t.capital && t.trek);
    for (const t of world.towns) if (t.owner === me) {
      if (rolls || !isCutLoose(world, t)) { this.since.delete(t.id); if (!rolls) this.told.delete(t.id); continue; }
      if (!this.since.has(t.id)) this.since.set(t.id, world.tick);
      if (world.tick - this.since.get(t.id)! < LOOSE) continue;
      // A town just founded gets its road in the same moment, and one with nothing to send can wait.
      if (this.told.has(t.id) || held(t) < 1) continue;
      this.told.add(t.id);
      say(`${t.name} has no road to your capital, so nothing arrives. Pick it and choose Build a road`, { bad: true, at: { x: t.x, z: t.z }, then: () => select([t.id]) });
    }
  }
}
