/** Choices that outlast a match, kept on this machine. */
import type { Colours } from '../render/palette.ts';
import { QUALITIES, type Quality } from '../render/quality.ts';
import { readChoice, type Choice } from '../ui/setup.ts';
import { TEXT_SIZES } from '../ui/scale.ts';

export interface Settings {
  quality: Quality;
  /** Size of the interface, one of TEXT_SIZES. */
  text: number;
  /** The view moves when the mouse touches the edge of the screen. */
  edge: boolean;
  /** Colours for the nations that everybody can tell apart, however they see colours. */
  colours: Colours;
  /** The view jumps instead of gliding, and nothing in the interface bobs or slides. */
  still: boolean;
  /** Keys the player changed. ui/keys.ts checks them. */
  keys: unknown;
  /** The first match has been played or put aside, so the title offers a new match first. */
  taught: boolean;
  /** Stops on the way through the game that lie behind this player (ui/path.ts). */
  done: string[];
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
    text: TEXT_SIZES.find(t => t === s.text) ?? 1, edge: s.edge !== false, colours: s.colours === 'clear' ? 'clear' : 'painted',
    // Until the player says something else, the game does what the machine asks for.
    still: typeof s.still === 'boolean' ? s.still : typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    keys: s.keys ?? null, taught: s.taught === true, done: [...new Set([...(s.taught === true ? ['first'] : []), ...(Array.isArray(s.done) ? s.done.filter(i => typeof i === 'string') : [])])], lessons: s.lessons !== false, learned: Array.isArray(s.learned) ? s.learned.filter(i => typeof i === 'string') : [], choice: readChoice(s.choice),
  };
}
export function writeSettings(s: Settings): void {
  // Other parts of the game may keep their own choices under the same key.
  try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), ...s })); } catch { /* It lasts until the window closes. */ }
}
