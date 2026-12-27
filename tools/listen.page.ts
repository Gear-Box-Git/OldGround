/** The half of `npm run listen` that runs in the browser. */
import { Match, quickMatch } from '../src/app/match.ts';
import { Ears, type Listener } from '../src/audio/ears.ts';
import { forge, type Forged } from '../src/audio/forge.ts';
import { Speaker } from '../src/audio/speaker.ts';
import { Composer, sceneOf, type Mood } from '../src/audio/score.ts';
import { unitOf } from '../src/sim/data/units.ts';
import type { SimEvent } from '../src/sim/index.ts';
import type { Age, Company, Town, UnitKind } from '../src/sim/types.ts';

let made: Forged[] | null = null;

function scene(name: string): { match: Match; l: Listener; order?: (second: number) => void; extra?: (tick: number) => SimEvent[] } {
  const config = quickMatch(7);
  config.players[1].controller = 'human';
  const match = new Match(config), w = match.world, [a, b] = w.towns;
  for (const p of w.players) Object.assign(p.goods, { grain: 5000, timber: 5000, clay: 5000, metal: 5000 });
  for (let i = 0; i < 20; i++) match.tick();
  const l: Listener = { x: a.x, z: a.z, zoom: 130, spin: 0, cut: name === 'cut' };
  a.people = 45;
  (['kiln', 'granary', 'barracks'] as const).forEach((kind, plot) => { a.plots[plot] = { kind, progress: 1, health: 300 }; });
  const add = (t: Town, kind: UnitKind, x: number, z: number): Company => {
    const n = kind === 'riders' ? 12 : 20, c: Company = { id: w.nextId++, owner: t.owner, kind, gear: t.age, name: 'x', homeId: t.id, standing: false, men: n, maxMen: n, wound: 0, nerve: 100, bread: 180, x, z, fx: 1, fz: 0, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } };
    w.companies.push(c); return c;
  };
  const side = w.map.size * 2 > a.x ? 1 : -1;
  if (name === 'attack') {
    const foes = [0, 1, 2, 3].map(i => add(b, i === 3 ? 'archers' : 'spears', a.x + side * 125, a.z - 20 + i * 14));
    for (let i = 0; i < 3; i++) add(a, 'spears', a.x + side * 38, a.z - 14 + i * 14);
    // Ten quiet seconds first, so the change can be heard.
    return { match, l, order: s => { if (s === 10) match.turns.submit(1, { type: 'attack', companyIds: foes.map(c => c.id), targetId: a.id, queue: false }); } };
  }
  if (name === 'war' || name === 'above') {
    const cx = a.x + side * 75;
    for (let r = 0; r < 7; r++) for (const [i, k] of (['spears', 'spears', 'archers'] as const).entries()) { add(a, k, cx - side * (14 + i * 12), a.z - 42 + r * 14); add(b, k, cx + side * (14 + i * 12), a.z - 42 + r * 14); }
    Object.assign(l, { x: cx, zoom: name === 'above' ? 430 : 130 });
    return { match, l, order: s => { if (s === 0) for (const p of [0, 1]) match.turns.submit(p, { type: 'move', companyIds: w.companies.filter(c => c.owner === p).map(c => c.id), x: cx, z: a.z, fx: p ? -side : side, fz: 0, queue: false }); } };
  }
  // Forty companies a side of the last age, all shooting: the worst that can happen to a loudspeaker.
  if (name === 'big') {
    const cx = a.x + side * 75, kinds: UnitKind[] = ['spears', 'archers', 'riders', 'siege', 'archers', 'riders', 'spears', 'planes'], all: Company[] = [];
    for (let i = 0; i < 40; i++) for (const t of [a, b]) all.push(Object.assign(add(t, kinds[i % 8], cx + (t === a ? -side : side) * (14 + (i % 4) * 9), a.z - 50 + Math.floor(i / 4) * 11), { gear: 6, state: i % 3 ? 'ready' : 'fighting' }));
    Object.assign(l, { x: cx, zoom: 170 });
    return { match, l, order: () => { for (const c of all) c.bread = 180; }, extra: tick => all.flatMap((c, i): SimEvent[] => (tick % 25 === (i * 7) % 25 ? [i % 3 ? { type: 'volley', companyId: c.id, targetId: all[i ^ 1].id } : { type: 'clash', aId: c.id, bId: all[i ^ 1].id, x: c.x, z: c.z }] : [])) };
  }
  if (name === 'siege') return { match, l, extra: tick => (tick > 60 && tick % 12 === 0 ? [{ type: 'wall-hit', townId: a.id, section: (tick / 12) % 3, health: 200 }] : []) };
  // `guns-` and an age: lines that stand and shoot at each other with everything of that age.
  if (name.startsWith('guns-')) {
    const age = Number(name.split('-')[1]) as Age, cx = a.x + side * 75, kinds: UnitKind[] = ['spears', 'archers', 'siege', 'archers', 'riders', ...(age > 4 ? ['planes' as const] : [])], all: Company[] = [];
    kinds.forEach((k, i) => { for (const t of [a, b]) all.push(Object.assign(add(t, k, cx + (t === a ? -side : side) * (i === 2 ? 34 : 18), a.z - 36 + i * 15), { gear: age, state: k === 'planes' ? 'marching' : 'ready' })); });
    Object.assign(l, { x: cx });
    return { match, l, order: () => { for (const c of all) c.bread = 180; }, extra: tick => all.flatMap((c, i): SimEvent[] => (tick > 60 && tick % 25 === (i * 7) % 25 && unitOf(c).reach > 0 ? [{ type: 'volley', companyId: c.id, targetId: all[i ^ 1].id }] : [])) };
  }
  if (name === 'bell') return { match, l, extra: tick => (tick === 20 || tick === 150 ? [{ type: 'bell', townId: a.id, ringing: tick === 20 }] : []) };
  if (name === 'turning') return { match, l, order: s => { if (s === 2) { a.people = 60; match.turns.submit(0, { type: 'turn', townId: a.id, bury: [0, 1, 2] }); } if (s === 5) a.turning!.ticksLeft = 150; } };
  return { match, l };
}

