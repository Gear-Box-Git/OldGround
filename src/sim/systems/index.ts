/** Every system, in the order it runs within a tick. The order is part of the contract. */
import type { CommandType, Handler } from '../commands.ts';
import { air } from './air.ts';
import { combat } from './combat.ts';
import { economy } from './economy.ts';
import { finds } from './finds.ts';
import { landmarks } from './landmarks.ts';
import { movement } from './movement.ts';
import { pacts } from './pacts.ts';
import { plans } from './plans.ts';
import { lookouts } from './lookouts.ts';
import { refit } from './refit.ts';
import { roads } from './roads.ts';
import { ruins } from './ruins.ts';
import { sea } from './sea.ts';
import { siege } from './siege.ts';
import { sight } from './sight.ts';
import { study } from './study.ts';
import { supply } from './supply.ts';
import { ALL, type System } from './system.ts';
import { towns } from './towns.ts';
import { steps, trek } from './trek.ts';
import { tunnels } from './tunnels.ts';
import { victory } from './victory.ts';

export const SYSTEMS: readonly System[] = [plans, towns, trek, steps, economy, roads, sea, supply, refit, movement, air, combat, siege, tunnels, sight, study, finds, ruins, lookouts, landmarks, pacts, victory];

ALL.push(...SYSTEMS);

const table = new Map<CommandType, Handler<CommandType>>();
for (const s of SYSTEMS) for (const [type, handler] of Object.entries(s.handlers ?? {})) {
  if (table.has(type as CommandType)) throw new Error(`Two systems handle "${type}"`);
  table.set(type as CommandType, handler as unknown as Handler<CommandType>);
}
export const handlerFor = (type: CommandType): Handler<CommandType> | undefined => table.get(type);
