/** A few helpers so panels stay short. Text always goes in as text, never as HTML. */
export type Child = Node | string | null | false | undefined;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) if (c) e.append(c);
  return e;
}
export function button(label: string, click: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, label);
  b.addEventListener('click', click);
  return b;
}
export const setText = (e: HTMLElement, text: string): void => { if (e.textContent !== text) e.textContent = text; };
export const setClass = (e: HTMLElement, cls: string, on: boolean): void => { if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on); };
export const number = (n: number): string => Math.floor(n).toLocaleString('en-US');
export const clock = (ticks: number): string => { const s = Math.floor(ticks / 10); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** "a, b and c" */
export const listed = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
/** "one", "two", ... for small counts in sentences. */
export const count = (n: number): string => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Something in the interface that explains itself under the mouse. */
const tips = new WeakMap<Element, () => string>();
export function tip<T extends HTMLElement>(e: T, text: () => string): T { tips.set(e, text); e.dataset.tip = ''; return e; }
export const tipFor = (e: EventTarget | null): { at: HTMLElement; text: string } | null => {
  const at = e instanceof Element ? e.closest<HTMLElement>('[data-tip]') : null, text = at && tips.get(at)?.();
  return at && text ? { at, text } : null;
};
/** An open card that the player must answer or close. Keys and clicks for the land wait for it. */
export const boxOpen = (): boolean => document.querySelector('.full') !== null;
