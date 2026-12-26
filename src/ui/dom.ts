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
