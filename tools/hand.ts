/**
 * Lets somebody who cannot sit at the screen play the built game by hand, one move at
 * a time: npm run hand -- [port] [width] [height] [text size] [folder for pictures].
 * Needs npm run build first. Send moves as text, one or more to a line:
 *   curl -s localhost:4190 -d 'click 640 300; wait 5'
 * The answer says what the clock shows and where the new picture is. The match stands
 * still between moves, and time goes by only in `wait`, in seconds of the match.
 *
 *   click x y, right x y, double x y, drag x y x2 y2, rdrag x y x2 y2, hover x y, wheel n,
 *   key w (names as Playwright has them, Shift+B too), hold Space, release Space, pan w 1.5, wait 10,
 *   until 60 (waits, but stops at the first alarm or question), choose x y 2 (the third entry of a list), type words,
 *   read (adds every word on the screen to the answer, and where each button is), save name (the match as a file),
 *   load /path/to/name.save.json (goes on with such a file), reopen (closes the game and opens it again)
 *
 * Saves and settings stay in <folder>/profile, so a story can be gone on with another day.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
const [port = '4190', width = '1280', height = '720', text = '1', folder = 'shots/hand'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
await preview({ preview: { port: Number(port) + 1000, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launchPersistentContext(resolve(folder, 'profile'), { viewport: { width: Number(width), height: Number(height) }, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = browser.pages()[0] ?? await browser.newPage();
page.setDefaultTimeout(120_000);
const faults: string[] = [];
page.on('pageerror', e => faults.push(e.message)); page.on('console', m => { if (m.type() === 'error') faults.push(m.text().slice(0, 300)); });
// Nothing moves unless told to: the game draws when it is asked, and its clock is ours.
await page.addInitScript(`globalThis.__name = f => f; { let now = 1000; performance.now = () => now; globalThis.passTime = ms => { now += ms; }; globalThis.requestAnimationFrame = () => 0; }
if (!localStorage.getItem('oldground.settings')) localStorage.setItem('oldground.settings', '{"quality":"low","text":${Number(text)}}')`);
const arrive = async (): Promise<void> => { await page.goto(`http://127.0.0.1:${Number(port) + 1000}/`); await page.waitForFunction(() => (window as any).oldground?.session); };
await arrive();

/** Seconds of the match, or of a view that moves when the match stands. Watching, it stops as soon as an alarm or a question comes up. */
const pass = (seconds: number, watch = false): Promise<void> => page.evaluate(([s, watch]) => {
  const o = (window as any).oldground, bells = (): string[] => [...document.querySelectorAll('.news .card.bad span, .full .card h2, .decide:not(.hidden), .lesson b')].map(e => e.textContent ?? '');
  const before = new Set(bells());
  for (let left = Math.round(s * 10); left > 0; left -= 5) {
    const g = o.session, n = Math.min(5, left);
    (window as any).passTime(n * 100);
    // Nothing is drawn while time goes by, so the view has to be brought along for the next click.
    if (g && left <= 5) { g.renderer.gl.setPixelRatio(0.1); for (let i = 0; i < 6; i++) g.draw(0.1); }
    if (!g) { o.chronicles.desk?.draw(0.1); continue; }
    // A card that stops the match stops it here too.
    if (g.input && !g.paused && !g.world.outcome) { g.skip(Math.round(n * g.speed)); for (const p of g.panels) p.update?.(g); g.input.update(0); }
    if (watch && left > 5 && (g.world.outcome || bells().some(b => !before.has(b)))) left = 10;
  }
}, [seconds, watch] as const);
/** What stands on the screen in words, and where to click. */
const read = (): Promise<string> => page.evaluate(() => {
  const out: string[] = [], seen = (e: Element): DOMRect | null => { const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (r.width < 2 || r.height < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null; return r; };
  const words = (e: Element): string => (e as HTMLElement).innerText?.replace(/\s+/g, ' ').trim() || e.getAttribute('aria-label') || (e as HTMLElement).title || '';
  const go = (e: Element): void => {
    const press = e.matches('button, select, input, summary');
    if (press || (e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()))) {
      const r = seen(e); if (!r) return;
      const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2), over = document.elementFromPoint(x, y);
      if (press) out.push(`[${e.matches('select') ? (e as HTMLSelectElement).selectedOptions[0]?.text : words(e)}]${(e as HTMLButtonElement).disabled || e.classList.contains('off') ? ' (grey)' : ''}${over && (e.contains(over) || over.contains(e)) ? '' : ' (covered)'} @${x},${y}`); else out.push(words(e));
      return;
    }
    for (const c of e.children) go(c);
  };
  go(document.body); return out.filter(Boolean).join('\n');
});
const draw = (): Promise<void> => page.evaluate(() => { const o = (window as any).oldground, g = o.session; if (!g) { const { desk } = o.chronicles; for (let i = 0; i < 6; i++) desk?.draw(0.1); return; } const { renderer } = g; renderer.gl.setPixelRatio(0.1); for (let i = 0; i < 6; i++) g.draw(0.1); renderer.resize(innerWidth, innerHeight, 1); /* Signs on the ground are left out of a frame that takes no time. */ g.draw(0.001); });
const told: string[] = [];
const move = async (line: string): Promise<void> => {
  const [what, ...rest] = line.trim().split(/\s+/), [a, b, c, d] = rest.map(Number), { mouse, keyboard } = page;
  const pull = async (button: 'left' | 'right'): Promise<void> => { await mouse.move(a, b); await mouse.down({ button }); await mouse.move((a + c) / 2, (b + d) / 2); await mouse.move(c, d); await mouse.up({ button }); };
  switch (what) {
    case 'click': await mouse.move(a, b); await mouse.click(a, b); break;
    case 'right': await mouse.move(a, b); await mouse.click(a, b, { button: 'right' }); break;
    case 'double': await mouse.move(a, b); await mouse.dblclick(a, b); break;
    case 'drag': await pull('left'); break;
    case 'rdrag': await pull('right'); break;
    case 'hover': await mouse.move(a, b); await page.waitForTimeout(60); await page.evaluate(() => (window as any).passTime(1500)); break;
    case 'wheel': await mouse.wheel(0, a * 100); break;
    case 'key': await keyboard.press(rest[0]); break;
    case 'hold': await keyboard.down(rest[0]); break;
    case 'release': await keyboard.up(rest[0]); break;
    case 'pan': await keyboard.down(rest[0]); await page.evaluate(s => { const g = (window as any).oldground.session; for (let t = 0; t < s; t += 0.1) g.draw(0.1); }, b || 1); await keyboard.up(rest[0]); break;
    case 'wait': await pass(a); break;
    case 'until': await pass(a, true); break;
    case 'choose': await page.evaluate(([x, y, i]) => { const s = document.elementFromPoint(x, y)?.closest('select'); if (!s) throw new Error('No list there'); s.selectedIndex = i; s.dispatchEvent(new Event('change', { bubbles: true })); }, [a, b, c]); break;
    case 'type': await keyboard.type(rest.join(' ')); break;
    case 'read': told.push(await read()); break;
    case 'load': {
      const text = readFileSync(rest[0], 'utf8');
      await page.evaluate(async text => {
        const o = (window as any).oldground, { saves } = await o.shelf, w = JSON.parse(JSON.parse(text).world), id = `hand-file-${Date.now()}`;
        const about = { id, kind: 'hand', match: id, root: id, at: Date.now(), tick: w.tick, age: 0, town: 'A file', rivals: [], view: { x: 100, z: 100, zoom: 150 }, game: '', world: w.version };
        await saves.shelf.change({ about, text }, []); await o.resume(about);
      }, text);
      await page.waitForFunction(() => (window as any).oldground.session?.input); await keyboard.press('h'); break;
    }
    case 'reopen': await page.evaluate(() => (window as any).oldground.closing()); await arrive(); break;
    case 'save': {
      const text = await page.evaluate(async () => { const o = (window as any).oldground; await o.session.save('auto'); const { saves } = await o.shelf, [newest] = await saves.list(); return saves.shelf.read(newest.id) as Promise<string>; });
      const path = resolve(folder, `${rest[0]}.save.json`); writeFileSync(path, text); told.push(`Saved ${path}`); break;
    }
    default: throw new Error(`Nothing is called ${what}`);
  }
};
let shot = readdirSync(folder).filter(f => f.endsWith('.jpg')).length;
const answer = async (body: string): Promise<string> => {
  for (const line of body.split(/[;\n]/)) if (line.trim()) await move(line);
  await page.waitForTimeout(150); await draw();
  const path = resolve(folder, `${String(++shot).padStart(4, '0')}.jpg`);
  await page.screenshot({ path, quality: 80 });
  const clock = await page.evaluate(() => document.querySelector('.clock')?.textContent ?? 'no match');
  return `${clock}\n${path}\n${told.length ? `${told.splice(0).join('\n')}\n` : ''}${faults.length ? `FAULTS ${faults.splice(0).join(' | ')}\n` : ''}`;
};
let turn: Promise<unknown> = Promise.resolve();
createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; }).on('end', () => { turn = turn.then(() => answer(body)).then(a => res.end(a), e => { res.end(`That did not work: ${e.message}\n`); }); });
}).listen(Number(port), '127.0.0.1', () => console.log(`Ready on ${port}`));
