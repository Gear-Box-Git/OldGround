/**
 * Plays the war below ground the way a person would, with the mouse and the alarm key: npm run below. Needs npm run build
 * first. An enemy digs for a gift, the player is told, answers with one key and one click, and then digs under them in turn.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
const server = await preview({ preview: { port: 4187, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors: string[] = [];
page.setDefaultTimeout(60_000);
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => { console.log(ok ? 'ok   ' : 'WRONG', what, ok ? '' : more); if (!ok) bad++; };
mkdirSync('shots', { recursive: true });
await page.addInitScript(`globalThis.__name = f => f; localStorage.setItem('oldground.settings', '{"quality":"low"}')`);
await page.goto('http://127.0.0.1:4187/');
await page.waitForFunction(() => (window as any).oldground?.session);

/** Two towns of the Road Age, hand-made, with nobody thinking for the enemy. */
await page.evaluate(() => {
  const o = (window as any).oldground; o.play(7); const g = o.session, w = g.world, [mine, theirs] = w.towns; g.paused = true;
  w.map.finds = []; w.companies = []; w.players[1].controller = 'human';
  const gifts = ['well', 'barracks', 'kiln', 'granary', 'market', 'shrine'];
  for (const t of w.towns) { t.people = 60; gifts.forEach((kind, plot) => { t.plots[plot] = { kind, progress: 1, health: 300 }; }); Object.assign(w.players[t.owner].goods, { grain: 9000, timber: 9000, clay: 9000, metal: 9000 }); w.players[t.owner].known = [mine.id, theirs.id]; }
  const turn = (bury: number[]): void => { for (const t of w.towns) g.match.turns.submit(t.owner, { type: 'turn', townId: t.id, bury }); g.skip(420); };
  turn([0, 1, 2]); turn([3, 4, 5]);
  for (const t of w.towns) t.plots[0] = { kind: 'workshop', progress: 1, health: 300 };
  o.add = (t: any, kind: string, x: number, z: number) => { const c = { id: w.nextId++, owner: t.owner, kind, gear: 2, name: `${t.name} ${kind}`, homeId: t.id, standing: false, men: 10, maxMen: 10, wound: 0, nerve: 100, bread: 9000, x, z, fx: 0, fz: 1, frontage: 5, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } }; w.companies.push(c); return c; };
  const m = o.add(theirs, 'miners', mine.x + 56, mine.z + 10);
  g.match.turns.submit(1, { type: 'dig', companyIds: [m.id], townId: mine.id, layer: 0, slot: 1, queue: false });
  g.select([]); g.renderer.jump(theirs.x, theirs.z);
});
const world = <T>(f: (g: any) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.oldground.session)`) as Promise<T>;
/** Runs the match on until something is true, a second at a time. */
const until = async (f: (g: any) => boolean, most = 200): Promise<boolean> => { for (let i = 0; i < most; i++) { if (await world(f)) return true; await world(g => { g.skip(10); g.draw(0.05); }); } return false; };
const settle = (): Promise<unknown> => world(g => { for (let i = 0; i < 20; i++) g.draw(0.08); g.draw(0); });

check('the town hears them', await until(g => g.world.tunnels[0]?.spotted === true));
await settle();
check('the alarm says what is at stake and when', /Miners reach the barracks of \w+ in \d+ seconds/.test(await page.locator('.choices').innerText()), await page.locator('.choices').innerText());
await page.keyboard.press('z'); await settle();
check('one key opens the cut on the right town', await world(g => g.cutTown === g.world.towns[0].id));
check('the card counts down', /^Miners reach the barracks in \d+ seconds/.test(await page.locator('.below .head').innerText()), await page.locator('.below .head').innerText());
await page.screenshot({ path: 'shots/below-alarm.png' });
await page.locator('.below').getByRole('button', { name: 'Dig to meet them' }).dblclick();
check('one click calls up miners when there are none', await until(g => g.world.companies.some((c: any) => c.owner === 0 && c.kind === 'miners'), 5));
check('a double click pays for one company', await world(g => g.world.companies.filter((c: any) => c.owner === 0 && c.kind === 'miners').length === 1));
check('they go below by themselves and meet them', await until(g => g.world.tunnels.some((t: any) => t.counter), 60));
await world(g => { g.skip(60); }); await settle(); await page.screenshot({ path: 'shots/below-counter.png' });
check('the enemy tunnel falls in', await until(g => g.world.tunnels.length === 0, 120));
check('the gift is saved', await world(g => !g.world.towns[0].layers[0].buried[1].broken));
await settle();
check('the card goes away', await page.locator('.below .turnfoot').isHidden());

// Now the other way round.
await world(g => { const w = g.world, t = w.towns[1]; g.cutTown = null; const m = w.companies.find((c: any) => c.owner === 0 && c.kind === 'miners'); Object.assign(m, { x: t.x + 58, z: t.z + 8, order: { type: 'hold' }, state: 'ready', path: [], nerve: 100, men: 10 }); w.companies = [m]; g.skip(5); g.select([m.id]); g.renderer.jump(t.x, t.z); });
await settle();
await page.getByRole('button', { name: 'Dig', exact: true }).click(); await settle();
check('"Dig" opens the cut under the enemy town', await world(g => g.cutTown === g.world.towns[1].id));
await page.screenshot({ path: 'shots/below-choose.png' });
await page.locator('.below .tag.pick', { hasText: 'Market' }).click();
await world(g => { g.skip(3); }); await settle();
check('a click on a room sends them there', await world(g => { const o = g.world.companies[0].order; return o.type === 'dig' && o.layer === 1 && g.world.towns[1].layers[1].buried[o.slot].kind === 'market'; }), await world(g => g.world.companies[0].order));
check('they dig', await until(g => g.world.tunnels.length === 1, 60)); await settle();
check('the card says when they are in', /Your miners reach the market in \d+ seconds/.test(await page.locator('.below .head').innerText()), await page.locator('.below .head').innerText());
await world(g => { g.skip(500); }); await settle(); await page.screenshot({ path: 'shots/below-digging.png' });
check('the gift is broken', await until(g => g.world.towns[1].layers[1].buried.some((b: any) => b.kind === 'market' && b.broken)));
await settle(); await page.screenshot({ path: 'shots/below-broken.png' });
check('nothing went wrong', errors.length === 0, errors);
await browser.close(); await server.close();
console.log(bad ? `${bad} things to fix` : 'The war below ground works');
process.exit(bad ? 1 : 0);
