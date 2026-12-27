/** Choices that outlast a match, kept on this machine. */
import { QUALITIES, type Quality } from '../render/quality.ts';
import { readChoice, type Choice } from '../ui/setup.ts';
import { TEXT_SIZES } from '../ui/scale.ts';

export interface Settings {
  quality: Quality;
  /** Size of the interface, one of TEXT_SIZES. */
  text: number;
  /** The view moves when the mouse touches the edge of the screen. */
  edge: boolean;
  /** Keys the player changed. ui/keys.ts checks them. */
  keys: unknown;
  /** The first match has been played or put aside, so the title offers a new match first. */
  taught: boolean;
  /** Lessons come up in a match when something first matters (ui/lessons.ts), and those this player has had. */
  lessons: boolean;
  learned: string[];
  /** The last match that was set up. */
  choice: Choice;
}
const KEY = 'oldground.settings';

export function readSettings(): Settings {
  let s: Partial<Settings> = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* Start afresh. */ }
  return {
    quality: QUALITIES.includes(s.quality as Quality) ? s.quality! : 'auto',
    text: TEXT_SIZES.find(t => t === s.text) ?? 1, edge: s.edge !== false, keys: s.keys ?? null, taught: s.taught === true, lessons: s.lessons !== false, learned: Array.isArray(s.learned) ? s.learned.filter(i => typeof i === 'string') : [], choice: readChoice(s.choice),
  };
}
export function writeSettings(s: Settings): void {
  // Other parts of the game may keep their own choices under the same key.
  try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), ...s })); } catch { /* It lasts until the window closes. */ }
}
