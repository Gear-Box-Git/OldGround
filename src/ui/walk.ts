/**
 * Playing without a mouse. Arrow keys walk from button to button on the screen, and a
 * cross in the middle of the view stands in for the pointer on the land (app/input.ts).
 */
import { el } from './dom.ts';

interface Box { left: number; top: number; width: number; height: number }
export type Way = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
export const isWay = (code: string): code is Way => /^Arrow(Left|Right|Up|Down)$/.test(code);

/** The button to go to from one place in a direction: near, and rather straight ahead than off to the side. -1 when there is none that way. */
export function ahead(from: Box, all: readonly Box[], way: Way): number {
  const flat = way === 'ArrowLeft' || way === 'ArrowRight', sign = way === 'ArrowRight' || way === 'ArrowDown' ? 1 : -1, mid = (b: Box): [number, number] => [b.left + b.width / 2, b.top + b.height / 2], [x, y] = mid(from);
  let best = -1, least = Infinity;
  all.forEach((b, i) => {
    const [bx, by] = mid(b), on = (flat ? bx - x : by - y) * sign, off = Math.abs(flat ? by - y : bx - x);
    if (on < 2) return;
    const far = on + off * (flat ? 4 : 1.5);
    if (far < least) { least = far; best = i; }
  });
  return best;
}

const top = (): Element | null => [...document.querySelectorAll('#ui .full')].at(-1) ?? null;
/** What can be reached now: inside the card that is on top, or else all over the screen. */
const reach = (): HTMLElement[] => [...(top() ?? document.getElementById('ui')!).querySelectorAll<HTMLElement>('button, select, input, .page')].filter(e => !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0);
/** A name that finds the same button again after a panel was drawn anew. */
const mark = (e: HTMLElement): string => JSON.stringify({ ...e.dataset, tip: undefined, ...(e.dataset.plan && { first: undefined, unplan: undefined, what: e.textContent }), text: Object.keys(e.dataset).some(k => k !== 'tip') ? undefined : e.querySelector('b')?.textContent ?? e.textContent });

/** Where a list of choices stands. */
const LIST = '.choices, .turnrow, .decide';

export class Walk {
  /** The button the player stands on, while they walk the buttons. */
  private on: { mark: string; box: Box } | null = null;
  get walking(): boolean { return this.on !== null; }

  private stand(e: HTMLElement | undefined): void { if (!e) return; e.focus({ focusVisible: true } as FocusOptions); e.scrollIntoView({ block: 'nearest' }); this.on = { mark: mark(e), box: e.getBoundingClientRect() }; }
  /** Begins at what a lesson points at, or else at the bar. */
  start(): void { const all = reach(), list = all.filter(e => e.closest(LIST)); this.stand(list.find(e => e.classList.contains('point')) ?? list.find(e => e.matches('.choice:not(.off)')) ?? list[0] ?? all.find(e => e.classList.contains('point')) ?? all.find(e => e.closest('.foot')) ?? all[0]); }
  stop(): void { this.on = null; (document.activeElement as HTMLElement | null)?.blur(); }
  go(way: Way): void { const { on } = this; if (!on) return; const all = reach(), i = ahead(on.box, all.map(e => e.getBoundingClientRect()), way); if (i >= 0) this.stand(all[i]); }
  /**
   * Panels let go of a button that was pressed, and are often drawn anew. Finds the same place
   * again, or what has opened. When neither is there the walk is over: standing on some other
   * button would make the next Enter do what nobody asked for.
   */
  update(fresh: boolean): void {
    const { on } = this;
    if (!on || (document.activeElement instanceof HTMLElement && document.activeElement !== document.body)) return;
    const all = reach(), list = fresh ? all.filter(e => e.closest(LIST)) : [], opened = list.find(e => e.matches('.choice:not(.off)')) ?? list[0];
    if (opened) { this.stand(opened); return; }
    const same = all.find(e => mark(e) === on.mark);
    if (same) this.stand(same); else this.stop();
  }
}
/** What a player who opens a card most likely wants: its main button. */
const main = (all: readonly HTMLElement[]): HTMLElement | undefined => all.find(b => b.matches('.next')) ?? all.find(b => b.closest('.row') && !b.classList.contains('quiet')) ?? all[0];

/** A card that opens by key has its main button ready, so that Enter never reaches what lies behind it. */
export function cardsByKey(ui: HTMLElement): void {
  let typed = false, was: Element | null = null;
  addEventListener('keydown', () => { typed = true; }, true);
  addEventListener('pointerdown', () => { typed = false; }, true);
  new MutationObserver(() => {
    const card = top();
    if (card === was) return;
    was = card;
    if (typed && card && !card.contains(document.activeElement)) main(reach())?.focus({ focusVisible: true } as FocusOptions);
  }).observe(ui, { childList: true });
}

/** Tab and the arrows stay inside an open card. True when the key was for that. */
export function inCard(e: KeyboardEvent): boolean {
  const card = top(), at = document.activeElement;
  if (!card || (e.code !== 'Tab' && !isWay(e.code))) return false;
  // Lists, sliders and pages of the book have a use for the arrows themselves.
  if (e.code !== 'Tab' && at && card.contains(at) && !(at instanceof HTMLButtonElement)) return false;
  const all = reach(), i = at instanceof HTMLElement && card.contains(at) ? all.indexOf(at) : -1;
  if (!all.length) return false;
  const next = i < 0 ? main(all) : isWay(e.code) ? all[ahead(all[i].getBoundingClientRect(), all.map(b => b.getBoundingClientRect()), e.code)] : all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length];
  e.preventDefault();
  next?.focus({ focusVisible: true } as FocusOptions); next?.scrollIntoView({ block: 'nearest' });
  return true;
}

/** The cross in the middle of the view. */
export const cross = (): HTMLElement => el('div', 'cross hidden');
