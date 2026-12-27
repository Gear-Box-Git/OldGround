/** Takes pictures of the game for comparing with the concept art. npm run shots -- [name ...]. Needs npm run build first. */
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Scene = (g: any) => void;
/** Each scene sets up a match inside the page. `g` is the running session. */
const SCENES: Record<string, Scene> = {
  title: () => {},
  start: g => { g.skip(50); g.renderer.setZoom(120); },
  bronze: g => { const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 60;
    ['granary', 'barracks', 'kiln', 'market', 'well', 'shrine', 'house', 'house'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [0, 1, 2] }); g.skip(480); g.select([t.id]); g.renderer.setZoom(150); },
  cut: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; t.people = 80; ['granary', 'barracks', 'kiln'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [3, 4, 5] }); g.skip(470); g.cutTown = t.id; },
  // The burying, seen from outside, and the choice of what to bury, seen in the cut.
  bury: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; t.people = 80; ['granary', 'barracks', 'kiln'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [3, 4, 5] }); g.skip(395); g.renderer.setZoom(130); for (let i = 0; i < 8; i++) g.draw(0.08); for (let i = 0; i < 20 && t.age < 2; i++) g.skip(1); g.draw(0.08); g.skip(16); },
  turning: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 80; g.skip(60); g.send({ type: 'turn', townId: t.id, bury: [3, 4, 5] }); g.skip(120); g.cutTown = t.id; },
  battle: g => { const w = g.world, [a, b] = w.towns; w.players[1].goods.grain = w.players[0].goods.grain = 5000;
    const add = (t: any, kind: string, x: number, z: number, fx: number) => { const n = kind === 'riders' ? 12 : 20; w.companies.push({ id: w.nextId++, owner: t.owner, kind, gear: t.age, name: 'x', homeId: t.id, standing: false, men: n, maxMen: n, wound: 0, nerve: 100, bread: 180, x, z, fx, fz: 0, frontage: kind === 'riders' ? 4 : 7, order: { type: 'move', x: x + fx * 40, z, fx, fz: 0 }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } }); };
    const cx = a.x + (w.map.size * 2 > a.x ? 75 : -75), cz = a.z + 5;
    for (let r = 0; r < 5; r++) for (const [i, k] of ['spears', 'spears', 'archers'].entries()) { add(a, k, cx - 22 - i * 13, cz - 30 + r * 14, 1); add(b, k, cx + 22 + i * 13, cz - 30 + r * 14, -1); }
    for (let r = 0; r < 3; r++) { add(a, 'riders', cx - 40 + r * 16, cz + 48, 1); add(b, 'riders', cx + 40 - r * 16 + 20, cz + 50, -1); }
    g.skip(45); g.renderer.jump(cx, cz); g.renderer.setZoom(140); g.select(w.companies.filter((c: any) => c.owner === 0).map((c: any) => c.id)); },
  // One capital through the later ages, on layers it really buried.
  age: g => { const w = g.world, t = w.towns[0], to = g.wanted ?? 3; w.config.maxAge = 6; w.players[1].controller = 'human';
    const rich = () => Object.assign(w.players[0].goods, { grain: 9000, timber: 9000, clay: 9000, metal: 9000 }), set = (kinds: string[]) => kinds.forEach((kind, i) => { t.plots[i] = { kind, progress: 1, health: 300 }; });
    while (t.age < to) { rich(); t.people = 90; set(['granary', 'barracks', 'kiln']); g.skip(1); g.send({ type: 'turn', townId: t.id, bury: [0, 1, 2] }); g.skip(410); }
    rich(); t.people = 110; set(['granary', 'market', 'barracks', 'kiln', 'well', 'shrine', 'stable', 'workshop', 'house', ...(to > 3 ? ['factory'] : []), ...(to > 4 ? ['airfield'] : [])]); g.skip(90); g.renderer.setZoom(165); },
  bell: g => { g.wanted = 3; SCENES.age(g); }, engine: g => { g.wanted = 4; SCENES.age(g); }, flight: g => { g.wanted = 5; SCENES.age(g); }, signal: g => { g.wanted = 6; SCENES.age(g); },
  nation: g => { SCENES.bronze(g); const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 });
    g.skip(30); let made = 0; for (let i = 0; i < 60 && made < 2; i++) { const a = i * 0.7, body = { type: 'found-town', fromId: t.id, x: Math.round(t.x + Math.sin(a) * 125), z: Math.round(t.z + Math.cos(a) * 125) }; if (!g.why(body)) { g.send(body); g.skip(1); made++; } }
    for (const o of w.towns) if (o.owner === 0) o.people = Math.max(o.people, 30); g.skip(900); g.select([]); g.renderer.setZoom(330); },
  // The peoples of the water, at the start and later on.
  oru: g => { g.skip(50); g.renderer.setZoom(190); },
  'oru-bronze': g => { const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 60;
    ['granary', 'barracks', 'kiln'].forEach((kind, plot) => g.send({ type: 'build', townId: t.id, plot, kind })); ['house', 'market', 'house'].forEach((kind, i) => g.send({ type: 'build', townId: t.id, plot: 12 + i, kind })); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: [0, 1, 2] }); g.skip(700); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.send({ type: 'build', townId: t.id, plot: 0, kind: 'dock' }); g.send({ type: 'build', townId: t.id, plot: 1, kind: 'dock' }); g.skip(320); g.renderer.setZoom(170); },
  veyle: g => { g.skip(420); g.renderer.setZoom(190); },
  'veyle-turn': g => { const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); t.people = 70;
    const free = t.plots.map((p: any, i: number) => (p ? -1 : i)).filter((i: number) => i >= 0); ['granary', 'barracks', 'market', 'house'].forEach((kind, i) => g.send({ type: 'build', townId: t.id, plot: free[i], kind })); g.skip(350);
    g.send({ type: 'turn', townId: t.id, bury: free.slice(0, 3) }); g.skip(500); Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 }); g.send({ type: 'build', townId: t.id, plot: free[0], kind: 'dock' }); g.skip(560); g.renderer.setZoom(170); },
  // What others buried is for sale, and then an enemy lies before the port.
  'veyle-gifts': g => { SCENES['veyle-turn'](g); g.select([g.world.towns[0].id]); g.menu = 'gifts'; },
  'veyle-shut': g => { SCENES['veyle-turn'](g); const w = g.world, t = w.towns[0], foe = w.towns[1]; foe.age = 1;
    for (let i = 0; i < 600 && !w.carts.some((c: any) => c.roadId === null && c.owner === 0 && c.at < 60); i++) g.skip(1);
    const line = w.carts.find((c: any) => c.roadId === null && c.owner === 0 && c.at < 60).line, x = line[line.length - 2], z = line[line.length - 1], dx = (x - t.x) / Math.hypot(x - t.x, z - t.z), dz = (z - t.z) / Math.hypot(x - t.x, z - t.z);
    for (const side of [-1, 1]) w.companies.push({ id: w.nextId++, owner: 1, kind: 'ships', gear: 1, name: 'x', homeId: foe.id, standing: false, men: 16, maxMen: 16, wound: 0, nerve: 100, bread: 200, breath: 100, rank: 0, kills: 0, x: x + dx * 32 - dz * side * 8, z: z + dz * 32 + dx * side * 8, fx: -dx, fz: -dz, frontage: 2, order: { type: 'hold' }, queue: [], path: [], state: 'ready', engaged: 0, since: 0, scouts: false });
    g.skip(120); g.select([]); g.renderer.jump(x, z); g.renderer.setZoom(190); },
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
mkdirSync('shots', { recursive: true });
const server = await preview({ preview: { port: 4179, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const take = async (name: string): Promise<void> => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  // Without a graphics card one picture can take the slower test machines over half a minute.
  page.setDefaultTimeout(120_000);
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' && !/GPU stall|swiftshader/i.test(m.text())) { console.log(name, m.text().slice(0, 600)); if (m.type() === 'error') bad++; } });
  page.on('pageerror', e => { bad++; console.log(name, 'threw', e.message); });
  // tsx wraps named functions with this helper, which the page does not have.
  // The finest picture, whatever this machine can keep up with.
  await page.addInitScript(`globalThis.__name = f => f; localStorage.setItem('oldground.settings', '{"quality":"high"}')`);
  await page.goto('http://127.0.0.1:4179/', { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).oldground?.session);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(({ code, table, title }) => {
    const o = (window as any).oldground;
    if (!title) { if (/^(oru|veyle)/.test(code)) o.play({ map: 'two-rivers', difficulty: 'easy', rivals: 1, people: /^oru/.test(code) ? 'oru' : 'veyle' }, 3); else o.play(7); document.querySelector('.help')?.remove(); }
    const g = o.session; g.paused = true;
    const SCENES: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(table)) SCENES[k] = new Function('SCENES', `return (${v})`)(SCENES);
    (SCENES[code] as (g: unknown) => void)(g);
    // A few frames so models are built and the camera arrives.
    for (let i = 0; i < 14; i++) g.draw(0.08);
    g.draw(0);
    // Drawing on and on would keep the camera waiting on a slow machine.
    g.stop();
    // Without a graphics card, drawing on would leave no time to take the picture.
    g.stop();
  }, { code: name, title: name === 'title', table: Object.fromEntries(Object.entries(SCENES).map(([k, v]) => [k, v.toString()])) });
  await page.screenshot({ path: `shots/${name}.png`, timeout: 90_000 });
  const s = await page.evaluate(() => (window as any).oldground.session.renderer.stats());
  console.log(`shots/${name}.png`, s);
  await page.close();
};
// Without a graphics card each page keeps a processor or two busy, so not all at once.
const todo = [...names];
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => { for (let n = todo.shift(); n; n = todo.shift()) await take(n); }));
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
