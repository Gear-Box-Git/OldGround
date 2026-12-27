/**
 * Opens every panel at several window sizes, checks that nothing sticks out or
 * covers something else, and takes pictures: npm run ui -- [size ...] [scene ...].
 * --part=1/4 does a share of the sizes. Scenes build on those before them, so all are
 * played, but only the named ones are drawn and checked. Needs npm run build first.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Width, height and text size. */
const SIZES: Record<string, [number, number, number]> = { small: [1024, 640, 1], 'small-large': [1024, 640, 1.3], laptop: [1366, 768, 1], usual: [1600, 900, 1], 'usual-large': [1600, 900, 1.3], wide: [2560, 1080, 1], tall: [1280, 1024, 1.15], '4k': [3840, 2160, 1] };
type Scene = (g: any, o: any) => void;
const rich = (g: any): void => { Object.assign(g.world.players[0].goods, { grain: 12900, timber: 12900, clay: 12900, metal: 12300 }); };
const SCENES: Record<string, Scene> = {
  guide: () => {},
  build: g => { g.select([g.world.towns[0].id]); g.menu = 'build'; },
  plans: g => { const w = g.world, t = w.towns[0]; g.select([t.id]); g.menu = 'muster'; ['house', 'granary', 'barracks', 'market'].forEach((kind, i) => w.players[0].plans.push({ id: w.nextId++, work: { type: 'build', townId: t.id, plot: i + 3, kind } })); for (let i = 0; i < 4; i++) w.players[0].plans.push({ id: w.nextId++, work: { type: 'muster', townId: t.id, kind: 'spears', standing: false } }); w.players[0].plans.push({ id: w.nextId++, work: { type: 'found-town', fromId: t.id, x: t.x + 90, z: t.z - 60 } }); g.menu = 'build'; },
  plots: g => { g.select([g.world.towns[0].id]); g.placing = { build: 'kiln', townId: g.world.towns[0].id }; },
  turning: g => { rich(g); const t = g.world.towns[0]; t.people = 60; ['granary', 'barracks', 'kiln', 'market', 'well', 'shrine', 'granary'].forEach((kind, plot) => { t.plots[plot] = { kind, progress: 1, health: 300 }; }); g.menu = 'none'; g.placing = null; g.burying = { townId: t.id, plots: [0, 1] }; g.cutTown = t.id; },
  muster: g => { g.burying = null; g.cutTown = null; const t = g.world.towns[0]; t.age = 1; t.walls = Array(8).fill(200); g.select([t.id]); g.menu = 'muster'; },
  study: g => { const t = g.world.towns[0], gift = (kind: string) => ({ kind, broken: false, studied: false }); g.menu = 'none'; t.people = 60; t.layers = [{ age: 0, since: 0, buried: ['granary', 'barracks', 'kiln'].map(gift) }, { age: 1, since: 0, buried: ['market', 'well', 'shrine'].map(gift) }]; t.studies = [{ layer: 0, slot: 1, ticksLeft: 300 }]; g.select([t.id]); g.cutTown = t.id; },
  idea: g => { g.world.players[0].pendingIdeas = [{ townId: g.world.towns[0].id, options: ['quartermasters', 'old-soldiers'] }, { townId: g.world.towns[0].id, options: ['terraces', 'thrift'] }]; },
  landmark: g => { const w = g.world, t = w.towns[0]; w.players[0].pendingIdeas = []; g.cutTown = null; g.menu = 'landmark'; w.landmarks.push({ id: w.nextId++, owner: 1, kind: 'red-gate', townId: w.towns[1].id, x: w.towns[1].x + 70, z: w.towns[1].z, progress: 0.4, health: 700 }, { id: w.nextId++, owner: 0, kind: 'house-of-seals', townId: t.id, x: t.x + 75, z: t.z, progress: 0.6, health: 700 }); w.map.version++; },
  rising: g => { g.menu = 'none'; g.select([]); },
  signal: g => { const w = g.world, t = w.towns[0]; w.landmarks = []; t.age = 6; Object.assign(w.players[0].goods, { grain: 900, timber: 900, clay: 900, metal: 900 }); g.select([t.id]); g.menu = 'landmark'; },
  picked: g => { const w = g.world, t = w.towns[1]; w.towns[0].age = 1; g.menu = 'none'; w.landmarks.push({ id: w.nextId++, owner: 1, kind: 'great-bell', townId: t.id, x: t.x + 70, z: t.z, progress: 1, health: 900 }); w.map.version++; g.select([w.landmarks[0].id]); },
  known: g => { g.world.players[0].ideas = ['drill', 'terraces', 'quartermasters', 'thrift']; g.select([]); g.draw(0); setTimeout(() => document.querySelector<HTMLElement>('[data-act=known]')!.click()); },
  army: g => { document.querySelectorAll('.how').forEach(e => e.remove()); const w = g.world, t = w.towns[0]; g.menu = 'none'; const kinds = ['spears', 'archers', 'riders', 'siege'];
    for (let i = 0; i < 40; i++) w.companies.push({ id: w.nextId++, owner: 0, kind: kinds[i % 4], gear: 2, name: `Company ${i}`, homeId: t.id, standing: false, men: 20, maxMen: 20, wound: 0, nerve: i % 9 ? 100 : 20, bread: i % 7 ? 170 : 30, x: t.x - 60 + (i % 10) * 13, z: t.z + 45 + Math.floor(i / 10) * 13, fx: 0, fz: 1, frontage: 7, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } });
    w.carts.push({ id: w.nextId++, owner: 0, cargo: 'bread', load: { grain: 20, timber: 0, clay: 0, metal: 0 }, roadId: null, toId: w.companies[0].id, line: [t.x, t.z, t.x + 50, t.z], at: 0, health: 40, x: t.x, z: t.z });
    for (let d = 1; d <= 4; d++) g.groups.set(d, w.companies.slice(d * 5, d * 5 + 5).map((c: any) => c.id)); g.select(w.companies.map((c: any) => c.id)); g.renderer.jump(t.x, t.z + 50); g.renderer.setZoom(170);
    for (const s of ['Enemies are near Orumai', 'A cart was lost on the road', 'Orumai is falling. Get soldiers into the square', 'Not enough timber']) g.tell(s, { bad: true, at: t }); },
  clear: g => { g.placing = null; const t = g.world.towns[0]; ['granary', 'barracks', 'kiln', 'market', 'well', 'shrine', 'house', 'house', 'stable', 'workshop'].forEach((kind, plot) => { t.plots[plot] = { kind, progress: 1, health: 300 }; }); g.select([t.id]); g.menu = 'clear'; },
  gifts: g => { const w = g.world, t = w.towns[0]; w.config.peoples = true; w.players[0].people = 'veyle'; t.plots[11] = { kind: 'dock', progress: 1, health: 350 }; w.players[0].sight.fill(2);
    w.ruins = ['Old Hill', 'Quillow', 'Arrash', 'Long Barrow'].map((name, i) => ({ id: w.nextId++, name, was: null, x: t.x + 90 + i * 3, z: t.z, baseHeight: 0, layers: [{ age: 0, buried: (i % 2 ? ['well', 'kiln', 'market'] : ['granary', 'barracks', 'shrine']).map(kind => ({ kind, broken: false, studied: false })) }] }));
    g.select([t.id]); g.menu = 'gifts'; },
  captured: g => { g.menu = 'none'; const w = g.world, t = w.towns[1]; Object.assign(t, { owner: 0, captor: 0, capital: false, chooseBy: w.tick + 250, resistsUntil: w.tick + 1750 }); g.select([t.id]); },
  freed: g => { const t = g.world.towns[1]; Object.assign(t, { captor: null, free: true, resistsUntil: 0 }); g.select([t.id]); },
  conquest: g => { const w = g.world; w.towns[1].free = false; w.towns[1].captor = null; w.clocks = [{ how: 'conquest', team: 1, since: w.tick }]; },
  races: g => { const w = g.world; w.config.maxAge = 6; Object.assign(w.towns[1], { owner: 1, capital: true }); w.clocks = [{ how: 'deep-roots', team: 1, since: w.tick, townId: w.towns[1].id }, { how: 'long-view', team: 0, since: w.tick }]; },
  offer: g => { const w = g.world; w.clocks = []; w.offers = [{ from: 1, to: 0, kind: 'ally', until: w.tick + 500, why: { reason: 'danger', third: 1 } }]; },
  rivals: g => { const w = g.world; w.offers = [{ from: 0, to: 1, kind: 'ally', until: w.tick + 900, refused: true, why: { reason: 'early', third: null } }]; w.pacts = [{ a: 0, b: 1, kind: 'trade', since: w.tick, brokenBy: null }]; w.players[0].known.push(w.towns[1].id); g.select([]); (document.querySelector('[data-act=rivals]') as HTMLElement).click(); },
  breaking: () => { (document.querySelector('.rivals [data-pact=end]') as HTMLElement).click(); },
  nation: g => { g.world.pacts = []; g.world.offers = []; (document.querySelector('.rivals .shut') as HTMLElement).click(); g.world.clocks = []; g.select([]); },
  // Below ground: the alarm while you look elsewhere, then in the cut, and the choice of what to dig for.
  alarm: g => { const w = g.world, [t, e] = w.towns, rooms = (...kinds: string[]) => ({ age: 0, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) }); Object.assign(e, { owner: 1, free: false, captor: null, resistsUntil: 0 }); w.players[0].known = [t.id, e.id]; w.companies = []; t.turning = null;
    t.layers = [rooms('granary', 'barracks', 'kiln'), rooms('market', 'well', 'shrine')]; e.layers = structuredClone(t.layers);
    const miners = { id: w.nextId++, owner: 1, kind: 'miners', gear: 2, name: 'Miners', homeId: e.id, standing: false, men: 10, maxMen: 10, wound: 0, nerve: 100, bread: 170, x: t.x + 50, z: t.z + 14, fx: -1, fz: 0, frontage: 5, order: { type: 'dig', townId: t.id, layer: 1, slot: 1 }, queue: [], path: [], state: 'digging', timer: 0, charging: false, rank: 0, record: { fights: 0, felled: 0, since: 0 } };
    w.companies.push(miners, { ...structuredClone(miners), id: w.nextId++, owner: 0, homeId: t.id, x: e.x + 60, z: e.z, order: { type: 'hold' }, state: 'ready' });
    w.tunnels = [{ id: w.nextId++, owner: 1, companyId: miners.id, townId: t.id, layer: 1, slot: 1, mouthX: miners.x, mouthZ: miners.z, progress: 0.6, counter: false, spotted: true }]; g.select([]); g.renderer.jump(t.x + 30, t.z); },
  below: g => { g.cutTown = g.world.towns[0].id; },
  dig: g => { const w = g.world; g.select([w.companies[1].id]); g.cutTown = w.towns[1].id; },
  above: g => { g.world.tunnels = []; g.cutTown = null; g.select([]); },
  // The Flight Age, which no lesson reaches: the bell, standing troops, rails, refits and aircraft.
  'late-town': g => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Stop the lessons')!.click(); const w = g.world, t = w.towns[0]; w.players[0].plans = []; w.towns[1].free = false; w.companies = []; w.carts = []; w.config.maxAge = 6; rich(g); t.age = 5; t.walls = Array(8).fill(2800); t.people = 90; ['granary', 'barracks', 'workshop', 'stable', 'factory', 'airfield'].forEach((kind, plot) => { t.plots[plot] = { kind, progress: 1, health: 300 }; }); g.menu = 'none'; g.select([t.id]); },
  standing: g => { g.menu = 'muster'; g.standing = true; },
  'late-army': g => { const w = g.world, t = w.towns[0]; g.menu = 'none';
    for (const [i, kind] of ['spears', 'archers', 'siege', 'planes'].entries()) w.companies.push({ id: w.nextId++, owner: 0, kind, gear: kind === 'spears' ? 0 : 5, name: `Company ${i}`, homeId: t.id, standing: false, men: 6, maxMen: 6, wound: 0, nerve: 100, bread: 100, x: t.x - 20 + i * 13, z: t.z + 45, fx: 0, fz: 1, frontage: 3, order: { type: 'hold' }, queue: [], path: [], state: 'ready', timer: 0, charging: false, rank: 1, record: { fights: 0, felled: 0, since: 0 } }); g.select(w.companies.map((c: any) => c.id)); },
  wings: g => { const c = g.world.companies.at(-1); c.order = { type: 'move', x: c.x + 90, z: c.z, fx: 1, fz: 0 }; g.select([c.id]); },
  // A nation of many towns, in the colours made for eyes that mix up red and green.
  towns: g => { const w = g.world, t = w.towns[0]; for (let i = 0; i < 11; i++) w.towns.push({ ...structuredClone(t), id: w.nextId++, name: `Farmarket ${i}`, capital: false, x: t.x + 60 + i * 9, z: t.z - 60, age: i % 4, layers: [], turning: null }); g.select([]); g.menu = 'towns'; },
  walking: g => { g.menu = 'none'; g.select([g.world.towns[0].id]); dispatchEvent(new KeyboardEvent('keydown', { code: 'Quote' })); },
  settings: (g, o) => { g.select([]); g.menu = 'none'; o.key('Escape'); if (![...document.querySelectorAll('button')].some(b => b.textContent === 'Settings')) o.key('Escape'); [...document.querySelectorAll('button')].find(b => b.textContent === 'Settings')!.click(); },
  keys: () => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Change keys')!.click(); },
  how: () => { document.querySelectorAll('.how').forEach(e => e.remove()); [...document.querySelectorAll('button')].find(b => b.textContent === 'How to play')!.click(); },
  'how-keys': () => { [...document.querySelectorAll<HTMLElement>('.book .tabs button')].find(b => b.textContent === 'Keys')!.click(); },
  'how-ages': () => { [...document.querySelectorAll<HTMLElement>('.book .tabs button')].find(b => b.textContent === 'Ages')!.click(); },
  'how-companies': () => { [...document.querySelectorAll<HTMLElement>('.book .tabs button')].find(b => b.textContent === 'Companies')!.click(); },
  'how-lessons': () => { [...document.querySelectorAll<HTMLElement>('.book .tabs button')].find(b => b.textContent === 'Lessons')!.click(); },
  end: g => { document.querySelectorAll('.full').forEach(e => e.remove()); const w = g.world, s = g.story, t = w.towns[0];
    t.layers = [{ age: 0, buried: [{ kind: 'granary' }, { kind: 'barracks' }, { kind: 'kiln' }] }, { age: 1, buried: [{ kind: 'market' }, { kind: 'well' }, { kind: 'shrine' }] }]; w.towns[1].layers = [t.layers[0]];
    for (let i = 0; i < 14; i++) s.tale.lines.push({ tick: i * 700, text: 'Orumai rose to the Road Age, on top of a granary, a barracks and a kiln', who: i % 2, weight: 5 });
    w.outcome = { how: 'conquest', team: 0, tick: 9000 }; g.ended([{ type: 'match-over', team: 0 }]); },
  title: (_g, o) => { o.title(); },
  'eight-rivals': (_g, o) => { const c = { map: 'two-rivers', length: 'whole', people: 'veyle', team: 0, rivals: [0, 0, 0, 1, 1, 1, 1].map(team => ({ people: 'any', difficulty: 'fair', team })) }; o.play(c, 5); const g = o.session; g.paused = true; g.skip(3); g.world.players[0].known = g.world.towns.map((t: any) => t.id); g.draw(0); if (!document.querySelector('.rivals:not(.hidden)')) (document.querySelector('[data-act=rivals]') as HTMLElement).click(); },
  // The longest lesson, and then with a list of the town open below it.
  lesson: g => { document.querySelector<HTMLElement>('.rivals .shut')!.click(); const w = g.world, t = w.towns[0]; rich(g); w.tick = 5000; w.config.peoples = false; t.people = 60; t.age = 1; t.layers = [{ age: 0, buried: ['granary', 'barracks', 'kiln'].map(kind => ({ kind, broken: false, studied: false })) }]; g.select([t.id]); g.renderer.jump(t.x, t.z); g.menu = 'none'; },
  'lesson-list': g => { g.menu = 'build'; },
  'lesson-pact': g => { const w = g.world; w.players.forEach((p: any) => { p.team = p.id; }); w.tick += 2000; g.lessons.teacher.close(w.tick - 1000, true); for (const id of ['study', 'landmark', 'ruin', 'rare', 'lookout', 'sea-road', 'race']) g.lessons.teacher.learned.add(id); g.menu = 'none'; g.select([]); },
  // The two peoples whose towns do something of their own, each with its lesson and its longest line in the bar.
  'tamsi-lesson': (_g, o) => { o.play({ map: 'two-rivers', length: 'whole', people: 'tamsi', team: 0, rivals: [{ people: 'keth', difficulty: 'easy', team: 1 }] }, 5); const g = o.session, w = g.world, t = w.towns[0]; g.paused = true; g.skip(3); rich(g); t.people = 60; w.tick += 7000; g.lessons.teacher.learned.add('landmark'); g.select([t.id]); },
  'tamsi-place': g => { (document.querySelector('[data-act=move-town]') as HTMLElement).click(); g.siteProblem = null; g.draw(0); },
  'tamsi-road': g => { const t = g.world.towns[0]; g.placing = null; t.trek = { line: [t.x, t.z, t.x + 120, t.z], at: 20, robbed: 3, roads: [], from: { x: t.x, z: t.z, walls: t.walls } }; g.select([t.id]); },
  'keth-lesson': (_g, o) => { o.play({ map: 'two-rivers', length: 'whole', people: 'keth', team: 0, rivals: [{ people: 'oru', difficulty: 'easy', team: 1 }] }, 5); const g = o.session, w = g.world, t = w.towns[0]; g.paused = true; g.skip(3); rich(g); t.people = 60; t.age = 1; w.tick += 2000; for (const id of ['landmark', 'ruin', 'rare']) g.lessons.teacher.learned.add(id); g.select([t.id]); },
  'eight-end': (_g, o) => { const g = o.session, w = g.world; w.outcome = { how: 'conquest', team: 0, tick: 9000 }; g.ended([{ type: 'match-over', team: 0 }]); },
  title2: (_g, o) => { document.querySelectorAll('.full').forEach(e => e.remove()); o.title(); },
  setup: () => { [...document.querySelectorAll('button')].find(b => b.textContent === 'New match')!.click(); },
  'setup-full': () => { const press = (t: string) => [...document.querySelectorAll<HTMLButtonElement>('.setup button')].find(b => b.textContent!.startsWith(t))!.click(); for (let i = 0; i < 6; i++) press('Add a rival'); press('Two sides'); press('All hard'); press('Veyle'); press('Seven Ruins'); press('All seven ages'); },
};

