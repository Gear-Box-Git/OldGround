/** Name tags that hang over a point on the land. */
import { el, setText } from './dom.ts';
import type { Game } from './panel.ts';
import { scale } from './scale.ts';

/** Puts a tag over a point, or returns null when the point is off the screen. Tags whose key is not in `used` afterwards are out of date. */
export function pinTo(root: HTMLElement, tags: Map<string, HTMLElement>, used: Set<string>, game: Game, key: string, text: string, x: number, y: number, z: number, cls = ''): HTMLElement | null {
  const p = game.renderer.project(x, y, z);
  if (!p || p.x < -0.05 || p.x > 1.05 || p.y < 0 || p.y > 1.05) return null;
  used.add(key);
  let t = tags.get(key);
  if (!t) { t = el('div'); tags.set(key, t); root.append(t); }
  const live = t.onclick ? ' live' : '', c = `tag ${cls}${live}`;
  if (t.className !== c) t.className = c;
  setText(t, text);
  const k = scale();
  t.style.left = `${((p.x * innerWidth) / k).toFixed(1)}px`; t.style.top = `${((p.y * innerHeight) / k).toFixed(1)}px`;
  return t;
}

/** The middle of a road by length, which lies clear of the towns at its ends. */
export function middle(line: readonly number[]): { x: number; z: number } {
  let whole = 0;
  for (let i = 0; i + 3 < line.length; i += 2) whole += Math.hypot(line[i + 2] - line[i], line[i + 3] - line[i + 1]);
  let left = whole / 2;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const l = Math.hypot(line[i + 2] - line[i], line[i + 3] - line[i + 1]);
    if (l >= left && l > 0) { const k = left / l; return { x: line[i] + (line[i + 2] - line[i]) * k, z: line[i + 1] + (line[i + 3] - line[i + 1]) * k }; }
    left -= l;
  }
  return { x: line[0], z: line[1] };
}
