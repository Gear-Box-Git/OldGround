/**
 * Real connections, which a web page cannot open for itself. This runs in the
 * desktop program and knows next to nothing of the game: it moves texts between the page
 * and other machines, and answers when someone on the local network asks who is
 * hosting. It has no Electron in it, so tests run it too.
 */
import { createSocket, type Socket } from 'node:dgram';
import { createServer, type Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';
import { Door, type Outside, type Way } from './door.ts';

export const PORT = 47624;
/** The one thing said here in the game's own words (`bye` in src/net/wire.ts). */
export const BYE = JSON.stringify({ t: 'bye', reason: 'The host has closed the game' });
const QUESTION = 'oldground: who is hosting?';
/** A guest never has much to say. The host sends whole saved matches. */
const FROM_GUEST = 256 * 1024, FROM_HOST = 64 * 1024 * 1024;
const MOST_LINKS = 40, MOST_UNSENT = 96 * 1024 * 1024;

export type WireEvent = { id: number; type: 'open' } | { id: number; type: 'text'; text: string } | { id: number; type: 'close' };
/** What a host tells everyone on the local network. */
export interface Beacon { name: string; build: string; players: number; seats: number }
export interface Found extends Beacon { address: string }
export type Hosting = { port: number; addresses: string[] } | { error: string };

export class Wires {
  private readonly links = new Map<number, WebSocket>();
  private next = 1;
  /** Goes up at each stop, so that work begun before one knows it is no longer wanted. */
  private round = 0;
  private readonly dialling = new Set<WebSocket>();
  private server: Listening | null = null;
  private ear: Socket | null = null;
  private port = 0;
  private beacon: Beacon | null = null;
  private readonly key = `${process.pid}-${Math.random().toString(36).slice(2)}`;
  private readonly emit: (e: WireEvent) => void;
  private readonly first: number;
  private readonly door: Door;

  constructor(emit: (e: WireEvent) => void, first = PORT, outside?: Outside) { this.emit = emit; this.first = first; this.door = new Door(outside); }

  /** Opens the door to guests, on the usual port or the next free one. */
  async host(beacon: Beacon): Promise<Hosting> {
    void this.stop();
    const { round } = this;
    for (let port = this.first; port < this.first + 10; port++) {
      const server = await listen(port, this.key);
      if (round !== this.round) { server?.shut(); return { error: 'Hosting was called off' }; }
      if (!server) continue;
      this.server = server; this.port = port; this.beacon = beacon;
      server.door.on('connection', ws => { if (this.links.size >= MOST_LINKS) ws.terminate(); else this.keep(ws, true); });
      server.door.on('error', () => { /* One bad connection must not end the match. */ });
      this.listenForQuestions();
      return { port, addresses: ownAddresses() };
    }
    return { error: 'No free port to host on. Is another copy of the game hosting?' };
  }
  /** Lets friends in from the internet, as far as this machine and its router can. Only while hosting. */
  async open(): Promise<Way> { return this.server ? this.door.open(this.port, this.key) : { state: 'offline' }; }
  describe(beacon: Beacon): void { if (this.server) this.beacon = beacon; }

  /**
   * Shuts the door and hangs up on everyone. What was sent already still arrives, and the promise says when.
   * Guests still here are told that the match is over. The page does that itself unless it is stuck or dead, and without it they would try to come back for a minute.
   */
  stop(): Promise<void> {
    this.round++;
    for (const ws of this.dialling) ws.terminate();
    for (const ws of this.server?.door.clients ?? []) if (ws.readyState === WebSocket.OPEN) ws.send(BYE);
    const gone = [...this.links.values()].map(ws => new Promise<void>(done => { ws.once('close', () => done()); hangUp(ws); }));
    this.server?.shut(); this.server = null;
    const shut = this.door.close();
    this.ear?.close(); this.ear = null;
    this.beacon = null;
    return Promise.all([...gone, shut]).then(() => {});
  }

  join(address: string): Promise<{ id: number } | { error: string }> {
    const url = toUrl(address);
    if (!url) return Promise.resolve({ error: 'That is not an address. Try something like 192.168.1.20' });
    return new Promise(done => {
      const ws = new WebSocket(url, { handshakeTimeout: 8000, maxPayload: FROM_HOST, followRedirects: false });
      const failed = (e: NodeJS.ErrnoException): void => { this.dialling.delete(ws); done({ error: whyNot(e) }); };
      this.dialling.add(ws);
      ws.once('error', failed);
      ws.once('open', () => { this.dialling.delete(ws); ws.off('error', failed); done({ id: this.keep(ws, false) }); });
    });
  }

  send(id: number, text: string): void {
    const ws = this.links.get(id);
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MOST_UNSENT) ws.terminate(); else ws.send(text);
  }
  close(id: number): void { const ws = this.links.get(id); if (ws) hangUp(ws); }

  /** Asks the local network who is hosting, and listens for a moment. */
  find(ms = 1200, port = this.first): Promise<Found[]> {
    return new Promise(done => {
      const found = new Map<string, Found>(), s = createSocket('udp4'), timers: NodeJS.Timeout[] = [];
      const end = (): void => { timers.forEach(clearTimeout); s.close(); done([...found.values()]); };
      s.once('error', end);
      s.on('message', (data, from) => {
        const b = readBeacon(data);
        if (b && found.size < 50) found.set(b.key, { name: b.name, build: b.build, players: b.players, seats: b.seats, address: b.port === PORT ? from.address : `${from.address}:${b.port}` });
      });
      s.bind(() => {
        s.setBroadcast(true);
        const ask = (): void => { for (const to of broadcastAddresses()) s.send(QUESTION, port, to, () => { /* A network that is down says no, which is fine. */ }); };
        ask();
        timers.push(setTimeout(ask, ms / 3), setTimeout(() => { s.off('error', end); end(); }, ms));
      });
    });
  }

  private keep(ws: WebSocket, tell: boolean): number {
    const id = this.next++;
    this.links.set(id, ws);
    ws.on('message', (data, binary) => { if (binary) ws.terminate(); else this.emit({ id, type: 'text', text: data.toString() }); });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { this.links.delete(id); this.emit({ id, type: 'close' }); });
    if (tell) this.emit({ id, type: 'open' });
    return id;
  }

  private listenForQuestions(): void {
    const ear = this.ear = createSocket({ type: 'udp4', reuseAddr: true });
    // Without this the match only has to be joined by address.
    ear.on('error', () => { if (this.ear === ear) this.ear = null; ear.close(); });
    ear.on('message', (data, from) => {
      if (data.toString() !== QUESTION || !this.beacon || !isNear(from.address)) return;
      ear.send(JSON.stringify({ game: 'oldground', key: this.key, port: this.port, ...this.beacon }), from.port, from.address, () => { /* They may be gone. */ });
    });
    ear.bind(this.first);
  }
}

