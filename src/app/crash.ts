/** Error reports. They stay on this machine: the desktop game writes files, the browser keeps the last few. Nothing is sent anywhere. */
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
export const openReports = (): void => { void fetch('/-/reports', { method: 'POST' }).catch(() => {}); };

export function watchErrors(): void {
  addEventListener('error', e => report(e.error ?? e.message, 'something in the background'));
  addEventListener('unhandledrejection', e => report(e.reason, 'something in the background'));
}
