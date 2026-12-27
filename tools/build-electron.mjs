import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// ws can use two optional speed-ups, which we do not ship.
await build({ entryPoints: { main: 'electron/main.ts', preload: 'electron/preload.ts' }, outdir: 'dist/electron', outExtension: { '.js': '.cjs' }, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'bufferutil', 'utf-8-validate'] });

// The licences of what we ship ask that their text goes along. A new package without one stops the build.
const rule = '='.repeat(80), packages = Object.entries(JSON.parse(readFileSync('package-lock.json', 'utf8')).packages).filter(([path, p]) => path && !p.dev);
const texts = packages.map(([path, p]) => {
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license'].map(f => `${path}/${f}`).find(existsSync);
  if (!file) throw new Error(`${path} has no licence text`);
  return `${rule}\n${path.replace(/^.*node_modules\//, '')} ${p.version}, ${p.license}\n${rule}\n\n${readFileSync(file, 'utf8').trim()}\n`;
});
const electron = JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')).version;
writeFileSync('dist/web/licences.txt', `Other people's work in Old Ground\n\nThe game itself is original work, and all rights are reserved. It includes the following under their own licences.\n\n${texts.join('\n')}\n${rule}\nElectron ${electron}, MIT, with Chromium and Node.js\n${rule}\n\n${readFileSync('node_modules/electron/LICENSE', 'utf8').trim()}\n\nThe licences of everything inside Chromium are in LICENSES.chromium.html beside the game.\n`);
