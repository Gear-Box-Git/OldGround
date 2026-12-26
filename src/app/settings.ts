/** Choices that outlast a match, kept on this machine. */
import { QUALITIES, type Quality } from '../render/quality.ts';

export interface Settings { quality: Quality }
const KEY = 'oldground.settings';

export function readSettings(): Settings {
  let s: Partial<Settings> = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* Start afresh. */ }
  return { quality: QUALITIES.includes(s.quality as Quality) ? s.quality! : 'auto' };
}
export function writeSettings(s: Settings): void {
  // Other parts of the game may keep their own choices under the same key.
  try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), ...s })); } catch { /* It lasts until the window closes. */ }
}
