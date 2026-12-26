/** The desktop window. The game itself is the web build, served from inside the app. */
import { app, BrowserWindow, ipcMain, Menu, net, protocol, screen, shell } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Wires, type Beacon } from './wires.ts';

const WEB = join(__dirname, '..', 'web');
/** --smoke=<file> plays for a few seconds, saves a picture and a report, and quits. CI uses it on the packaged game. */
const smoke = process.argv.find(a => a.startsWith('--smoke='))?.slice(8);

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// Big battles need the good graphics card on laptops that have two.
app.commandLine.appendSwitch('force_high_performance_gpu');
// Test machines have no graphics card.
if (smoke) app.commandLine.appendSwitch('enable-unsafe-swiftshader');
Menu.setApplicationMenu(null);

if (!smoke && !app.requestSingleInstanceLock()) app.quit();

void app.whenReady().then(async () => {
  protocol.handle('app', request => {
    const file = normalize(join(WEB, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(WEB + sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1600, area.width), height: Math.min(900, area.height), minWidth: 1024, minHeight: 640,
    title: 'Old Ground', backgroundColor: '#f2b53c', show: false, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: join(__dirname, 'preload.cjs'), backgroundThrottling: false },
  });
  connect(win);
  win.once('ready-to-show', () => { if (!smoke) win.maximize(); win.show(); });
  win.on('page-title-updated', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (_e, key) => { if (key.type === 'keyDown' && (key.key === 'F11' || (key.key === 'Enter' && key.alt))) win.setFullScreen(!win.isFullScreen()); });

  const errors: string[] = [];
  win.webContents.on('console-message', d => { if (d.level === 'error') errors.push(d.message); });
  win.webContents.on('render-process-gone', (_e, d) => errors.push(`The window died: ${d.reason}`));
  if (smoke) setTimeout(() => { console.error('Smoke test timed out', errors); app.exit(1); }, 120_000);
  await win.loadURL('app://game/index.html');
  if (smoke) await smokeTest(win, smoke, errors);
});
app.on('window-all-closed', () => app.quit());

/** Lets the page host and join matches. Only the game's own page may ask. */
function connect(win: BrowserWindow): void {
  const wires = new Wires(e => { if (!win.isDestroyed()) win.webContents.send('wires:event', e); });
  const ours = (e: { senderFrame: { url: string } | null }): boolean => !!e.senderFrame?.url.startsWith('app://game/');
  const beacon = (b: Partial<Beacon> | null): Beacon => ({ name: String(b?.name).slice(0, 40), build: String(b?.build).slice(0, 80), players: Number(b?.players) | 0, seats: Number(b?.seats) | 0 });
  ipcMain.handle('wires:host', (e, b) => (ours(e) ? wires.host(beacon(b)) : null));
  ipcMain.handle('wires:join', (e, address) => (ours(e) ? wires.join(String(address)) : null));
  ipcMain.handle('wires:find', e => (ours(e) ? wires.find() : []));
  ipcMain.on('wires:describe', (e, b) => { if (ours(e)) wires.describe(beacon(b)); });
  ipcMain.on('wires:stop', e => { if (ours(e)) wires.stop(); });
  ipcMain.on('wires:send', (e, id, text) => { if (ours(e)) wires.send(Number(id), String(text)); });
  ipcMain.on('wires:close', (e, id) => { if (ours(e)) wires.close(Number(id)); });
  // A page that starts again has forgotten its matches.
  win.webContents.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) wires.stop(); });
  win.on('closed', () => wires.stop());
}

async function smokeTest(win: BrowserWindow, file: string, errors: string[]): Promise<void> {
  await win.webContents.executeJavaScript('window.oldground.play(7); window.oldground.session.skip(100); void 0');
  await new Promise(done => setTimeout(done, 12_000));
  const tick = Number(await win.webContents.executeJavaScript('window.oldground.session.world.tick'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, (await win.webContents.capturePage()).toPNG());
  writeFileSync(file.replace(/\.png$/, '.json'), JSON.stringify({ tick, errors }));
  app.exit(errors.length || tick <= 105 ? 1 : 0);
}
