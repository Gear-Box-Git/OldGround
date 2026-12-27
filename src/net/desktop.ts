/** The page's side of the desktop program's connections (electron/wires.ts). In a plain browser there are none. */
import type { Link } from './wire.ts';

export interface Beacon { name: string; build: string; players: number; seats: number }
export interface Found extends Beacon { address: string }
type WireEvent = { id: number; type: 'open' } | { id: number; type: 'text'; text: string } | { id: number; type: 'close' };

/** What came of asking the router to let friends in. Told in full in electron/door.ts. */
export type Way =
  | { state: 'open'; address: string; proven: boolean }
  | { state: 'shared' }
  | { state: 'shut'; address: string | null; router: string | null; own: string | null; port: number }
  | { state: 'offline' };

/** What electron/preload.ts puts on the window. */
export interface Bridge {
  open(): Promise<Way>;
  host(beacon: Beacon): Promise<{ port: number; addresses: string[] } | { error: string }>;
  join(address: string): Promise<{ id: number } | { error: string }>;
  find(): Promise<Found[]>;
  describe(beacon: Beacon): void;
  stop(): void;
  send(id: number, text: string): void;
  close(id: number): void;
  listen(hear: (e: WireEvent) => void): void;
}

class DesktopLink implements Link {
  onText: (text: string) => void = () => {};
  onClose: () => void = () => {};
  private readonly id: number;
  private readonly bridge: Bridge;
  constructor(bridge: Bridge, id: number) { this.bridge = bridge; this.id = id; }
  send(text: string): void { this.bridge.send(this.id, text); }
  close(): void { this.bridge.close(this.id); }
}

export class Desktop {
  private readonly links = new Map<number, DesktopLink>();
  /** What came for a connection before `join` had told us its number. */
  private readonly early = new Map<number, WireEvent[]>();
  private readonly bridge: Bridge;
  private welcome: ((link: Link) => void) | null = null;

  constructor(bridge: Bridge) { this.bridge = bridge; bridge.listen(e => this.hear(e)); }

  /** Opens this machine to guests. `welcome` gets each one's connection. */
  async host(beacon: Beacon, welcome: (link: Link) => void): Promise<{ port: number; addresses: string[] }> {
    this.welcome = welcome;
    const r = await this.bridge.host(beacon);
    if ('error' in r) { this.welcome = null; throw new Error(r.error); }
    return r;
  }
  open(): Promise<Way> { return this.bridge.open(); }
  describe(beacon: Beacon): void { this.bridge.describe(beacon); }
  stop(): void { this.welcome = null; this.bridge.stop(); }
  find(): Promise<Found[]> { return this.bridge.find(); }

  async join(address: string): Promise<Link> {
    const r = await this.bridge.join(address);
    if ('error' in r) throw new Error(r.error);
    const link = this.add(r.id), early = this.early.get(r.id);
    // The caller gets to put its handlers on first. Until then, what comes joins the end of the line.
    if (early) setTimeout(() => { this.early.delete(r.id); early.forEach(e => this.hear(e)); });
    return link;
  }

  private add(id: number): DesktopLink { const link = new DesktopLink(this.bridge, id); this.links.set(id, link); return link; }
  private hear(e: WireEvent): void {
    if (e.type === 'open') { const link = this.add(e.id); if (this.welcome) this.welcome(link); else link.close(); return; }
    const link = this.links.get(e.id), early = this.early.get(e.id);
    if (early) { early.push(e); return; }
    if (!link) { this.early.set(e.id, [e]); return; }
    if (e.type === 'text') link.onText(e.text); else { this.links.delete(e.id); link.onClose(); }
  }
}

/** The desktop program's connections, or null in a browser. */
export function desktop(): Desktop | null {
  const bridge = (globalThis as { oldgroundWires?: Bridge }).oldgroundWires;
  return bridge ? shared ??= new Desktop(bridge) : null;
}
let shared: Desktop | null = null;
