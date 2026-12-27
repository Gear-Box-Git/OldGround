/**
 * The way in from the internet. A home router lets nobody in until it is told which machine to
 * send them to. This asks the router to do so, in the two languages home routers speak (UPnP and NAT-PMP),
 * finds out which address the home has from outside, and tries it. It runs only when a player asks for it.
 * No Electron in it, so tests run it too.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { networkInterfaces } from 'node:os';

/** `proven`: a connection from here to the outside address came back to this very match. */
export type Way =
  | { state: 'open'; address: string; proven: boolean }
  /** The provider puts several homes behind one address, and no router of ours can change that. */
  | { state: 'shared' }
  /** The player has to do it. `address` is the one to give to friends, and `router` the one to type in a browser, as far as we know them. */
  | { state: 'shut'; address: string | null; router: string | null; own: string | null; port: number }
  | { state: 'offline' };

/** Who and what is asked. Tests put their own here. */
export interface Outside {
  gateway(): Promise<{ router: string; own: string } | null>;
  ssdp: { address: string; port: number };
  pmp: number;
  stun: { host: string; port: number }[];
}
export const OUTSIDE: Outside = {
  gateway, ssdp: { address: '239.255.255.250', port: 1900 }, pmp: 5351,
  // Free to use and without an account. They see what any website sees: that someone at this address asked.
  stun: [{ host: 'stun.cloudflare.com', port: 3478 }, { host: 'stun.l.google.com', port: 19302 }],
};

/** The router forgets a door after this many seconds, so that a crash does not leave it open. */
const LEASE = 3600, RENEW_MS = 20 * 60_000;
const NAME = 'Old Ground';

/** One opening in a router. */
interface Opening { port: number; outside: string | null; renew(): Promise<unknown>; shut(): Promise<unknown> }

export class Door {
  private opening: Opening | null = null;
  private timer: NodeJS.Timeout | null = null;
  private round = 0;
  private readonly outside: Outside;
  constructor(outside: Outside = OUTSIDE) { this.outside = outside; }

  /** Tries everything there is, in at most about ten seconds. `key` is what this match answers with when asked who it is. */
  async open(port: number, key: string): Promise<Way> {
    const round = ++this.round;
    const home = await this.outside.gateway().catch(() => null);
    const [opening, seen] = await Promise.all([this.opening ?? this.ask(home, port), publicAddress(this.outside.stun)]);
    if (round !== this.round) { if (opening && opening !== this.opening) await opening.shut().catch(() => {}); return { state: 'offline' }; }
    if (opening && opening !== this.opening) {
      this.opening = opening;
      this.timer = setInterval(() => void opening.renew().catch(() => {}), RENEW_MS);
      this.timer.unref();
    }
    const said = opening?.outside ?? null, address = seen ?? (said && isPublic(said) ? said : null), out = opening?.port ?? port;
    if (!address && !said) return opening || home ? { state: 'shut', address: null, router: home?.router ?? null, own: home?.own ?? null, port } : { state: 'offline' };
    // It works even where the router keeps quiet, if the player has opened the door by hand.
    const proven = !!address && await answers(address, out, key);
    if (proven) return { state: 'open', address: `${address}:${out}`, proven };
    // The router has another address than the world sees: a second router stands in front of it, which is the provider's.
    if (said && (!isPublic(said) || (seen && said !== seen))) return { state: 'shared' };
    if (opening && address) return { state: 'open', address: `${address}:${out}`, proven };
    return { state: 'shut', address: address && `${address}:${port}`, router: home?.router ?? null, own: home?.own ?? null, port };
  }

  /** Shuts what `open` opened. */
  async close(): Promise<void> {
    this.round++;
    const { opening } = this;
    this.opening = null;
    if (this.timer) clearInterval(this.timer);
    await opening?.shut().catch(() => { /* It shuts by itself within the hour. */ });
  }

  private async ask(home: { router: string; own: string } | null, port: number): Promise<Opening | null> {
    // The two at once, but never two openings: the second one waits for the first to fail.
    const services = findServices(this.outside.ssdp, home?.own).catch(() => []);
    if (home) { const one = await pmp(home.router, this.outside.pmp, port).catch(() => null); if (one) return one; }
    for (const s of await services) { const one = await upnp(s, port).catch(() => null); if (one) return one; }
    return null;
  }
}

// -------------------------------------------------------------------- UPnP

interface Service { url: URL; type: string }

