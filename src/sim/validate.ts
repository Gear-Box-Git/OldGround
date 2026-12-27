/**
 * Turns anything at all into a safe command, or null. Commands from a network, a
 * replay file or a bot are only text until this has looked at them: after it, ids
 * are whole numbers, positions are finite and names are real names.
 */
import type { Command, CommandType } from './commands.ts';
import { BUILDINGS } from './data/buildings.ts';
import { IDEAS } from './data/ideas.ts';
import { LANDMARKS } from './data/landmarks.ts';
import { PACT_REASONS } from './data/pacts.ts';
import { UNITS } from './data/units.ts';
import type { Why, Work } from './types.ts';

type Rule = (v: unknown) => boolean;
const id: Rule = v => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 0x80000000;
const spot: Rule = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5;
const yes: Rule = v => typeof v === 'boolean';
const one = (...of: string[]): Rule => v => typeof v === 'string' && of.includes(v);
const list = (most: number): Rule => v => Array.isArray(v) && v.length <= most && v.every(id);
const ids = list(400), pact = one('trade', 'sight', 'ally');
const why: Rule = v => v === null || (typeof v === 'object' && Object.keys(v as object).length === 2 && Object.hasOwn(PACT_REASONS, (v as Why).reason) && ((v as Why).third === null || id((v as Why).third)));

/** Work that can be planned. */
/** Orders that can wait on the list of planned work. */
export const WORK: readonly string[] = ['build', 'muster', 'add-lane', 'lay-rails', 'build-road', 'found-town', 'settle-ruin', 'build-lookout', 'build-landmark'] satisfies Work['type'][];
const work: Rule = v => typeof v === 'object' && v !== null && WORK.includes((v as Work).type) && validateCommand({ ...v, player: 0 }) !== null;

const FIELDS: { [T in CommandType]: Record<Exclude<keyof Extract<Command, { type: T }>, 'type' | 'player'>, Rule> } = {
  plan: { work, now: yes },
  unplan: { planId: id },
  'plan-first': { planId: id },
  build: { townId: id, plot: id, kind: one(...Object.keys(BUILDINGS)) },
  'clear-plot': { townId: id, plot: id },
  'set-priority': { townId: id, priority: one('food', 'building', 'war') },
  turn: { townId: id, bury: list(12) },
  'found-town': { fromId: id, x: spot, z: spot },
  'settle-ruin': { fromId: id, ruinId: id },
  'capture-choice': { townId: id, choice: one('keep', 'strip', 'free') },
  'ring-bell': { townId: id },
  'move-town': { townId: id, x: spot, z: spot },
  'raise-town': { townId: id },
  'repair-walls': { townId: id },
  'add-lane': { roadId: id },
  'build-road': { fromId: id, toId: id },
  'build-lookout': { x: spot, z: spot },
  'build-depot': { x: spot, z: spot },
  'build-landmark': { townId: id, kind: one(...Object.keys(LANDMARKS)), x: spot, z: spot },
  'open-sea-road': { fromId: id, toId: id },
  'lay-rails': { roadId: id },
  'buy-gift': { ruinId: id, layer: id, slot: id },
  muster: { townId: id, kind: one(...Object.keys(UNITS)), standing: yes },
  'send-home': { companyIds: ids, queue: yes },
  move: { companyIds: ids, x: spot, z: spot, fx: spot, fz: spot, queue: yes },
  attack: { companyIds: ids, targetId: id, queue: yes },
  guard: { companyIds: ids, targetId: id, queue: yes },
  'drop-order': { companyIds: ids },
  charge: { companyIds: ids },
  halt: { companyIds: ids },
  'set-frontage': { companyIds: ids, frontage: id },
  dig: { companyIds: ids, townId: id, layer: id, slot: id, queue: yes },
  'counter-dig': { companyIds: ids, tunnelId: id },
  refit: { companyIds: ids },
  crack: { companyIds: ids, townId: id, queue: yes },
  study: { townId: id, layer: id, slot: id },
  'choose-idea': { townId: id, idea: one(...Object.keys(IDEAS)) },
  'offer-pact': { to: id, kind: pact, why },
  'answer-pact': { from: id, kind: pact, accept: yes, why },
  'break-pact': { to: id, why },
  'set-controller': { controller: one('human', 'computer') },
  resign: {},
};

/** Every command there is. */
export const COMMANDS = Object.keys(FIELDS) as CommandType[];

export function validateCommand(raw: unknown): Command | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.type !== 'string' || !Object.hasOwn(FIELDS, c.type) || !id(c.player)) return null;
  const rules = FIELDS[c.type as CommandType] as Record<string, Rule>, clean: Record<string, unknown> = { type: c.type, player: c.player };
  for (const [k, ok] of Object.entries(rules)) {
    if (!Object.hasOwn(c, k) || !ok(c[k])) return null;
    clean[k] = c[k];
  }
  // Only the fields we know go into the world, inside a plan too.
  if (c.type === 'plan') { const { player: _, ...inside } = validateCommand({ ...(c.work as Work), player: 0 })!; clean.work = inside; }
  return clean as unknown as Command;
}
