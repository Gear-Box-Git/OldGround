/** Asking a router to let friends in. The routers here are pretend ones on this machine. */
import { createSocket, type Socket } from 'node:dgram';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, expect, test } from 'vitest';
import { Door, isPublic, readRoutes, type Outside } from '../electron/door.ts';

const open: (Socket | Server)[] = [];
afterAll(() => { for (const s of open.splice(0)) s.close(); });
const udp = (hear: (d: Buffer, answer: (b: Buffer | string) => void) => void): Promise<number> => new Promise(done => {
  const s = createSocket('udp4'); open.push(s);
  s.on('message', (d, from) => hear(d, b => s.send(b, from.port, from.address)));
  s.bind(0, '127.0.0.1', () => done(s.address().port));
});
const web = (hear: (path: string, body: string, action: string) => [number, string]): Promise<number> => new Promise(done => {
  const s = createServer((q, a) => { let body = ''; q.on('data', d => { body += d; }); q.on('end', () => { const [status, text] = hear(q.url!, body, String(q.headers.soapaction)); a.writeHead(status); a.end(text); }); });
  open.push(s); s.listen(0, '127.0.0.1', () => done((s.address() as AddressInfo).port));
});
const silent = (): Promise<number> => udp(() => {});
const stun = (address: string): Promise<number> => udp((d, answer) => {
  const a = Buffer.alloc(32); a.writeUInt16BE(0x0101, 0); a.writeUInt16BE(12, 2); d.copy(a, 4, 4, 20);
  a.writeUInt16BE(0x0020, 20); a.writeUInt16BE(8, 22); a[25] = 1;
  address.split('.').forEach((n, i) => { a[28 + i] = Number(n) ^ [0x21, 0x12, 0xa4, 0x42][i]; });
  answer(a);
});
async function world(parts: { ssdp?: number; pmp?: number; stun?: number; gateway?: boolean }): Promise<Outside> {
  return { gateway: async () => (parts.gateway === false ? null : { router: '127.0.0.1', own: '127.0.0.1' }), ssdp: { address: '127.0.0.1', port: parts.ssdp ?? await silent() }, pmp: parts.pmp ?? await silent(), stun: [{ host: '127.0.0.1', port: parts.stun ?? await silent() }] };
}
/** A router that speaks UPnP. `no` answers a request for a door with an error, or null to grant it. */
async function router(outside: string, no: (port: number, lease: number) => string | null = () => null): Promise<{ ssdp: number; doors: Map<number, string> }> {
  const doors = new Map<number, string>(), arg = (body: string, name: string): string => new RegExp(`<${name}>(.*?)</`).exec(body)?.[1] ?? '';
  const port = await web((path, body, action) => {
    if (path === '/root.xml') return [200, `<root><device><serviceList><service><serviceType>urn:schemas-upnp-org:service:Layer3Forwarding:1</serviceType><controlURL>/no</controlURL></service><service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType><controlURL>/ctl</controlURL></service></serviceList></device></root>`];
    if (path !== '/ctl') return [404, ''];
    if (action.includes('#GetExternalIPAddress')) return [200, `<u:R><NewExternalIPAddress>${outside}</NewExternalIPAddress></u:R>`];
    if (action.includes('#GetStatusInfo')) return [200, '<NewConnectionStatus>Connected</NewConnectionStatus>'];
    const out = Number(arg(body, 'NewExternalPort'));
    if (action.includes('#DeletePortMapping')) { doors.delete(out); return [200, '']; }
    const bad = no(out, Number(arg(body, 'NewLeaseDuration')));
    if (bad) return [500, `<s:Fault><errorCode>${bad}</errorCode></s:Fault>`];
    doors.set(out, `${arg(body, 'NewInternalClient')}:${arg(body, 'NewInternalPort')} for ${arg(body, 'NewLeaseDuration')}`);
    return [200, ''];
  });
  const ssdp = await udp((_d, answer) => answer(`HTTP/1.1 200 OK\r\nLOCATION: http://127.0.0.1:${port}/root.xml\r\n\r\n`));
  return { ssdp, doors };
}

