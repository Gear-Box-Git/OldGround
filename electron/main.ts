/** The desktop window. The game itself is the web build, served from inside the app. */
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, shell } from 'electron';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Wires, type Beacon } from './wires.ts';

const WEB = join(__dirname, '..', 'web');
/** --smoke=<file> plays for a few seconds, saves a picture and a report, and quits. CI uses it on the packaged game. */
const smoke = process.argv.find(a => a.startsWith('--smoke='))?.slice(8);

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// Big battles need the good graphics card on laptops that have two.
app.commandLine.appendSwitch('force_high_performance_gpu');
// Test machines have no graphics card.
if (smoke) {
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  // Ask for the software one at once. Otherwise Chromium tries the missing card first, and takes the picture away from the page when it changes over.
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  // Nor do they have a sound device. This plays to a silent one instead.
  app.commandLine.appendSwitch('disable-audio-output');
}
Menu.setApplicationMenu(null);

// A test must not touch the player's saves, nor find any.
if (smoke) app.setPath('userData', join(app.getPath('temp'), `oldground-smoke-${process.pid}`));
if (!smoke && !app.requestSingleInstanceLock()) app.quit();

const REPORTS = join(app.getPath('userData'), 'reports'), REPORTS_KEPT = 20;
/** Error reports stay in a folder on this machine. */
function writeReport(text: string): void {
  try {
    mkdirSync(REPORTS, { recursive: true });
    writeFileSync(join(REPORTS, `${new Date().toISOString().replace(/[:.]/g, '-')}.txt`), text.slice(0, 200_000));
    for (const old of readdirSync(REPORTS).filter(f => f.endsWith('.txt')).sort().slice(0, -REPORTS_KEPT)) rmSync(join(REPORTS, old));
  } catch (e) { console.error('No report could be written', e); }
}
/** The last saves of matches that broke, packed small enough to send. */
function writeMatch(text: string): void {
  try {
    mkdirSync(REPORTS, { recursive: true });
    writeFileSync(join(REPORTS, `${new Date().toISOString().replace(/[:.]/g, '-')}.match.gz`), gzipSync(text.slice(0, 50_000_000)));
    for (const old of readdirSync(REPORTS).filter(f => f.endsWith('.match.gz')).sort().slice(0, -3)) rmSync(join(REPORTS, old));
  } catch (e) { console.error('The match could not be kept', e); }
}
/** Things the game asks of its window. Only these three exist. */
async function answer(path: string, request: Request): Promise<Response> {
  if (path === '/-/match') writeMatch(await request.text());
  else if (path === '/-/report') writeReport(await request.text());
  else if (path === '/-/reports') { mkdirSync(REPORTS, { recursive: true }); await shell.openPath(REPORTS); }
  else return new Response('Not found', { status: 404 });
  return new Response(null, { status: 204 });
}

void app.whenReady().then(async () => {
  protocol.handle('app', request => {
    const path = decodeURIComponent(new URL(request.url).pathname), file = normalize(join(WEB, path));
    if (request.method === 'POST') return answer(path, request);
    if (!file.startsWith(WEB + sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1600, area.width), height: Math.min(900, area.height), minWidth: 1024, minHeight: 640,
    title: 'Old Ground', backgroundColor: '#f2b53c', show: false, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: join(__dirname, 'preload.cjs'), backgroundThrottling: false, /* It would fetch word lists from the internet. */ spellcheck: false },
  });
  const wires = connect(win);
  win.once('ready-to-show', () => { if (!smoke) win.maximize(); win.show(); });
  win.on('page-title-updated', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (_e, key) => { if (key.type === 'keyDown' && (key.key === 'F11' || (key.key === 'Enter' && key.alt))) win.setFullScreen(!win.isFullScreen()); });

  const errors: string[] = [];
  win.webContents.on('console-message', d => { if (d.level === 'error') errors.push(d.message); });
  // Closing waits for a last save, which takes a moment on a slow machine, but never for ever.
  let leaving = false;
  win.on('close', e => {
    if (leaving || win.webContents.isCrashed()) return;
    e.preventDefault(); leaving = true;
    if (!smoke) win.hide();
    const start = Date.now(), steps: string[] = [], done = (step: string): void => void steps.push(`${step} after ${Date.now() - start} ms`);
    // If it was slow, say where. Without such a report, a slow end came after this, in Chromium or Windows.
    app.once('quit', () => { done('quit'); if (!smoke && Date.now() - start > 3000) writeReport(`Old Ground ${app.getVersion()}\nClosing was slow: ${steps.join(', ')}\n`); });
    const save = win.webContents.executeJavaScript('window.oldground?.closing()').catch(() => {});
    void Promise.race([save, wait(6000)])
      // The others in a network match have to hear of it before the program is gone.
      .then(() => { done('saved'); return Promise.race([wires.stop(), wait(1500)]); }).then(() => { done('others told'); win.destroy(); });
  });
  let deaths = 0;
  win.webContents.on('render-process-gone', (_e, d) => {
    errors.push(`The window died: ${d.reason}`);
    if (d.reason === 'clean-exit') return;
    void wires.stop();
    writeReport(`Old Ground ${app.getVersion()}\nThe window died: ${d.reason}, code ${d.exitCode}\n\n${errors.slice(-20).join('\n')}\n`);
    // The match is on the disk, so open the title again, where it can go on. Not for ever, if it dies each time.
    if (!smoke && ++deaths <= 3) win.webContents.reload();
    else if (!smoke) { dialog.showErrorBox('Old Ground has stopped', `Your match is saved. Reports are in ${REPORTS}`); app.quit(); }
  });
  app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && d.reason !== 'killed') writeReport(`Old Ground ${app.getVersion()}\nThe ${d.type} process died: ${d.reason}, code ${d.exitCode}\n`); });
  if (smoke) setTimeout(() => { console.error('Smoke test timed out', errors); app.exit(1); }, 180_000);
  await win.loadURL('app://game/index.html');
  if (smoke) await smokeTest(win, smoke, errors);
});
app.on('window-all-closed', () => { if (!smoke) app.quit(); });

