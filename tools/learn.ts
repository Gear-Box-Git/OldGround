/**
 * Plays the lessons of the first match in the real game, clicking only what they
 * point at, the way a newcomer would: npm run learn. Needs npm run build first.
 * It stops where the battle begins; tests/guide.test.ts plays that part.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
const server = await preview({ preview: { port: 4185, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
const errors: string[] = [];
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
await page.addInitScript('globalThis.__name = f => f');
await page.addInitScript(`localStorage.setItem('oldground.settings', '{"quality":"low"}')`);
await page.goto('http://127.0.0.1:4185/');
await page.waitForFunction(() => (window as any).oldground?.session);
await page.getByRole('button', { name: 'Your first match', exact: true }).click();
mkdirSync('shots/learn', { recursive: true });

/** Lets time pass, and draws until the camera stands still. */
const pass = (ticks: number): Promise<void> => page.evaluate(n => { const s = (window as any).oldground.session; s.paused = true; s.running = false; s.skip(n); for (let i = 0; i < 3; i++) s.draw(0.3); s.draw(0); }, ticks);
const lesson = (): Promise<string> => page.evaluate(() => document.querySelector('.guide:not(.hidden) h3')?.textContent ?? '');
/** Middle of what the lesson points at, unless something covers it. */
const target = (): Promise<{ x: number; y: number; what: string; hit: boolean } | null> => page.evaluate(() => {
  const s = (window as any).oldground.session, p = s.placing;
  if (p?.build) { const t = s.world.towns.find((t: any) => t.id === p.townId), i = [9, 8, 7, 10, 11, 6, 0, 1, 2, 3, 4, 5].find(i => !t.plots[i])!, a = ((i + 0.5) / 12) * Math.PI * 2, at = s.renderer.project(t.x + Math.sin(a) * 18, 9, t.z + Math.cos(a) * 18); return { x: at.x * innerWidth, y: at.y * innerHeight, what: `plot ${i}`, hit: true }; }
  const here = document.querySelector('.tag.here'), e = here ?? document.querySelector('.point'); if (!e) return null;
  const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = here ? r.bottom + (/good place/.test(here.textContent!) ? 16 : here.classList.contains('high') ? 64 : 30) : r.top + r.height / 2, top = document.elementFromPoint(x, y);
  return { x, y, what: e.textContent!.slice(0, 40), hit: here ? top?.id === 'land' : e.contains(top) };
});
let last = '', stuck = 0, bad = 0;
const began = Date.now();
for (let turn = 0; turn < 400; turn++) {
  // Only a net for a dead page: a lesson nobody can finish is found by the count of turns below. Slow machines on GitHub need 100 to 180 s.
  if (Date.now() - began > 400_000) { console.log('OUT OF TIME at', last); await page.screenshot({ path: 'shots/learn/stuck.jpg' }); bad++; break; }
  // Nothing to do but wait, so wait longer.
  const waiting = await page.evaluate(() => !!document.querySelector('.guide .wait:not(.hidden), .point.off'));
  await pass(waiting ? 150 : 30);
  const now = await lesson();
  if (now !== last) { console.log(`${((Date.now() - began) / 1000).toFixed(0)} s:`, await page.evaluate(() => document.querySelector('.clock')!.textContent), now); await page.screenshot({ path: `shots/learn/${String(turn).padStart(3, '0')}-${now.replace(/\W+/g, '-').toLowerCase()}.jpg`, quality: 80 }); last = now; stuck = 0; }
  else if (++stuck > 40) { console.log('STUCK at', now); await page.screenshot({ path: 'shots/learn/stuck.jpg' }); bad++; break; }
  if (now === 'Raise an army' || now === 'Take the rival capital') break;
  if (now === 'Look around') { await page.mouse.move(640, 300); await page.mouse.wheel(0, 300); continue; }
  if (now === 'March out') {
    const t = await target(); if (t) { await page.mouse.click(t.x, t.y); continue; }
    const out = stuck % 25 === 1 && await page.evaluate(() => { const s = (window as any).oldground.session, c = s.world.companies.find((c: any) => c.owner === 0 && !c.scouts); for (let a = 0; a < 40; a++) { const x = c.x + Math.cos(a) * (60 + a * 4), z = c.z + Math.sin(a) * (60 + a * 4), i = Math.floor(z / 4) * s.world.map.size + Math.floor(x / 4); if (x > 20 && z > 20 && x < 490 && z < 490 && s.world.land[i] === 0 && s.world.map.ground[i] < 3) {
      // A little further, so that the whole company stands outside.
      const far = 60 + a * 4 + 14, to = { x: c.x + Math.cos(a) * far, z: c.z + Math.sin(a) * far }, j = Math.floor(to.z / 4) * s.world.map.size + Math.floor(to.x / 4);
      if (s.world.land[j] !== 0 || s.world.map.ground[j] >= 3) continue;
      s.renderer.jump(to.x, to.z); s.draw(0.1); const p = s.renderer.project(to.x, 2, to.z); return { x: p.x * innerWidth, y: p.y * innerHeight };
    } } return null; });
    if (out) await page.mouse.click(out.x, out.y, { button: 'right' });
    continue;
  }
  if (await page.evaluate(() => /out of view/.test(document.querySelector('.guide .wait:not(.hidden)')?.textContent ?? ''))) { await page.keyboard.press('h'); continue; }
  const t = await target();
  if (!t) {
    // Only the search for a site is left to the player.
    if (await page.evaluate(() => (window as any).oldground.session.placing === 'town')) for (const [x, y] of [[640, 130], [420, 200], [860, 200], [300, 330], [980, 330], [400, 450], [880, 450], [640, 480]]) { await page.mouse.move(x, y); await pass(1); if (await page.evaluate(() => !(window as any).oldground.session.siteProblem)) { await page.mouse.click(x, y); break; } }
    continue;
  }
  if (!t.hit) { await page.screenshot({ path: 'shots/learn/covered.jpg' }); console.log('COVERED', now, t.what); bad++; }
  if (/kiln|granary|well|house|barracks|workshop/i.test(now) && await page.evaluate(() => document.querySelector('.point.off') !== null)) continue;
  await page.mouse.click(t.x, t.y, { button: /^Right-click/.test(t.what) ? 'right' : 'left' });
}
if (errors.length) { bad++; console.log(errors); }
await browser.close(); await server.close();
console.log(bad ? 'The lessons need work' : 'The lessons can be followed');
process.exit(bad ? 1 : 0);
