/** One small card that explains whatever interface part is under the mouse. */
import { el, setText, tipFor } from './dom.ts';
import type { Panel } from './panel.ts';
import { scale } from './scale.ts';

/** Milliseconds the mouse must rest first. */
const REST = 250;

/** The part under the mouse. One listener serves every match, because the page outlives them. */
let at: HTMLElement | null = null, since = 0, listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  const ui = document.getElementById('ui')!;
  ui.addEventListener('pointerover', e => { const t = tipFor(e.target); if (t?.at !== at) { at = t?.at ?? null; since = performance.now(); } });
  // Whoever walks the buttons with the keys gets the tip of the one they stand on.
  ui.addEventListener('focusin', e => { if (e.target instanceof Element && e.target.matches(':focus-visible')) { at = tipFor(e.target)?.at ?? null; since = performance.now(); } });
  ui.addEventListener('focusout', () => { at = null; });
  ui.addEventListener('pointerleave', () => { at = null; });
}

interface Box { x: number; y: number; w: number; h: number; /** How much worse it is to cover this than an ordinary card. */ weight?: number }
const EDGE = 8, GAP = 10;
/** Where the tip goes: above, below or beside what it explains, wherever it covers least of the other cards. Above wins a draw. */
export function placeTip(of: Box, tip: { w: number; h: number }, screen: { w: number; h: number }, others: readonly Box[]): { x: number; y: number } {
  const keep = (n: number, most: number): number => Math.max(EDGE, Math.min(most - EDGE, n)), x = keep(of.x + of.w / 2 - tip.w / 2, screen.w - tip.w), y = keep(of.y + of.h / 2 - tip.h / 2, screen.h - tip.h);
  const spots = [{ x, y: of.y - tip.h - GAP }, { x, y: of.y + of.h + GAP }, { x: of.x + of.w + GAP, y }, { x: of.x - tip.w - GAP, y }].filter(s => s.x >= EDGE && s.y >= EDGE && s.x + tip.w <= screen.w - EDGE && s.y + tip.h <= screen.h - EDGE);
  const over = (s: { x: number; y: number }): number => others.reduce((n, o) => n + Math.max(0, Math.min(s.x + tip.w, o.x + o.w) - Math.max(s.x, o.x)) * Math.max(0, Math.min(s.y + tip.h, o.y + o.h) - Math.max(s.y, o.y)) * (o.weight ?? 1), 0);
  let best = spots[0] ?? { x, y: keep(of.y + of.h + GAP, screen.h - tip.h) }, least = over(best);
  for (const s of spots.slice(1)) { const n = over(s); if (n < least - 1) { best = s; least = n; } }
  return best;
}

export class TipPanel implements Panel {
  readonly root = el('div', 'tip hidden');

  constructor() { listen(); }

  update(): void {
    const t = at?.isConnected && !document.querySelector('.full') && performance.now() - since > REST ? tipFor(at) : null;
    this.root.classList.toggle('hidden', !t);
    if (!t) return;
    setText(this.root, t.text);
    const k = scale(), r = t.at.getBoundingClientRect(), screen = { w: innerWidth / k, h: innerHeight / k };
    const others = [...document.querySelectorAll('#ui .card, #ui button, #ui .soil')].filter(e => !e.contains(t.at) && !t.at.contains(e)).map(e => ({ b: e.getBoundingClientRect(), weight: e.matches('button.act, .point') ? 8 : 1 })).filter(({ b }) => b.width > 0).map(({ b, weight }) => ({ x: b.left / k, y: b.top / k, w: b.width / k, h: b.height / k, weight }));
    const at2 = placeTip({ x: r.left / k, y: r.top / k, w: r.width / k, h: r.height / k }, { w: this.root.offsetWidth, h: this.root.offsetHeight }, screen, others);
    this.root.style.left = `${at2.x}px`; this.root.style.top = `${at2.y}px`;
  }
}