const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

/** Lets the page host and join matches. Only the game's own page may ask. */
function connect(win: BrowserWindow): Wires {
  const wires = new Wires(e => { if (!win.isDestroyed()) win.webContents.send('wires:event', e); });
  const ours = (e: { senderFrame: { url: string } | null }): boolean => !!e.senderFrame?.url.startsWith('app://game/');
  const beacon = (b: Partial<Beacon> | null): Beacon => ({ name: String(b?.name).slice(0, 40), build: String(b?.build).slice(0, 80), players: Number(b?.players) | 0, seats: Number(b?.seats) | 0 });
  ipcMain.handle('wires:host', (e, b) => (ours(e) ? wires.host(beacon(b)) : null));
  ipcMain.handle('wires:join', (e, address) => (ours(e) ? wires.join(String(address)) : null));
  ipcMain.handle('wires:open', e => (ours(e) ? wires.open() : null));
  ipcMain.handle('wires:find', e => (ours(e) ? wires.find() : []));
  ipcMain.on('wires:describe', (e, b) => { if (ours(e)) wires.describe(beacon(b)); });
  ipcMain.on('wires:stop', e => { if (ours(e)) void wires.stop(); });
  ipcMain.on('wires:send', (e, id, text) => { if (ours(e)) wires.send(Number(id), String(text)); });
  ipcMain.on('wires:close', (e, id) => { if (ours(e)) wires.close(Number(id)); });
  // A page that starts again has forgotten its matches.
  win.webContents.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) void wires.stop(); });
  win.on('closed', () => void wires.stop());
  return wires;
}

async function smokeTest(win: BrowserWindow, file: string, errors: string[]): Promise<void> {
  const run = (code: string): Promise<unknown> => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const ready = async (): Promise<void> => { for (let i = 0; i < 100 && !await run('return !!window.oldground?.session'); i++) await wait(100); };
  await ready();
  await run('window.oldground.play(7); window.oldground.session.skip(100);');
  // Drawing in software, a slow machine can need over ten seconds for the first picture. The match still has to run on by itself.
  await wait(12_000);
  let tick = 0;
  for (let i = 0; i < 40 && (tick = Number(await run('return window.oldground.session.world.tick'))) <= 105; i++) await wait(1000);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, (await win.webContents.capturePage()).toPNG());

  // Close the match without warning, open the window again and go on from the save.
  // The match stands still for it, or it may play on to its next save by itself before the window opens again.
  const saved = Number(await run(`const s = window.oldground.session; s.stop(); await s.save('hand'); return s.world.tick`));
  await win.webContents.reload(); await new Promise<void>(done => win.webContents.once('did-finish-load', () => done()));
  await ready();
  const back = Number(await run(`const o = window.oldground, { saves } = await o.shelf, last = await saves.last(); if (!last) return -1; await o.resume(last); return o.session.world.tick`));
  if (back < saved || back > saved + 1) errors.push(`Saved at tick ${saved}, but went on from ${back}`);
  await run(`await fetch('/-/report', { method: 'POST', body: 'A test report' })`);
  await run(`await fetch('/-/match', { method: 'POST', body: 'A test match' })`);
  if (!['.txt', '.match.gz'].every(end => readdirSync(REPORTS).some(f => f.endsWith(end)))) errors.push('No error report was written, or no match with it');
  // Closing the window in the ordinary way saves too. A second window looks.
  const end = Number(await run('const s = window.oldground.session; s.skip(37); return s.world.tick'));
  await new Promise<void>(done => { win.once('closed', () => done()); win.close(); });
  const next = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true } });
  await next.loadURL('app://game/index.html');
  const kept = Number(await next.webContents.executeJavaScript('window.oldground.shelf.then(s => s.saves.last()).then(a => a.tick)'));
  if (kept < end) errors.push(`Closed at tick ${end}, but the last save is from ${kept}`);
  writeFileSync(file.replace(/\.png$/, '.json'), JSON.stringify({ tick, saved, back, end, kept, errors }));
  app.exit(errors.length || tick <= 105 ? 1 : 0);
}
