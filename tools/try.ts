/** Plays the built game in a browser the way a person would lose and find a match: npm run try. Needs npm run build first. */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
const server = await preview({ preview: { port: 4181, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
// The test machines draw without a graphics card, up to a second a frame. This checks what happens, not how fast.
context.setDefaultTimeout(120_000);
await context.addInitScript('globalThis.__name = f => f');
mkdirSync('shots', { recursive: true });
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => { console.log(ok ? 'ok   ' : 'WRONG', what, ok ? '' : more); if (!ok) bad++; };
const errors: string[] = [];
const open = async (): Promise<Page> => {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:4181/');
  await page.waitForFunction(() => (window as any).oldground?.session);
  return page;
};
const click = (page: Page, name: string): Promise<void> => page.getByRole('button', { name, exact: true }).click();
const tick = (page: Page): Promise<number> => page.evaluate(() => (window as any).oldground.session.world.tick);

let page = await open();
check('a new player is not offered saves', await page.getByRole('button', { name: 'Go on' }).count() === 0);
await click(page, 'New match'); await click(page, 'Start');
await page.evaluate(() => { const o = (window as any).oldground; o.session.skip(1000); });
await page.waitForFunction(async () => (await (await (window as any).oldground.shelf).saves.list()).length > 0);
await page.close(); // No warning, no goodbye.

page = await open();
await page.screenshot({ path: 'shots/title-with-save.png' });
await click(page, 'Go on');
await page.getByText('Paused').waitFor();
let t = await tick(page);
check('a match closed without warning goes on from its last save', t >= 900 && t <= 1100, t);

await click(page, 'Save'); await page.getByRole('button', { name: 'Saved', exact: true }).waitFor();
await click(page, 'Open a save');
await page.locator('.saves').waitFor();
await page.screenshot({ path: 'shots/saves.png' });
check('the list shows both kinds', await page.getByText('Saved by you').count() === 1 && await page.getByText('Kept by itself').count() >= 1);
await page.locator('.how').getByRole('button', { name: 'Close' }).click();
await click(page, 'Settings'); await page.screenshot({ path: 'shots/settings.png' });
await page.getByRole('button', { name: /^Fast/ }).click();
check('a setting takes hold at once', await page.evaluate(() => (window as any).oldground.session.renderer.stats().level) === 4);
await page.locator('.how').getByRole('button', { name: 'Close' }).click();
await page.keyboard.press('p');
await page.waitForTimeout(1500);
check('the match runs on after a save is opened', await tick(page) > t, await tick(page));

// The simulation breaks in the middle of a match.
check('nothing went wrong so far', errors.length === 0, errors);
await page.evaluate(() => { (window as any).oldground.session.match.turns.take = () => { throw new Error('broken on purpose'); }; });
await page.getByText('The match has stopped').waitFor();
await page.screenshot({ path: 'shots/stopped.png' });
check('a report was written', await page.evaluate(() => JSON.parse(localStorage.getItem('oldground.reports') ?? '[]')[0]?.includes('While: playing')));
await page.evaluate(() => { window.open = (url => { (window as any).sent = String(url); return null; }) as typeof window.open; });
await page.getByRole('button', { name: 'Send the report' }).click();
check('and can be sent', (await page.evaluate(() => (window as any).sent)).includes('broken%20on%20purpose'));
errors.length = 0;
await page.locator('.save .choice').first().click();
await page.getByText('Paused').waitFor();
t = await tick(page); await page.keyboard.press('p'); await page.waitForTimeout(1500);
check('and the match goes on from the save', await page.evaluate(() => (window as any).oldground.session.world.tick) > t && errors.length === 0, errors);

// Opening another save keeps the running match first.
const now = await tick(page);
await page.evaluate(async () => { const o = (window as any).oldground, list = await (await o.shelf).saves.list(); await o.resume(list.at(-1)); });
check('opening a save keeps the match that was running', await page.evaluate(async at => (await (await (window as any).oldground.shelf).saves.list()).some((a: any) => a.tick >= at), now));
// A full disk.
await page.evaluate(async () => { (await (window as any).oldground.shelf).saves.shelf.change = () => Promise.reject(new Error('disk full')); });
await click(page, 'Leave the match');
await page.getByText('This match could not be saved').waitFor();
await click(page, 'Stay');
check('leaving never throws a match away in silence', await page.evaluate(() => !(window as any).oldground.session.show && !!document.querySelector('.full')));
// A picture that fails to show an event must not touch the clock.
await page.evaluate(() => { const g = (window as any).oldground.session; g.renderer.events = () => { throw new Error('events broken on purpose'); }; });
await page.keyboard.press('p');
const from = await tick(page); await page.waitForTimeout(2000);
// Ten ticks a second. A slow machine runs fewer, and without the guard it would be one for every frame.
const ran = await tick(page) - from;
check('a drawing error does not speed the game up', ran > 0 && ran <= 26, ran);
// Nothing left to open after a broken match.
await page.evaluate(() => { const g = (window as any).oldground.session; g.match.turns.take = () => { throw new Error('broken again'); }; });
await page.getByText('The match has stopped').waitFor();
await page.evaluate(async () => { (await (window as any).oldground.shelf).saves.shelf.read = () => Promise.resolve(undefined); });
await page.locator('.save .choice').first().click();
await page.getByText('This save will not open').waitFor();
await page.locator('.how').getByRole('button', { name: 'Close' }).click();
check('there is always a way back to the title', await page.locator('.menu').count() === 1);
check('settings outlast the window', await (async () => { await page.reload(); await page.waitForFunction(() => (window as any).oldground?.session); return page.evaluate(() => (window as any).oldground.session.renderer.stats().level); })() === 4);

await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
