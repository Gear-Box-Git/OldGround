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
  ui.addEventListener('pointerleave', () => { at = null; });
}

export class TipPanel implements Panel {
  readonly root = el('div', 'tip hidden');

  constructor() { listen(); }

  update(): void {
    const t = at?.isConnected && !document.querySelector('.full') && performance.now() - since > REST ? tipFor(at) : null;
    this.root.classList.toggle('hidden', !t);
    if (!t) return;
    setText(this.root, t.text);
    const k = scale(), r = t.at.getBoundingClientRect(), wide = this.root.offsetWidth, high = this.root.offsetHeight, above = r.top / k - high - 10;
    this.root.style.left = `${Math.max(8, Math.min(innerWidth / k - wide - 8, (r.left + r.width / 2) / k - wide / 2))}px`;
    this.root.style.top = `${above > 8 ? above : r.bottom / k + 10}px`;
  }
}
