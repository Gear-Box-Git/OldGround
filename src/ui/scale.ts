/**
 * Fits the interface to the window. Everything is drawn for 1600 by 900, like the
 * concept pictures, and grows or shrinks as one piece. Positions inside #ui are
 * in those units, so divide mouse and screen positions by `scale()`.
 */
let now = 1, text = 1;
export const TEXT_SIZES = [0.9, 1, 1.15, 1.3] as const;
export const scale = (): number => now;
export const setTextSize = (size: number): void => { text = size; };

export const scaleFor = (width: number, height: number, size = 1): number => Math.min(4, Math.max(0.76, Math.min(width / 1600, height / 900))) * size;

export function fitUi(ui: HTMLElement): void {
  now = scaleFor(innerWidth, innerHeight, text);
  ui.style.setProperty('zoom', now.toFixed(4));
  const w = innerWidth / now, h = innerHeight / now;
  ui.classList.toggle('tight', w < 1400 || h < 780);
}
