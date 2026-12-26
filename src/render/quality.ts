/** How much work the picture may be. `auto` starts fine and steps down on a machine that cannot keep up. */
export const QUALITIES = ['auto', 'high', 'medium', 'low'] as const;
export type Quality = (typeof QUALITIES)[number];

export interface Level { /** Most pixels drawn for each point of the screen, along one side. */ ratio: number; /** Texels along one side of the shadow map, or 0 for none. */ shadow: number; /** Shadows are drawn again every so many frames. */ every: number }
/** From fine to fast. */
export const LEVELS: readonly Level[] = [
  { ratio: 2, shadow: 2048, every: 1 },
  { ratio: 1.5, shadow: 2048, every: 1 },
  { ratio: 1, shadow: 2048, every: 2 },
  { ratio: 0.8, shadow: 1024, every: 2 },
  { ratio: 0.65, shadow: 0, every: 1 },
];
const FIXED: Record<Exclude<Quality, 'auto'>, number> = { high: 0, medium: 2, low: 4 };

/** Frames looked at before a decision, and what counts as slow: under 50 a second. */
const WINDOW = 90, SLOW = 1 / 50;
/** Frames to leave the picture alone after making it lighter turned out not to help. */
const REST = 3600;

/** Picks the level. Told how long each frame took, it steps down when most of them are slow. */
export class Governor {
  level = 0;
  private auto = true;
  private frames = 0;
  private slow = 0;
  private sum = 0;
  private rest = 0;
  private gap = false;
  /** Seconds a frame took before the last step down, or 0 when there was none. */
  private before = 0;
  /** Whether any step since the machine last kept up made frames quicker. */
  private helped = false;

  set(q: Quality): void { this.auto = q === 'auto'; this.level = q === 'auto' ? 0 : FIXED[q]; this.frames = this.slow = this.sum = this.rest = this.before = 0; this.helped = this.gap = false; }

  /** Returns true when the level changed. Screens of `ratio` skip the levels that would change nothing for them. */
  frame(seconds: number, ratio: number): boolean {
    if (!this.auto || seconds <= 0) return false;
    // One long gap is a hidden window or a loading match. Several in a row are a slow picture.
    const long = seconds > 0.25, lone = long && !this.gap;
    this.gap = long;
    if (lone || seconds > 3) return false;
    if (this.rest > 0) { this.rest--; return false; }
    this.frames++; this.sum += seconds;
    if (seconds > SLOW) this.slow++;
    // A very slow machine should not wait a minute for help.
    if (this.frames < WINDOW && this.sum < 4) return false;
    const over = this.slow > this.frames * 0.6, mean = this.sum / this.frames;
    this.frames = this.slow = this.sum = 0;
    if (!over) { this.before = 0; this.helped = false; return false; }
    if (this.before && mean < this.before * 0.92) this.helped = true;
    this.before = mean;
    if (this.level === LEVELS.length - 1) {
      if (this.helped) return false;
      // A lighter picture made no difference, so the picture is not what is slow: a screen held at 30 a second, say. Give it back.
      this.level = 0; this.before = 0; this.rest = REST;
      return true;
    }
    const now = LEVELS[this.level];
    do this.level++; while (this.level < LEVELS.length - 1 && Math.min(ratio, LEVELS[this.level].ratio) === Math.min(ratio, now.ratio) && LEVELS[this.level].shadow === now.shadow && LEVELS[this.level].every === now.every);
    return true;
  }
}
