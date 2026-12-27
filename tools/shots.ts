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
  // An old mound with a company on it, a second one settled, lookouts and every rare good beside each other.
  ruins: g => { const w = g.world, t = w.towns[0], r = [...w.ruins].sort((a: any, b: any) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[g.wanted ?? 0]; w.players[1].controller = 'human'; t.people = 40; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 300 });
    ['barracks', 'house', 'house'].forEach((kind, i) => { t.plots[i] = { kind, progress: 1, health: 300 }; }); g.send({ type: 'muster', townId: t.id, kind: 'spears', standing: false }); g.skip(3); const s = w.companies[0]; Object.assign(s, { x: r.x + 4, z: r.z + 6, state: 'ready', timer: 0, path: [] }); s.order = { type: 'hold' }; g.skip(12); g.select([s.id]); g.renderer.jump(r.x, r.z); g.renderer.setZoom(150); },
  settled: g => { g.wanted = 1; SCENES.ruins(g); const w = g.world, r = [...w.ruins].sort((a: any, b: any) => Math.hypot(a.x - w.towns[0].x, a.z - w.towns[0].z) - Math.hypot(b.x - w.towns[0].x, b.z - w.towns[0].z))[1]; g.send({ type: 'settle-ruin', fromId: w.towns[0].id, ruinId: r.id }); g.skip(3); w.towns.at(-1).people = 26; g.skip(60); g.select([]); g.renderer.jump(r.x, r.z); g.renderer.setZoom(190); },
  rares: g => { const w = g.world, t = w.towns[0], d = w.map.deposits, side = w.map.size * 2 > t.x ? 1 : -1; w.players[1].controller = 'human';
    ['salt', 'amber', 'horses', 'dye', 'oil'].forEach((good, i) => d.push({ id: 9000 + i, good, x: t.x + side * (44 + (i % 3) * 24), z: t.z - 14 + Math.floor(i / 3) * 26 }));
    t.worksites.push({ id: 9100, good: 'salt', x: t.x + side * 44, z: t.z - 14, workers: 0, maxWorkers: 4 }); t.people = 30; g.skip(30); g.renderer.jump(t.x + side * 66, t.z); g.renderer.setZoom(115); },
  lookouts: g => { const w = g.world, t = w.towns[0]; w.players[1].controller = 'human'; Object.assign(w.players[0].goods, { timber: 900 }); g.skip(2);
    const spots: any[] = []; for (let i = 0; i < 90 && spots.length < 2; i++) { const a = i * 0.7, body = { type: 'build-lookout', x: Math.round(t.x + Math.sin(a) * 62), z: Math.round(t.z + Math.cos(a) * 62) }; if (!g.why(body)) { g.send(body); g.skip(spots.length ? 80 : 160); spots.push(body); } }
    w.lookouts[0].health = 80; g.renderer.jump((spots[0].x + spots[1].x + t.x) / 3, (spots[0].z + spots[1].z + t.z) / 3); g.renderer.setZoom(150); },
  // Scholars in three rooms at once, and the choice their work leads to.
  study: g => { SCENES.cut(g); const w = g.world, t = w.towns[0]; t.people = 90; for (const [layer, slot] of [[0, 1], [1, 0], [1, 2]]) g.send({ type: 'study', townId: t.id, layer, slot }); g.skip(880); w.players[0].pendingIdeas = [{ townId: t.id, options: ['drill', 'muster'] }]; g.select([t.id]); g.cutTown = t.id; g.skip(1); },
  // A landmark most of the way up, a finished one, and a rival's.
  landmarks: g => { SCENES.cut(g); g.cutTown = null; const w = g.world, t = w.towns[0]; t.people = 90; g.skip(1);
    const spots: { x: number; z: number }[] = []; for (let i = 0; i < 400 && spots.length < 3; i++) { const a = 0.2 + i * 2.4, r = 58 + (i % 14) * 5, at = { x: Math.round(t.x + Math.sin(a) * r), z: Math.round(t.z + Math.cos(a) * r) }; Object.assign(w.players[0].goods, { grain: 5000, timber: 5000, clay: 5000, metal: 5000 });
      if (!g.why({ type: 'build-landmark', townId: t.id, kind: ['stair-of-days', 'open-stage', 'mile-stones'][spots.length], ...at })) { g.send({ type: 'build-landmark', townId: t.id, kind: ['stair-of-days', 'open-stage', 'mile-stones'][spots.length], ...at }); g.skip(1); if (spots.length < 2) w.landmarks.at(-1).progress = 1; spots.push(at); } }
    const last = w.landmarks.at(-1); last.kind = 'hall-of-tides'; last.progress = 0.84; g.select([]); g.renderer.jump((last.x * 2 + t.x) / 3, (last.z * 2 + t.z) / 3 + 6); g.renderer.setZoom(170); },
  // Where a landmark can go, and one that enemies burn.
  placing: g => { SCENES.cut(g); g.cutTown = null; const w = g.world, t = w.towns[0]; Object.assign(w.players[0].goods, { grain: 5000, timber: 5000, clay: 5000, metal: 5000 }); g.skip(1); g.select([t.id]); g.menu = 'landmark'; g.draw(0); document.querySelector<HTMLElement>('[data-act=landmark-open-stage]')!.click(); g.renderer.setZoom(400); },
  burning: g => { SCENES.landmarks(g); const w = g.world, l = w.landmarks.at(-1); l.progress = 0.6; l.health *= 0.55;
    for (const dx of [-7, 7]) w.companies.push({ id: w.nextId++, owner: 1, kind: 'spears', gear: 1, name: 'Raiders', homeId: w.towns[1].id, standing: false, men: 20, maxMen: 20, wound: 0, nerve: 100, bread: 170, x: l.x + dx, z: l.z + 18, fx: 0, fz: -1, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } });
    g.skip(3); g.renderer.setZoom(130); },
};
/** Scenes that are played on another map than Two Rivers. */
const ON: Record<string, string> = { ruins: 'seven-ruins', settled: 'seven-ruins' };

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
  await page.evaluate(({ code, table, title, map }) => {
    const o = (window as any).oldground;
    if (!title) { o.play(7, map); document.querySelector('.help')?.remove(); }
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
  }, { code: name, title: name === 'title', map: ON[name], table: Object.fromEntries(Object.entries(SCENES).map(([k, v]) => [k, v.toString()])) });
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