interface Listening { door: WebSocketServer; /** Lets nobody else in. Those inside are not sent out. */ shut(): void }
function listen(port: number, key: string): Promise<Listening | null> {
  return new Promise(done => {
    // Asked in the ordinary way of the web, it says only which match it is. That is how `door.ts` knows its own front door.
    const web: Server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (_q, a) => { a.writeHead(200, { 'Content-Type': 'text/plain', Connection: 'close' }); a.end(key); });
    // A browser always says which page it is on, and the game never does. So no web page can reach a match.
    const server = new WebSocketServer({ server: web, maxPayload: FROM_GUEST, perMessageDeflate: { threshold: 4096 }, verifyClient: (info: { origin?: string }) => !info.origin });
    server.once('error', () => done(null));
    server.once('listening', () => { server.removeAllListeners('error'); done({ door: server, shut: () => { server.close(); web.close(); } }); });
    web.maxConnections = MOST_LINKS + 20;
    web.listen(port);
  });
}

/** Why there is no connection, in words that say what to try next. */
function whyNot(e: NodeJS.ErrnoException): string {
  if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN') return 'There is no computer with that name. Check the address';
  if (e.code === 'ECONNREFUSED') return 'Nobody answers at that address. The computer is there, but it is not hosting a match just now';
  if (e.code === 'ENETUNREACH' || e.code === 'EHOSTUNREACH') return 'Nobody answers at that address. Are both computers on the network?';
  return 'Nobody answers at that address. Check it with your host. If you are not in the same home, the host first has to choose “Friends over the internet”';
}

/** Says goodbye, and pulls the plug if the other side does not answer. */
function hangUp(ws: WebSocket): void { ws.close(); setTimeout(() => ws.terminate(), 3000).unref(); }

/** `1.2.3.4`, `name`, `name:port`, `::1` or `[::1]:port`. */
export function toUrl(address: string): string | null {
  const a = address.trim().replace(/^ws:\/\//i, '').replace(/\/+$/, '');
  const m = /^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/i.exec(a) ?? /^([a-z0-9._-]+)(?::(\d{1,5}))?$/i.exec(a) ?? /^([0-9a-f]*:[0-9a-f:.]*:[0-9a-f:.]*)$/i.exec(a);
  if (!m) return null;
  const port = m[2] === undefined ? PORT : Number(m[2]);
  if (port < 1 || port > 65535) return null;
  const url = `ws://${m[1].includes(':') ? `[${m[1]}]` : m[1]}:${port}/`;
  return URL.canParse(url) ? url : null;
}

const four = (): { address: string; netmask: string }[] => Object.values(networkInterfaces()).flatMap(list => list ?? []).filter(i => i.family === 'IPv4' && !i.internal);
/** Home networks first, since those are what friends in the same house need. */
function ownAddresses(): string[] {
  const home = (a: string): number => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2);
  return four().map(i => i.address).filter(a => !a.startsWith('169.254.')).sort((a, b) => home(a) - home(b));
}
function broadcastAddresses(): string[] {
  const own = four().map(i => { const mask = i.netmask.split('.').map(Number); return i.address.split('.').map((n, k) => (Number(n) | (~mask[k] & 255))).join('.'); });
  return [...new Set(['127.0.0.1', '255.255.255.255', ...own])];
}
/** Answers go only to the local network, so nobody can use a host to flood a stranger. */
export function isNear(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b < 32) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128);
}
function readBeacon(data: Buffer): (Beacon & { key: string; port: number }) | null {
  if (data.length > 1000) return null;
  try {
    const b = JSON.parse(data.toString()) as Record<string, unknown>;
    const small = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 65535;
    return b.game === 'oldground' && typeof b.key === 'string' && typeof b.name === 'string' && typeof b.build === 'string' && small(b.port) && b.port > 0 && small(b.players) && small(b.seats)
      ? { key: b.key, name: b.name.slice(0, 40), build: b.build, port: b.port, players: b.players, seats: b.seats } : null;
  } catch { return null; }
}
