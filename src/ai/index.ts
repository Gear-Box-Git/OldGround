/**
 * Computer opponents. A bot looks at the world the way a player does and answers
 * with commands; it never changes the world. Bots run only on the host, so they
 * may use any maths they like, but they must read rivals only through sim/view.ts.
 *
 * A bot remembers nothing between thoughts. What it is up to can be read from the
 * orders its companies carry, so a loaded save plays on exactly as before.
 */
import { allied, TICKS_PER_SECOND } from '../sim/geometry.ts';
import { noGoods } from '../sim/systems/system.ts';
import { checkCommand, type Command, type CommandBody, type PlayerId, type SimContext, type World } from '../sim/index.ts';
import { characterOf } from './characters.ts';
import { LEVELS, type Difficulty, type Level } from './levels.ts';
import { runLearning } from './learning.ts';
import { look, type Mind } from './mind.ts';
import { runLand } from './land.ts';
import { runNation } from './nation.ts';
import { runArmy } from './army.ts';
import { runLater } from './later.ts';
import { runRivals } from './rivals.ts';
import { runScouts } from './scouts.ts';
import { runTrek } from './trek.ts';
import { runTunnels } from './tunnels.ts';
import { runSea } from './sea.ts';

/** What a computer sees to each time it thinks, in this order. An area adds a file of its own and a line here. The first to give a company an order keeps it: see `Mind`. */
const PARTS: readonly ((m: Mind) => void)[] = [runTunnels, runLearning, runSea, runNation, runLater, runRivals, runLand, runTrek, runArmy, runScouts];

export interface Bot {
  readonly player: PlayerId;
  /** Called every tick. Most calls return nothing. */
  think(world: World, ctx: SimContext): CommandBody[];
  /** The same in parts, so that the screen can draw in between. The world must not change until it is done. */
  thoughts(world: World, ctx: SimContext): Generator<void, CommandBody[], void>;
}

/** Everything that a search for a way of this player depends on. Ways found before are good for as long as this stays the same. It has to be complete: a match opened from a save starts with no ways found, and must still decide the same. */
export const lieOfTheLand = (w: World, player: PlayerId): string => [
  w.map.version, w.players.map(p => (allied(w, p.id, player) ? 1 : 0)).join(''),
  ...w.towns.map(t => `${t.id} ${t.owner} ${t.x} ${t.z} ${t.capital} ${t.free} ${t.age} ${t.turning ? 1 : 0} ${t.walls.map(h => (h > 0 ? 1 : 0)).join('')}`),
  ...w.roads.map(r => `r${r.id} ${r.owner} ${r.way}`),
].join();

/** A war of a Chronicle that begins with armies in the field. Nobody there needs time to grow up first, and what stood ready comes on top of what a level calls up. */
function atWar(level: Level, world: World, player: PlayerId): Level {
  const ready = world.config.players[player].setup?.companies?.length ?? 0;
  const sooner = 1 - level.warlike * 0.5;
  return ready ? { ...level, companies: level.companies + Math.round(ready * level.warlike), warFrom: level.warFrom * sooner, patient: level.patient * sooner } : level;
}

export function createBot(player: PlayerId, difficulty: Difficulty): Bot {
  const level = LEVELS[difficulty], pause = Math.round(level.every * TICKS_PER_SECOND), spots: Mind['spots'] = new Map();
  let lie = '';
  return {
    player,
    think(world, ctx) { const t = this.thoughts(world, ctx); for (;;) { const p = t.next(); if (p.done) return p.value; } },
    *thoughts(world, ctx) {
      if ((world.tick + player * 7) % pause !== 0 || world.outcome || !world.players[player].alive) return [];
      const out: CommandBody[] = [], now = lieOfTheLand(world, player);
      if (now !== lie) { spots.clear(); lie = now; }
      const mind: Mind = {
        world, ctx, spots, sent: new Set(), player, level: atWar(level, world, player), spent: noGoods(), who: characterOf(world, player), ...look(world, player),
        can: body => checkCommand(world, { ...body, player } as Command, ctx) === null,
        say(body) { if (!this.can(body)) return false; out.push(body); return true; },
      };
      for (const part of PARTS) { part(mind); yield; }
      return out;
    },
  };
}