/** Music alone: `music-` with the number of instruments and a mood. The last one leaves half way, as if its layer had been dug out. */
async function music(name: string, seconds: number, rate: number) {
  const [, count, mood] = name.split('-'), ctx = new OfflineAudioContext(2, seconds * rate, rate), speaker = new Speaker(ctx), n = Number(count);
  for (const f of made ??= [...forge()]) if (f.kind === 'note') speaker.receive(f);
  speaker.band.start(new Composer(7));
  const tick = (i: number): void => speaker.band.update({ players: Array.from({ length: 7 }, (_, k) => k < (n > 1 && mood === 'peace' && i > seconds * 7 ? n - 1 : n)), mood: mood as Mood, age: n - 1 });
  for (let i = 1; i < seconds * 10; i++) void ctx.suspend(i / 10).then(() => { tick(i); void ctx.resume(); });
  tick(0);
  return { ...measure(await ctx.startRendering()), voices: 0, heard: {} as Record<string, number>, cost: null };
}

export async function render(name: string, seconds: number, rate: number) {
  if (name.startsWith('music-')) return music(name, seconds, rate);
  const ctx = new OfflineAudioContext(2, seconds * rate, rate), speaker = new Speaker(ctx), { match, l, order, extra } = scene(name), ears = new Ears(match.world, 0);
  for (const f of made ??= [...forge()]) speaker.receive(f);
  const heard: Record<string, number> = {};
  let voices = 0, thought = 0, worst = 0, ticks = 0, busy = 0;
  speaker.band.start(new Composer(7));
  const tick = (i: number): void => {
    const start = performance.now();
    if (i % 10 === 0) order?.(i / 10);
    const now = ctx.currentTime, events = [...(match.tick() ?? []), ...(extra?.(i) ?? [])], began = performance.now(), cues = [...ears.hear(events, l, now), ...ears.chores(l, 0.1, now)];
    for (const c of cues) heard[c.shot] = (heard[c.shot] ?? 0) + 1;
    speaker.play(cues); speaker.mix(ears.beds(l)); speaker.band.update(sceneOf(match.world, 0, ears.tension));
    const took = performance.now() - began; ticks++; thought += took; worst = Math.max(worst, took);
    voices = Math.max(voices, speaker.busy); busy += performance.now() - start;
  };
  for (let i = 1; i < seconds * 10; i++) void ctx.suspend(i / 10).then(() => { tick(i); void ctx.resume(); });
  tick(0);
  const began = performance.now(), out = await ctx.startRendering(), whole = performance.now() - began;
  return { ...measure(out), voices, heard, cost: { thinking: thought / ticks, worst, whole: (whole - busy) / seconds } };
}

export function measure(b: AudioBuffer) {
  const [left, right] = [b.getChannelData(0), b.getChannelData(1)], n = b.length, rate = b.sampleRate;
  let sum = 0, peak = 0, loudest = 0, second = 0;
  for (let i = 0; i < n; i++) {
    const p = (left[i] ** 2 + right[i] ** 2) / 2;
    sum += p; second += p; peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    if (i % rate === rate - 1) { loudest = Math.max(loudest, second / rate); second = 0; }
  }
  const db = (p: number): number => 10 * Math.log10(p + 1e-12);
  return { average: db(sum / n), loudest: db(loudest), peak, picture: draw(left, rate), wav: wav(left, right, rate) };
}

/** Time runs right and pitch runs up, 40 Hz to 14 kHz, by octaves. Brighter is louder. */
function draw(d: Float32Array, rate: number): string {
  const W = 1200, H = 360, N = 4096, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, img = g.createImageData(W, H), re = new Float64Array(N), im = new Float64Array(N);
  for (let x = 0; x < W; x++) {
    const at = Math.floor((x / W) * (d.length - N));
    for (let i = 0; i < N; i++) { re[i] = d[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
    fft(re, im);
    for (let y = 0; y < H; y++) {
      const hz = 40 * 350 ** (1 - y / H), k = Math.max(1, Math.round((hz * N) / rate)), v = Math.min(1, Math.max(0, (20 * Math.log10(Math.hypot(re[k], im[k]) / N + 1e-9) + 100) / 75)), o = (y * W + x) * 4;
      img.data[o] = 255 * v; img.data[o + 1] = 255 * v ** 2; img.data[o + 2] = 90 * (1 - v); img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png').split(',')[1];
}
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
    const a = (-2 * Math.PI * k) / len, c = Math.cos(a), s = Math.sin(a), p = i + k, q = p + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
    re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
  }
}
function wav(left: Float32Array, right: Float32Array, rate: number): string {
  const v = new DataView(new ArrayBuffer(44 + left.length * 4)), word = (at: number, s: string): void => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + left.length * 4, true); word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, left.length * 4, true);
  const put = (at: number, x: number): void => v.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true);
  for (let i = 0; i < left.length; i++) { put(44 + i * 4, left[i]); put(46 + i * 4, right[i]); }
  const bytes = new Uint8Array(v.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
