import { forge } from './forge.ts';

const post = postMessage as (message: unknown, transfer: Transferable[]) => void;
for (const f of forge()) post(f, (f.kind === 'shot' ? f.takes : f.kind === 'note' ? [f.data] : f.sides).map(d => d.buffer));
close();
