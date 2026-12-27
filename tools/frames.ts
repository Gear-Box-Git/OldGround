/**
 * Times the picture in a big battle, part by part: npm run frames -- [companies on each side] [--age 0..6] [--gpu]. Needs npm run build first.
 * With --gpu it opens a window and uses the graphics card, without waiting for the screen, and says how many frames a second it managed.
 */
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
const gpu = process.argv.includes('--gpu'), args = process.argv.slice(2), ageAt = args.indexOf('--age'), age = ageAt < 0 ? 0 : Number(args[ageAt + 1]), each = Number(args.find((a, i) => !a.startsWith('--') && (ageAt < 0 || i !== ageAt + 1)) ?? 40);
const server = await preview({ preview: { port: 4180 + age, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch(gpu ? { headless: false, args: ['--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] } : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => { console.log('threw', e.message); process.exitCode = 1; });
await page.addInitScript('globalThis.__name = f => f');
await page.goto(`http://127.0.0.1:${4180 + age}/`);
await page.waitForFunction(() => (window as any).oldground?.session);
const report = await page.evaluate(({ each, age }) => {
  const o = (window as any).oldground;
  o.play(7); document.querySelector('.help')?.remove();
  const g = o.session, w = g.world, [a, b] = w.towns; g.paused = true;
  for (const p of w.players) p.goods.grain = 1e5;
  const cx = a.x + (w.map.size * 2 > a.x ? 75 : -75), cz = a.z + 5, kinds = age > 2 ? ['spears', 'archers', 'riders', 'spears', 'siege', age > 4 ? 'planes' : 'archers'] : ['spears', 'archers', 'riders'], many: Record<string, number> = { riders: 12, siege: 12, planes: 6 }, wide: Record<string, number> = { riders: 4, siege: 3, planes: 3 };
  for (const [t, dir] of [[a, 1], [b, -1]] as [any, number][]) for (let i = 0; i < each; i++) {
    const kind = kinds[i % kinds.length], n = many[kind] ?? 20, x = cx - dir * (20 + (i % 3) * 13), z = cz + (Math.floor(i / 3) - each / 6) * 12;
    w.companies.push({ id: w.nextId++, owner: t.owner, kind, gear: age, name: 'x', homeId: t.id, standing: false, men: n, maxMen: n, wound: 0, nerve: 100, bread: 180, x, z, fx: dir, fz: 0, frontage: wide[kind] ?? 7, order: { type: 'move', x: x + dir * 40, z, fx: dir, fz: 0 }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } });
  }
  g.skip(30); g.renderer.jump(cx, cz); g.renderer.setZoom(170);
  for (let i = 0; i < 20; i++) g.draw(0.016);
  const r = g.renderer, spent: Record<string, number> = {}, time = (name: string, on: any, key: string): void => {
    const f = on[key].bind(on); on[key] = (...x: unknown[]) => { const t = performance.now(), out = f(...x); spent[name] = (spent[name] ?? 0) + performance.now() - t; return out; };
  };
  for (const [i, l] of r.layers.entries()) time(`layer ${i}`, l, 'update');
  for (const [i, p] of g.panels.entries()) { if (p.update) time(`panel ${i} update`, p, 'update'); if (p.frame) time(`panel ${i} frame`, p, 'frame'); }
  time('gl', r.gl, 'render'); time('input', g.input, 'update');
  // Everybody shoots at the same time as the clock runs, which is the most that there is to draw.
  const fire = (): void => { const v = { ...g.view?.(), world: w, me: 0, dt: 0, time: r.clock, blend: 1, selected: new Set(), hovered: null, marks: [], cutTown: null, burying: null, camera: r.camera, focus: r.focus, zoom: r.zoom }; r.events(w.companies.map((c: any, i: number) => ({ type: 'volley', companyId: c.id, targetId: w.companies[(i + each) % w.companies.length].id })).filter((_: unknown, i: number) => age > 2 || kinds[i % 3] === 'archers'), v); };
  fire(); for (let i = 0; i < 30; i++) g.draw(0.016);
  const frames = 60, began = performance.now();
  for (let i = 0; i < frames; i++) { if (i === 24) fire(); if (i % 6 === 0) { const t = performance.now(); g.skip(1); spent.tick = (spent.tick ?? 0) + performance.now() - t; } g.draw(0.0167); }
  const all = (performance.now() - began) / frames, parts: [string, number, number, number][] = [];
  for (const [i, l] of r.layers.entries()) l.root.traverse((m: any) => {
    if (!m.isMesh || !m.visible || !m.geometry.attributes.position) return;
    const n = (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
    parts.push([`layer ${i}`, n, m.isInstancedMesh ? m.count : 1, m.castShadow ? 1 : 0]);
  });
  return { all, spent: Object.fromEntries(Object.entries(spent).map(([k, v]) => [k, +(v / frames).toFixed(3)])), stats: r.stats(), companies: w.companies.length, parts: parts.filter(p => p[1] * p[2] > 5000) };
}, { each, age });
if (gpu) {
  const live = await page.evaluate(async () => {
    const g = (window as any).oldground.session, gl = g.renderer.gl.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), out: Record<string, unknown> = { card: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
    g.paused = false;
    for (const quality of ['high', 'medium', 'low']) for (const zoom of [170, 500]) {
      g.renderer.setQuality(quality); g.renderer.setZoom(zoom);
      const times: number[] = [];
      await new Promise<void>(done => { let last = performance.now(); const began = last; const f = (now: number): void => { times.push(now - last); last = now; if (now - began < 5000) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
      const t = times.slice(20).sort((a, b) => a - b), mean = t.reduce((n, x) => n + x, 0) / t.length;
      out[`${quality}, zoom ${zoom}`] = `${Math.round(1000 / mean)} a second, slowest in 100: ${t[Math.floor(t.length * 0.99)].toFixed(1)} ms`;
    }
    return out;
  });
  console.log(live);
}
console.log(JSON.stringify(report, null, 1).replace(/\n\s+(?=[\d\]])/g, ' '));
await browser.close(); await server.close();
