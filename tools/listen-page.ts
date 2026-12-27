/**
 * Makes a page on which every sound can be played: npm run listen:page. Run
 * `npm run listen` first for the scenes and the music. It needs ffmpeg, and
 * writes shots/listen: index.html and one small sound file for each button.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { MANNERS } from '../src/audio/ears.ts';
import { loudness, RATE } from '../src/audio/dsp.ts';
import { SHOTS, type Shot } from '../src/audio/sounds.ts';

type Row = readonly [file: string, name: string, about: string];
const AGES = ['Reed', 'Bronze', 'Road', 'Bell', 'Engine', 'Flight', 'Signal'];
const BROUGHT = ['a reed flute, alone', 'a frame drum', 'bowed strings, walking', 'bells, slow', 'brass, at a march', 'a piano, in a waltz', 'a radio between stations'];
const scene = (name: string): string => `scene:${name}`, shot = (name: Shot): string => `shot:${name}`;
const PARTS: readonly { title: string; about: string; rows: readonly Row[] }[] = [
  { title: 'Seven ages of peace', about: 'Each age keeps the players before it and brings one more.', rows: AGES.map((a, i): Row => [scene(`music-${i + 1}-peace`), `${a} Age`, `Brings ${BROUGHT[i]}`]) },
  { title: 'The match changes, and so does the music', about: 'About half a minute of each, by the whole band unless it says otherwise.', rows: [
    [scene('music-3-watch'), 'Danger near', 'Three players, no tune'], [scene('music-1-war'), 'War, one flute', 'The Reed Age has nobody else'], [scene('music-3-war'), 'War, Road Age', 'Three players'], [scene('music-7-war'), 'War, Signal Age', 'Everyone'],
    [scene('music-3-siege'), 'Siege, Road Age', 'A slow ram and shivering bows'], [scene('music-7-siege'), 'Siege, Signal Age', 'Everyone'], [scene('music-7-turning'), 'The Turning', 'All climb together'],
    [scene('music-7-victory'), 'Victory', 'After the fanfare'], [scene('music-1-defeat'), 'Defeat', 'Flute, a bow and a bell'], [scene('music-7-title'), 'The title', 'One player, then two, then more'], [scene('music-7-chronicle'), 'The Chronicle map', 'Old tunes, half remembered']] },
  { title: 'Whole scenes', about: 'Everything at once, mixed as in the game.', rows: [
    [scene('peace'), 'A quiet town', ''], [scene('attack'), 'A town attacked', 'It begins after ten seconds'], [scene('siege'), 'Walls being broken', ''], [scene('war'), 'Bronze lines meet', '42 companies'], [scene('guns-3'), 'Guns, Bell Age', 'Muskets and cannon'], [scene('guns-4'), 'Guns, Engine Age', 'Rifles'], [scene('guns-5'), 'Guns, Flight Age', 'Machine guns, bombs'], [scene('guns-6'), 'Guns, Signal Age', 'Tanks, rockets'], [scene('big'), '40 companies a side', 'The last age, all firing']] },
  { title: 'Signals you must not miss', about: 'No two should be mistaken for each other.', rows: [
    [shot('alarm'), 'Enemy near a town', ''], [shot('storming'), 'They are inside', ''], [shot('dig'), 'Digging below you', ''], [shot('below'), 'Miners meet', ''], [shot('sealed'), 'Their tunnel fell in', ''], [shot('cavein'), 'Your tunnel fell in', ''], [shot('crack'), 'A gift is broken', ''], [shot('shut'), 'Cut off, or blockaded', ''],
    [shot('threat'), 'A rival is close to winning', ''], [shot('promise'), 'You are close to winning', ''], [shot('hurry'), 'The last minute', ''], [shot('raid'), 'A cart is robbed', ''], [shot('toll'), 'Everyone inside', ''], [shot('clear'), 'All clear', ''], [shot('routed'), 'A company runs', ''], [shot('hungry'), 'Out of bread', ''], [shot('unpaid'), 'Nothing to pay with', ''], [shot('lost'), 'Town lost', ''], [shot('taken'), 'Town taken', ''], [shot('victory'), 'Won', ''], [shot('defeat'), 'Lost', '']] },
  { title: 'Good news and small news', about: 'Quieter, because it comes often.', rows: [
    [shot('turning'), 'A Turning begins', ''], [shot('turned'), 'A Turning is done', ''], [shot('landmark'), 'A landmark stands', ''], [shot('idea'), 'A study is finished', ''], [shot('find'), 'Something found', ''], [shot('founded'), 'A new town', ''], [shot('built'), 'A building is done', ''], [shot('ready'), 'A company is ready', ''], [shot('refit'), 'New weapons', ''], [shot('honour'), 'A higher rank', ''], [shot('lane'), 'A road is wider', ''], [shot('full'), 'A road is full', ''], [shot('pact'), 'A pact', ''], [shot('broken'), 'A pact broken', ''], [shot('march'), 'Order: march', ''], [shot('charge'), 'Order: charge', ''], [shot('refuse'), 'Order refused', '']] },
  { title: 'Weapons and work', about: 'Several takes of each, one after another.', rows: [
    [shot('clash'), 'Blades', ''], [shot('arrows'), 'Arrows', ''], [shot('sling'), 'Stone thrower', ''], [shot('muskets'), 'Muskets', ''], [shot('cannon'), 'Cannon', ''], [shot('rifles'), 'Rifles', ''], [shot('machine'), 'Machine gun', ''], [shot('tankgun'), 'Tank gun', ''], [shot('rocket'), 'Rocket', ''], [shot('blast'), 'A shell lands', ''], [shot('bomb'), 'A bomb', ''], [shot('wall'), 'A wall is hit', ''], [shot('breach'), 'A wall falls', ''], [shot('stones'), 'Stones from the wall', ''], [shot('crash'), 'A cart breaks', ''], [shot('rout'), 'Men run', ''], [shot('cheer'), 'Men cheer', ''],
    [shot('chop'), 'Chopping', ''], [shot('pick'), 'Quarrying', ''], [shot('reap'), 'Reaping', ''], [shot('hammer'), 'Building', ''], [shot('goods'), 'Goods arrive', ''], [shot('bird'), 'Birds', ''], [shot('whistle'), 'Train whistle', ''], [shot('click'), 'A button', '']] },
];

const OUT = 'shots/listen';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const mp3 = (args: string[], to: string, input?: Uint8Array): void => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args, '-c:a', 'libmp3lame', '-map_metadata', '-1', to], { input }); if (r.status !== 0) throw new Error(`ffmpeg: ${r.error?.message ?? r.stderr.toString()}`); };
const names = new Map<string, string>();
for (const [key] of PARTS.flatMap(p => p.rows)) {
  const [kind, name] = key.split(':'), file = `${name}.mp3`;
  if (kind === 'scene') {
    const from = `shots/sound/${name}.wav`;
    if (!existsSync(from)) throw new Error(`${from} is missing. Run npm run listen -- ${name}`);
    mp3(['-i', from, '-b:a', '96k'], `${OUT}/${file}`); names.set(key, file);
  } else {
    const { variants, make } = SHOTS[name as Shot], takes = Array.from({ length: Math.min(4, variants) }, (_, i) => make(i * 101 + 7).data), gap = RATE * 0.25, all = new Float32Array(takes.reduce((n, d) => n + d.length + gap, 0));
    // As loud against each other as in the game, brought up together. The game rounds off whatever passes the top.
    let at = 0;
    for (const d of takes) { const k = (10 ** (MANNERS[name as Shot].db / 20) * 0.7) / loudness(d); for (let i = 0; i < d.length; i++) all[at + i] = Math.tanh(d[i] * k); at += d.length + gap; }
    mp3(['-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-b:a', '80k'], `${OUT}/${file}`, new Uint8Array(all.buffer)); names.set(key, file);
  }
}
const row = ([key, name, about]: Row): string => `<li><button data-f="${names.get(key)}"><i></i><span><b>${name}</b>${about ? `<small>${about}</small>` : ''}</span></button></li>`;
writeFileSync(`${OUT}/index.html`, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Old Ground sounds</title>
<meta name="claude:search" content="A listening page for the strategy game Old Ground. Press a button to hear the music of each age, battle scenes, warning signals and weapon sounds. Looks like a slice through layered earth, one layer for each group. A sound board, soundtrack preview or audio sampler.">
<meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&family=Grenze+Gotisch:wght@600&display=swap">
<style>
:root{color-scheme:light dark}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:light-dark(#a9c9cf,#14282e);color:#fff;font:17px/1.45 "Alegreya Sans",Candara,sans-serif;overflow-x:clip}
header{color:light-dark(#1d2b22,#e9efe2);padding:clamp(24px,5vw,56px) max(5vw,16px) 0}
h1,h2{font-family:"Grenze Gotisch",Georgia,serif;font-weight:600;line-height:1.05;margin:0}
h1{font-size:clamp(38px,7vw,52px)}h2{font-size:32px}
p{margin:.4em 0 0;max-width:62ch}
header svg{display:block;width:calc(100% + 2*max(5vw,16px));margin:18px calc(-1*max(5vw,16px)) -1px;height:clamp(120px,22vw,230px)}
section{padding:26px max(5vw,16px) 34px;background:var(--e)}
ul{list-style:none;margin:18px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,215px),1fr));gap:8px}
button{width:100%;height:100%;min-height:54px;display:flex;align-items:center;gap:12px;padding:8px 12px;border:0;border-radius:4px;background:#0003;color:inherit;font:inherit;text-align:start;cursor:pointer;position:relative;overflow:hidden}
button:hover{background:#0005}button:focus-visible{outline:3px solid #ffd25e;outline-offset:2px}
b{font-weight:700;display:block}small{font-size:15px;opacity:.92}
i{flex:none;width:0;height:0;border:9px solid transparent;border-left:14px solid currentColor;border-right:0}
.on{background:#ffd25e!important;color:#2a1c10}.on i{width:14px;height:16px;border:solid currentColor;border-width:0 5px}
.on::after{content:"";position:absolute;inset:auto auto 0 0;height:4px;width:var(--p,0%);background:#9c2f1c}
</style></head><body>
<header><h1>The sounds of Old Ground</h1><p>Press one to hear it and again to stop it. All of it is made in code for this game.</p>
<svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 120Q160 60 330 96T640 40Q820 10 1000 84V200H0Z" fill="#7f9a55"/><path d="M0 150Q200 96 400 128T760 78Q900 70 1000 116V200H0Z" fill="#5f7c40"/><path d="M430 124h26v-40l22-22 22 22v36h34V96l18-14 18 14v18h44v-46l12-16 12 16v44h28v40H430Z" fill="#e4cfa2"/><path d="M452 84l26-26 26 26ZM530 98l22-18 22 18ZM610 70l16-22 16 22Z" fill="#9c4a2c"/><path d="M0 172Q250 140 500 150T1000 142V200H0Z" fill="#8a5a36"/></svg></header>
${PARTS.map((p, i) => `<section style="--e:${['#8a5a36', '#7b3f2b', '#5d4636', '#3f4d54', '#54462c', '#352a26'][i]}"><h2>${p.title}</h2><p>${p.about}</p><ul>${p.rows.map(row).join('')}</ul></section>`).join('\n')}
<script>{
const a = new Audio(); let on = null;
const stop = () => { if (on) { on.classList.remove('on'); on.setAttribute('aria-pressed', 'false'); } on = null; a.pause(); };
a.onended = stop;
a.ontimeupdate = () => on?.style.setProperty('--p', 100 * a.currentTime / (a.duration || 1) + '%');
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const same = b === on; stop(); if (same) return; on = b; b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); b.style.setProperty('--p', '0%'); a.src = b.dataset.f; a.play().catch(() => { if (on === b) stop(); }); });
}</script></body></html>
`);
console.log(`${names.size} sounds in ${OUT}`);