const asked = process.argv.slice(2).filter(a => !a.startsWith('--')), only = asked.filter(a => a in SCENES), [part, parts] = (process.argv.find(a => a.startsWith('--part='))?.slice(7) ?? '1/1').split('/').map(Number);
for (const a of asked) if (!(a in SIZES) && !(a in SCENES)) throw new Error(`No size or scene is called ${a}`);
const names = asked.some(a => a in SIZES) ? asked.filter(a => a in SIZES) : Object.keys(SIZES).filter((_, i) => i % parts === part - 1);
mkdirSync('shots/ui', { recursive: true });
const server = await preview({ preview: { port: 4183, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const visit = async (name: string): Promise<void> => {
  const [width, height, text] = SIZES[name], page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.on('pageerror', e => { bad++; console.log(name, 'threw', e.message); });
  page.on('console', m => { if (m.type() === 'error') { bad++; console.log(name, m.text().slice(0, 300)); } });
  await page.addInitScript('globalThis.__name = f => f');
  await page.addInitScript(`localStorage.setItem('oldground.settings', '{"quality":"low","text":${text}}')`);
  await page.goto('http://127.0.0.1:4183/');
  await page.waitForFunction(() => (window as any).oldground?.session);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { const o = (window as any).oldground; o.learn(); o.session.paused = true; o.session.skip(5); o.key = (code: string) => dispatchEvent(new KeyboardEvent('keydown', { code })); });
  for (const [scene, set] of Object.entries(SCENES)) {
    const drawn = !only.length || only.includes(scene), wrong = await page.evaluate(code => {
      const o = (window as any).oldground;
      (new Function('g', 'o', 'rich', `(${code[0]})(g, o)`) as any)(o.session, o, new Function('g', `(${code[1]})(g)`));
      o.session.paused = true; o.session.stop();
      if (!code[2]) { o.session.panels.forEach((p: any) => p.update?.(o.session)); return []; }
      // These only bring the camera to rest, so they are drawn small: without a graphics card a frame in 4K takes seconds.
      const { renderer } = o.session; renderer.gl.setPixelRatio(0.1);
      for (let i = 0; i < 8; i++) o.session.draw(0.12);
      renderer.resize(innerWidth, innerHeight, devicePixelRatio); o.session.draw(0);
      const out: string[] = [], seen = (e: Element): DOMRect | null => {
        let r = e.getBoundingClientRect();
        // Of what lies in a list that scrolls, only the part in sight counts.
        for (let p = e.parentElement; p && p.id !== 'ui'; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) { const c = p.getBoundingClientRect(), top = Math.max(r.top, c.top), left = Math.max(r.left, c.left); r = new DOMRect(left, top, Math.min(r.right, c.right) - left, Math.min(r.bottom, c.bottom) - top); }
        return r.width > 0 && r.height > 0 ? r : null;
      };
      const label = (e: Element): string => `${e.className || e.tagName} "${(e.textContent ?? '').slice(0, 24)}"`;
      const full = document.querySelector('.full'), parts = full ? [...document.querySelectorAll('.full:last-of-type > .card')] : [...document.querySelectorAll('.rivals, .rivals button, .offer button, .corner button, .goods, .age, .clock, .soil, .plans, .plans button, .map, .groups, .guide, .about, .act, .count, .choice, .turnfoot .head, .news .card')];
      const boxes = parts.flatMap(e => { const r = seen(e); return r ? [{ e, r }] : []; });
      for (const { e, r } of boxes) if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${label(e)} sticks out`);
      for (const { e } of boxes) if (e.scrollWidth > e.clientWidth + 2) out.push(`${label(e)} is too narrow for its words`);
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
        if (a.e.contains(b.e) || b.e.contains(a.e)) return;
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x > 2 && y > 2) out.push(`${label(a.e)} covers ${label(b.e)}`);
      }));
      return out;
    }, [set.toString(), rich.toString(), drawn] as const);
    if (!drawn) continue;
    for (const w of wrong) { bad++; console.log(`${name} ${scene}: ${w}`); }
    // The picture of the land is made a moment later.
    if (scene.startsWith('setup')) await page.waitForTimeout(900);
    await page.screenshot({ path: `shots/ui/${name}-${scene}.jpg`, quality: 80 });
  }
  await page.close(); console.log(name, 'done');
};
// A few at a time, because each draws on the processor.
const queue = [...names];
await Promise.all([0, 1, 2].map(async () => { for (let n = queue.shift(); n; n = queue.shift()) await visit(n); }));
await browser.close(); await server.close();
console.log(bad ? `${bad} things to fix` : 'Every panel fits');
process.exit(bad ? 1 : 0);