test.concurrent('a UPnP router opens the door for an hour, and it is shut afterwards', async () => {
  const r = await router('203.0.113.5'), door = new Door(await world({ ssdp: r.ssdp, stun: await stun('203.0.113.5') }));
  expect(await door.open(47624, 'k')).toEqual({ state: 'open', address: '203.0.113.5:47624', proven: false });
  expect([...r.doors]).toEqual([[47624, '127.0.0.1:47624 for 3600']]);
  await door.close();
  expect(r.doors.size).toBe(0);
}, 20_000);

test.concurrent('a taken door leads to the next, and a router without leases gets a door without an end', async () => {
  const r = await router('203.0.113.5', (port, lease) => (lease ? '725' : port === 47624 ? '718' : null)), door = new Door(await world({ ssdp: r.ssdp, stun: await stun('203.0.113.5') }));
  expect(await door.open(47624, 'k')).toMatchObject({ state: 'open', address: '203.0.113.5:47625' });
  expect([...r.doors]).toEqual([[47625, '127.0.0.1:47624 for 0']]);
  await door.close();
}, 20_000);

test.concurrent('a home that shares its address with others is told so', async () => {
  const far = await router('100.70.1.2'), door = new Door(await world({ ssdp: far.ssdp, stun: await stun('198.51.100.9') }));
  expect(await door.open(47624, 'k')).toEqual({ state: 'shared' });
  await door.close();
}, 20_000);

test.concurrent('NAT-PMP works too, and shuts again', async () => {
  const asked: number[] = [];
  const pmp = await udp((d, answer) => {
    if (d[1] === 0) { answer(Buffer.from([0, 128, 0, 0, 0, 0, 0, 1, 203, 0, 113, 7])); return; }
    asked.push(d.readUInt32BE(8));
    const a = Buffer.alloc(16); a[1] = 130; d.copy(a, 8, 4, 6); a.writeUInt16BE(50_000, 10); answer(a);
  });
  const door = new Door(await world({ pmp, stun: await stun('203.0.113.7') }));
  expect(await door.open(47624, 'k')).toEqual({ state: 'open', address: '203.0.113.7:50000', proven: false });
  await door.close();
  expect(asked).toEqual([3600, 0]);
}, 20_000);

test.concurrent('a router that keeps quiet leaves the player with what they need to do it by hand', async () => {
  const door = new Door(await world({ stun: await stun('203.0.113.7') }));
  expect(await door.open(47624, 'k')).toEqual({ state: 'shut', address: '203.0.113.7:47624', router: '127.0.0.1', own: '127.0.0.1', port: 47624 });
}, 20_000);

test.concurrent('a door opened by hand is found by knocking on it', async () => {
  const mine = await web(() => [200, 'my match']), door = new Door(await world({ stun: await stun('127.0.0.1') }));
  expect(await door.open(mine, 'my match')).toEqual({ state: 'open', address: `127.0.0.1:${mine}`, proven: true });
  // Someone else's front door, such as the router's own page.
  expect(await door.open(mine, 'another')).toMatchObject({ state: 'shut' });
}, 20_000);

test.concurrent('without a network it says so, and a door called off half way is shut', async () => {
  expect(await new Door(await world({ gateway: false })).open(47624, 'k')).toEqual({ state: 'offline' });
  const r = await router('203.0.113.5'), door = new Door(await world({ ssdp: r.ssdp, stun: await stun('203.0.113.5') })), opening = door.open(47624, 'k');
  await new Promise(done => setTimeout(done, 100));
  await door.close(); await opening;
  expect(r.doors.size).toBe(0);
}, 20_000);

test('a German Windows names its router', () => {
  const text = `IPv4-Routentabelle\r\n===\r\nAktive Routen:\r\n     Netzwerkziel    Netzwerkmaske          Gateway    Schnittstelle Metrik\r\n          0.0.0.0          0.0.0.0      192.168.8.1    192.168.8.30     55\r\n          0.0.0.0          0.0.0.0      192.168.2.1    192.168.2.117     25\r\n        127.0.0.0        255.0.0.0   Auf Verbindung         127.0.0.1    331\r\n`;
  expect(readRoutes(text)).toEqual({ router: '192.168.2.1', own: '192.168.2.117' });
  expect(readRoutes('')).toBeNull();
  expect(['8.8.8.8', '100.64.0.1', '192.168.1.1', '172.20.0.1', '172.40.0.1'].map(isPublic)).toEqual([true, false, false, false, true]);
});