/** Asks the network for routers, and reads from each what it can do. */
async function findServices(to: Outside['ssdp'], own?: string): Promise<Service[]> {
  const places = await new Promise<Map<string, URL>>(done => {
    const found = new Map<string, URL>(), s = createSocket('udp4');
    const end = (): void => { s.close(); done(found); };
    s.on('message', (data, from) => {
      const at = /^location:\s*(\S+)/im.exec(data.toString('latin1'))?.[1];
      // Only what the answering machine says of itself, or anyone here could send us to any address.
      if (at && URL.canParse(at) && new URL(at).protocol === 'http:' && new URL(at).hostname === from.address && found.size < 8) found.set(at, new URL(at));
    });
    s.once('error', end);
    s.bind(0, own, () => {
      const ask = (): void => { for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2']) s.send(`M-SEARCH * HTTP/1.1\r\nHOST: ${to.address}:${to.port}\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: ${st}\r\n\r\n`, to.port, to.address, () => {}); };
      ask(); setTimeout(ask, 500);
      setTimeout(() => { s.removeListener('error', end); end(); }, 2200);
    });
  });
  const lists = await Promise.all([...places.values()].map(async at => {
    const { text } = await http(at);
    // Some routers list several lines to the internet, so all are tried.
    return [...text.matchAll(/<service>([\s\S]*?)<\/service>/gi)].flatMap(([, s]) => {
      const type = tag(s, 'serviceType'), control = tag(s, 'controlURL');
      if (!type || !control || !/:(WANIPConnection|WANPPPConnection):\d$/.test(type)) return [];
      const base = tag(text, 'URLBase'), url = new URL(control, base && URL.canParse(base) ? base : at);
      return url.hostname === at.hostname ? [{ url, type }] : [];
    });
  }).map(p => p.catch(() => [])));
  return lists.flat();
}

async function upnp(s: Service, port: number): Promise<Opening | null> {
  const status = await soap(s, 'GetStatusInfo', {}).catch(() => null);
  if (status && /<NewConnectionStatus>\s*Disconnected/i.test(status.text)) return null;
  // `own` is the address of ours that the router can reach.
  const { text, own } = await soap(s, 'GetExternalIPAddress', {}), outside = tag(text, 'NewExternalIPAddress') || null;
  const add = async (out: number, lease: number): Promise<string | null> => {
    const r = await soap(s, 'AddPortMapping', { NewRemoteHost: '', NewExternalPort: out, NewProtocol: 'TCP', NewInternalPort: port, NewInternalClient: own, NewEnabled: 1, NewPortMappingDescription: NAME, NewLeaseDuration: lease });
    return r.status === 200 ? null : tag(r.text, 'errorCode') ?? String(r.status);
  };
  // Another machine in this home may have the usual door already.
  for (let out = port; out < port + 10; out++) {
    let lease = LEASE, no = await add(out, lease);
    // 725: this router knows only doors without an end. We shut it ourselves then.
    if (no === '725') no = await add(out, lease = 0);
    if (no === '718') continue;
    if (no) return null;
    return { port: out, outside, renew: () => add(out, lease), shut: () => soap(s, 'DeletePortMapping', { NewRemoteHost: '', NewExternalPort: out, NewProtocol: 'TCP' }) };
  }
  return null;
}

async function soap(s: Service, action: string, args: Record<string, string | number>): Promise<{ status: number; text: string; own: string }> {
  const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${s.type}">${Object.entries(args).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</u:${action}></s:Body></s:Envelope>`;
  return http(s.url, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${s.type}#${action}"`, 'Content-Length': Buffer.byteLength(body) } }, body);
}
const tag = (xml: string, name: string): string | null => new RegExp(`<(?:\\w+:)?${name}[^>]*>\\s*([^<]*?)\\s*</`, 'i').exec(xml)?.[1] ?? null;

/** Without a proxy, and with an end to waiting and to what is read. */
function http(url: URL, options: { method?: string; headers?: Record<string, string | number> } = {}, body = '', ms = 3000): Promise<{ status: number; text: string; own: string }> {
  return new Promise((done, no) => {
    const r = request(url, { ...options, agent: false }, answer => {
      let text = '';
      const own = (answer.socket.localAddress ?? '').replace(/^::ffff:/, '');
      answer.setEncoding('utf8');
      answer.on('data', (d: string) => { text += d; if (text.length > 300_000) r.destroy(new Error('Too long')); });
      answer.on('end', () => { clearTimeout(end); done({ status: answer.statusCode ?? 0, text, own }); });
      answer.on('error', e => { clearTimeout(end); no(e); });
    });
    const end = setTimeout(() => r.destroy(new Error('Too slow')), ms);
    r.on('error', e => { clearTimeout(end); no(e); });
    r.end(body);
  });
}

// -------------------------------------------------------------------- NAT-PMP

async function pmp(router: string, at: number, port: number): Promise<Opening | null> {
  const map = async (out: number, life: number): Promise<number | null> => {
    const q = Buffer.alloc(12);
    q[1] = 2; q.writeUInt16BE(port, 4); q.writeUInt16BE(out, 6); q.writeUInt32BE(life, 8);
    const a = await udp(q, router, at, d => d.length >= 16 && d[1] === 130);
    return a && a.readUInt16BE(2) === 0 ? a.readUInt16BE(10) : null;
  };
  const where = await udp(Buffer.from([0, 0]), router, at, d => d.length >= 12 && d[1] === 128);
  if (!where || where.readUInt16BE(2) !== 0) return null;
  const out = await map(port, LEASE);
  if (!out) return null;
  return { port: out, outside: [...where.subarray(8, 12)].join('.'), renew: () => map(out, LEASE), shut: () => map(0, 0) };
}

// -------------------------------------------------------------------- the view from outside

/** Asks a STUN server which address our questions come from. */
async function publicAddress(servers: Outside['stun']): Promise<string | null> {
  const ask = async ({ host, port }: { host: string; port: number }): Promise<string> => {
    const id = randomBytes(12), q = Buffer.concat([Buffer.from([0, 1, 0, 0, 0x21, 0x12, 0xa4, 0x42]), id]);
    const a = await udp(q, host, port, d => d.length >= 20 && d.readUInt16BE(0) === 0x0101 && d.subarray(8, 20).equals(id));
    for (let i = 20; a && i + 4 <= a.length; i += 4 + Math.ceil(a.readUInt16BE(i + 2) / 4) * 4) {
      if (a.readUInt16BE(i) === 0x0020 && i + 12 <= a.length && a[i + 5] === 1) return [0x21, 0x12, 0xa4, 0x42].map((k, n) => a[i + 8 + n] ^ k).join('.');
    }
    throw new Error('No answer');
  };
  return Promise.any(servers.map(ask)).catch(() => null);
}

/** Many home routers let a machine inside knock on its own front door. If ours answers there, the whole way works. If not, that proves nothing. */
async function answers(address: string, port: number, key: string): Promise<boolean> {
  return http(new URL(`http://${address}:${port}/`), {}, '', 4000).then(r => r.text === key, () => false);
}

/** Sends a question up to four times, and gives the first good answer or null. */
function udp(question: Buffer, host: string, port: number, good: (d: Buffer) => boolean): Promise<Buffer | null> {
  return new Promise(done => {
    const s = createSocket('udp4'), timers: NodeJS.Timeout[] = [];
    let over = false;
    const end = (a: Buffer | null): void => { if (over) return; over = true; timers.forEach(clearTimeout); s.close(); done(a); };
    s.on('error', () => end(null));
    s.on('message', d => { if (good(d)) end(d); });
    for (const wait of [0, 250, 750, 1500]) timers.push(setTimeout(() => s.send(question, port, host, e => { if (e) end(null); }), wait));
    timers.push(setTimeout(() => end(null), 2500));
  });
}

export function isPublic(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128));
}

