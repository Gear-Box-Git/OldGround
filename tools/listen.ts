/**
 * Plays set scenes through the real sound code, faster than life, and writes
 * what comes out: a .wav to hear and a picture of it to look at. It also prints
 * how loud each scene is. npm run listen -- [scene ...] [--seconds=30]
 * Music alone is `music-`, how many instruments and a mood: music-3-siege.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const HEAR = 48000, long = process.argv.find(a => a.startsWith('--seconds=')), SECONDS = long ? Number(long.split('=')[1]) : 30, asked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const names = asked.length ? asked : ['peace', 'attack', 'war', 'above', 'turning', 'cut', 'guns-3', 'guns-4', 'guns-5', 'guns-6', 'bell', 'music-1-peace', 'music-3-peace', 'music-7-peace', 'music-7-war', 'siege', 'big', 'music-3-watch', 'music-3-siege', 'music-7-siege', 'music-7-turning', 'music-7-victory', 'music-1-defeat', 'music-7-chronicle', 'music-7-title'];
mkdirSync('shots/sound', { recursive: true });
const server = await createServer({ server: { port: 4180, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const waiting = [...names];
// Three pages at a time: each makes its own sounds, and a scene keeps one processor busy.
await Promise.all(names.slice(0, 3).map(async () => {
  const page = await browser.newPage();
  page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
  // tsx wraps named functions with this helper, which the page does not have.
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto('http://127.0.0.1:4180/tools/listen.html');
  for (let name; (name = waiting.shift());) {
    const r = await page.evaluate(async ({ name, SECONDS, HEAR }) => {
      const path = '/tools/listen.page.ts', { render } = await import(/* @vite-ignore */ path) as typeof import('./listen.page.ts');
      return render(name, SECONDS, HEAR);
    }, { name, SECONDS, HEAR });
    writeFileSync(`shots/sound/${name}.wav`, Buffer.from(r.wav, 'base64'));
    writeFileSync(`shots/sound/${name}.png`, Buffer.from(r.picture, 'base64'));
    console.log(name.padEnd(14), `average ${r.average.toFixed(1)} dB, loudest second ${r.loudest.toFixed(1)} dB, peak ${r.peak.toFixed(2)}, most voices ${r.voices}`, JSON.stringify(r.heard), r.cost ? `ears ${r.cost.thinking.toFixed(2)} ms a tick, worst ${r.cost.worst.toFixed(1)}, the whole loudspeaker ${(r.cost.whole / 10).toFixed(1)}% of one processor` : '');
  }
}));
await browser.close(); await server.close();
