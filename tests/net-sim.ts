/** A pretend network on a pretend clock: messages take time, get lost and are sent again, and connections break. */
import type { Link } from '../src/net/wire.ts';

export interface Weather { delay: number; jitter: number; /** Chance that a message has to be sent again. */ loss: number }

interface End extends Link { other: End; due: number; open: boolean }

export class PretendNet {
  now = 0;
  bytes = 0;
  private seq = 0;
  private events: { at: number; seq: number; run: () => void }[] = [];
  private seed: number;
  readonly weather: Weather;
  constructor(weather: Weather = { delay: 0, jitter: 0, loss: 0 }, seed = 1) { this.weather = weather; this.seed = seed; }

  readonly clock = (): number => this.now;
  random(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  private later(at: number, run: () => void): void { this.events.push({ at, seq: this.seq++, run }); }

  /** Two ends of a connection that works like TCP: a lost message comes later, and holds up those behind it. */
  pair(): [Link, Link] {
    const end = (): End => ({
      other: undefined as never, due: 0, open: true, onText: () => {}, onClose: () => {},
      send: function (this: End, text: string) { net.carry(this, text); },
      close: function (this: End) { net.cut(this); },
    });
    const net = this, a = end(), b = end();
    a.other = b; b.other = a;
    return [a, b];
  }
  private carry(from: End, text: string): void {
    if (!from.open) return;
    this.bytes += text.length;
    const { delay, jitter, loss } = this.weather;
    let at = this.now + delay + this.random() * jitter;
    for (let wait = 200; this.random() < loss; wait *= 2) at += wait;
    from.due = Math.max(from.due, at);
    this.later(from.due, () => { if (from.other.open) from.other.onText(text); });
  }
  /** Closes both ends. The other side hears of it after everything sent before. */
  cut(from: End): void {
    if (!from.open) return;
    from.open = false;
    from.due = Math.max(from.due, this.now + this.weather.delay);
    this.later(from.due, () => { if (from.other.open) { from.other.open = false; from.other.onClose(); } });
  }
  /** Moves the clock on and delivers what is due. */
  pass(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      this.events.sort((p, q) => p.at - q.at || p.seq - q.seq);
      if (!this.events.length || this.events[0].at > end) break;
      const e = this.events.shift()!;
      this.now = Math.max(this.now, e.at); e.run();
    }
    this.now = end;
  }
}
