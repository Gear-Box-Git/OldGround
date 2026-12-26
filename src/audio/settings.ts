/** The volumes a player has chosen, kept on this machine. */
export interface Volumes { all: number; world: number; news: number; music: number; /** Play on while another window is in front. */ behind: boolean }

const KEY = 'oldground.sound';
const USUAL: Volumes = { all: 0.9, world: 0.9, news: 0.9, music: 0.7, behind: false };

/** Reads what was saved, and puts right anything that is missing or makes no sense. */
export function readVolumes(text: string | null): Volumes {
  let saved: Partial<Record<keyof Volumes, unknown>> = {};
  try { const v: unknown = JSON.parse(text ?? '{}'); if (v && typeof v === 'object') saved = v; } catch { /* Damaged: start again. */ }
  const level = (k: 'all' | 'world' | 'news' | 'music'): number => { const v = saved[k]; return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : USUAL[k]; };
  return { all: level('all'), world: level('world'), news: level('news'), music: level('music'), behind: saved.behind === true };
}

const stored = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const volumes: Volumes = readVolumes(stored());
const watchers = new Set<() => void>();
export function setVolumes(change: Partial<Volumes>): void {
  Object.assign(volumes, change);
  try { localStorage.setItem(KEY, JSON.stringify(volumes)); } catch { /* A private window forgets them. */ }
  for (const f of watchers) f();
}
export function onVolumes(f: () => void): () => void { watchers.add(f); return () => watchers.delete(f); }
