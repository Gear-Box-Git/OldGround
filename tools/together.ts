/**
 * Two copies of the desktop game host, find, join and play one match through the real screens.
 * npm run build && npm run together. Pictures go to shots/together-*.png. Without a display, put `xvfb-run -a` in front.
 */
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page } from 'playwright';

/* eslint-disable @typescript-eslint/no-explicit-any */
mkdirSync('shots', { recursive: true });
/**
 * `npm run together -- --small`: for machines without a graphics card. `--blind` leaves the land undrawn as well, for
 * those where even that starves the mouse: everything else in the window is as always.
 */
const BLIND = process.argv.includes('--blind'), SMALL = BLIND || process.argv.includes('--small'), patience = SMALL ? 150_000 : 60_000;
const errors: string[] = [], began = Date.now(), pages: Page[] = [];
/** A test that hangs has to say where, before whoever runs it gives up. */
setTimeout(() => {
  console.error(`Still not done after ${since()}. The last thing that went well is above.`, errors);
  void Promise.race([Promise.allSettled(pages.map((p, i) => shot(p, `stuck-${i}`))), new Promise(r => setTimeout(r, 20_000))]).then(() => process.exit(1));
}, 10 * 60_000).unref();
// Said at once: on Windows the way out, where the programs are ended, can take for ever.
process.on('uncaughtExceptionMonitor', e => console.error(`Failed after ${since()}:`, e));
const since = (): string => `${Math.round((Date.now() - began) / 1000)} s`;
async function copy(): Promise<{ app: ElectronApplication; page: Page }> {
  // Each copy keeps its own settings, as on its own machine.
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'oldground-'))}`] });
  console.log('     a program runs', since());
  const page = await app.firstWindow(); pages.push(page);
  console.log('     a window is open', since());
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(patience);
  if (SMALL) {
    // The picture must not take the whole machine from the match: a small window, the lightest picture, and four of them a second.
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setContentSize(1024, 640); });
    await page.addInitScript(blind => {
      if (blind) for (const draw of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'] as const) WebGL2RenderingContext.prototype[draw] = () => {};
      localStorage.setItem('oldground.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('oldground.settings') ?? '{}'), quality: 'low' }));
      window.requestAnimationFrame = draw => window.setTimeout(() => draw(performance.now()), 250);
      window.cancelAnimationFrame = id => clearTimeout(id);
    }, BLIND);
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => (window as any).oldground?.session && document.querySelector('.menu'), undefined, { polling: 500 });
    console.log('     it draws lightly', since());
  }
  await page.getByRole('button', { name: 'Play together' }).click();
  return { app, page };
}
const shot = (p: Page, name: string): Promise<unknown> => p.screenshot({ path: `shots/together-${name}.png` });
const tick = (p: Page): Promise<number> => p.evaluate(() => (window as any).oldground.session.world.tick);
const check = (ok: boolean, what: string): void => { console.log(ok ? 'ok  ' : 'BAD ', what, `(${since()})`); if (!ok) errors.push(what); };

const [one, two] = await Promise.all([copy(), copy()]), ada = one.page, bo = two.page;
await ada.getByLabel('Your name').fill('Ada');
await ada.getByRole('button', { name: 'Host', exact: true }).click();
await ada.getByRole('heading', { name: 'Your match' }).waitFor();
await bo.getByLabel('Your name').fill('Bo');
await bo.getByText('Ada’s match').waitFor();
await shot(bo, 'find');
const address = bo.getByLabel('Address, like 192.168.1.20');
await address.fill('127.0.0.1:1'); await address.press('Enter');
await bo.getByText('Nobody answers at that address').waitFor();
check(await address.inputValue() === '127.0.0.1:1', 'a wrong address stays to be corrected');
await address.fill('127.0.0.1'); await address.press('Enter'); await address.press('Enter', { timeout: 2000 }).catch(() => {}); // It may have joined already.
await bo.getByRole('heading', { name: 'Ada’s match' }).waitFor();
await ada.getByLabel('Seat 3').selectOption({ label: 'Computer' });
await bo.getByLabel('People of seat 2').selectOption({ index: 3 });
await bo.getByLabel('Say something to the others').fill('Hello, ready when you are');
await bo.getByLabel('Say something to the others').press('Enter');
await ada.getByText('Hello, ready when you are').waitFor();
await bo.getByRole('button', { name: 'Ready', exact: true }).click();
await ada.getByText('Everyone is ready.').waitFor();
check(await ada.locator('.together .yes').count() === 1, 'pressing Enter twice joins once');
await one.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setContentSize(1024, 640); });
await ada.waitForFunction(() => innerHeight <= 640);
await shot(ada, 'lobby-small');
const start = await ada.getByRole('button', { name: 'Start', exact: true }).boundingBox();
check(!!start && start.y + start.height <= 640, 'Start is in sight in the smallest window');
if (!SMALL) await one.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1600, 900));
await ada.getByRole('button', { name: 'Friends over the internet' }).click();
await ada.getByRole('button', { name: /^(Try|Check) again$/ }).waitFor(); await shot(ada, 'internet');
await one.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 640)); await ada.waitForFunction(() => innerHeight <= 640); await shot(ada, 'internet-small');
const low = await ada.getByRole('button', { name: 'Start', exact: true }).boundingBox();
check(!!low && low.y + low.height <= 640, 'Start is in sight with the advice open, in the smallest window');
if (!SMALL) { await one.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1600, 900)); await ada.waitForFunction(() => innerHeight >= 880); }
await shot(ada, 'lobby-host'); await shot(bo, 'lobby-guest');
await ada.getByRole('button', { name: 'Start', exact: true }).click();
for (const p of [ada, bo]) await p.waitForFunction(() => !document.querySelector('.menu') && (window as any).oldground.session.world.tick > 40);
check(await bo.evaluate(() => (window as any).oldground.session.me) === 1, 'the guest plays the second nation');
await ada.keyboard.press('Enter'); await ada.getByLabel('Say to everyone').fill('Good luck'); await ada.keyboard.press('Enter');
await bo.getByText('Good luck').waitFor();
await bo.evaluate(() => { const g = (window as any).oldground.session; g.send({ type: 'set-priority', townId: g.world.towns.find((t: any) => t.owner === g.me).id, priority: 'war' }); });
await ada.waitForFunction(() => (window as any).oldground.session.world.towns[1].priority === 'war');
await shot(ada, 'play-host'); await shot(bo, 'play-guest');
const before = await tick(ada);
await new Promise(r => setTimeout(r, 5000));
const [a, b] = await Promise.all([tick(ada), tick(bo)]);
check(a - before > 30, `the host runs on: ${a - before} ticks in 5 seconds`);
check(Math.abs(a - b) < 12, `the guest keeps up: ${a} and ${b}`);
await bo.keyboard.press('Escape'); await bo.getByRole('button', { name: 'Pause for everyone' }).click();
await ada.getByText('Paused by Bo').waitFor();
await shot(ada, 'paused');
await ada.waitForTimeout(500);
const same = await Promise.all([ada, bo].map(p => p.evaluate(() => (window as any).oldground.hash())));
check(same[0] === same[1], `both worlds are equal: ${same.join(' and ')}`);
await bo.keyboard.press('Escape'); await bo.getByRole('button', { name: 'Resume for everyone' }).click();
await ada.getByText('Paused by Bo').waitFor({ state: 'hidden' });
// Leaving to the title, and coming back to the same seat.
await bo.keyboard.press('Escape'); await bo.getByRole('button', { name: 'Leave the match' }).click();
await ada.waitForFunction(() => (window as any).oldground.session.world.players[1].controller === 'computer');
await bo.getByRole('button', { name: 'Play together' }).click(); await bo.getByRole('button', { name: 'Go back to your match' }).click();
await ada.waitForFunction(() => (window as any).oldground.session.world.players[1].controller === 'human');
check(await bo.evaluate(() => (window as any).oldground.session.me) === 1, 'the guest came back to the same seat');
// The host is out, but the match needs them: they may watch, and the way out says what it does.
await ada.evaluate(() => { const g = (window as any).oldground.session; g.send({ type: 'resign' }); });
await ada.getByRole('button', { name: 'End the match for everyone' }).waitFor();
await shot(ada, 'out');
await ada.getByRole('button', { name: 'Watch the others' }).click();
const watched = await tick(ada);
await bo.waitForFunction(n => (window as any).oldground.session.world.tick > n + 20, watched);
await ada.keyboard.press('Escape'); await ada.getByText('The match goes on').waitFor(); await shot(ada, 'menu'); await ada.keyboard.press('Escape');
check(true, 'a host who is out can watch, and the match goes on');
// The host goes home. The match is kept, and opens in the lobby with everyone's seat waiting.
await ada.keyboard.press('Escape'); await ada.getByRole('button', { name: 'Save', exact: true }).click(); await ada.getByRole('button', { name: 'Saved' }).waitFor();
await ada.getByRole('button', { name: 'End the match for everyone' }).click();
await bo.getByText('You are on your own now').waitFor(); await bo.getByRole('button', { name: 'Title' }).click();
await ada.getByRole('button', { name: 'Open a save' }).click(); await ada.getByText('Played together with Bo').first().waitFor(); await shot(ada, 'saves');
await ada.locator('.save .choice').first().click();
await ada.getByRole('heading', { name: 'Your saved match' }).waitFor();
await ada.getByText(/^Waiting for Bo\. /).waitFor(); await shot(ada, 'saved-waiting');
await bo.getByRole('button', { name: 'Play together' }).click(); await bo.getByLabel('Your name').fill('bo');
await address.fill('127.0.0.1'); await address.press('Enter');
await bo.getByRole('button', { name: 'Ready', exact: true }).click(); await ada.getByText('Everyone is ready.').waitFor();
await shot(ada, 'saved-host'); await shot(bo, 'saved-guest');
await ada.getByRole('button', { name: 'Start', exact: true }).click();
await bo.waitForFunction(n => (window as any).oldground.session.world.tick > n + 20, watched);
check(await bo.evaluate(() => { const g = (window as any).oldground.session; return g.me === 1 && g.world.players[1].controller === 'human'; }), 'a saved match goes on with the same people');
await one.app.close();
await bo.getByText('You are on your own now').waitFor();
await shot(bo, 'gone');
await bo.getByRole('button', { name: 'Play on alone' }).click();
const alone = await tick(bo);
await bo.waitForFunction(n => (window as any).oldground.session.world.tick > n + 20, alone);
check(true, 'the guest plays on alone');
await two.app.close();
if (errors.length) console.error(errors);
// On Windows a program that has gone can leave something open here.
process.exit(errors.length ? 1 : 0);
