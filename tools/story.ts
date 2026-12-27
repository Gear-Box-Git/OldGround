/**
 * Plays the Chronicle's screens the way a player goes through them: npm run story -- [size ...]. Needs npm run build first.
 * It begins a story, plays all seven matches (ending each by hand after a moment), closes the game in the middle of things
 * and looks whether everything is as it was. Then it opens every screen at each window size, checks that nothing sticks out,
 * and takes pictures. --part=1/4 does a share of the sizes, and only the first part plays the story.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { preview } from 'vite';
import { sampleChronicle } from '../src/campaign/sample.ts';
import type { Chronicle } from '../src/campaign/types.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Width, height and text size, as in tools/ui.ts. */
const SIZES: Record<string, [number, number, number]> = { small: [1024, 640, 1], 'small-large': [1024, 640, 1.3], laptop: [1366, 768, 1], usual: [1600, 900, 1], 'usual-large': [1600, 900, 1.3], wide: [2560, 1080, 1], tall: [1280, 1024, 1.15], '4k': [3840, 2160, 1] };
const args = process.argv.slice(2), asked = args.filter(a => !a.startsWith('--')), [part, parts] = (args.find(a => a.startsWith('--part='))?.slice(7) ?? '1/1').split('/').map(Number);
for (const a of asked) if (!(a in SIZES)) throw new Error(`No size is called ${a}`);
const names = asked.length ? asked : Object.keys(SIZES).filter((_, i) => i % parts === part - 1);
mkdirSync('shots/story', { recursive: true });
const PORT = 4187, server = await preview({ preview: { port: PORT, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const wrong = (text: string): void => { bad++; console.log('WRONG', text); }, same = (what: string, a: unknown, b: unknown): void => { if (JSON.stringify(a) !== JSON.stringify(b)) wrong(`${what}: ${JSON.stringify(a)?.slice(0, 200)} is not ${JSON.stringify(b)?.slice(0, 200)}`); };

async function open(name: string, page: Page, text: number, more = {}): Promise<void> {
  page.setDefaultTimeout(120_000);
  page.on('pageerror', e => wrong(`${name} threw ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') wrong(`${name}: ${m.text().slice(0, 300)}`); });
  await page.addInitScript('globalThis.__name = f => f');
  await page.addInitScript(s => { if (!localStorage.getItem('oldground.settings')) localStorage.setItem('oldground.settings', s); }, JSON.stringify({ quality: 'low', text, taught: true, ...more }));
  await arrive(page);
}
/** Opens the game, or opens it again. The picture behind the title stands still, or it would take all the time there is. */
async function arrive(page: Page): Promise<void> {
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => (window as any).oldground?.session);
  await page.evaluate(() => { (window as any).oldground.session.stop(); return document.fonts.ready; });
}
const began = Date.now(), sofar = (what: string): void => console.log(`${Math.round((Date.now() - began) / 1000)} s: ${what}`);
const press = (page: Page, name: string): Promise<void> => page.getByRole('button', { name, exact: true }).last().click();
/** Waits for the map, then draws it by hand until it is at rest. */
async function map(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).oldground.chronicles.desk);
  await page.evaluate(() => { const { desk } = (window as any).oldground.chronicles; desk.stop(); desk.slab.gl.setPixelRatio(0.1); for (let i = 0; i < Math.max(8, desk.slab.world.towns.length + 2); i++) desk.draw(0.2); desk.fit(); desk.draw(0.001); });
}
const stories = (page: Page): Promise<Chronicle[]> => page.evaluate(() => (window as any).oldground.chronicles.list());
const match = (page: Page): Promise<void> => page.waitForFunction(() => { const s = (window as any).oldground.session; if (!s?.input) return false; s.stop(); return true; }).then(() => {});
const shot = (page: Page, name: string): Promise<unknown> => page.screenshot({ path: `shots/story/${name}.jpg`, quality: 85 });

async function play(): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  await open('play', page, 1);
  await press(page, 'The Chronicle'); await page.waitForTimeout(1500); await shot(page, 'play-0-begin');
  await press(page, 'Begin'); await page.waitForSelector('.page-of'); await map(page); await shot(page, 'play-1-opening');
  await press(page, 'See the land'); await shot(page, 'play-2-lesson');
  await press(page, 'Next'); await press(page, 'Next'); await press(page, 'Got it');
  for (let n = 1; n <= 7; n++) {
    same(`where match ${n} says it is`, await page.locator('.where').textContent(), `The ChronicleMatch ${n} of 7`);
    if (n === 2 && await page.locator('.lesson').count()) wrong('the lesson came twice');
    const [before] = await stories(page); sofar(`match ${n}`);
    // Opening the game takes a while without a graphics card, so it is not closed before every match.
    if (n === 2 || n === 6) { await arrive(page); await press(page, 'Go on'); await map(page); same(`the story after closing the game before match ${n}`, (await stories(page))[0], before); await shot(page, `play-${n + 1}-map`); }
    await press(page, 'March'); await match(page);
    same(`the number of match ${n}`, await page.evaluate(() => (window as any).oldground.session.world.config.chronicle), { id: before.id, match: n });
    await page.evaluate(() => (window as any).oldground.session.skip(40));
    if (n === 3) {
      // Closed in the middle of a match. The map offers to go on with it, and so does the title.
      const at = await page.evaluate(async () => { const o = (window as any).oldground; await o.closing(); return o.session.world.tick; });
      await arrive(page); await press(page, 'The Chronicle'); await map(page); await shot(page, 'play-3-waiting');
      await press(page, 'Go on'); await match(page); same('the match gone on with', await page.evaluate(() => (window as any).oldground.session.world.tick), at);
      await press(page, 'Leave the match'); await map(page);
      if (await page.locator('.page-of').count()) wrong('a chapter was shown for a match that is not over');
      await press(page, 'Go on'); await match(page); await press(page, 'Give up this match'); await press(page, 'Give it up');
    } else {
      await page.evaluate(won => { const s = (window as any).oldground.session, w = s.world; w.outcome = { how: 'conquest', team: won ? 0 : 1, tick: w.tick }; s.ended([{ type: 'match-over', team: won ? 0 : 1 }]); }, n % 3 !== 2);
      await press(page, 'Back to the map');
    }
    await page.waitForSelector('.page-of'); await map(page); if (n < 3 || n === 7) await shot(page, `play-${n + 1}-chapter`);
    const [after] = await stories(page);
    same(`chapters after match ${n}`, after.chapters.map(c => c.match), Array.from({ length: n }, (_, i) => i + 1)); same(`how match ${n} went`, after.chapters.at(-1)!.won, n !== 3 && n % 3 !== 2);
    same(`saves left of match ${n}`, await page.evaluate(async () => (await (await (window as any).oldground.shelf).saves.list()).length), 0);
    await press(page, n < 7 ? 'See the land' : 'How it all ended');
  }
  await shot(page, 'play-9-ending');
  await press(page, 'Look at the land'); same('where the end says it is', await page.locator('.where').textContent(), 'The ChronicleAll 7 matches told');
  await arrive(page); if (await page.getByRole('button', { name: 'Go on', exact: true }).count()) wrong('the title wants to go on with a story that is over');
  await press(page, 'The Chronicle'); await page.waitForSelector('.save'); await shot(page, 'play-9-stories');
  await press(page, 'Remove'); await press(page, 'Remove for good'); await page.waitForFunction(() => !document.querySelector('.save')); same('stories left', (await stories(page)).length, 0);
  await page.close(); sofar('played');
}

/** A story at its fullest: long names, eight nations, towns everywhere, and three marches to choose from. */
function full(): Chronicle {
  const c = sampleChronicle(), names = ['Corin', 'Brannoc', 'Yesha', 'Ulric', 'Mirel'], peoples = ['veyle', 'keth', 'tamsi', 'tamsi', 'veyle'] as const, spots = [[164, 400], [169, 630], [400, 400], [640, 164], [640, 400], [855, 164], [870, 640], [380, 640], [640, 640]];
  c.id = 'full';
  names.forEach((name, i) => c.nations.push({ name, people: peoples[i], stance: i === 3 ? 'neutral' : 'rival', ideas: [] }));
  spots.forEach(([x, z], i) => c.towns.push({ id: 20 + i, nation: 3 + (i % 5), capital: i < 5, since: 1 + (i % 4), name: ['Dunmarrow', 'Skarn', 'Ashfold', 'Merrow', 'Averne', 'Calder', 'Korrel', 'Sarrow', 'Ossel'][i], x, z, baseHeight: 8.5, age: (i % 7) as 0, people: 60, folk: peoples[i % 5], layers: Array.from({ length: i % 7 }, (_, a) => ({ age: a as 0, buried: (['well', 'granary', 'barracks'] as const).map((kind, k) => ({ kind, broken: k === 1 && a === 1, studied: false })) })), ...(i % 5 !== 2 && { mound: true }), ...(i === 6 && { taken: { from: 0, match: 4 } }) }));
  for (let i = 0; i < 7; i++) c.veterans.push({ ...c.veterans[0], name: `${['Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'][i]} Orumai Archers`, kind: 'archers', rank: i % 4 });
  c.marches.push({ id: 'far', title: 'The long road to Dunmarrow', text: 'Their capital stands on four older towns, and all of its gifts are whole.', x: 164, z: 400, against: [3, 4] });
  for (const ch of c.chapters) ch.lines.push('You lost the granary under Orumai to the miners of Corin, and dug it up again.', 'The First Orumai Spears held the ford alone.');
  return c;
}
/** Each opens one screen, given the map of the story above. */
const SCENES: [string, (page: Page) => Promise<unknown>][] = [
  ['full', async () => {}],
  ['full-town', page => page.evaluate(() => { const t = [...document.querySelectorAll<HTMLElement>('.chron .tag')].find(t => t.textContent!.startsWith('Korrel'))!; t.click(); })],
  ['full-close', page => page.evaluate(() => { const { desk } = (window as any).oldground.chronicles; for (let i = 0; i < 6; i++) desk.slab.zoomBy(0.8, 0.3, -0.3); for (let i = 0; i < 12; i++) desk.draw(0.1); })],
  ['story', page => press(page, 'Your story so far')],
  ['stories', async page => { await press(page, 'Close'); await press(page, 'Stories'); await page.waitForSelector('.save'); }],
  ['begin', async page => { await press(page, 'Begin a new one'); await page.waitForTimeout(2500); }],
];
async function look(name: string): Promise<void> {
  const [width, height, text] = SIZES[name], page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await open(name, page, text);
  const put = (c: Chronicle): Promise<void> => page.evaluate(async c => { const o = (window as any).oldground, { shelf } = await o.chronicles.shelf; await shelf.put(c); await o.chronicles.show(c); }, c);
  const check = async (scene: string): Promise<void> => {
    await page.evaluate(() => (window as any).oldground.chronicles.desk.draw(0.001));
    for (const w of await page.evaluate(() => {
      const out: string[] = [], card = document.querySelector('.full:last-of-type > .card'), parts = card ? [card] : [...document.querySelectorAll('.chron > .card, .chron > .corner, .chron > .sofar, .chron > .whole:not(.hidden), .chron > .next')], label = (e: Element): string => `${e.className} "${(e.textContent ?? '').slice(0, 24)}"`;
      const boxes = parts.map(e => ({ e, r: e.getBoundingClientRect() }));
      for (const { e, r } of boxes) if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${label(e)} sticks out`);
      for (const { e } of [...boxes, ...[...(card ?? document.querySelector('.chron')!).querySelectorAll('.choice')].map(e => ({ e }))]) if (e.scrollWidth > e.clientWidth + 2) out.push(`${label(e)} is too narrow for its words`);
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => { const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top); if (x > 2 && y > 2) out.push(`${label(a.e)} covers ${label(b.e)}`); }));
      return out;
    })) wrong(`${name} ${scene}: ${w}`);
    await shot(page, `${name}-${scene}`);
  };
  await put(sampleChronicle()); await map(page); await check('lesson');
  await press(page, 'I know this'); await check('map');
  await put(full()); await map(page);
  for (const [scene, set] of SCENES) { await set(page); await check(scene); }
  await page.close(); sofar(`${name} done`);
}
// A few at a time, because each draws on the processor.
const queue: (() => Promise<void>)[] = names.map(n => () => look(n));
if (part === 1 && !asked.length) queue.unshift(play);
await Promise.all([0, 1, 2].map(async () => { for (let job = queue.shift(); job; job = queue.shift()) await job(); }));
await browser.close(); await server.close();
console.log(bad ? `${bad} things to fix` : 'The Chronicle can be played from its first page to its last');
process.exit(bad ? 1 : 0);