/** The router, and this machine's address on its side. */
async function gateway(): Promise<{ router: string; own: string } | null> {
  const run = (file: string, ...args: string[]): Promise<string> => new Promise((ok, no) => execFile(file, args, { timeout: 4000, windowsHide: true }, (e, out) => (e ? no(e) : ok(out))));
  if (process.platform === 'win32') return readRoutes(await run(`${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\route.exe`, 'print', '-4'));
  const card = (name: string | undefined): string | null => networkInterfaces()[name ?? '']?.find(i => i.family === 'IPv4')?.address ?? null;
  let router: string | undefined, own: string | null;
  if (process.platform === 'darwin') {
    const text = await run('/sbin/route', '-n', 'get', 'default');
    router = /gateway: ([\d.]+)/.exec(text)?.[1]; own = card(/interface: (\S+)/.exec(text)?.[1]);
  } else {
    const row = (await readFile('/proc/net/route', 'utf8')).split('\n').map(l => l.split('\t')).filter(r => r[1] === '00000000' && r[7] === '00000000').sort((a, b) => Number(a[6]) - Number(b[6]))[0];
    router = row && Buffer.from(row[2], 'hex').reverse().join('.'); own = card(row?.[0]);
  }
  return router && own ? { router, own } : null;
}
/** Reads what `route print` says on Windows. Its words are in the player's language, its numbers are not. */
export function readRoutes(text: string): { router: string; own: string } | null {
  const rows = [...text.matchAll(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+)/gm)].sort((a, b) => Number(a[3]) - Number(b[3]));
  return rows.length ? { router: rows[0][1], own: rows[0][2] } : null;
}
