/** Error reports. They stay on this machine: the desktop game writes files, the browser keeps the last few. Nothing is sent unless the player does it. */
import { VERSION } from './version.ts';

const KEY = 'oldground.reports', KEPT = 5;
/** The desktop window answers these addresses itself (electron/main.ts). */
export const DESKTOP = typeof location !== 'undefined' && location.protocol === 'app:';

let about: () => Record<string, unknown> = () => ({});
const seen = new Set<string>();

/** What each report should say about the match that was running. */
export function describeWith(f: typeof about): void { about = f; }

export function reportText(error: unknown, during: string, facts: Record<string, unknown>): string {
  const e = error instanceof Error ? error.stack ?? `${error.name}: ${error.message}` : String(error);
  return [`Old Ground ${VERSION}`, `While: ${during}`, ...Object.entries(facts).map(([k, v]) => `${k}: ${v}`), '', e, ''].join('\n');
}

/** Writes a report, once for each different error, so that one that comes back every frame does not fill the disk. */
export function report(error: unknown, during: string): void {
  let facts: Record<string, unknown> = {};
  try { facts = about(); } catch { /* A report without facts is better than none. */ }
  const key = `${during} ${error instanceof Error ? error.message : String(error)}`;
  if (seen.has(key)) return;
  seen.add(key);
  const text = reportText(error, during, facts);
  console.error(text);
  try { localStorage.setItem(KEY, JSON.stringify([text, ...reports()].slice(0, KEPT))); } catch { /* No room, or not allowed. */ }
  if (DESKTOP) void fetch('/-/report', { method: 'POST', body: text }).catch(() => {});
}

export function reports(): string[] {
  try { const r: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(r) ? r.filter(x => typeof x === 'string') : []; } catch { return []; }
}
/** Puts the last save of a match that broke beside its report. It plays the same way again, so it shows the fault to whoever looks for it. */
export function keepMatch(text: string): void { if (DESKTOP) void fetch('/-/match', { method: 'POST', body: text }).catch(() => {}); }

/** The page where a report can be sent, filled in. The player reads it there first and sends it, or does not. */
export function sendUrl(text: string, desktop = DESKTOP): string {
  const [game = 'Old Ground', during = ''] = text.split('\n'), asked = `What were you doing when it happened?\n\n\n${desktop ? 'If you can, drag the newest file ending in .match.gz into this box. It is in the folder that "Show error reports" opens in the settings.\n\n' : ''}`;
  // Longer addresses are refused. Whole letters, because half of one cannot be put in an address.
  const letters = [...text];
  const address = (n: number): string => `https://github.com/Gear-Box-Git/OldGround/issues/new?title=${encodeURIComponent(`${game} stopped: ${during.replace('While: ', '')}`)}&body=${encodeURIComponent(`${asked}\`\`\`\n${letters.slice(0, n).join('')}\n\`\`\``)}`;
  let n = 4000;
  while (address(n).length > 7000) n -= 250;
  return address(n);
}
export const openReports = (): void => { void fetch('/-/reports', { method: 'POST' }).catch(() => {}); };

export function watchErrors(): void {
  addEventListener('error', e => report(e.error ?? e.message, 'something in the background'));
  addEventListener('unhandledrejection', e => report(e.reason, 'something in the background'));
}
