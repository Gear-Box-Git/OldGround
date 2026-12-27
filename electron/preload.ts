/** The few things the page may ask of the desktop program. Its other half is in main.ts. */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('oldgroundWires', {
  host: (beacon: unknown) => ipcRenderer.invoke('wires:host', beacon),
  join: (address: string) => ipcRenderer.invoke('wires:join', address),
  open: () => ipcRenderer.invoke('wires:open'),
  find: () => ipcRenderer.invoke('wires:find'),
  describe: (beacon: unknown) => ipcRenderer.send('wires:describe', beacon),
  stop: () => ipcRenderer.send('wires:stop'),
  send: (id: number, text: string) => ipcRenderer.send('wires:send', id, text),
  close: (id: number) => ipcRenderer.send('wires:close', id),
  listen: (hear: (e: unknown) => void) => { ipcRenderer.removeAllListeners('wires:event'); ipcRenderer.on('wires:event', (_e, m) => hear(m)); },
});
